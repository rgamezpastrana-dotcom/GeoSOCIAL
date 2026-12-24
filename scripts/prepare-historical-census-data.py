#!/usr/bin/env python3
"""
ETL oficial de series históricas INEGI (1990–2025) para GeoSOCIAL México.

Fuentes oficiales utilizadas (cero datos estimados artificialmente o interpolados):
- 1990: XI Censo General de Población y Vivienda 1990 — ITER oficial por entidad (SCITEL/INEGI)
- 1995: I Conteo de Población y Vivienda 1995 — ITER oficial por entidad (SCITEL/INEGI)
- 2000: XII Censo General de Población y Vivienda 2000 — ITER Datos Abiertos (INEGI)
- 2005: II Conteo de Población y Vivienda 2005 — ITER Datos Abiertos (INEGI)
- 2010: Censo de Población y Vivienda 2010 — ITER Datos Abiertos (INEGI)
- 2015: Encuesta Intercensal 2015 — Tabulados oficiales por entidad y municipio (INEGI)
- 2020: Censo de Población y Vivienda 2020 — ITER oficial (public/data/iter2020/)
- 2025: Encuesta Intercensal 2025 — Datos Abiertos oficiales (public/data/eic2025/)
"""

import csv
import io
import json
import os
import re
import struct
import sys
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
TMP_DIR = "/tmp/inegi_hist_1990_2025"
OUT_DIR = os.path.join(ROOT, "public", "data", "historico")
os.makedirs(TMP_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; GeoSOCIAL-Mexico-ETL/1.0)"}

STATE_META = [
    ("01", "ags", "Aguascalientes"),
    ("02", "bc", "Baja California"),
    ("03", "bcs", "Baja California Sur"),
    ("04", "cam", "Campeche"),
    ("05", "coah", "Coahuila de Zaragoza"),
    ("06", "col", "Colima"),
    ("07", "chis", "Chiapas"),
    ("08", "chih", "Chihuahua"),
    ("09", "cdmx", "Ciudad de México"),
    ("10", "dgo", "Durango"),
    ("11", "gto", "Guanajuato"),
    ("12", "gro", "Guerrero"),
    ("13", "hgo", "Hidalgo"),
    ("14", "jal", "Jalisco"),
    ("15", "mex", "México"),
    ("16", "mich", "Michoacán de Ocampo"),
    ("17", "mor", "Morelos"),
    ("18", "nay", "Nayarit"),
    ("19", "nl", "Nuevo León"),
    ("20", "oax", "Oaxaca"),
    ("21", "pue", "Puebla"),
    ("22", "qro", "Querétaro"),
    ("23", "qroo", "Quintana Roo"),
    ("24", "slp", "San Luis Potosí"),
    ("25", "sin", "Sinaloa"),
    ("26", "son", "Sonora"),
    ("27", "tab", "Tabasco"),
    ("28", "tamps", "Tamaulipas"),
    ("29", "tlax", "Tlaxcala"),
    ("30", "ver", "Veracruz de Ignacio de la Llave"),
    ("31", "yuc", "Yucatán"),
    ("32", "zac", "Zacatecas"),
]
STATE_NAMES = {c: n for c, _, n in STATE_META}


def download_file(url: str, dest: str, timeout: int = 90) -> str:
    if os.path.exists(dest) and os.path.getsize(dest) > 500:
        return dest
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
            if len(data) < 500:
                raise RuntimeError(f"Respuesta demasiado pequeña ({len(data)} bytes) para {url}")
            with open(dest, "wb") as f:
                f.write(data)
            return dest
        except Exception as e:
            if attempt == 2:
                raise RuntimeError(f"Error descargando {url}: {e}") from e
    return dest


def parse_num(val):
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip().replace(",", "")
    if not s or s in ("*", "N/D", "ND", "NA", "-", "--", "null"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def round_opt(v, ndigits=2):
    if v is None:
        return None
    return round(float(v), ndigits)


def int_opt(v):
    if v is None:
        return None
    return int(round(float(v)))


# ---------------------------------------------------------------------------
# Pure-Python OLE2 + BIFF8 (.xls) reader for INEGI 2015 Encuesta Intercensal
# ---------------------------------------------------------------------------
def read_ole_stream(data: bytes, target_names=("Workbook", "Book")) -> bytes:
    if data[:8] != b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise ValueError("Archivo no es OLE2 BIFF8")
    sec_shift = struct.unpack_from("<H", data, 30)[0]
    sec_size = 1 << sec_shift
    dir_start = struct.unpack_from("<I", data, 48)[0]
    difat_start = struct.unpack_from("<I", data, 68)[0]

    fat_secs = list(struct.unpack_from("<109I", data, 76))
    difat_sec = difat_start
    while difat_sec < 0xFFFFFFFC:
        off = (difat_sec + 1) * sec_size
        entries = struct.unpack_from(f"<{sec_size // 4}I", data, off)
        fat_secs.extend(entries[:-1])
        difat_sec = entries[-1]
    fat = []
    for s in fat_secs:
        if s >= 0xFFFFFFFC:
            continue
        off = (s + 1) * sec_size
        fat.extend(struct.unpack_from(f"<{sec_size // 4}I", data, off))

    def read_chain(start_sec):
        out = bytearray()
        s = start_sec
        seen = set()
        while s < 0xFFFFFFFC and s not in seen:
            seen.add(s)
            off = (s + 1) * sec_size
            out.extend(data[off:off + sec_size])
            s = fat[s]
        return bytes(out)

    dir_bytes = read_chain(dir_start)
    for i in range(0, len(dir_bytes), 128):
        entry = dir_bytes[i:i + 128]
        if len(entry) < 128:
            break
        name_len = struct.unpack_from("<H", entry, 64)[0]
        if name_len < 2 or name_len > 64:
            continue
        name = entry[:name_len - 2].decode("utf-16le", "replace")
        if name in target_names:
            start_s = struct.unpack_from("<I", entry, 116)[0]
            size = struct.unpack_from("<I", entry, 120)[0]
            return read_chain(start_s)[:size]
    raise ValueError("Workbook stream not found")


def decode_rk(rk: int) -> float:
    is_div100 = bool(rk & 1)
    is_int = bool(rk & 2)
    if is_int:
        v = struct.unpack("<i", struct.pack("<I", rk & 0xFFFFFFFC))[0] >> 2
        val = float(v)
    else:
        val = struct.unpack("<d", b"\x00\x00\x00\x00" + struct.pack("<I", rk & 0xFFFFFFFC))[0]
    if is_div100:
        val /= 100.0
    return val


def parse_xls_sheets(path: str, wanted_sheets=None):
    with open(path, "rb") as f:
        data = f.read()
    wb = read_ole_stream(data)
    sst = []
    sheets = []
    p = 0
    n = len(wb)
    while p + 4 <= n:
        rt, rl = struct.unpack_from("<HH", wb, p)
        p += 4
        payload = wb[p:p + rl]
        p += rl
        if rt == 0x0085:  # BOUNDSHEET
            bof_off = struct.unpack_from("<I", payload, 0)[0]
            slen = payload[6]
            flags = payload[7]
            sname = (
                payload[8:8 + slen * 2].decode("utf-16le", "replace")
                if (flags & 1)
                else payload[8:8 + slen].decode("latin1", "replace")
            )
            sheets.append((sname, bof_off))
        elif rt == 0x00FC:  # SST
            chunks = [payload]
            while p + 4 <= n:
                nt, nl = struct.unpack_from("<HH", wb, p)
                if nt != 0x003C:
                    break
                p += 4
                chunks.append(wb[p:p + nl])
                p += nl
            total_uniq = struct.unpack_from("<I", chunks[0], 4)[0]
            ci, co = 0, 8

            def read_bytes(k):
                nonlocal ci, co
                out = bytearray()
                while k > 0:
                    avail = len(chunks[ci]) - co
                    if avail == 0:
                        ci += 1
                        co = 0
                        avail = len(chunks[ci])
                    take = min(k, avail)
                    out.extend(chunks[ci][co:co + take])
                    co += take
                    k -= take
                return bytes(out)

            for _ in range(total_uniq):
                if ci >= len(chunks):
                    break
                if co >= len(chunks[ci]):
                    ci += 1
                    co = 0
                cch = struct.unpack_from("<H", chunks[ci], co)[0]
                co += 2
                flags = chunks[ci][co]
                co += 1
                is_utf16 = bool(flags & 1)
                has_ext = bool(flags & 4)
                has_rich = bool(flags & 8)
                rt_runs = struct.unpack("<H", read_bytes(2))[0] if has_rich else 0
                ext_sz = struct.unpack("<I", read_bytes(4))[0] if has_ext else 0
                chars = []
                rem = cch
                while rem > 0:
                    if co >= len(chunks[ci]):
                        ci += 1
                        co = 0
                        cflag = chunks[ci][co]
                        co += 1
                        is_utf16 = bool(cflag & 1)
                    bpc = 2 if is_utf16 else 1
                    avail_chars = (len(chunks[ci]) - co) // bpc
                    take = min(rem, avail_chars)
                    raw_s = chunks[ci][co:co + take * bpc]
                    co += take * bpc
                    chars.append(raw_s.decode("utf-16le" if is_utf16 else "latin1", "replace"))
                    rem -= take
                if rt_runs:
                    read_bytes(rt_runs * 4)
                if ext_sz:
                    read_bytes(ext_sz)
                sst.append("".join(chars))
        elif rt == 0x000A:
            break

    out = {}
    for sname, bof_off in sheets:
        if wanted_sheets is not None and sname not in wanted_sheets:
            continue
        rows = {}
        last_formula = None
        q = bof_off
        while q + 4 <= n:
            rt, rl = struct.unpack_from("<HH", wb, q)
            q += 4
            payload = wb[q:q + rl]
            q += rl
            if rt == 0x00FD:
                r, c, _, idx = struct.unpack_from("<HHHI", payload, 0)
                rows.setdefault(r, {})[c] = sst[idx] if idx < len(sst) else ""
            elif rt == 0x0203:
                r, c, _ = struct.unpack_from("<HHH", payload, 0)
                rows.setdefault(r, {})[c] = struct.unpack_from("<d", payload, 6)[0]
            elif rt == 0x027E:
                r, c, _, rk = struct.unpack_from("<HHHI", payload, 0)
                rows.setdefault(r, {})[c] = decode_rk(rk)
            elif rt == 0x00BD:
                r, c1 = struct.unpack_from("<HH", payload, 0)
                c2 = struct.unpack_from("<H", payload, len(payload) - 2)[0]
                off = 4
                row_d = rows.setdefault(r, {})
                for c in range(c1, c2 + 1):
                    rk = struct.unpack_from("<I", payload, off + 2)[0]
                    row_d[c] = decode_rk(rk)
                    off += 6
            elif rt == 0x0204:
                r, c, _, slen = struct.unpack_from("<HHHH", payload, 0)
                rows.setdefault(r, {})[c] = payload[8:8 + slen].decode("latin1", "replace")
            elif rt == 0x0006:
                r, c = struct.unpack_from("<HH", payload, 0)
                rb = payload[6:14]
                if rb[6] == 0xFF and rb[7] == 0xFF:
                    if rb[0] == 0:
                        last_formula = (r, c)
                else:
                    rows.setdefault(r, {})[c] = struct.unpack("<d", rb)[0]
            elif rt == 0x0207 and last_formula is not None:
                slen = struct.unpack_from("<H", payload, 0)[0]
                flags = payload[2]
                s = (
                    payload[3:3 + slen * 2].decode("utf-16le", "replace")
                    if (flags & 1)
                    else payload[3:3 + slen].decode("latin1", "replace")
                )
                r, c = last_formula
                rows.setdefault(r, {})[c] = s
                last_formula = None
            elif rt == 0x000A:
                break
        out[sname] = rows
    return out


def derive_metrics(raw: dict) -> dict:
    """Compute standardized derived demographic ratios/percentages from raw official counts."""
    rec = {}
    pobtot = raw.get("POBTOT")
    pobmas = raw.get("POBMAS")
    pobfem = raw.get("POBFEM")
    rec["POBTOT"] = int_opt(pobtot)
    rec["POBMAS"] = int_opt(pobmas)
    rec["POBFEM"] = int_opt(pobfem)
    if pobmas is not None and pobfem and pobfem > 0:
        rec["REL_H_M"] = round_opt((pobmas / pobfem) * 100.0, 2)
    else:
        rec["REL_H_M"] = None

    p0_14 = raw.get("POB0_14")
    p15_64 = raw.get("POB15_64")
    p65 = raw.get("POB65_MAS")
    rec["POB0_14"] = int_opt(p0_14)
    rec["POB15_64"] = int_opt(p15_64)
    rec["POB65_MAS"] = int_opt(p65)
    age_sum = (
        (p0_14 + p15_64 + p65)
        if (p0_14 is not None and p15_64 is not None and p65 is not None)
        else None
    )
    denom_age = age_sum if (age_sum and age_sum > 0) else (pobtot if (pobtot and pobtot > 0) else None)
    if p0_14 is not None and denom_age:
        rec["PCT_POB0_14"] = round_opt((p0_14 / denom_age) * 100.0, 2)
    else:
        rec["PCT_POB0_14"] = None
    if p15_64 is not None and denom_age:
        rec["PCT_POB15_64"] = round_opt((p15_64 / denom_age) * 100.0, 2)
    else:
        rec["PCT_POB15_64"] = None
    if p65 is not None and denom_age:
        rec["PCT_POB65_MAS"] = round_opt((p65 / denom_age) * 100.0, 2)
    else:
        rec["PCT_POB65_MAS"] = None
    if p0_14 is not None and p65 is not None and p15_64 and p15_64 > 0:
        rec["RAZON_DEP"] = round_opt(((p0_14 + p65) / p15_64) * 100.0, 2)
    else:
        rec["RAZON_DEP"] = None
    if p65 is not None and p0_14 and p0_14 > 0:
        rec["IND_ENVEJ"] = round_opt((p65 / p0_14) * 100.0, 2)
    else:
        rec["IND_ENVEJ"] = None

    rec["PCT_ANALF"] = round_opt(raw.get("PCT_ANALF"), 2)
    rec["GRAPROES"] = round_opt(raw.get("GRAPROES"), 2)
    rec["TVIVPARHAB"] = int_opt(raw.get("TVIVPARHAB"))
    rec["PROM_OCUP"] = round_opt(raw.get("PROM_OCUP"), 2)
    rec["PCT_PISOTI"] = round_opt(raw.get("PCT_PISOTI"), 2)
    rec["PCT_AGUA"] = round_opt(raw.get("PCT_AGUA"), 2)
    rec["PCT_DREN"] = round_opt(raw.get("PCT_DREN"), 2)
    rec["PCT_ELEC"] = round_opt(raw.get("PCT_ELEC"), 2)
    return rec


# ---------------------------------------------------------------------------
# 1990 & 1995 Official ITER Download & Parse
# ---------------------------------------------------------------------------
def process_iter_90_95(year: int):
    print(f"[ETL] Descargando y procesando ITER {year} (32 entidades)...")
    yy = str(year)[2:]
    sub = os.path.join(TMP_DIR, f"iter{year}")
    os.makedirs(sub, exist_ok=True)
    tasks = []
    for cve, _, _ in STATE_META:
        url = f"https://www.inegi.org.mx/contenidos/programas/ccpv/iter/zip/iter{year}/iter_{cve}txt{yy}.zip"
        dest = os.path.join(sub, f"iter_{cve}txt{yy}.zip")
        tasks.append((cve, url, dest))

    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(download_file, u, d): cve for cve, u, d in tasks}
        for f in as_completed(futs):
            f.result()

    states = {}
    munis = {}
    # Accumulators for national totals (exact sum of 32 states)
    nat_acc = {
        "POBTOT": 0.0, "POBMAS": 0.0, "POBFEM": 0.0,
        "ANALF_NUM": 0.0, "ANALF_DEN": 0.0,
        "VIV": 0.0, "OCUP": 0.0,
        "AGUA": 0.0, "DREN": 0.0, "ELEC": 0.0,
    }

    for cve, _, dest in tasks:
        with zipfile.ZipFile(dest) as zf:
            fn = [n for n in zf.namelist() if n.lower().endswith((".txt", ".csv"))][0]
            txt = zf.read(fn).decode("latin1", "replace")
        lines = txt.splitlines()
        hdr = [c.strip().upper() for c in lines[0].split("\t")]
        idx = {h: i for i, h in enumerate(hdr)}

        def get(parts, col):
            i = idx.get(col)
            if i is None or i >= len(parts):
                return None
            return parse_num(parts[i])

        for line in lines[1:]:
            if not line.strip():
                continue
            parts = line.split("\t")
            ent = parts[idx["ENTIDAD"]].strip().zfill(2)
            mun = parts[idx["MUN"]].strip().zfill(3)
            loc = parts[idx["LOC"]].strip().zfill(4)
            if loc != "0000":
                continue
            nom_mun = parts[idx["NOM_MUN"]].strip()

            if year == 1990:
                pobtot = get(parts, "P_TOTAL")
                pobmas = get(parts, "HOMBRES")
                pobfem = get(parts, "MUJERES")
                alf = get(parts, "ALFABET")
                analf = get(parts, "ANALFBET")
                p15_den = (alf + analf) if (alf is not None and analf is not None and (alf + analf) > 0) else None
                pct_analf = (analf / p15_den * 100.0) if (analf is not None and p15_den) else None
                viv = get(parts, "VIV_PART")
                ocup = get(parts, "OCUP_VIV")
                prom_ocup = get(parts, "PROM_VIV")
                agua = get(parts, "C_AGUA_ENT")
                dren = get(parts, "C_DRENAJE")
                elec = get(parts, "C_E_ELECT")
            else:  # 1995
                pobtot = get(parts, "POBTOTAL")
                pobmas = get(parts, "POBTMAS")
                pobfem = get(parts, "POBTFEM")
                p15_den = get(parts, "P15YMAS")
                analf = get(parts, "P15ANALFA")
                pct_analf = (analf / p15_den * 100.0) if (analf is not None and p15_den and p15_den > 0) else None
                viv = get(parts, "VIV_PART")
                ocup = get(parts, "O_V_PART")
                prom_ocup = get(parts, "PRO_O_VP")
                agua = get(parts, "VIVP_AGUA")
                dren = get(parts, "VIVP_DREN")
                elec = get(parts, "VIVP_ELEC")

            pct_agua = (agua / viv * 100.0) if (agua is not None and viv and viv > 0) else None
            pct_dren = (dren / viv * 100.0) if (dren is not None and viv and viv > 0) else None
            pct_elec = (elec / viv * 100.0) if (elec is not None and viv and viv > 0) else None

            rec = derive_metrics({
                "POBTOT": pobtot,
                "POBMAS": pobmas,
                "POBFEM": pobfem,
                "PCT_ANALF": pct_analf,
                "TVIVPARHAB": viv,
                "PROM_OCUP": prom_ocup,
                "PCT_AGUA": pct_agua,
                "PCT_DREN": pct_dren,
                "PCT_ELEC": pct_elec,
            })

            if mun == "000":
                states[ent] = {"cvegeo": ent, "nombre": STATE_NAMES.get(ent, ent), "metrics": rec}
                nat_acc["POBTOT"] += pobtot or 0.0
                nat_acc["POBMAS"] += pobmas or 0.0
                nat_acc["POBFEM"] += pobfem or 0.0
                nat_acc["ANALF_NUM"] += analf or 0.0
                nat_acc["ANALF_DEN"] += p15_den or 0.0
                nat_acc["VIV"] += viv or 0.0
                nat_acc["OCUP"] += ocup or 0.0
                nat_acc["AGUA"] += agua or 0.0
                nat_acc["DREN"] += dren or 0.0
                nat_acc["ELEC"] += elec or 0.0
            else:
                cvegeo = ent + mun
                munis[cvegeo] = {"cvegeo": cvegeo, "cveEnt": ent, "nombre": nom_mun, "metrics": rec}

    nat_rec = derive_metrics({
        "POBTOT": nat_acc["POBTOT"],
        "POBMAS": nat_acc["POBMAS"],
        "POBFEM": nat_acc["POBFEM"],
        "PCT_ANALF": (nat_acc["ANALF_NUM"] / nat_acc["ANALF_DEN"] * 100.0) if nat_acc["ANALF_DEN"] > 0 else None,
        "TVIVPARHAB": nat_acc["VIV"],
        "PROM_OCUP": (nat_acc["OCUP"] / nat_acc["VIV"]) if nat_acc["VIV"] > 0 else None,
        "PCT_AGUA": (nat_acc["AGUA"] / nat_acc["VIV"] * 100.0) if nat_acc["VIV"] > 0 else None,
        "PCT_DREN": (nat_acc["DREN"] / nat_acc["VIV"] * 100.0) if nat_acc["VIV"] > 0 else None,
        "PCT_ELEC": (nat_acc["ELEC"] / nat_acc["VIV"] * 100.0) if nat_acc["VIV"] > 0 else None,
    })
    print(f"  -> {year}: Nacional={nat_rec['POBTOT']:,}, Entidades={len(states)}, Municipios={len(munis)}")
    return {"00": {"cvegeo": "00", "nombre": "Estados Unidos Mexicanos", "metrics": nat_rec}, **states}, munis


# ---------------------------------------------------------------------------
# 2000, 2005, 2010 Official ITER CSV ZIPs
# ---------------------------------------------------------------------------
def process_iter_2000_2010(year: int):
    url_map = {
        2000: ("iter_2000.zip", "https://www.inegi.org.mx/contenidos/programas/ccpv/2000/datosabiertos/cgpv2000_iter_00_csv.zip"),
        2005: ("iter_2005.zip", "https://www.inegi.org.mx/contenidos/programas/ccpv/2005/datosabiertos/cpv2005_iter_00_csv.zip"),
        2010: ("iter_2010.zip", "https://www.inegi.org.mx/contenidos/programas/ccpv/2010/datosabiertos/iter_nal_2010_csv.zip"),
    }
    fn_zip, url = url_map[year]
    zpath = download_file(url, os.path.join(TMP_DIR, fn_zip), timeout=180)
    print(f"[ETL] Procesando ITER {year} ({fn_zip})...")

    nat_states = {}
    munis = {}

    with zipfile.ZipFile(zpath) as zf:
        csv_name = [n for n in zf.namelist() if "conjunto_de_datos" in n.lower() and n.lower().endswith(".csv")][0]
        with zf.open(csv_name) as f:
            reader = csv.reader(io.TextIOWrapper(f, encoding="utf-8-sig", errors="replace"))
            hdr = [c.lower().strip() for c in next(reader)]
            idx = {h: i for i, h in enumerate(hdr)}

            def g(row, col):
                i = idx.get(col)
                return parse_num(row[i]) if (i is not None and i < len(row)) else None

            for row in reader:
                if len(row) < 10:
                    continue
                ent = row[idx["entidad"]].strip().zfill(2)
                mun = row[idx["mun"]].strip().zfill(3)
                loc = row[idx["loc"]].strip().zfill(4)
                if loc != "0000":
                    continue
                nom_mun = row[idx["nom_mun"]].strip()

                if year == 2000:
                    pobtot = g(row, "pobtot")
                    pobmas = g(row, "pmascul")
                    pobfem = g(row, "pfemeni")
                    p15 = g(row, "pob15_")
                    analf = g(row, "p15_analf")
                    pct_analf = (analf / p15 * 100.0) if (analf is not None and p15 and p15 > 0) else None
                    viv = g(row, "vivparhab")
                    ocup = g(row, "ocuvivpar")
                    prom_ocup = (ocup / viv) if (ocup is not None and viv and viv > 0) else None
                    agua = g(row, "vp_aguent")
                    dren = g(row, "vp_drenaj")
                    elec = g(row, "vp_electr")
                    raw = {
                        "POBTOT": pobtot, "POBMAS": pobmas, "POBFEM": pobfem,
                        "PCT_ANALF": pct_analf,
                        # GRAPROES omitted in 2000 because ITER 2000 truncates gradoesco to integer
                        "TVIVPARHAB": viv, "PROM_OCUP": prom_ocup,
                        "PCT_AGUA": (agua / viv * 100.0) if (agua is not None and viv and viv > 0) else None,
                        "PCT_DREN": (dren / viv * 100.0) if (dren is not None and viv and viv > 0) else None,
                        "PCT_ELEC": (elec / viv * 100.0) if (elec is not None and viv and viv > 0) else None,
                    }
                elif year == 2005:
                    pobtot = g(row, "p_total")
                    pobmas = g(row, "p_mas")
                    pobfem = g(row, "p_fem")
                    p0_14 = g(row, "p_0a14_a")
                    p15 = g(row, "p_15ymas")
                    p65 = g(row, "p_65ymas")
                    p15_64 = (p15 - p65) if (p15 is not None and p65 is not None) else None
                    analf = g(row, "p_15maan")
                    pct_analf = (analf / p15 * 100.0) if (analf is not None and p15 and p15 > 0) else None
                    graproes = g(row, "graproes")
                    viv = g(row, "vivparha")
                    # Denominator of housing characteristics in 2005 ITER: viv con caracteristicas (vph_pidt + vph_con_pt or vph_agdv + vph_noag)
                    vph_piso_dt = g(row, "vph_pidt")
                    vph_piso_ti = g(row, "vph_con_pt")
                    vph_ag = g(row, "vph_agdv")
                    vph_noag = g(row, "vph_noag")
                    vph_dr = g(row, "vph_dren")
                    vph_nodr = g(row, "vph_nodren")
                    vph_el = g(row, "vph_enel")
                    vph_den = (
                        (vph_piso_dt + vph_piso_ti)
                        if (vph_piso_dt is not None and vph_piso_ti is not None and (vph_piso_dt + vph_piso_ti) > 0)
                        else viv
                    )
                    vph_ag_den = (
                        (vph_ag + vph_noag)
                        if (vph_ag is not None and vph_noag is not None and (vph_ag + vph_noag) > 0)
                        else vph_den
                    )
                    vph_dr_den = (
                        (vph_dr + vph_nodr)
                        if (vph_dr is not None and vph_nodr is not None and (vph_dr + vph_nodr) > 0)
                        else vph_den
                    )
                    raw = {
                        "POBTOT": pobtot, "POBMAS": pobmas, "POBFEM": pobfem,
                        "POB0_14": p0_14, "POB15_64": p15_64, "POB65_MAS": p65,
                        "PCT_ANALF": pct_analf, "GRAPROES": graproes,
                        "TVIVPARHAB": viv, "PROM_OCUP": g(row, "pro_vipa"),
                        "PCT_PISOTI": (vph_piso_ti / vph_den * 100.0) if (vph_piso_ti is not None and vph_den and vph_den > 0) else None,
                        "PCT_AGUA": (vph_ag / vph_ag_den * 100.0) if (vph_ag is not None and vph_ag_den and vph_ag_den > 0) else None,
                        "PCT_DREN": (vph_dr / vph_dr_den * 100.0) if (vph_dr is not None and vph_dr_den and vph_dr_den > 0) else None,
                        "PCT_ELEC": (vph_el / vph_den * 100.0) if (vph_el is not None and vph_den and vph_den > 0) else None,
                    }
                else:  # 2010
                    pobtot = g(row, "pobtot")
                    pobmas = g(row, "pobmas")
                    pobfem = g(row, "pobfem")
                    p0_14 = g(row, "pob0_14")
                    p15_64 = g(row, "pob15_64")
                    p65 = g(row, "pob65_mas")
                    p15 = g(row, "p_15ymas")
                    analf = g(row, "p15ym_an")
                    pct_analf = (analf / p15 * 100.0) if (analf is not None and p15 and p15 > 0) else None
                    graproes = g(row, "graproes")
                    tviv = g(row, "tvivparhab")
                    vph_c = g(row, "vivpar_hab") or tviv
                    raw = {
                        "POBTOT": pobtot, "POBMAS": pobmas, "POBFEM": pobfem,
                        "POB0_14": p0_14, "POB15_64": p15_64, "POB65_MAS": p65,
                        "PCT_ANALF": pct_analf, "GRAPROES": graproes,
                        "TVIVPARHAB": tviv, "PROM_OCUP": g(row, "prom_ocup"),
                        "PCT_PISOTI": (g(row, "vph_pisoti") / vph_c * 100.0) if (g(row, "vph_pisoti") is not None and vph_c and vph_c > 0) else None,
                        "PCT_AGUA": (g(row, "vph_aguadv") / vph_c * 100.0) if (g(row, "vph_aguadv") is not None and vph_c and vph_c > 0) else None,
                        "PCT_DREN": (g(row, "vph_drenaj") / vph_c * 100.0) if (g(row, "vph_drenaj") is not None and vph_c and vph_c > 0) else None,
                        "PCT_ELEC": (g(row, "vph_c_elec") / vph_c * 100.0) if (g(row, "vph_c_elec") is not None and vph_c and vph_c > 0) else None,
                    }

                rec = derive_metrics(raw)
                if ent == "00" and mun == "000":
                    nat_states["00"] = {"cvegeo": "00", "nombre": "Estados Unidos Mexicanos", "metrics": rec}
                elif mun == "000":
                    nat_states[ent] = {"cvegeo": ent, "nombre": STATE_NAMES.get(ent, ent), "metrics": rec}
                else:
                    cvegeo = ent + mun
                    munis[cvegeo] = {"cvegeo": cvegeo, "cveEnt": ent, "nombre": nom_mun, "metrics": rec}

    print(f"  -> {year}: Nacional={nat_states['00']['metrics']['POBTOT']:,}, Entidades={len(nat_states)-1}, Municipios={len(munis)}")
    return nat_states, munis


# ---------------------------------------------------------------------------
# 2015 Official Encuesta Intercensal (.xls tabulados por entidad)
# ---------------------------------------------------------------------------
def parse_mun_label(s: str):
    s = str(s or "").strip()
    if not s:
        return None, None
    if s.lower() == "total":
        return "000", "Total"
    m = re.match(r"^(\d{3})\s+(.+)$", s)
    if m:
        return m.group(1), m.group(2).strip()
    return None, None


AGE_0_14 = {"00-04 años", "05-09 años", "10-14 años"}
AGE_15_64 = {
    "15-19 años", "20-24 años", "25-29 años", "30-34 años", "35-39 años",
    "40-44 años", "45-49 años", "50-54 años", "55-59 años", "60-64 años",
}
AGE_65_MAS = {"65-69 años", "70-74 años", "75 años y más"}


def process_eic_2015():
    print("[ETL] Descargando y procesando Encuesta Intercensal 2015 (96 tabulados oficiales)...")
    sub = os.path.join(TMP_DIR, "eic2015")
    os.makedirs(sub, exist_ok=True)
    dl_jobs = []
    for cve, ab, _ in STATE_META:
        for pref in ("01_poblacion", "06_educacion", "14_vivienda"):
            u = f"https://www.inegi.org.mx/contenidos/programas/intercensal/2015/tabulados/{pref}_{ab}.xls"
            d = os.path.join(sub, f"{pref}_{ab}.xls")
            dl_jobs.append((u, d))

    with ThreadPoolExecutor(max_workers=10) as ex:
        futs = [ex.submit(download_file, u, d, 120) for u, d in dl_jobs]
        for f in as_completed(futs):
            f.result()

    states = {}
    munis = {}
    # Weighted national accumulators from exact 32-state totals
    nat = {
        "POBTOT": 0.0, "POBMAS": 0.0, "POBFEM": 0.0,
        "POB0_14": 0.0, "POB15_64": 0.0, "POB65_MAS": 0.0,
        "P15": 0.0, "ANALF_W": 0.0, "GRAP_W": 0.0,
        "VIV": 0.0, "VIV_C": 0.0,
        "PISOTI_W": 0.0, "AGUA_W": 0.0, "DREN_W": 0.0, "ELEC_W": 0.0,
    }

    for cve, ab, state_name in STATE_META:
        pob_wb = parse_xls_sheets(os.path.join(sub, f"01_poblacion_{ab}.xls"), {"02"})
        edu_wb = parse_xls_sheets(os.path.join(sub, f"06_educacion_{ab}.xls"), {"02", "04"})
        viv_wb = parse_xls_sheets(os.path.join(sub, f"14_vivienda_{ab}.xls"), {"01", "02", "16", "24", "26"})

        unit_raw = {}  # mun_code -> dict
        unit_names = {"000": state_name}

        def ensure(mc, nm=None):
            if mc not in unit_raw:
                unit_raw[mc] = {
                    "POB0_14": 0.0, "POB15_64": 0.0, "POB65_MAS": 0.0,
                    "_age_ok": False,
                }
            if nm and mc != "000":
                unit_names[mc] = nm
            return unit_raw[mc]

        # 1. Población y edad/sexo (Sheet 02)
        for r, cols in pob_wb.get("02", {}).items():
            if str(cols.get(3, "")).strip() != "Valor":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            age = str(cols.get(2, "")).strip()
            tot = parse_num(cols.get(4))
            mas = parse_num(cols.get(5))
            fem = parse_num(cols.get(6))
            u = ensure(mc, nm)
            if age == "Total":
                u["POBTOT"] = tot
                u["POBMAS"] = mas
                u["POBFEM"] = fem
            elif age in AGE_0_14 and tot is not None:
                u["POB0_14"] += tot
                u["_age_ok"] = True
            elif age in AGE_15_64 and tot is not None:
                u["POB15_64"] += tot
                u["_age_ok"] = True
            elif age in AGE_65_MAS and tot is not None:
                u["POB65_MAS"] += tot
                u["_age_ok"] = True

        # 2. Alfabetismo (06_educacion Sheet 02)
        for r, cols in edu_wb.get("02", {}).items():
            if str(cols.get(3, "")).strip() != "Valor":
                continue
            if str(cols.get(2, "")).strip() != "Total":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            u = ensure(mc, nm)
            u["P15"] = parse_num(cols.get(4))
            u["PCT_ANALF"] = parse_num(cols.get(10))

        # 3. Escolaridad promedio (06_educacion Sheet 04)
        # Find exact column for Grado promedio de escolaridad dynamically from header row 6
        sh04 = edu_wb.get("04", {})
        grap_col = 16
        for r in range(4, 10):
            for c, v in sh04.get(r, {}).items():
                if "grado promedio" in str(v).lower():
                    grap_col = c
        for r, cols in sh04.items():
            if str(cols.get(3, "")).strip() != "Valor":
                continue
            if str(cols.get(2, "")).strip() != "Total":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            u = ensure(mc, nm)
            u["GRAPROES"] = parse_num(cols.get(grap_col))
            if u.get("P15") is None:
                u["P15"] = parse_num(cols.get(4))

        # 4. Vivienda (14_vivienda Sheets 01, 02, 16, 24, 26)
        for r, cols in viv_wb.get("01", {}).items():
            if str(cols.get(2, "")).strip() != "Valor":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            ensure(mc, nm)["TVIVPARHAB"] = parse_num(cols.get(3))

        for r, cols in viv_wb.get("02", {}).items():
            if str(cols.get(2, "")).strip() != "Valor":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            u = ensure(mc, nm)
            u["VIV_C"] = parse_num(cols.get(3))
            u["PCT_PISOTI"] = parse_num(cols.get(4))

        for r, cols in viv_wb.get("16", {}).items():
            if str(cols.get(2, "")).strip() != "Valor":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            ensure(mc, nm)["PCT_ELEC"] = parse_num(cols.get(4))

        for r, cols in viv_wb.get("24", {}).items():
            if str(cols.get(2, "")).strip() != "Valor":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            ensure(mc, nm)["PCT_AGUA"] = parse_num(cols.get(4))

        for r, cols in viv_wb.get("26", {}).items():
            if str(cols.get(2, "")).strip() != "Valor":
                continue
            mc, nm = parse_mun_label(cols.get(1))
            if not mc:
                continue
            ensure(mc, nm)["PCT_DREN"] = parse_num(cols.get(4))

        for mc, u in unit_raw.items():
            if not u.get("_age_ok"):
                u["POB0_14"] = u["POB15_64"] = u["POB65_MAS"] = None
            pob = u.get("POBTOT")
            viv = u.get("TVIVPARHAB")
            u["PROM_OCUP"] = (pob / viv) if (pob is not None and viv and viv > 0) else None
            rec = derive_metrics(u)
            if mc == "000":
                states[cve] = {"cvegeo": cve, "nombre": state_name, "metrics": rec}
                nat["POBTOT"] += pob or 0.0
                nat["POBMAS"] += u.get("POBMAS") or 0.0
                nat["POBFEM"] += u.get("POBFEM") or 0.0
                nat["POB0_14"] += u.get("POB0_14") or 0.0
                nat["POB15_64"] += u.get("POB15_64") or 0.0
                nat["POB65_MAS"] += u.get("POB65_MAS") or 0.0
                p15 = u.get("P15") or 0.0
                nat["P15"] += p15
                if u.get("PCT_ANALF") is not None:
                    nat["ANALF_W"] += u["PCT_ANALF"] * p15
                if u.get("GRAPROES") is not None:
                    nat["GRAP_W"] += u["GRAPROES"] * p15
                nat["VIV"] += viv or 0.0
                vc = u.get("VIV_C") or viv or 0.0
                nat["VIV_C"] += vc
                if u.get("PCT_PISOTI") is not None:
                    nat["PISOTI_W"] += u["PCT_PISOTI"] * vc
                if u.get("PCT_AGUA") is not None:
                    nat["AGUA_W"] += u["PCT_AGUA"] * vc
                if u.get("PCT_DREN") is not None:
                    nat["DREN_W"] += u["PCT_DREN"] * vc
                if u.get("PCT_ELEC") is not None:
                    nat["ELEC_W"] += u["PCT_ELEC"] * vc
            else:
                cvegeo = cve + mc
                munis[cvegeo] = {"cvegeo": cvegeo, "cveEnt": cve, "nombre": unit_names.get(mc, cvegeo), "metrics": rec}

    nat_rec = derive_metrics({
        "POBTOT": nat["POBTOT"], "POBMAS": nat["POBMAS"], "POBFEM": nat["POBFEM"],
        "POB0_14": nat["POB0_14"], "POB15_64": nat["POB15_64"], "POB65_MAS": nat["POB65_MAS"],
        "PCT_ANALF": (nat["ANALF_W"] / nat["P15"]) if nat["P15"] > 0 else None,
        "GRAPROES": (nat["GRAP_W"] / nat["P15"]) if nat["P15"] > 0 else None,
        "TVIVPARHAB": nat["VIV"],
        "PROM_OCUP": (nat["POBTOT"] / nat["VIV"]) if nat["VIV"] > 0 else None,
        "PCT_PISOTI": (nat["PISOTI_W"] / nat["VIV_C"]) if nat["VIV_C"] > 0 else None,
        "PCT_AGUA": (nat["AGUA_W"] / nat["VIV_C"]) if nat["VIV_C"] > 0 else None,
        "PCT_DREN": (nat["DREN_W"] / nat["VIV_C"]) if nat["VIV_C"] > 0 else None,
        "PCT_ELEC": (nat["ELEC_W"] / nat["VIV_C"]) if nat["VIV_C"] > 0 else None,
    })
    print(f"  -> 2015: Nacional={nat_rec['POBTOT']:,}, Entidades={len(states)}, Municipios={len(munis)}")
    return {"00": {"cvegeo": "00", "nombre": "Estados Unidos Mexicanos", "metrics": nat_rec}, **states}, munis


# ---------------------------------------------------------------------------
# 2020 Official ITER (local public/data/iter2020/)
# ---------------------------------------------------------------------------
def process_iter_2020():
    print("[ETL] Procesando ITER 2020 local...")
    base = os.path.join(ROOT, "public", "data", "iter2020")
    nat_states = {}
    munis = {}

    def extract_row(d):
        pobtot = parse_num(d.get("POBTOT"))
        p15 = parse_num(d.get("P_15YMAS"))
        analf = parse_num(d.get("P15YM_AN"))
        tviv = parse_num(d.get("TVIVPARHAB"))
        vph_c = parse_num(d.get("VIVPARH_CV")) or tviv
        return derive_metrics({
            "POBTOT": pobtot,
            "POBMAS": parse_num(d.get("POBMAS")),
            "POBFEM": parse_num(d.get("POBFEM")),
            "POB0_14": parse_num(d.get("POB0_14")),
            "POB15_64": parse_num(d.get("POB15_64")),
            "POB65_MAS": parse_num(d.get("POB65_MAS")),
            "PCT_ANALF": (analf / p15 * 100.0) if (analf is not None and p15 and p15 > 0) else None,
            "GRAPROES": parse_num(d.get("GRAPROES")),
            "TVIVPARHAB": tviv,
            "PROM_OCUP": parse_num(d.get("PROM_OCUP")),
            "PCT_PISOTI": (parse_num(d.get("VPH_PISOTI")) / vph_c * 100.0) if (parse_num(d.get("VPH_PISOTI")) is not None and vph_c and vph_c > 0) else None,
            "PCT_AGUA": (parse_num(d.get("VPH_AGUADV")) / vph_c * 100.0) if (parse_num(d.get("VPH_AGUADV")) is not None and vph_c and vph_c > 0) else None,
            "PCT_DREN": (parse_num(d.get("VPH_DRENAJ")) / vph_c * 100.0) if (parse_num(d.get("VPH_DRENAJ")) is not None and vph_c and vph_c > 0) else None,
            "PCT_ELEC": (parse_num(d.get("VPH_C_ELEC")) / vph_c * 100.0) if (parse_num(d.get("VPH_C_ELEC")) is not None and vph_c and vph_c > 0) else None,
        })

    with open(os.path.join(base, "nacional_entidades.csv"), encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            ent = row["ENTIDAD"].strip().zfill(2)
            mun = row["MUN"].strip().zfill(3)
            loc = row["LOC"].strip().zfill(4)
            if loc != "0000" or mun != "000":
                continue
            rec = extract_row(row)
            if ent == "00":
                nat_states["00"] = {"cvegeo": "00", "nombre": "Estados Unidos Mexicanos", "metrics": rec}
            else:
                nat_states[ent] = {"cvegeo": ent, "nombre": STATE_NAMES.get(ent, row.get("NOM_ENT", ent)), "metrics": rec}

    for cve, _, _ in STATE_META:
        mp = os.path.join(base, "municipios", f"{cve}.csv")
        with open(mp, encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                ent = row["ENTIDAD"].strip().zfill(2)
                mun = row["MUN"].strip().zfill(3)
                loc = row["LOC"].strip().zfill(4)
                if loc != "0000" or mun == "000":
                    continue
                cvegeo = ent + mun
                munis[cvegeo] = {
                    "cvegeo": cvegeo,
                    "cveEnt": ent,
                    "nombre": row.get("NOM_MUN", cvegeo).strip(),
                    "metrics": extract_row(row),
                }
    print(f"  -> 2020: Nacional={nat_states['00']['metrics']['POBTOT']:,}, Entidades={len(nat_states)-1}, Municipios={len(munis)}")
    return nat_states, munis


# ---------------------------------------------------------------------------
# 2025 Official Encuesta Intercensal (local public/data/eic2025/)
# ---------------------------------------------------------------------------
def process_eic_2025():
    print("[ETL] Procesando EIC 2025 local...")
    base = os.path.join(ROOT, "public", "data", "eic2025")
    nat_states = {}
    munis = {}

    def extract_vals(vals: dict):
        return derive_metrics({
            "POBTOT": parse_num(vals.get("POBTOT")),
            "POBMAS": parse_num(vals.get("POBMAS")),
            "POBFEM": parse_num(vals.get("POBFEM")),
            "POB0_14": parse_num(vals.get("POB0_14")),
            "POB15_64": parse_num(vals.get("POB15_64")),
            "POB65_MAS": parse_num(vals.get("POB65_MAS")),
            "PCT_ANALF": parse_num(vals.get("PCN_P15YM_AN")),
            "GRAPROES": parse_num(vals.get("GRAPROES")),
            "TVIVPARHAB": parse_num(vals.get("VIVPARHAB")),
            "PROM_OCUP": parse_num(vals.get("PROM_OCUP")),
            "PCT_PISOTI": parse_num(vals.get("PCN_VPH_PISOTI")),
            "PCT_AGUA": parse_num(vals.get("PCN_VPH_AGUADV")),
            "PCT_DREN": parse_num(vals.get("PCN_VPH_DRENAJ")),
            "PCT_ELEC": parse_num(vals.get("PCN_VPH_C_ELEC")),
        })

    ne = json.load(open(os.path.join(base, "nacional_entidades.json"), encoding="utf-8"))
    ne_codes = ne.get("indicatorCodes", [])
    for row in ne.get("nacional", []) + ne.get("entidades", []):
        cg = str(row.get("cvegeo", "")).strip()
        vals = dict(zip(ne_codes, row.get("v", [])))
        rec = extract_vals(vals)
        if cg == "00":
            nat_states["00"] = {"cvegeo": "00", "nombre": "Estados Unidos Mexicanos", "metrics": rec}
        elif len(cg) == 2:
            nat_states[cg] = {"cvegeo": cg, "nombre": STATE_NAMES.get(cg, row.get("name", cg)), "metrics": rec}

    for cve, _, _ in STATE_META:
        mp = os.path.join(base, "municipios", f"{cve}.json")
        md = json.load(open(mp, encoding="utf-8"))
        m_codes = md.get("indicatorCodes", [])
        for row in md.get("records", []):
            cg = str(row.get("cvegeo", "")).strip()
            if len(cg) != 5:
                continue
            vals = dict(zip(m_codes, row.get("v", [])))
            munis[cg] = {
                "cvegeo": cg,
                "cveEnt": cve,
                "nombre": row.get("name", cg),
                "metrics": extract_vals(vals),
            }
    print(f"  -> 2025: Nacional={nat_states['00']['metrics']['POBTOT']:,}, Entidades={len(nat_states)-1}, Municipios={len(munis)}")
    return nat_states, munis


# ---------------------------------------------------------------------------
# Historical Territorial Compatibility Registry (1990–2025)
# Combines automatic CVEGEO lifecycle detection + documented official INEGI
# municipal creations, splits/segregations (both child & parent!), and
# boundary changes from public/data/geo/temporal_compatibility.json.
# ---------------------------------------------------------------------------
KNOWN_TERRITORIAL_EVENTS = [
    # (cvegeo, eventType, effectiveYear, relatedCvegeos, detail)
    # Aguascalientes (1992)
    ("01010", "creado", 1992, ["01001"], "Municipio creado por decreto en 1992 a partir de Aguascalientes (01001)."),
    ("01011", "creado", 1992, ["01001", "01005", "01006"], "Municipio creado por decreto en 1992 a partir de Aguascalientes, Jesús María y Pabellón de Arteaga."),
    ("01001", "segregado", 1992, ["01010", "01011"], "Segregación territorial en 1992 para conformar El Llano (01010) y San Francisco de los Romo (01011)."),
    ("01005", "segregado", 1992, ["01011"], "Segregación territorial parcial en 1992 para conformar San Francisco de los Romo (01011)."),
    ("01006", "segregado", 1992, ["01011"], "Segregación territorial parcial en 1992 para conformar San Francisco de los Romo (01011)."),
    # Baja California (1995, 2020, 2021)
    ("02005", "creado", 1995, ["02004"], "Playas de Rosarito creado en 1995 por segregación de Tijuana (02004)."),
    ("02004", "segregado", 1995, ["02005"], "Tijuana perdió territorio en 1995 al crearse Playas de Rosarito (02005)."),
    ("02006", "creado", 2020, ["02001"], "San Quintín creado en febrero de 2020 por segregación de Ensenada (02001)."),
    ("02007", "creado", 2021, ["02002", "02001"], "San Felipe creado en julio de 2021 por segregación de Mexicali (02002) y Ensenada (02001)."),
    ("02001", "segregado", 2020, ["02006", "02007"], "Ensenada sufrió segregación territorial para conformar San Quintín (2020) y San Felipe (2021)."),
    ("02002", "segregado", 2021, ["02007"], "Mexicali sufrió segregación territorial en 2021 para conformar San Felipe (02007)."),
    # Campeche (1996, 1998, 2019)
    ("04010", "creado", 1996, ["04006", "04004"], "Calakmul creado en 1996 por segregación de Hopelchén (04006) y Champotón (04004)."),
    ("04011", "creado", 1998, ["04003"], "Candelaria creado en 1998 por segregación de Carmen (04003)."),
    ("04012", "creado", 2019, ["04004"], "Seybaplaya creado en 2019 por segregación de Champotón (04004)."),
    ("04013", "creado", 2019, ["04001"], "Dzitbalché creado en 2019 (vigencia 2021) por segregación de Calkiní (04001)."),
    ("04006", "segregado", 1996, ["04010"], "Hopelchén sufrió segregación territorial en 1996 para conformar Calakmul (04010)."),
    ("04003", "segregado", 1998, ["04011"], "Carmen sufrió segregación territorial en 1998 para conformar Candelaria (04011)."),
    ("04004", "segregado", 1996, ["04010"], "Champotón cedió territorio en 1996 (Calakmul) y en 2019 (Seybaplaya)."),
    ("04004", "segregado", 2019, ["04012"], "Champotón sufrió segregación territorial en 2019 para conformar Seybaplaya (04012)."),
    ("04001", "segregado", 2021, ["04013"], "Calkiní sufrió segregación territorial para conformar Dzitbalché (04013)."),
    # Chiapas (1999, 2011, 2017, 2021)
    ("07113", "creado", 1999, ["07022"], "Aldama creado en 1999 por segregación de Chenalhó (07022)."),
    ("07114", "creado", 1999, ["07059"], "Benemérito de las Américas creado en 1999 por segregación de Ocosingo (07059)."),
    ("07115", "creado", 1999, ["07059"], "Maravilla Tenejapa creado en 1999 por segregación de Las Margaritas / Ocosingo."),
    ("07116", "creado", 1999, ["07059"], "Marqués de Comillas creado en 1999 por segregación de Ocosingo (07059)."),
    ("07117", "creado", 1999, ["07003"], "Montecristo de Guerrero creado en 1999 por segregación de Ángel Albino Corzo (07003)."),
    ("07118", "creado", 1999, ["07049"], "San Andrés Duraznal creado en 1999 por segregación de Simojovel (07081)."),
    ("07119", "creado", 1999, ["07049"], "Santiago el Pinar creado en 1999 por segregación de Larráinzar (07049)."),
    ("07059", "segregado", 1999, ["07114", "07115", "07116"], "Ocosingo sufrió segregaciones en 1999 (Benemérito de las Américas, Maravilla Tenejapa, Marqués de Comillas)."),
    ("07022", "segregado", 1999, ["07113"], "Chenalhó segregó Aldama (07113) en 1999."),
    ("07049", "segregado", 1999, ["07119"], "Larráinzar segregó Santiago el Pinar (07119) en 1999."),
    ("07081", "segregado", 1999, ["07118"], "Simojovel segregó San Andrés Duraznal (07118) en 1999."),
    ("07003", "segregado", 1999, ["07117"], "Ángel Albino Corzo segregó Montecristo de Guerrero (07117) en 1999."),
    ("07120", "creado", 2017, ["07080"], "Capitán Luis Ángel Vidal creado en 2017 por segregación de Siltepec (07080)."),
    ("07121", "creado", 2017, ["07072"], "Rincón Chamula San Pedro creado en 2017 por segregación de Pueblo Nuevo Solistahuacán (07072)."),
    ("07122", "creado", 2011, ["07107"], "El Parral creado en 2011 por segregación de Villa Corzo (07107)."),
    ("07123", "creado", 2011, ["07002"], "Emiliano Zapata creado en 2011 por segregación de Acala (07002)."),
    ("07124", "creado", 2011, ["07092"], "Mezcalapa creado en 2011 por segregación de Tecpatán (07092)."),
    ("07125", "suprimido", 2021, ["07080"], "Honduras de la Sierra creado en 2018 (Censo 2020) y reincorporado a Siltepec (07080) en 2021."),
    ("07080", "segregado", 2017, ["07120", "07125"], "Siltepec modificó su delimitación en 2017–2021 (Capitán Luis Ángel Vidal y reincorporación de Honduras de la Sierra)."),
    ("07072", "segregado", 2017, ["07121"], "Pueblo Nuevo Solistahuacán segregó Rincón Chamula San Pedro (07121) en 2017."),
    ("07107", "segregado", 2011, ["07122"], "Villa Corzo segregó El Parral (07122) en 2011."),
    ("07002", "segregado", 2011, ["07123"], "Acala segregó Emiliano Zapata (07123) en 2011."),
    ("07092", "segregado", 2011, ["07124"], "Tecpatán segregó Mezcalapa (07124) en 2011."),
    # Guerrero (1993, 2002, 2005, 2022)
    ("12076", "creado", 1993, ["12028"], "Acatepec creado en 1993 por segregación de Zapotitlán Tablas (12072)."),
    ("12072", "segregado", 1993, ["12076"], "Zapotitlán Tablas segregó Acatepec (12076) en 1993."),
    ("12077", "creado", 2002, ["12028"], "Marquelia creado en 2002 por segregación de Azoyú (12013) y Cuajinicuilapa."),
    ("12078", "creado", 2002, ["12043"], "Cochoapa el Grande creado en 2002 por segregación de Metlatónoc (12043)."),
    ("12079", "creado", 2002, ["12013"], "José Joaquín de Herrera creado en 2002 por segregación de Chilapa de Álvarez (12028)."),
    ("12080", "creado", 2002, ["12013"], "Juchitán creado en 2002 por segregación de Azoyú (12013)."),
    ("12081", "creado", 2005, ["12041"], "Iliatenco creado en 2005 por segregación de Malinaltepec (12041) y San Luis Acatlán (12052)."),
    ("12013", "segregado", 2002, ["12077", "12080"], "Azoyú segregó Marquelia (12077) y Juchitán (12080) en 2002."),
    ("12043", "segregado", 2002, ["12078"], "Metlatónoc segregó Cochoapa el Grande (12078) en 2002."),
    ("12028", "segregado", 2002, ["12079"], "Chilapa de Álvarez segregó José Joaquín de Herrera (12079) en 2002."),
    ("12041", "segregado", 2005, ["12081"], "Malinaltepec segregó Iliatenco (12081) en 2005."),
    ("12082", "creado", 2022, ["12012"], "Santa Cruz del Rincón creado en 2022 por segregación de Malinaltepec (12041)."),
    ("12083", "creado", 2022, ["12012"], "Ñuu Savi creado en 2022 por segregación de Ayutla de los Libres (12012)."),
    ("12084", "creado", 2022, ["12056"], "Las Vigas creado en 2022 por segregación de San Marcos (12053)."),
    ("12085", "creado", 2022, ["12023"], "San Nicolás creado en 2022 por segregación de Cuajinicuilapa (12023)."),
    ("12012", "segregado", 2022, ["12083"], "Ayutla de los Libres segregó Ñuu Savi (12083) en 2022."),
    ("12053", "segregado", 2022, ["12084"], "San Marcos segregó Las Vigas (12084) en 2022."),
    ("12023", "segregado", 2022, ["12085"], "Cuajinicuilapa segregó San Nicolás (12085) en 2022."),
    ("12041", "segregado", 2022, ["12082"], "Malinaltepec segregó Santa Cruz del Rincón (12082) en 2022."),
    # Jalisco (2007)
    ("14125", "creado", 2007, ["14008"], "San Ignacio Cerro Gordo creado en 2007 por segregación de Arandas (14008)."),
    ("14008", "segregado", 2007, ["14125"], "Arandas segregó San Ignacio Cerro Gordo (14125) en 2007."),
    # Estado de México (1994, 2001, 2003)
    ("15122", "creado", 1994, ["15025"], "Valle de Chalco Solidaridad creado en 1994 por segregación de Chalco (15025)."),
    ("15025", "segregado", 1994, ["15122"], "Chalco segregó Valle de Chalco Solidaridad (15122) en 1994."),
    ("15123", "creado", 2001, ["15082"], "Luvianos creado en 2001 por segregación de Tejupilco (15082)."),
    ("15082", "segregado", 2001, ["15123"], "Tejupilco segregó Luvianos (15123) en 2001."),
    ("15124", "creado", 2001, ["15074"], "San José del Rincón creado en 2001 por segregación de San Felipe del Progreso (15074)."),
    ("15074", "segregado", 2001, ["15124"], "San Felipe del Progreso segregó San José del Rincón (15124) en 2001."),
    ("15125", "creado", 2003, ["15044"], "Tonanitla creado en 2003 por segregación de Jaltenco (15044)."),
    ("15044", "segregado", 2003, ["15125"], "Jaltenco segregó Tonanitla (15125) en 2003."),
    # Morelos (2019)
    ("17034", "creado", 2019, ["17015"], "Coatetelco creado en 2019 por segregación de Miacatlán (17015)."),
    ("17035", "creado", 2019, ["17017"], "Xoxocotla creado en 2019 por segregación de Puente de Ixtla (17017)."),
    ("17036", "creado", 2019, ["17022"], "Hueyapan creado en 2019 por segregación de Tetela del Volcán (17022)."),
    ("17015", "segregado", 2019, ["17034"], "Miacatlán segregó Coatetelco (17034) en 2019."),
    ("17017", "segregado", 2019, ["17035"], "Puente de Ixtla segregó Xoxocotla (17035) en 2019."),
    ("17022", "segregado", 2019, ["17036"], "Tetela del Volcán segregó Hueyapan (17036) en 2019."),
    # Quintana Roo (1993, 2008, 2011, 2015)
    ("23008", "creado", 1993, ["23001"], "Solidaridad creado en 1993 por segregación de Cozumel (23001)."),
    ("23001", "segregado", 1993, ["23008"], "Cozumel segregó Solidaridad (23008) en 1993."),
    ("23009", "creado", 2008, ["23008"], "Tulum creado en 2008 por segregación de Solidaridad (23008)."),
    ("23008", "segregado", 2008, ["23009"], "Solidaridad segregó Tulum (23009) en 2008."),
    ("23010", "creado", 2011, ["23004"], "Bacalar creado en 2011 por segregación de Othón P. Blanco (23004)."),
    ("23004", "segregado", 2011, ["23010"], "Othón P. Blanco segregó Bacalar (23010) en 2011."),
    ("23011", "creado", 2015, ["23005"], "Puerto Morelos creado en noviembre de 2015 por segregación de Benito Juárez (23005)."),
    ("23005", "segregado", 2015, ["23011"], "Benito Juárez segregó Puerto Morelos (23011) en noviembre de 2015."),
    # San Luis Potosí (1994, 2024)
    ("24057", "creado", 1994, ["24020"], "Matlapa creado en 1994 por segregación de Tamazunchale (24037)."),
    ("24037", "segregado", 1994, ["24057"], "Tamazunchale segregó Matlapa (24057) en 1994."),
    ("24058", "creado", 1994, ["24014"], "El Naranjo creado en 1994 por segregación de Ciudad del Maíz (24010)."),
    ("24010", "segregado", 1994, ["24058"], "Ciudad del Maíz segregó El Naranjo (24058) en 1994."),
    ("24059", "creado", 2024, ["24028"], "Villa de Pozos creado en julio de 2024 por segregación de San Luis Potosí (24028)."),
    ("24028", "segregado", 2024, ["24059"], "San Luis Potosí segregó Villa de Pozos (24059) en julio de 2024."),
    # Sinaloa (2024)
    ("25019", "creado", 2024, ["25006"], "Eldorado creado (vigencia 2024) por segregación de Culiacán (25006)."),
    ("25006", "segregado", 2024, ["25019"], "Culiacán segregó Eldorado (25019) con vigencia plena en 2024."),
    ("25020", "creado", 2024, ["25011", "25001"], "Juan José Ríos creado (vigencia 2024) por segregación de Guasave (25011) y Ahome (25001)."),
    ("25011", "segregado", 2024, ["25020"], "Guasave segregó territorio para Juan José Ríos (25020) con vigencia en 2024."),
    ("25001", "segregado", 2024, ["25020"], "Ahome segregó territorio para Juan José Ríos (25020) con vigencia en 2024."),
    # Sonora (1996)
    ("26071", "creado", 1996, ["26026"], "Benito Juárez creado en 1996 por segregación de Etchojoa (26026)."),
    ("26026", "segregado", 1996, ["26071"], "Etchojoa segregó Benito Juárez (26071) en 1996."),
    ("26072", "creado", 1996, ["26029"], "San Ignacio Río Muerto creado en 1996 por segregación de Guaymas (26029)."),
    ("26029", "segregado", 1996, ["26072"], "Guaymas segregó San Ignacio Río Muerto (26072) en 1996."),
    # Veracruz (1996, 2003)
    ("30208", "creado", 1996, ["30118"], "Carlos A. Carrillo creado en 1996 por segregación de Cosamaloapan (30045)."),
    ("30045", "segregado", 1996, ["30208"], "Cosamaloapan segregó Carlos A. Carrillo (30208) en 1996."),
    ("30209", "creado", 1996, ["30149"], "Tatahuicapan de Juárez creado en 1996 por segregación de Mecayapan (30104)."),
    ("30104", "segregado", 1996, ["30209"], "Mecayapan segregó Tatahuicapan de Juárez (30209) en 1996."),
    ("30210", "creado", 1997, ["30108"], "Uxpanapa creado en 1997 por segregación de Minatitlán (30108) y otros municipios."),
    ("30108", "segregado", 1997, ["30210"], "Minatitlán segregó Uxpanapa (30210) en 1997."),
    ("30211", "creado", 2003, ["30102"], "San Rafael creado en 2003 por segregación de Martínez de la Torre (30102)."),
    ("30102", "segregado", 2003, ["30211"], "Martínez de la Torre segregó San Rafael (30211) en 2003."),
    ("30212", "creado", 2003, ["30045"], "Santiago Sochiapan creado en 2003 por segregación de Playa Vicente (30130)."),
    ("30130", "segregado", 2003, ["30212"], "Playa Vicente segregó Santiago Sochiapan (30212) en 2003."),
    # Zacatecas (2000, 2005)
    ("32057", "creado", 2000, ["32010"], "Trancoso creado en 2000 por segregación de Guadalupe (32017)."),
    ("32017", "segregado", 2000, ["32057"], "Guadalupe segregó Trancoso (32057) en 2000."),
    ("32058", "creado", 2005, ["32042"], "Santa María de la Paz creado en 2005 por segregación de Teúl de González Ortega (32047)."),
    ("32047", "segregado", 2005, ["32058"], "Teúl de González Ortega segregó Santa María de la Paz (32058) en 2005."),
]


def build_territorial_registry(years_order, muni_by_year):
    registry = {}  # cvegeo -> list of events

    def add_ev(cg, ev_type, eff_year, related, detail):
        lst = registry.setdefault(cg, [])
        for existing in lst:
            if existing["type"] == ev_type and existing["effectiveYear"] == eff_year:
                return
        lst.append({
            "type": ev_type,
            "effectiveYear": eff_year,
            "relatedCvegeos": related,
            "detail": detail,
        })

    # 1. Known documented creations & parent segregations
    for cg, et, yr, rel, det in KNOWN_TERRITORIAL_EVENTS:
        add_ev(cg, et, yr, rel, det)

    # 2. Merge official 2020–2025 temporal_compatibility.json (delimitación modificada / creados)
    tc_path = os.path.join(ROOT, "public", "data", "geo", "temporal_compatibility.json")
    if os.path.exists(tc_path):
        tc = json.load(open(tc_path, encoding="utf-8"))
        for entry in tc.get("municipalities", []):
            cg = entry.get("cvegeo")
            st = entry.get("status")
            if not cg:
                continue
            if st == "new_post_2020":
                add_ev(cg, "creado", 2021, entry.get("originCvegeos", []), entry.get("reason") or "Municipio creado tras el Censo 2020.")
            elif st in ("boundary_modified", "split_origin"):
                add_ev(cg, "delimitacion_modificada", 2021, entry.get("relatedCvegeos", []), entry.get("reason") or "Delimitación territorial modificada entre MG 2020 y MG 2025.")

    # 3. Automatic CVEGEO presence check across all 8 editions (catches Tlaxcala 1995, etc.!)
    all_cgs = set()
    for y in years_order:
        all_cgs.update(muni_by_year[y].keys())

    for cg in sorted(all_cgs):
        present = [y for y in years_order if cg in muni_by_year[y]]
        if not present:
            continue
        first_y = present[0]
        last_y = present[-1]
        if first_y > years_order[0]:
            # Check if we already recorded a creation event
            existing_creation = any(e["type"] == "creado" for e in registry.get(cg, []))
            if not existing_creation:
                add_ev(
                    cg,
                    "creado",
                    first_y,
                    [],
                    f"Clave CVEGEO incorporada oficialmente al catálogo municipal en la edición INEGI {first_y} (inexistente en ediciones anteriores).",
                )
        if last_y < years_order[-1]:
            existing_sup = any(e["type"] == "suprimido" for e in registry.get(cg, []))
            if not existing_sup:
                add_ev(
                    cg,
                    "suprimido",
                    last_y + 1,
                    [],
                    f"Clave CVEGEO presente hasta {last_y} y ausente en ediciones posteriores por reincorporación o modificación municipal.",
                )

    return registry


def main():
    years_order = [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025]
    ne_by_year = {}
    muni_by_year = {}

    ne_by_year[1990], muni_by_year[1990] = process_iter_90_95(1990)
    ne_by_year[1995], muni_by_year[1995] = process_iter_90_95(1995)
    ne_by_year[2000], muni_by_year[2000] = process_iter_2000_2010(2000)
    ne_by_year[2005], muni_by_year[2005] = process_iter_2000_2010(2005)
    ne_by_year[2010], muni_by_year[2010] = process_iter_2000_2010(2010)
    ne_by_year[2015], muni_by_year[2015] = process_eic_2015()
    ne_by_year[2020], muni_by_year[2020] = process_iter_2020()
    ne_by_year[2025], muni_by_year[2025] = process_eic_2025()

    # Build nacional_entidades.json (all 8 years)
    ne_records = {}
    for cg in ["00"] + [c for c, _, _ in STATE_META]:
        series = {}
        for y in years_order:
            if cg in ne_by_year[y]:
                series[str(y)] = ne_by_year[y][cg]["metrics"]
        ne_records[cg] = {
            "cvegeo": cg,
            "nombre": "Estados Unidos Mexicanos" if cg == "00" else STATE_NAMES[cg],
            "series": series,
        }

    with open(os.path.join(OUT_DIR, "nacional_entidades.json"), "w", encoding="utf-8") as f:
        json.dump({"years": years_order, "records": ne_records}, f, ensure_ascii=False, separators=(",", ":"))

    # Write compact per-year municipal files municipios_{year}.json
    muni_counts = {}
    for y in years_order:
        m_out = {}
        for cg, obj in sorted(muni_by_year[y].items()):
            m_out[cg] = {
                "n": obj["nombre"],
                "e": obj["cveEnt"],
                "m": obj["metrics"],
            }
        muni_counts[str(y)] = len(m_out)
        out_p = os.path.join(OUT_DIR, f"municipios_{y}.json")
        with open(out_p, "w", encoding="utf-8") as f:
            json.dump({"year": y, "count": len(m_out), "records": m_out}, f, ensure_ascii=False, separators=(",", ":"))

    # Build territorial compatibility registry
    terr_registry = build_territorial_registry(years_order, muni_by_year)

    # Build manifest.json with editions, reference dates, comparability matrix & territorial registry
    editions = [
        {
            "year": 1990,
            "label": "XI Censo General de Población y Vivienda 1990",
            "shortLabel": "Censo 1990",
            "type": "censo",
            "referenceDate": "1990-03-12",
            "sourceDataset": "ITER 1990 (SCITEL / INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/ccpv/1990/",
            "municipalityCount": muni_counts["1990"],
            "notes": "Enumeración censal exhaustiva. No incluye desglose de grandes grupos 0–14/15–64/65+, escolaridad promedio ni piso de tierra separado en ITER.",
        },
        {
            "year": 1995,
            "label": "I Conteo de Población y Vivienda 1995",
            "shortLabel": "Conteo 1995",
            "type": "conteo",
            "referenceDate": "1995-11-05",
            "sourceDataset": "ITER 1995 (SCITEL / INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/ccpv/1995/",
            "municipalityCount": muni_counts["1995"],
            "notes": "Conteo censal de enumeración básica (ITER oficial: 2,413 municipios enumerados; en Chiapas 15 municipios no pudieron enumerarse en noviembre de 1995). No incluye grandes grupos 0–14/15–64/65+, escolaridad promedio ni piso de tierra.",
        },
        {
            "year": 2000,
            "label": "XII Censo General de Población y Vivienda 2000",
            "shortLabel": "Censo 2000",
            "type": "censo",
            "referenceDate": "2000-02-14",
            "sourceDataset": "ITER 2000 (Datos Abiertos INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/ccpv/2000/",
            "municipalityCount": muni_counts["2000"],
            "notes": "Enumeración censal. En ITER 2000 la escolaridad promedio se publicó truncada a enteros y no se desagregó 0–14/65+ ni piso de tierra separado.",
        },
        {
            "year": 2005,
            "label": "II Conteo de Población y Vivienda 2005",
            "shortLabel": "Conteo 2005",
            "type": "conteo",
            "referenceDate": "2005-10-17",
            "sourceDataset": "ITER 2005 (Datos Abiertos INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/ccpv/2005/",
            "municipalityCount": muni_counts["2005"],
            "notes": "Conteo censal completo con estructura 0–14/15–64/65+, escolaridad promedio y características de vivienda comparables con 2010–2025.",
        },
        {
            "year": 2010,
            "label": "Censo de Población y Vivienda 2010",
            "shortLabel": "Censo 2010",
            "type": "censo",
            "referenceDate": "2010-06-12",
            "sourceDataset": "ITER 2010 (Datos Abiertos INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/ccpv/2010/",
            "municipalityCount": muni_counts["2010"],
            "notes": "Censo de Población y Vivienda 2010 — base metodológica de referencia para comparabilidad censal contemporánea.",
        },
        {
            "year": 2015,
            "label": "Encuesta Intercensal 2015",
            "shortLabel": "Enc. Intercensal 2015",
            "type": "encuesta",
            "referenceDate": "2015-03-15",
            "sourceDataset": "Tabulados Oficiales EIC 2015 (INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/intercensal/2015/",
            "municipalityCount": muni_counts["2015"],
            "notes": "Estimación por encuesta probabilística (IC 90%). Universo: población en viviendas particulares habitadas (excluye viviendas colectivas y sin vivienda).",
        },
        {
            "year": 2020,
            "label": "Censo de Población y Vivienda 2020",
            "shortLabel": "Censo 2020",
            "type": "censo",
            "referenceDate": "2020-03-15",
            "sourceDataset": "ITER 2020 (Datos Abiertos INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/ccpv/2020/",
            "municipalityCount": muni_counts["2020"],
            "notes": "Censo de Población y Vivienda 2020 — enumeración exhaustiva oficial y fuente predeterminada de GeoSOCIAL México.",
        },
        {
            "year": 2025,
            "label": "Encuesta Intercensal 2025",
            "shortLabel": "Enc. Intercensal 2025",
            "type": "encuesta",
            "referenceDate": "2025-10-15",
            "sourceDataset": "Datos Abiertos Oficiales EIC 2025 (INEGI)",
            "officialUrl": "https://www.inegi.org.mx/programas/eic/2025/",
            "municipalityCount": muni_counts["2025"],
            "notes": "Estimación por encuesta probabilística (IC 90%; 750 municipios censados y 7 con muestra insuficiente). Universo: viviendas particulares habitadas.",
        },
    ]

    indicators = [
        {
            "code": "POBTOT",
            "label": "Población total",
            "shortLabel": "Población total",
            "category": "poblacion",
            "unit": "personas",
            "isRate": False,
            "supportsTmac": True,
            "supportsDensity": True,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "surveyNote": "Las Encuestas Intercensales 2015 y 2025 estiman población residente en viviendas particulares habitadas (excluyen viviendas colectivas y población sin vivienda); interpretar cambios frente a censos considerando el diseño muestral (IC 90%).",
        },
        {
            "code": "POBMAS",
            "label": "Población masculina",
            "shortLabel": "Hombres",
            "category": "edad_sexo",
            "unit": "personas",
            "isRate": False,
            "supportsTmac": True,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "surveyNote": "En 2015 y 2025 corresponde a estimación por encuesta en viviendas particulares habitadas.",
        },
        {
            "code": "POBFEM",
            "label": "Población femenina",
            "shortLabel": "Mujeres",
            "category": "edad_sexo",
            "unit": "personas",
            "isRate": False,
            "supportsTmac": True,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "surveyNote": "En 2015 y 2025 corresponde a estimación por encuesta en viviendas particulares habitadas.",
        },
        {
            "code": "REL_H_M",
            "label": "Relación hombres-mujeres",
            "shortLabel": "Relación H/M",
            "category": "edad_sexo",
            "unit": "hombres/100 mujeres",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "surveyNote": "Relación calculada sobre estimaciones muestrales en 2015 y 2025.",
        },
        {
            "code": "PCT_POB0_14",
            "label": "Porcentaje de población de 0 a 14 años",
            "shortLabel": "% Población 0–14 años",
            "category": "edad_sexo",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "Los archivos ITER oficiales de 1990, 1995 y 2000 no desagregan de forma homogénea el grupo 0–14 años (omiten edad 5 o 65+); se restringe la comparación al periodo 2005–2025.",
                }
            ],
            "surveyNote": "Porcentaje sobre población con edad especificada. En 2015 y 2025 proviene de estimación por encuesta.",
        },
        {
            "code": "PCT_POB15_64",
            "label": "Porcentaje de población de 15 a 64 años",
            "shortLabel": "% Población 15–64 años",
            "category": "edad_sexo",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "Los archivos ITER de 1990–2000 no publican el corte de 65 años y más; serie comparable disponible desde el Conteo 2005.",
                }
            ],
            "surveyNote": "En 2015 y 2025 proviene de estimación por encuesta probabilística.",
        },
        {
            "code": "PCT_POB65_MAS",
            "label": "Porcentaje de población de 65 años y más",
            "shortLabel": "% Población 65+ años",
            "category": "edad_sexo",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "El grupo de 65 años y más no figura en las bases ITER 1990, 1995 y 2000; serie comparable oficial desde 2005.",
                }
            ],
            "surveyNote": "En 2015 y 2025 proviene de estimación por encuesta probabilística.",
        },
        {
            "code": "RAZON_DEP",
            "label": "Razón de dependencia demográfica",
            "shortLabel": "Razón de dependencia",
            "category": "edad_sexo",
            "unit": "dep./100 hab. 15–64",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "Requiere grandes grupos 0–14, 15–64 y 65+, disponibles en ITER/EIC oficiales a partir de 2005.",
                }
            ],
            "surveyNote": "Calculada sobre población en viviendas particulares habitadas en 2015 y 2025.",
        },
        {
            "code": "IND_ENVEJ",
            "label": "Índice de envejecimiento demográfico",
            "shortLabel": "Índice envejecimiento",
            "category": "edad_sexo",
            "unit": "65+ / 100 niños 0–14",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "Requiere grupos 0–14 y 65+, disponibles oficialmente desde el Conteo 2005.",
                }
            ],
            "surveyNote": "Calculado sobre estimación por encuesta en 2015 y 2025.",
        },
        {
            "code": "PCT_ANALF",
            "label": "Tasa de analfabetismo (15 años y más)",
            "shortLabel": "% Analfabetismo 15+",
            "category": "educacion",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "cautionYears": {
                "1990": "En ITER 1990 el denominador excluye población de 15+ con condición de alfabetismo no especificada (ALFABET + ANALFBET)."
            },
            "surveyNote": "En 2015 y 2025 proviene de estimación por encuesta probabilística (IC 90%).",
        },
        {
            "code": "GRAPROES",
            "label": "Grado promedio de escolaridad (15 años y más)",
            "shortLabel": "Escolaridad promedio",
            "category": "educacion",
            "unit": "años",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "No publicado en ITER 1990/1995 y truncado a enteros en ITER 2000 (gradoesco); comparación bloqueada antes de 2005 para evitar sesgos de redondeo.",
                }
            ],
            "surveyNote": "En 2015 (actualizado 24/10/2016) y 2025 corresponde a estimación por encuesta.",
        },
        {
            "code": "TVIVPARHAB",
            "label": "Viviendas particulares habitadas",
            "shortLabel": "Viviendas habitadas",
            "category": "vivienda_servicios",
            "unit": "viviendas",
            "isRate": False,
            "supportsTmac": True,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "cautionYears": {
                "1990": "En 1990–2005 los criterios de inclusión de refugios, locales no construidos para habitación y viviendas sin información de ocupantes difieren ligeramente de 2010–2020."
            },
            "surveyNote": "En 2015 y 2025 corresponde al total estimado de viviendas particulares habitadas por encuesta.",
        },
        {
            "code": "PROM_OCUP",
            "label": "Promedio de ocupantes por vivienda",
            "shortLabel": "Ocupantes / vivienda",
            "category": "vivienda_servicios",
            "unit": "ocupantes/viv.",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "surveyNote": "En 2015 y 2025 se deriva de estimaciones muestrales de población y viviendas particulares habitadas.",
        },
        {
            "code": "PCT_PISOTI",
            "label": "Viviendas con piso de tierra",
            "shortLabel": "% Piso de tierra",
            "category": "vivienda_servicios",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "blockedYears": [1990, 1995, 2000],
                    "reason": "ITER 1990 y 2000 solo publicaron viviendas con piso diferente de tierra sin desglosar no especificado, e ITER 1995 no captó material de pisos; serie comparable oficial desde 2005.",
                }
            ],
            "surveyNote": "En 2015 y 2025 corresponde a porcentaje estimado sobre viviendas con características captadas.",
        },
        {
            "code": "PCT_AGUA",
            "label": "Viviendas con disponibilidad de agua entubada",
            "shortLabel": "% Agua entubada",
            "category": "vivienda_servicios",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [
                {
                    "splitBetween": [[1990, 1995, 2000], [2005, 2010, 2015, 2020, 2025]],
                    "reason": "Cambio conceptual sustancial del INEGI: en 1990–2000 el indicador incluía agua de llave pública o hidrante; a partir de 2005 mide exclusivamente agua entubada dentro de la vivienda o en el terreno (ámbito de la vivienda). No se permiten comparaciones automáticas cruzando el umbral 2000/2005.",
                }
            ],
            "surveyNote": "En 2015 (tabulado complementario 24) y 2025 corresponde a agua entubada en el ámbito de la vivienda estimada por encuesta.",
        },
        {
            "code": "PCT_DREN",
            "label": "Viviendas con disponibilidad de drenaje",
            "shortLabel": "% Drenaje",
            "category": "vivienda_servicios",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "cautionYears": {
                "1990": "En 1990–2000 el denominador corresponde al total de viviendas particulares habitadas (incluyendo no especificado), mientras que desde 2005 se refiere a viviendas con características captadas."
            },
            "surveyNote": "En 2015 (tabulado complementario 26) y 2025 corresponde a estimación por encuesta.",
        },
        {
            "code": "PCT_ELEC",
            "label": "Viviendas con energía eléctrica",
            "shortLabel": "% Energía eléctrica",
            "category": "vivienda_servicios",
            "unit": "%",
            "isRate": True,
            "supportsTmac": False,
            "supportsDensity": False,
            "availableYears": [1990, 1995, 2000, 2005, 2010, 2015, 2020, 2025],
            "methodologicalBreaks": [],
            "cautionYears": {
                "1990": "En 1990–2000 el denominador incluye viviendas sin información de características."
            },
            "surveyNote": "En 2015 y 2025 corresponde a estimación por encuesta probabilística.",
        },
    ]

    manifest = {
        "sourceId": "inegi_historico_1990_2025",
        "title": "INEGI. Serie Histórica Censal e Intercensal 1990–2025",
        "years": years_order,
        "defaultYearFrom": 2010,
        "defaultYearTo": 2020,
        "editions": editions,
        "indicators": indicators,
        "territorialEvents": terr_registry,
        "territorialEventCount": len(terr_registry),
        "updatedAt": "2026-12-22",
    }

    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print(f"[ETL] COMPLETADO. Eventos territoriales registrados: {len(terr_registry)} municipios.")


if __name__ == "__main__":
    main()
