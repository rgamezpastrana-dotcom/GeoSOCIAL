#!/usr/bin/env python3
"""
ETL script to prepare official UNDP Mexico (PNUD) Human Development & Inequality
static datasets for GeoSOCIAL México from:
  1. Official PNUD México workbook: RESULTADOS IDH 2010-2020.xlsx
     (Informe de Desarrollo Humano Municipal 2010-2020: una década de transformaciones
     locales en México) + Regionalizacion_OAX.xlsx (official 30 Oaxaca districts mapping)
  2. Official live PNUD México PAD API (https://pad.undp.org.mx) for:
     - IDG municipal 2020 (grupo 4313) & subindices by sex (Empoderamiento, Mercado Laboral, Salud Reproductiva)
     - ICFM municipal 2018 (grupo 4320) & estatal 2018 (grupo 1299)
     - Official national IDH (grupo 1743) & IDG (grupo 1744) reference values (2010, 2015, 2020)
     - Cross-verification (0.000 diff check) against PAD municipal IDH (grupo 4309)

Output directory: public/data/idh/
  - manifest.json
  - 2010/entidades.json, 2010/municipios.json
  - 2015/entidades.json, 2015/municipios.json
  - 2020/entidades.json, 2020/municipios.json

Notes on methodological rigor:
  - Never sums municipal indices for state/regional aggregates; computes population-weighted
    means (Σ index_i * pop_i / Σ pop_i) across unique official PNUD units (1,886 non-Oaxaca
    municipalities + 30 Oaxaca districts so Oaxaca district population is NEVER double-counted).
  - Maps each of Oaxaca's 570 municipalities to its official PNUD district value for IDH/SS/SE/SI
    with explicit `oaxDist` metadata (`{code, name}`) so maps are complete and transparent.
  - Preserves official UNDP 4-tier HDI classification:
      1 = Bajo (< 0.550)
      2 = Medio (0.550 - 0.699)
      3 = Alto (0.700 - 0.799)
      4 = Muy alto (>= 0.800)
"""

import json
import os
import urllib.parse
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "data", "idh")
TMP_DIR = "/tmp/pnud_oficial"
ITER_MUN_2020 = os.path.join(ROOT, "public", "data", "iter2020", "municipios.json")

ENTITY_NAMES = {
    "01": "Aguascalientes",
    "02": "Baja California",
    "03": "Baja California Sur",
    "04": "Campeche",
    "05": "Coahuila de Zaragoza",
    "06": "Colima",
    "07": "Chiapas",
    "08": "Chihuahua",
    "09": "Ciudad de México",
    "10": "Durango",
    "11": "Guanajuato",
    "12": "Guerrero",
    "13": "Hidalgo",
    "14": "Jalisco",
    "15": "México",
    "16": "Michoacán de Ocampo",
    "17": "Morelos",
    "18": "Nayarit",
    "19": "Nuevo León",
    "20": "Oaxaca",
    "21": "Puebla",
    "22": "Querétaro",
    "23": "Quintana Roo",
    "24": "San Luis Potosí",
    "25": "Sinaloa",
    "26": "Sonora",
    "27": "Tabasco",
    "28": "Tamaulipas",
    "29": "Tlaxcala",
    "30": "Veracruz de Ignacio de la Llave",
    "31": "Yucatán",
    "32": "Zacatecas",
}

CODES_2010_2015 = [
    "IDH",
    "IDH_CAT",
    "IDH_SALUD",
    "IDH_EDUC",
    "IDH_INGRESO",
    "IDH_ICTPC",
    "IDH_APE",
    "IDH_AEE",
    "IDH_POB",
]

CODES_2020 = [
    "IDH",
    "IDH_CAT",
    "IDH_SALUD",
    "IDH_EDUC",
    "IDH_INGRESO",
    "IDG",
    "IDG_EMPOD_M",
    "IDG_EMPOD_H",
    "IDG_LAB_M",
    "IDG_LAB_H",
    "IDG_SREP_M",
    "IDH_ICTPC",
    "IDH_APE",
    "IDH_AEE",
    "ICFM",
    "IDH_POB",
]


def classify_idh_official(val):
    """Official UNDP Human Development classification."""
    if val is None:
        return None
    if val >= 0.800:
        return 4  # Muy alto
    if val >= 0.700:
        return 3  # Alto
    if val >= 0.550:
        return 2  # Medio
    return 1  # Bajo


def read_xlsx(path):
    z = zipfile.ZipFile(path)
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    ss = []
    if "xl/sharedStrings.xml" in z.namelist():
        sst = ET.fromstring(z.read("xl/sharedStrings.xml"))
        for si in sst.findall("m:si", ns):
            ss.append("".join(t.text or "" for t in si.findall(".//m:t", ns)))

    def col_idx(ref):
        c = "".join(ch for ch in ref if ch.isalpha())
        n = 0
        for ch in c:
            n = n * 26 + (ord(ch) - 64)
        return n - 1

    root = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    rows = []
    for row in root.findall(".//m:sheetData/m:row", ns):
        vals = {}
        for c in row.findall("m:c", ns):
            idx = col_idx(c.attrib["r"])
            tp = c.attrib.get("t")
            v = c.find("m:v", ns)
            if v is None:
                is_el = c.find("m:is", ns)
                vals[idx] = "".join(t.text or "" for t in is_el.findall(".//m:t", ns)) if is_el is not None else None
            elif tp == "s":
                vals[idx] = ss[int(v.text)]
            else:
                vals[idx] = v.text
        if vals:
            mx = max(vals.keys()) + 1
            rows.append([vals.get(i) for i in range(mx)])
    return rows


def to_float(val, ndigits=3):
    if val is None:
        return None
    s = str(val).strip()
    if not s or s.upper() in ("NA", "N/D", "ND", "NULL", "-"):
        return None
    try:
        num = float(s)
        if ndigits is None:
            return num
        return round(num, ndigits)
    except ValueError:
        return None


def post_pad(endpoint, data):
    req = urllib.request.Request(
        f"https://pad.undp.org.mx/ajax/sitio/{endpoint}.php",
        data=urllib.parse.urlencode(data).encode(),
        headers={
            "User-Agent": "Mozilla/5.0",
            "Referer": "https://pad.undp.org.mx/indice-de-desarrollo-humano",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_pad_mun_map(grupo, grupo_anio, ndigits=3):
    raw = post_pad("datos", {"token": "", "idgrupo": str(grupo), "idgrupo_anio": str(grupo_anio)}).get("datos", {})
    out = {}
    if isinstance(raw, dict):
        for k, v in raw.items():
            fv = to_float(v, ndigits)
            if fv is not None:
                out[str(k).strip().zfill(5)] = fv
    return out


def fetch_pad_est_map(grupo, grupo_anio, ndigits=3):
    raw = post_pad("datos", {"token": "", "idgrupo": str(grupo), "idgrupo_anio": str(grupo_anio)}).get("datos", {})
    out = {}
    if isinstance(raw, dict):
        for k, v in raw.items():
            fv = to_float(v, ndigits)
            if fv is not None:
                out[str(k).strip().zfill(2)] = fv
    return out


def fetch_pad_nac_val(grupo, grupo_anio, ndigits=3):
    raw = post_pad("datos", {"token": "", "idgrupo": str(grupo), "idgrupo_anio": str(grupo_anio)}).get("datos", [])
    if isinstance(raw, list) and raw:
        return to_float(raw[0], ndigits)
    return None


def weighted_mean(pairs):
    """Population-weighted mean: Σ(v_i * w_i) / Σ(w_i). Never sums indices."""
    num = 0.0
    den = 0.0
    for val, w in pairs:
        if val is not None and w is not None and w > 0:
            num += val * w
            den += w
    if den <= 0:
        return None
    return num / den


def main():
    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Load ITER 2020 municipalities for official names & municipal population (for Oaxaca municipal IDG/ICFM weighting)
    iter_muns = {}
    if os.path.exists(ITER_MUN_2020):
        iter_data = json.load(open(ITER_MUN_2020, encoding="utf-8"))
        for rec in iter_data.get("records", []):
            cve = str(rec.get("cvegeo", "")).zfill(5)
            pob = None
            if isinstance(rec.get("values"), dict):
                pob = rec["values"].get("POBTOT")
            iter_muns[cve] = {
                "name": rec.get("name") or rec.get("nomMun") or cve,
                "entityName": rec.get("entityName") or ENTITY_NAMES.get(cve[:2], ""),
                "pob2020": to_float(pob, 0),
            }

    # 2. Load official PNUD RESULTADOS IDH 2010-2020.xlsx
    idh_rows = read_xlsx(os.path.join(TMP_DIR, "RESULTADOS_IDH_2010_2020.xlsx"))[6:]
    # Columns:
    # 0=Clave, 1=ENTIDAD, 2=MUNICIPIO, 3=DISTRITO(OAXACA)
    # 4,5,6=POB 10,15,20 | 7,8,9=ICTPC 10,15,20 | 10,11,12=APE 10,15,20 | 13,14,15=AEE 10,15,20
    # 16,17,18=SS 10,15,20 | 19,20,21=SE 10,15,20 | 22,23,24=SI 10,15,20 | 25,26,27=IDH 10,15,20
    pnud_units = {}  # cve (5-digit mun or 20601..20630 district) -> per-year dict
    for r in idh_rows:
        if not r or not r[0]:
            continue
        cve = str(r[0]).strip().zfill(5)
        if len(cve) != 5 or not cve.isdigit():
            continue
        # Pad row length safely
        row = r + [None] * (28 - len(r))
        pnud_units[cve] = {
            "cve": cve,
            "cveEnt": cve[:2],
            "name": (str(row[2]).strip() if row[2] else (str(row[3]).strip() if row[3] else cve)),
            "isOaxDistrict": cve.startswith("20") and int(cve[2:]) >= 600,
            "districtLabel": str(row[3]).strip() if row[3] else None,
            2010: {
                "IDH_POB": to_float(row[4], 0),
                "IDH_ICTPC": to_float(row[7], 2),
                "IDH_APE": to_float(row[10], 2),
                "IDH_AEE": to_float(row[13], 2),
                "IDH_SALUD": to_float(row[16], 3),
                "IDH_EDUC": to_float(row[19], 3),
                "IDH_INGRESO": to_float(row[22], 3),
                "IDH": to_float(row[25], 3),
            },
            2015: {
                "IDH_POB": to_float(row[5], 0),
                "IDH_ICTPC": to_float(row[8], 2),
                "IDH_APE": to_float(row[11], 2),
                "IDH_AEE": to_float(row[14], 2),
                "IDH_SALUD": to_float(row[17], 3),
                "IDH_EDUC": to_float(row[20], 3),
                "IDH_INGRESO": to_float(row[23], 3),
                "IDH": to_float(row[26], 3),
            },
            2020: {
                "IDH_POB": to_float(row[6], 0),
                "IDH_ICTPC": to_float(row[9], 2),
                "IDH_APE": to_float(row[12], 2),
                "IDH_AEE": to_float(row[15], 2),
                "IDH_SALUD": to_float(row[18], 3),
                "IDH_EDUC": to_float(row[21], 3),
                "IDH_INGRESO": to_float(row[24], 3),
                "IDH": to_float(row[27], 3),
            },
        }

    # 3. Load Regionalizacion_OAX.xlsx (official PNUD 570 Oaxaca municipalities -> 30 districts)
    oax_rows = read_xlsx(os.path.join(TMP_DIR, "Regionalizacion_OAX.xlsx"))[1:]
    oax_mun_to_dist = {}  # 20001..20570 -> {distCode, distName, regionName, munName}
    for r in oax_rows:
        if not r or not r[0]:
            continue
        cve = str(r[0]).strip().zfill(5)
        dist_code = str(r[6]).strip().zfill(5)
        oax_mun_to_dist[cve] = {
            "distCode": dist_code,
            "distName": str(r[5]).strip() if r[5] else dist_code,
            "regionName": str(r[7]).strip() if len(r) > 7 and r[7] else "",
            "munName": str(r[4]).strip() if r[4] else iter_muns.get(cve, {}).get("name", cve),
        }

    print(f"Loaded {len(pnud_units)} PNUD base units and {len(oax_mun_to_dist)} Oaxaca mun->district links.")

    # 4. Fetch official PAD API data for 2020 IDG, gender subindices, ICFM 2018, and national references
    print("Fetching official PAD UNDP Mexico datasets (IDG 2020, Gender subindices, ICFM 2018, National refs)...")
    pad_idg_2020 = fetch_pad_mun_map(4313, 20192, 3)
    pad_empod_h_2020 = fetch_pad_mun_map(4314, 20193, 3)
    pad_empod_m_2020 = fetch_pad_mun_map(4315, 20194, 3)
    pad_lab_h_2020 = fetch_pad_mun_map(4316, 20195, 3)
    pad_lab_m_2020 = fetch_pad_mun_map(4317, 20196, 3)
    pad_srep_m_2020 = fetch_pad_mun_map(4319, 20198, 3)
    pad_icfm_mun_2018 = fetch_pad_mun_map(4320, 20200, 3)
    pad_icfm_est_2018 = fetch_pad_est_map(1299, 5504, 3)

    # Cross-check 2020 municipal IDH against live PAD API
    pad_idh_2020 = fetch_pad_mun_map(4309, 20182, 3)
    max_diff = 0.0
    for cve, val in pad_idh_2020.items():
        if cve in pnud_units and pnud_units[cve][2020]["IDH"] is not None:
            diff = abs(pnud_units[cve][2020]["IDH"] - val)
            if diff > max_diff:
                max_diff = diff
    print(f"PAD cross-check IDH 2020 ({len(pad_idh_2020)} muns): max |diff| = {max_diff:.6f}")
    assert max_diff <= 0.001, f"Unexpected discrepancy vs PAD: {max_diff}"

    # Official national references from PAD
    nac_idh = {
        2010: fetch_pad_nac_val(1743, 9091, 3),
        2015: fetch_pad_nac_val(1743, 9096, 3),
        2020: fetch_pad_nac_val(1743, 9101, 3),
    }
    nac_idg = {
        2010: fetch_pad_nac_val(1744, 9104, 3),
        2015: fetch_pad_nac_val(1744, 9109, 3),
        2020: fetch_pad_nac_val(1744, 9114, 3),
    }
    print("Official National IDH (PAD):", nac_idh)
    print("Official National IDG (PAD):", nac_idg)

    # Full universe of 2020 CVEGEOs (union of ITER 2020, PNUD non-Oaxaca muns, Oaxaca 570 muns, PAD IDG/ICFM muns)
    all_mun_cvegeos = sorted(
        set(iter_muns.keys())
        | {c for c, u in pnud_units.items() if not u["isOaxDistrict"]}
        | set(oax_mun_to_dist.keys())
        | set(pad_idg_2020.keys())
    )
    print(f"Total municipal universe: {len(all_mun_cvegeos)}")

    editions_manifest = []

    for year in (2010, 2015, 2020):
        year_dir = os.path.join(OUT_DIR, str(year))
        os.makedirs(year_dir, exist_ok=True)
        codes = CODES_2020 if year == 2020 else CODES_2010_2015

        # --- A. Build Municipal Records ---
        mun_records = []
        oax_mapped_count = 0
        valid_idh_count = 0

        for cve in all_mun_cvegeos:
            cve_ent = cve[:2]
            cve_mun = cve[2:]
            ent_name = ENTITY_NAMES.get(cve_ent, "")
            oax_info = oax_mun_to_dist.get(cve) if cve_ent == "20" else None

            if oax_info:
                src_unit = pnud_units.get(oax_info["distCode"])
                mun_name = iter_muns.get(cve, {}).get("name") or oax_info["munName"]
            else:
                src_unit = pnud_units.get(cve)
                mun_name = iter_muns.get(cve, {}).get("name") or (src_unit["name"] if src_unit else cve)

            ydata = src_unit[year] if src_unit else {}
            idh_val = ydata.get("IDH")
            if idh_val is not None:
                valid_idh_count += 1
                if oax_info:
                    oax_mapped_count += 1

            # For Oaxaca municipalities, use ITER 2020 municipal population as IDH_POB reference
            # (so municipal-level weighting NEVER double-counts the entire Oaxaca district population!)
            if oax_info:
                pob_ref = iter_muns.get(cve, {}).get("pob2020")
            else:
                pob_ref = ydata.get("IDH_POB") or iter_muns.get(cve, {}).get("pob2020")

            val_map = {
                "IDH": idh_val,
                "IDH_CAT": classify_idh_official(idh_val),
                "IDH_SALUD": ydata.get("IDH_SALUD"),
                "IDH_EDUC": ydata.get("IDH_EDUC"),
                "IDH_INGRESO": ydata.get("IDH_INGRESO"),
                "IDH_ICTPC": ydata.get("IDH_ICTPC"),
                "IDH_APE": ydata.get("IDH_APE"),
                "IDH_AEE": ydata.get("IDH_AEE"),
                "IDH_POB": pob_ref,
            }

            if year == 2020:
                val_map.update(
                    {
                        "IDG": pad_idg_2020.get(cve),
                        "IDG_EMPOD_M": pad_empod_m_2020.get(cve),
                        "IDG_EMPOD_H": pad_empod_h_2020.get(cve),
                        "IDG_LAB_M": pad_lab_m_2020.get(cve),
                        "IDG_LAB_H": pad_lab_h_2020.get(cve),
                        "IDG_SREP_M": pad_srep_m_2020.get(cve),
                        "ICFM": pad_icfm_mun_2018.get(cve),
                    }
                )

            rec = {
                "cvegeo": cve,
                "cveEnt": cve_ent,
                "cveMun": cve_mun,
                "name": mun_name,
                "entityName": ent_name,
                "v": [val_map.get(c) for c in codes],
            }
            if oax_info:
                rec["oaxDist"] = {
                    "code": oax_info["distCode"],
                    "name": oax_info["distName"],
                    "region": oax_info["regionName"],
                }
            mun_records.append(rec)

        # --- B. Build State Records (strictly population-weighted from unique PNUD units — NEVER summing indices!) ---
        # Group unique PNUD base units by state (non-Oaxaca municipalities + 30 Oaxaca districts)
        units_by_ent = defaultdict(list)
        for u in pnud_units.values():
            units_by_ent[u["cveEnt"]].append(u)

        # Group 2020 municipal IDG/ICFM records by state with ITER 2020 municipal pop weights
        muns_by_ent = defaultdict(list)
        for rec in mun_records:
            muns_by_ent[rec["cveEnt"]].append(rec)

        ent_records = []
        for ent_code in sorted(ENTITY_NAMES.keys()):
            base_units = units_by_ent.get(ent_code, [])
            total_pob = sum((u[year]["IDH_POB"] or 0) for u in base_units)

            def wmean_base(key, ndigits=3):
                wm = weighted_mean([(u[year].get(key), u[year].get("IDH_POB")) for u in base_units])
                return round(wm, ndigits) if wm is not None else None

            idh_est = wmean_base("IDH", 3)
            val_map = {
                "IDH": idh_est,
                "IDH_CAT": classify_idh_official(idh_est),
                "IDH_SALUD": wmean_base("IDH_SALUD", 3),
                "IDH_EDUC": wmean_base("IDH_EDUC", 3),
                "IDH_INGRESO": wmean_base("IDH_INGRESO", 3),
                "IDH_ICTPC": wmean_base("IDH_ICTPC", 2),
                "IDH_APE": wmean_base("IDH_APE", 2),
                "IDH_AEE": wmean_base("IDH_AEE", 2),
                "IDH_POB": round(total_pob) if total_pob > 0 else None,
            }

            if year == 2020:
                ent_muns = muns_by_ent.get(ent_code, [])
                idx_pob = codes.index("IDH_POB")

                def wmean_mun_2020(code_name, ndigits=3):
                    idx = codes.index(code_name)
                    wm = weighted_mean([(r["v"][idx], r["v"][idx_pob]) for r in ent_muns])
                    return round(wm, ndigits) if wm is not None else None

                val_map.update(
                    {
                        "IDG": wmean_mun_2020("IDG", 3),
                        "IDG_EMPOD_M": wmean_mun_2020("IDG_EMPOD_M", 3),
                        "IDG_EMPOD_H": wmean_mun_2020("IDG_EMPOD_H", 3),
                        "IDG_LAB_M": wmean_mun_2020("IDG_LAB_M", 3),
                        "IDG_LAB_H": wmean_mun_2020("IDG_LAB_H", 3),
                        "IDG_SREP_M": wmean_mun_2020("IDG_SREP_M", 3),
                        "ICFM": pad_icfm_est_2018.get(ent_code) or wmean_mun_2020("ICFM", 3),
                    }
                )

            ent_records.append(
                {
                    "cvegeo": ent_code,
                    "cveEnt": ent_code,
                    "name": ENTITY_NAMES[ent_code],
                    "v": [val_map.get(c) for c in codes],
                }
            )

        # --- C. Build National Reference Record (official PAD national IDH & IDG + weighted components) ---
        all_base = list(pnud_units.values())
        nat_pob = sum((u[year]["IDH_POB"] or 0) for u in all_base)

        def wmean_nat_base(key, ndigits=3):
            wm = weighted_mean([(u[year].get(key), u[year].get("IDH_POB")) for u in all_base])
            return round(wm, ndigits) if wm is not None else None

        nat_idh_val = nac_idh.get(year) or wmean_nat_base("IDH", 3)
        nat_map = {
            "IDH": nat_idh_val,
            "IDH_CAT": classify_idh_official(nat_idh_val),
            "IDH_SALUD": wmean_nat_base("IDH_SALUD", 3),
            "IDH_EDUC": wmean_nat_base("IDH_EDUC", 3),
            "IDH_INGRESO": wmean_nat_base("IDH_INGRESO", 3),
            "IDH_ICTPC": wmean_nat_base("IDH_ICTPC", 2),
            "IDH_APE": wmean_nat_base("IDH_APE", 2),
            "IDH_AEE": wmean_nat_base("IDH_AEE", 2),
            "IDH_POB": round(nat_pob) if nat_pob > 0 else None,
        }
        if year == 2020:
            idx_pob = codes.index("IDH_POB")

            def wmean_nat_mun(code_name, ndigits=3):
                idx = codes.index(code_name)
                wm = weighted_mean([(r["v"][idx], r["v"][idx_pob]) for r in mun_records])
                return round(wm, ndigits) if wm is not None else None

            nat_map.update(
                {
                    "IDG": nac_idg.get(2020) or wmean_nat_mun("IDG", 3),
                    "IDG_EMPOD_M": wmean_nat_mun("IDG_EMPOD_M", 3),
                    "IDG_EMPOD_H": wmean_nat_mun("IDG_EMPOD_H", 3),
                    "IDG_LAB_M": wmean_nat_mun("IDG_LAB_M", 3),
                    "IDG_LAB_H": wmean_nat_mun("IDG_LAB_H", 3),
                    "IDG_SREP_M": wmean_nat_mun("IDG_SREP_M", 3),
                    "ICFM": wmean_nat_mun("ICFM", 3),
                }
            )

        national_record = {
            "cvegeo": "00",
            "cveEnt": "00",
            "name": "Estados Unidos Mexicanos",
            "v": [nat_map.get(c) for c in codes],
        }

        ent_payload = {
            "year": year,
            "institution": "PNUD México",
            "level": "entidad",
            "codes": codes,
            "national": national_record,
            "records": ent_records,
        }
        mun_payload = {
            "year": year,
            "institution": "PNUD México",
            "level": "municipio",
            "codes": codes,
            "national": national_record,
            "records": mun_records,
        }

        with open(os.path.join(year_dir, "entidades.json"), "w", encoding="utf-8") as f:
            json.dump(ent_payload, f, ensure_ascii=False, separators=(",", ":"))
        with open(os.path.join(year_dir, "municipios.json"), "w", encoding="utf-8") as f:
            json.dump(mun_payload, f, ensure_ascii=False, separators=(",", ":"))

        cat_counts = defaultdict(int)
        idx_cat = codes.index("IDH_CAT")
        for r in mun_records:
            cval = r["v"][idx_cat]
            if cval is not None:
                cat_counts[cval] += 1

        editions_manifest.append(
            {
                "year": year,
                "institution": "PNUD México",
                "title": f"Informe de Desarrollo Humano Municipal 2010–2020 (Corte {year})",
                "levels": ["entidad", "municipio"],
                "codes": codes,
                "hasGenderInequality": year == 2020,
                "hasIcfm": year == 2020,
                "counts": {
                    "entidad": len(ent_records),
                    "municipio": len(mun_records),
                    "validIdhMunicipios": valid_idh_count,
                    "oaxacaDistrictMapped": oax_mapped_count,
                },
                "nationalSummary": {
                    "IDH": nat_map["IDH"],
                    "IDH_SALUD": nat_map["IDH_SALUD"],
                    "IDH_EDUC": nat_map["IDH_EDUC"],
                    "IDH_INGRESO": nat_map["IDH_INGRESO"],
                    "IDG": nac_idg.get(year),
                },
            }
        )

        print(
            f"Generated {year}: entidades={len(ent_records)}, municipios={len(mun_records)} "
            f"(valid IDH={valid_idh_count}, oaxDist={oax_mapped_count}) | "
            f"Nat IDH={nat_map['IDH']} (SS={nat_map['IDH_SALUD']}, SE={nat_map['IDH_EDUC']}, SI={nat_map['IDH_INGRESO']}) | "
            f"Cats(B/M/A/MA)={cat_counts[1]}/{cat_counts[2]}/{cat_counts[3]}/{cat_counts[4]}"
        )

    manifest = {
        "sourceId": "pnud_idh_2010_2020",
        "institution": "Programa de las Naciones Unidas para el Desarrollo (PNUD) en México",
        "publication": "Informe de Desarrollo Humano Municipal 2010–2020: una década de transformaciones locales en México",
        "officialUrl": "https://www.undp.org/es/mexico/publicaciones/informe-de-desarrollo-humano-municipal-2010-2020-una-decada-de-transformaciones-locales-en-mexico-0",
        "padUrl": "https://pad.undp.org.mx/indice-de-desarrollo-humano",
        "officialCategories": [
            {"code": 1, "label": "Bajo", "range": "< 0.550", "min": 0.0, "max": 0.5499},
            {"code": 2, "label": "Medio", "range": "0.550 – 0.699", "min": 0.550, "max": 0.6999},
            {"code": 3, "label": "Alto", "range": "0.700 – 0.799", "min": 0.700, "max": 0.7999},
            {"code": 4, "label": "Muy alto", "range": "≥ 0.800", "min": 0.800, "max": 1.0},
        ],
        "nationalIdgSeries": nac_idg,
        "nationalIdhSeries": nac_idh,
        "editions": editions_manifest,
    }

    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("Done! Manifest written to", os.path.join(OUT_DIR, "manifest.json"))


if __name__ == "__main__":
    main()
