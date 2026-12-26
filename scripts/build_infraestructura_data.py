#!/usr/bin/env python3
"""
ETL oficial para el módulo «Infraestructura, servicios y actividad económica» de GeoSOCIAL México.

Fuentes oficiales integradas (100% reales, sin API Key, sin valores simulados):
  1. DGIS Secretaría de Salud — Catálogo CLUES vigente (ESTABLECIMIENTO_SALUD_202611.xlsx)
  2. SEP — Catálogo Nacional de Centros de Trabajo (CCT) 32 entidades (fs.planeacion.sep.gob.mx/cct/)
  3. INEGI — Censos Económicos 2024 (32 entidades + nacional, datos abiertos CSV)
  4. INEGI — Directorio Estadístico Nacional de Unidades Económicas (DENUE, descarga masiva por sector)
  5. INEGI — Censo de Población y Vivienda 2020 (ITER nacional ~189k localidades con coordenadas DMS y POBTOT)
     para el cálculo exacto de distancias en línea recta (Haversine WGS84) y cobertura poblacional aproximada
     por áreas de influencia (buffers).

Salida optimizada en public/data/infraestructura/:
  - manifest.json
  - nacional_entidades.json
  - municipios.json
  - tile_index.json
  - tiles/t_{latFloor}_{lonFloor}.json (teselas espaciales de 2° x 2° para carga dinámica por viewport)
"""

import csv
import glob
import io
import json
import math
import os
import re
import ssl
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed

csv.field_size_limit(min(sys.maxsize, 100 * 1024 * 1024))

RAW_DIR = "/tmp/infra_raw"
OUT_DIR = "public/data/infraestructura"
TILES_DIR = os.path.join(OUT_DIR, "tiles")

os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(TILES_DIR, exist_ok=True)

SSL_CTX = ssl.create_default_context()
SSL_CTX.check_hostname = False
SSL_CTX.verify_mode = ssl.CERT_NONE

TILE_DEG = 2  # 2° x 2° spatial tiles (~60 non-empty tiles covering Mexico)

CLUES_URL = "http://gobi.salud.gob.mx/gobi/catalogos/catalogosmaestros/ESTABLECIMIENTO_SALUD_202611.xlsx?V=2026.12.18"
ITER_URL = "https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/iter/iter_00_cpv2020_csv.zip"

CE_STATES = [
    ("01", "ags"), ("02", "bc"), ("03", "bcs"), ("04", "camp"),
    ("05", "coah"), ("06", "col"), ("07", "chis"), ("08", "chih"),
    ("09", "cdmx"), ("10", "dgo"), ("11", "gto"), ("12", "gro"),
    ("13", "hgo"), ("14", "jal"), ("15", "mex"), ("16", "mich"),
    ("17", "mor"), ("18", "nay"), ("19", "nl"), ("20", "oax"),
    ("21", "pue"), ("22", "qro"), ("23", "qroo"), ("24", "slp"),
    ("25", "sin"), ("26", "son"), ("27", "tab"), ("28", "tamps"),
    ("29", "tlax"), ("30", "ver"), ("31", "yuc"), ("32", "zac"),
]

ENT_NAMES = {
    "00": "Estados Unidos Mexicanos",
    "01": "Aguascalientes", "02": "Baja California", "03": "Baja California Sur",
    "04": "Campeche", "05": "Coahuila de Zaragoza", "06": "Colima",
    "07": "Chiapas", "08": "Chihuahua", "09": "Ciudad de México",
    "10": "Durango", "11": "Guanajuato", "12": "Guerrero",
    "13": "Hidalgo", "14": "Jalisco", "15": "México",
    "16": "Michoacán de Ocampo", "17": "Morelos", "18": "Nayarit",
    "19": "Nuevo León", "20": "Oaxaca", "21": "Puebla",
    "22": "Querétaro", "23": "Quintana Roo", "24": "San Luis Potosí",
    "25": "Sinaloa", "26": "Sonora", "27": "Tabasco",
    "28": "Tamaulipas", "29": "Tlaxcala", "30": "Veracruz de Ignacio de la Llave",
    "31": "Yucatán", "32": "Zacatecas",
}

# DENUE official bulk CSV ZIPs grouped into Comercio, Industria, Servicios
DENUE_FILES = [
    # Industria (Minería 21, Energía 22, Construcción 23, Manufacturas 31-33)
    ("industria", "denue_00_21_csv.zip"),
    ("industria", "denue_00_22_csv.zip"),
    ("industria", "denue_00_23_csv.zip"),
    ("industria", "denue_00_31-33_csv.zip"),
    # Comercio (Mayor 43, Menor 46)
    ("comercio", "denue_00_43_csv.zip"),
    ("comercio", "denue_00_46111_csv.zip"),
    ("comercio", "denue_00_46112-46311_csv.zip"),
    ("comercio", "denue_00_46321-46531_csv.zip"),
    ("comercio", "denue_00_46591-46911_csv.zip"),
    # Servicios (48-49, 51, 52, 53, 54, 56, 71, 72, 81)
    ("servicios", "denue_00_48-49_csv.zip"),
    ("servicios", "denue_00_51_csv.zip"),
    ("servicios", "denue_00_52_csv.zip"),
    ("servicios", "denue_00_53_csv.zip"),
    ("servicios", "denue_00_54_csv.zip"),
    ("servicios", "denue_00_56_csv.zip"),
    ("servicios", "denue_00_71_csv.zip"),
    ("servicios", "denue_00_72_1_csv.zip"),
    ("servicios", "denue_00_72_2_csv.zip"),
    ("servicios", "denue_00_81_1_csv.zip"),
    ("servicios", "denue_00_81_2_csv.zip"),
]

# Category indices inside spatial tiles (compact integer encoding):
# 0: hospitales (CLUES)
# 1: clinicas (CLUES)
# 2: escuelas (SEP CCT)
# 3: comercio (DENUE)
# 4: industria (DENUE)
# 5: servicios (DENUE)
CAT_KEYS = ["hospitales", "clinicas", "escuelas", "comercio", "industria", "servicios"]
CAT_IDX = {k: i for i, k in enumerate(CAT_KEYS)}


def log(msg):
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


def download_file(url, dest, retries=4):
    if os.path.exists(dest) and os.path.getsize(dest) > 500:
        return dest
    tmp = dest + ".part"
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=180, context=SSL_CTX) as r, open(tmp, "wb") as out:
                while True:
                    chunk = r.read(1 << 17)
                    if not chunk:
                        break
                    out.write(chunk)
            os.replace(tmp, dest)
            return dest
        except Exception as e:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass
            if attempt == retries - 1:
                raise RuntimeError(f"Failed downloading {url}: {e}")
            time.sleep(2 ** (attempt + 1))


def valid_mx_coords(lat, lon):
    return 14.3 <= lat <= 32.8 and -118.6 <= lon <= -86.5


def tile_key(lat, lon):
    lat_f = int(math.floor(lat / TILE_DEG) * TILE_DEG)
    lon_f = int(math.floor(lon / TILE_DEG) * TILE_DEG)
    return f"t_{lat_f}_{lon_f}", lat_f, lon_f


def parse_dms(val, is_lon=False):
    if not val:
        return None
    s = val.strip()
    m = re.match(r"(\d+)\D+(\d+)\D+([\d.]+)\D*([NSEW])?", s, re.I)
    if not m:
        try:
            x = float(s)
            return x
        except Exception:
            return None
    deg, mins, secs, hemi = float(m.group(1)), float(m.group(2)), float(m.group(3)), (m.group(4) or "").upper()
    dec = deg + mins / 60.0 + secs / 3600.0
    if hemi in ("S", "W") or (is_lon and dec > 0):
        dec = -abs(dec)
    return dec


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0088
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp * 0.5) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl * 0.5) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


class SpatialNearestGrid:
    """Fast pure-Python 0.1-degree spatial hash for exact WGS84 Haversine nearest-point queries."""

    def __init__(self, cell_deg=0.12):
        self.cell = cell_deg
        self.grid = defaultdict(list)
        self.count = 0

    def add(self, lat, lon):
        ix = int(math.floor(lat / self.cell))
        iy = int(math.floor(lon / self.cell))
        self.grid[(ix, iy)].append((lat, lon))
        self.count += 1

    def nearest_km(self, lat, lon, max_rings=25):
        if self.count == 0:
            return None
        ix0 = int(math.floor(lat / self.cell))
        iy0 = int(math.floor(lon / self.cell))
        best = float("inf")
        found_ring = None
        for ring in range(0, max_rings + 1):
            if found_ring is not None and ring > found_ring + 1:
                break
            if ring == 0:
                cells = [(ix0, iy0)]
            else:
                cells = []
                for dx in range(-ring, ring + 1):
                    cells.append((ix0 + dx, iy0 - ring))
                    cells.append((ix0 + dx, iy0 + ring))
                for dy in range(-ring + 1, ring):
                    cells.append((ix0 - ring, iy0 + dy))
                    cells.append((ix0 + ring, iy0 + dy))
            for c in cells:
                pts = self.grid.get(c)
                if not pts:
                    continue
                for plat, plon in pts:
                    d = haversine_km(lat, lon, plat, plon)
                    if d < best:
                        best = d
                        if found_ring is None:
                            found_ring = ring
        return None if best == float("inf") else best


def clean_str(s, max_len=64):
    if not s:
        return ""
    s = re.sub(r"\s+", " ", s.strip())
    return s[:max_len]


def to_float(s):
    """Parse numeric string without coercing confidential/missing tokens to 0."""
    if s is None:
        return None
    txt = str(s).strip()
    if txt == "" or txt.upper() in ("*", "**", "N/D", "ND", "N/A", "NA", "-", "--", "NULL"):
        return None
    try:
        return float(txt)
    except Exception:
        return None


def to_int(s):
    val = to_float(s)
    return int(round(val)) if val is not None else None


def parse_ce_metric(raw, is_int=False, row_has_ue=False):
    """Parse an INEGI CE 2024 value preserving real zero vs confidential vs missing vs not_applicable.

    Under Ley del SNIEG Art. 38, INEGI suppresses confidential cells in CE 2024 CSV files using
    '*' or empty string '' on rows where UE > 0. Returns (value_or_none, status).
    """
    if raw is None:
        return None, "missing"
    txt = str(raw).strip()
    if txt in ("*", "**"):
        return None, "confidential"
    if txt == "":
        return (None, "confidential") if row_has_ue else (None, "missing")
    upper = txt.upper()
    if upper in ("N/A", "NA"):
        return None, "not_applicable"
    if upper in ("N/D", "ND", "-", "--", "NULL"):
        return None, "missing"
    try:
        fval = float(txt)
    except Exception:
        return None, "missing"
    if fval == 0.0:
        return (0 if is_int else 0.0), "zero"
    return (int(round(fval)) if is_int else fval), "value"



# ==============================================================================
# 1. PARSE CLUES (DGIS SECRETARÍA DE SALUD)
# ==============================================================================
def process_clues():
    log("1/5 Procesando CLUES DGIS Secretaría de Salud...")
    clues_path = download_file(CLUES_URL, os.path.join(RAW_DIR, "clues.xlsx"))

    mun_health = defaultdict(lambda: {
        "hosp": 0, "clin": 0, "apoyo": 0, "asist": 0,
        "inst": defaultdict(int),  # SSA/IMSS-B, IMSS, ISSSTE, PRIV, OTRAS
        "nivel": [0, 0, 0],  # 1er, 2do, 3er nivel
    })
    tile_pts = defaultdict(list)
    hosp_grid = SpatialNearestGrid(0.18)
    health_grid = SpatialNearestGrid(0.12)

    with zipfile.ZipFile(clues_path) as z:
        shared = []
        with z.open("xl/sharedStrings.xml") as f:
            for ev, el in ET.iterparse(f, events=("end",)):
                if el.tag.endswith("}si"):
                    shared.append("".join(t.text or "" for t in el.iter() if t.tag.endswith("}t")))
                    el.clear()

        def col_to_idx(ref):
            idx = 0
            for ch in ref:
                if ch.isalpha():
                    idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
            return idx - 1

        with z.open("xl/worksheets/sheet1.xml") as f:
            header = None
            tot_op = 0
            tot_geo = 0
            for ev, el in ET.iterparse(f, events=("end",)):
                if not el.tag.endswith("}row"):
                    continue
                row = []
                for c in el:
                    if not c.tag.endswith("}c"):
                        continue
                    ref = c.attrib.get("r", "")
                    idx = col_to_idx(ref) if ref else len(row)
                    while len(row) <= idx:
                        row.append("")
                    t = c.attrib.get("t", "")
                    v = c.find("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v")
                    val = shared[int(v.text)] if (t == "s" and v is not None and v.text) else (v.text if v is not None else "")
                    row[idx] = val
                el.clear()

                if header is None:
                    header = row
                    i_clues = header.index("CLUES")
                    i_inst_cve = header.index("CLAVE DE LA INSTITUCION")
                    i_ent = header.index("CLAVE DE LA ENTIDAD")
                    i_mun = header.index("CLAVE DEL MUNICIPIO")
                    i_tipo = header.index("NOMBRE TIPO ESTABLECIMIENTO")
                    i_tipol = header.index("NOMBRE DE TIPOLOGIA")
                    i_nom = header.index("NOMBRE DE LA UNIDAD")
                    i_est = header.index("ESTATUS DE OPERACION")
                    i_niv = header.index("NIVEL ATENCION")
                    i_lat = header.index("LATITUD")
                    i_lon = header.index("LONGITUD")
                    continue

                def g(i):
                    return row[i].strip() if i < len(row) and row[i] else ""

                if g(i_est) != "EN OPERACION":
                    continue
                ent = g(i_ent).zfill(2)
                mun = g(i_mun).zfill(3)
                if not ent.isdigit() or not mun.isdigit() or int(ent) < 1 or int(ent) > 32 or int(mun) < 1 or int(mun) > 998:
                    continue
                cvegeo = ent + mun
                tot_op += 1

                tipo = g(i_tipo).upper()
                is_hosp = "HOSPITAL" in tipo
                inst_raw = g(i_inst_cve).upper()
                if inst_raw in ("SSA", "IMB", "IMO", "IMSS-BIENESTAR"):
                    inst_grp = "SSA_IMSSB"
                elif inst_raw in ("IMSS", "IMS"):
                    inst_grp = "IMSS"
                elif inst_raw in ("ISSSTE", "IST"):
                    inst_grp = "ISSSTE"
                elif inst_raw in ("SMP", "PRIV"):
                    inst_grp = "PRIV"
                else:
                    inst_grp = "OTRAS"

                st = mun_health[cvegeo]
                if is_hosp:
                    st["hosp"] += 1
                elif "CONSULTA EXTERNA" in tipo:
                    st["clin"] += 1
                elif "APOYO" in tipo:
                    st["apoyo"] += 1
                else:
                    st["asist"] += 1
                st["inst"][inst_grp] += 1

                niv = g(i_niv).upper()
                if "TERCER" in niv:
                    st["nivel"][2] += 1
                elif "SEGUNDO" in niv:
                    st["nivel"][1] += 1
                elif "PRIMER" in niv:
                    st["nivel"][0] += 1

                try:
                    lat = float(g(i_lat))
                    lon = float(g(i_lon))
                except Exception:
                    continue
                if not valid_mx_coords(lat, lon):
                    continue
                tot_geo += 1

                cat_i = CAT_IDX["hospitales"] if is_hosp else CAT_IDX["clinicas"]
                if is_hosp:
                    hosp_grid.add(lat, lon)
                health_grid.add(lat, lon)

                tk, _, _ = tile_key(lat, lon)
                # Compact point tuple: [lat, lon, catIdx, id, name, cveMun, subLabel, orgOrSize]
                tile_pts[tk].append([
                    round(lat, 5),
                    round(lon, 5),
                    cat_i,
                    g(i_clues),
                    clean_str(g(i_nom), 58),
                    cvegeo,
                    clean_str(g(i_tipol) or g(i_tipo), 40),
                    inst_raw or "SALUD",
                ])

    log(f"  CLUES listo: {tot_op:,} en operación ({tot_geo:,} georreferenciadas; {hosp_grid.count:,} hospitales, {health_grid.count - hosp_grid.count:,} clínicas/centros).")
    return mun_health, tile_pts, hosp_grid, health_grid, tot_op, tot_geo


# ==============================================================================
# 2. PARSE SEP CATÁLOGO DE CENTROS DE TRABAJO (32 ENTIDADES)
# ==============================================================================
def process_sep():
    log("2/5 Descargando y procesando SEP Catálogo de Centros de Trabajo (32 entidades)...")
    sep_paths = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {
            ex.submit(
                download_file,
                f"http://fs.planeacion.sep.gob.mx/cct/cct{i:02d}.csv",
                os.path.join(RAW_DIR, f"cct{i:02d}.csv"),
            ): i
            for i in range(1, 33)
        }
        for fut in as_completed(futs):
            sep_paths.append((futs[fut], fut.result()))
    sep_paths.sort()

    mun_sep = defaultdict(lambda: {
        "total": 0, "pub": 0, "priv": 0, "sostNoEsp": 0,
        "basica": 0, "mediaSup": 0, "superior": 0, "otros": 0,
        "inmuebles": 0,
    })
    tile_pts = defaultdict(list)
    school_grid = SpatialNearestGrid(0.10)
    tot_esc = 0
    tot_campuses = 0

    for ent_num, path in sep_paths:
        # Deduplicate physical school campuses within each state to avoid stacked shift pins
        seen_campus = {}  # key -> [lat, lon, cct, name, cvegeo, nivel, ctrl, turnos]
        with open(path, "r", encoding="latin-1", errors="replace") as f:
            header_line = f.readline()
            headers = next(csv.reader([header_line]))
            # Clean BOM/whitespace in header names
            headers = [h.strip().lstrip("\ufeff") for h in headers]
            n_cols = len(headers)
            for raw_line in f:
                if not raw_line or not raw_line.strip():
                    continue
                try:
                    cols = next(csv.reader([raw_line.replace("\x00", "")]))
                except csv.Error:
                    cols = raw_line.replace('"', "").rstrip("\r\n").split(",")
                if len(cols) < 10:
                    continue
                r = {headers[i]: cols[i] for i in range(min(n_cols, len(cols)))}
                if (r.get("C_ESTATUS") or "").strip().upper() != "ACTIVO":
                    continue
                ctipo = (r.get("C_TIPO") or "").strip().upper()
                if "ESCUELA" not in ctipo:
                    continue
                ent = (r.get("INMUEBLE_CV_ENT") or f"{ent_num:02d}").strip().zfill(2)
                mun = (r.get("INMUEBLE_CV_MUN") or "").strip().zfill(3)
                if not ent.isdigit() or not mun.isdigit() or int(ent) < 1 or int(ent) > 32 or int(mun) < 1 or int(mun) > 998:
                    continue
                cvegeo = ent + mun
                tot_esc += 1
                st = mun_sep[cvegeo]
                st["total"] += 1

                ctrl_raw = (r.get("SOSTENIMIENTO_C_CONTROL") or "").strip().upper()
                is_priv = "PRIV" in ctrl_raw
                is_pub = "PUB" in ctrl_raw or "PÚB" in ctrl_raw
                if is_priv:
                    st["priv"] += 1
                    ctrl_lbl = "Privado"
                elif is_pub:
                    st["pub"] += 1
                    ctrl_lbl = "Público"
                else:
                    st["sostNoEsp"] += 1
                    ctrl_lbl = "No especificado"

                n1 = (r.get("TIPONIVELSUB_C_SERVICION1") or "").strip().upper()
                n2 = (r.get("TIPONIVELSUB_C_SERVICION2") or "").strip()
                if "MEDIA SUPERIOR" in n1:
                    st["mediaSup"] += 1
                    niv_short = "Media Superior"
                elif "SUPERIOR" in n1:
                    st["superior"] += 1
                    niv_short = "Superior"
                elif "BASICA" in n1 or "BÁSICA" in n1 or any(x in n2.upper() for x in ("PREESCOLAR", "PRIMARIA", "SECUNDARIA")):
                    st["basica"] += 1
                    niv_short = clean_str(n2, 26) or "Educación Básica"
                else:
                    st["otros"] += 1
                    niv_short = clean_str(n2 or n1, 26) or "Educación"

                try:
                    lat = float((r.get("INMUEBLE_LATITUD") or "").strip())
                    lon = float((r.get("INMUEBLE_LONGITUD") or "").strip())
                except Exception:
                    continue
                if not valid_mx_coords(lat, lon):
                    continue

                inm_id = (r.get("INMUEBLE_CV_INMUEBLE") or "").strip()
                ckey = inm_id if inm_id else f"{cvegeo}_{round(lat,4)}_{round(lon,4)}"
                if ckey not in seen_campus:
                    st["inmuebles"] += 1
                    seen_campus[ckey] = [
                        round(lat, 5),
                        round(lon, 5),
                        (r.get("CV_CCT") or "").strip(),
                        clean_str(r.get("C_NOMBRE") or "Plantel escolar", 56),
                        cvegeo,
                        niv_short,
                        ctrl_lbl,
                        1,
                    ]
                    school_grid.add(lat, lon)
                else:
                    seen_campus[ckey][7] += 1

        for rec in seen_campus.values():
            tot_campuses += 1
            tk, _, _ = tile_key(rec[0], rec[1])
            sub_lbl = f"{rec[5]} ({rec[7]} CCT)" if rec[7] > 1 else rec[5]
            tile_pts[tk].append([
                rec[0], rec[1], CAT_IDX["escuelas"],
                rec[2], rec[3], rec[4], sub_lbl, rec[6],
            ])

    log(f"  SEP listo: {tot_esc:,} escuelas activas (CCT) en {tot_campuses:,} planteles georreferenciados.")
    return mun_sep, tile_pts, school_grid, tot_esc, tot_campuses


# ==============================================================================
# 3. PARSE INEGI CENSOS ECONÓMICOS 2024 (32 ENTIDADES + NACIONAL)
# ==============================================================================
def _empty_ce_record():
    return {
        "hasOfficialTotalRow": False,
        "ue": None, "po": None, "pbt": None, "vacb": None, "rem": None, "ing": None,
        "status": {
            "ue": "missing", "po": "missing", "pbt": "missing",
            "vacb": "missing", "rem": "missing", "ing": "missing",
        },
        "ueAgro": 0, "poAgro": 0,
        "ueCom": 0, "poCom": 0,
        "ueInd": 0, "poInd": 0,
        "ueServ": 0, "poServ": 0,
        "ueSaludPriv": 0, "ueEducPriv": 0,
        "confidentialSectors": [],
        "confidentialSectorsByMacro": {"agro": [], "com": [], "ind": [], "serv": []},
        "partialPoDueToConfidentiality": {"agro": False, "com": False, "ind": False, "serv": False},
        "derived": {
            "poPorUe": None,
            "pbtPorUeMdp": None,
            "vacbPorUeMdp": None,
            "vacbPorPoMiles": None,
            "remPorPoMiles": None,
        },
        "sectors": {},
    }


def _finalize_ce_unit(rec):
    """Compute macro-sector summaries and derived indicators without reconstructing confidential values."""
    AGRO_SECTORS = {"11"}
    IND_SECTORS = {"21", "22", "23", "31-33"}
    COM_SECTORS = {"43", "46"}
    SERV_SECTORS = {"48-49", "51", "52", "53", "54", "55", "56", "61", "62", "71", "72", "81"}

    macro_defs = [
        ("agro", "ueAgro", "poAgro", AGRO_SECTORS),
        ("com", "ueCom", "poCom", COM_SECTORS),
        ("ind", "ueInd", "poInd", IND_SECTORS),
        ("serv", "ueServ", "poServ", SERV_SECTORS),
    ]

    conf_sectors_all = []
    for sec, sdata in sorted(rec["sectors"].items()):
        st = sdata["status"]
        if any(v == "confidential" for v in st.values()):
            conf_sectors_all.append(sec)
    rec["confidentialSectors"] = conf_sectors_all

    for mkey, ue_field, po_field, sec_set in macro_defs:
        ue_sum = 0
        ue_has_conf = False
        ue_pub_cnt = 0
        po_sum = 0
        po_pub_cnt = 0
        po_conf_secs = []

        for sec in sorted(sec_set):
            sdata = rec["sectors"].get(sec)
            if sdata is None:
                continue
            if sdata["ue"] is not None:
                ue_sum += sdata["ue"]
                ue_pub_cnt += 1
            elif sdata["status"]["ue"] == "confidential":
                ue_has_conf = True

            if sdata["po"] is not None:
                po_sum += sdata["po"]
                po_pub_cnt += 1
            elif sdata["status"]["po"] == "confidential":
                po_conf_secs.append(sec)

        if ue_has_conf and ue_pub_cnt == 0:
            rec[ue_field] = None
        else:
            rec[ue_field] = ue_sum

        rec["confidentialSectorsByMacro"][mkey] = po_conf_secs
        if po_conf_secs and po_pub_cnt == 0:
            rec[po_field] = None
            rec["partialPoDueToConfidentiality"][mkey] = False
        else:
            rec[po_field] = po_sum
            rec["partialPoDueToConfidentiality"][mkey] = len(po_conf_secs) > 0

    s62 = rec["sectors"].get("62")
    if s62 is None:
        rec["ueSaludPriv"] = 0 if rec["hasOfficialTotalRow"] else None
    else:
        rec["ueSaludPriv"] = s62["ue"]

    s61 = rec["sectors"].get("61")
    if s61 is None:
        rec["ueEducPriv"] = 0 if rec["hasOfficialTotalRow"] else None
    else:
        rec["ueEducPriv"] = s61["ue"]

    ue = rec["ue"]
    po = rec["po"]
    pbt = rec["pbt"]
    vacb = rec["vacb"]
    rem = rec["rem"]

    rec["derived"] = {
        "poPorUe": round(po / ue, 2) if (po is not None and ue is not None and ue > 0) else None,
        "pbtPorUeMdp": round(pbt / ue, 4) if (pbt is not None and ue is not None and ue > 0) else None,
        "vacbPorUeMdp": round(vacb / ue, 4) if (vacb is not None and ue is not None and ue > 0) else None,
        "vacbPorPoMiles": round((vacb * 1000.0) / po, 2) if (vacb is not None and po is not None and po > 0) else None,
        "remPorPoMiles": round((rem * 1000.0) / po, 2) if (rem is not None and po is not None and po > 0) else None,
    }
    return rec


def process_ce2024(checkpoint_dir=None, return_audit=False):
    log("3/5 Descargando y procesando INEGI Censos Económicos 2024 (32 entidades + nacional)...")
    if checkpoint_dir:
        os.makedirs(checkpoint_dir, exist_ok=True)

    ce_jobs = [("00", "nac")] + CE_STATES

    def ckpt_path_for(cve, abbr):
        return os.path.join(checkpoint_dir, f"ce2024_{cve}_{abbr}.ckpt.json") if checkpoint_dir else None

    # Only download partitions without a verified checkpoint
    pending_jobs = []
    for cve, abbr in ce_jobs:
        cpath = ckpt_path_for(cve, abbr)
        if cpath and os.path.exists(cpath):
            try:
                with open(cpath, "r", encoding="utf-8") as cf:
                    ck = json.load(cf)
                if ck.get("verified") is True and ck.get("cve") == cve and ck.get("abbr") == abbr and ck.get("schemaVersion") == "ce2024-ckpt-v1":
                    continue
            except Exception:
                pass
        pending_jobs.append((cve, abbr))

    downloaded_map = {}
    if pending_jobs:
        with ThreadPoolExecutor(max_workers=8) as ex:
            futs = {
                ex.submit(
                    download_file,
                    f"https://www.inegi.org.mx/contenidos/programas/ce/2024/datosabiertos/conjunto_de_datos_ce_{abbr}_2024_csv.zip",
                    os.path.join(RAW_DIR, f"ce2024_{abbr}.zip"),
                ): (cve, abbr)
                for cve, abbr in pending_jobs
            }
            for fut in as_completed(futs):
                cve, abbr = futs[fut]
                downloaded_map[(cve, abbr)] = fut.result()

    ce_data = defaultdict(_empty_ce_record)
    partition_audits = []
    official_meta = {}
    dictionary_vars = {}
    catalog_mun_count = 0
    catalog_mun_keys = []
    estrato_catalog = []

    global_counters = {
        "totalRawRows": 0,
        "skippedEstratoRows": 0,
        "skippedSubDetailRows": 0,
        "skippedOutOfScopeRows": 0,
        "duplicateKeySectorRows": 0,
        "acceptedTotalRows": 0,
        "acceptedSectorRows": 0,
        "statusCountsTotal": defaultdict(lambda: defaultdict(int)),
        "statusCountsSector": defaultdict(lambda: defaultdict(int)),
        "reusedCheckpoints": 0,
        "freshlyProcessedPartitions": 0,
    }

    for cve_expected, abbr in ce_jobs:
        cpath = ckpt_path_for(cve_expected, abbr)
        part_ck = None
        if cpath and os.path.exists(cpath):
            try:
                with open(cpath, "r", encoding="utf-8") as cf:
                    ck = json.load(cf)
                if ck.get("verified") is True and ck.get("cve") == cve_expected and ck.get("abbr") == abbr and ck.get("schemaVersion") == "ce2024-ckpt-v1":
                    part_ck = ck
                    global_counters["reusedCheckpoints"] += 1
                    log(f"    = ce2024_{abbr}.zip ({cve_expected}) -> recuperado desde checkpoint verificado ({ck['audit']['unitsCount']:,} unidades)")
            except Exception:
                part_ck = None

        if part_ck is None:
            zpath = downloaded_map.get((cve_expected, abbr)) or download_file(
                f"https://www.inegi.org.mx/contenidos/programas/ce/2024/datosabiertos/conjunto_de_datos_ce_{abbr}_2024_csv.zip",
                os.path.join(RAW_DIR, f"ce2024_{abbr}.zip"),
            )

            p_units = {}
            p_seen_key_sec = set()
            p_audit = {
                "cve": cve_expected,
                "abbr": abbr,
                "zipFile": os.path.basename(zpath),
                "zipBytes": os.path.getsize(zpath) if os.path.exists(zpath) else 0,
                "rawRows": 0,
                "skippedEstratoRows": 0,
                "skippedSubDetailRows": 0,
                "skippedOutOfScopeRows": 0,
                "duplicateKeySectorRows": 0,
                "acceptedTotalRows": 0,
                "acceptedSectorRows": 0,
                "statusCountsTotal": {f: defaultdict(int) for f in ("ue", "po", "pbt", "vacb", "rem", "ing")},
                "statusCountsSector": {f: defaultdict(int) for f in ("ue", "po", "pbt", "vacb", "rem", "ing")},
                "unitsWithConfidentialTotal": [],
                "unitsWithConfidentialSectorsCount": 0,
            }
            p_meta = {}
            p_dict = {}
            p_cat_muns = []
            p_estratos = []

            with zipfile.ZipFile(zpath) as z:
                # Extract official metadata, dictionary, and catalogs from national ZIP (or first available)
                if cve_expected == "00":
                    for name in z.namelist():
                        low = name.lower()
                        if "metadatos" in low and low.endswith(".txt"):
                            mtxt = z.read(name).decode("utf-8-sig", errors="replace")
                            for line in mtxt.splitlines():
                                if ":" in line:
                                    mk, mv = line.split(":", 1)
                                    mk = mk.strip()
                                    if mk in ("identifier", "title", "publisher", "modified", "temporal", "accrualPeriodicity", "issued", "spatial"):
                                        p_meta[mk] = mv.strip()
                        elif "diccionario_de_datos" in low and low.endswith(".csv"):
                            dtxt = z.read(name).decode("utf-8-sig", errors="replace")
                            for dr in csv.DictReader(io.StringIO(dtxt)):
                                col = (dr.get("COLUMNA") or dr.get("MNEMONICO") or dr.get("VARIABLE") or "").strip()
                                if col in ("E03", "E04", "SECTOR", "ID_ESTRATO", "UE", "H001A", "A111A", "A131A", "J000A", "A800A"):
                                    p_dict[col] = {k.strip(): (v or "").strip() for k, v in dr.items() if k}
                        elif "tc_entidad_municipio" in low and low.endswith(".csv"):
                            ctxt = z.read(name).decode("utf-8-sig", errors="replace")
                            for cr in csv.DictReader(io.StringIO(ctxt)):
                                cg = (cr.get("CVEGEO") or "").strip()
                                e04c = (cr.get("E04") or "").strip()
                                if len(cg) == 5 and e04c not in ("", "000"):
                                    p_cat_muns.append(cg)
                        elif "tc_estrato" in low and low.endswith(".csv"):
                            etxt = z.read(name).decode("utf-8-sig", errors="replace")
                            for er in csv.DictReader(io.StringIO(etxt)):
                                p_estratos.append({k.strip(): (v or "").strip() for k, v in er.items() if k})

                csv_candidates = [n for n in z.namelist() if "conjunto_de_datos" in n.lower() and n.endswith(".csv")]
                if not csv_candidates:
                    raise RuntimeError(f"No se encontró CSV en conjunto_de_datos dentro de {zpath}")

                with z.open(csv_candidates[0]) as f:
                    rdr = csv.DictReader(io.TextIOWrapper(f, "utf-8-sig", errors="replace"))
                    for r in rdr:
                        p_audit["rawRows"] += 1

                        # Strict anti-double-counting filter: unfiltered stratum + top/sector level only
                        if (r.get("ID_ESTRATO") or "").strip() != "":
                            p_audit["skippedEstratoRows"] += 1
                            continue
                        if (
                            (r.get("SUBSECTOR") or "").strip() != ""
                            or (r.get("RAMA") or "").strip() != ""
                            or (r.get("SUBRAMA") or "").strip() != ""
                            or (r.get("CLASE") or "").strip() != ""
                        ):
                            p_audit["skippedSubDetailRows"] += 1
                            continue

                        e03 = (r.get("E03") or "").strip()
                        e04 = (r.get("E04") or "").strip()
                        sec = (r.get("SECTOR") or "").strip()

                        # Strict territorial source scoping:
                        # - 'nac' provides ONLY '00' (never state/municipal rows)
                        # - state 'XX' provides ONLY official state total ('XX') and its municipalities ('XXYYY')
                        if cve_expected == "00":
                            if e03 not in ("", "00") or e04 not in ("", "000"):
                                p_audit["skippedOutOfScopeRows"] += 1
                                continue
                            key = "00"
                        else:
                            if not e03 or e03.zfill(2) != cve_expected:
                                p_audit["skippedOutOfScopeRows"] += 1
                                continue
                            if e04 == "" or e04 == "000":
                                key = cve_expected
                            else:
                                key = cve_expected + e04.zfill(3)

                        ks = (key, sec)
                        if ks in p_seen_key_sec:
                            p_audit["duplicateKeySectorRows"] += 1
                            continue
                        p_seen_key_sec.add(ks)

                        ue_val, ue_st = parse_ce_metric(r.get("UE"), is_int=True, row_has_ue=False)
                        row_has_ue = ue_val is not None and ue_val > 0
                        po_val, po_st = parse_ce_metric(r.get("H001A"), is_int=True, row_has_ue=row_has_ue)
                        pbt_val, pbt_st = parse_ce_metric(r.get("A111A"), is_int=False, row_has_ue=row_has_ue)
                        vacb_val, vacb_st = parse_ce_metric(r.get("A131A"), is_int=False, row_has_ue=row_has_ue)
                        rem_val, rem_st = parse_ce_metric(r.get("J000A"), is_int=False, row_has_ue=row_has_ue)
                        ing_val, ing_st = parse_ce_metric(r.get("A800A"), is_int=False, row_has_ue=row_has_ue)

                        if key not in p_units:
                            p_units[key] = _empty_ce_record()
                        rec = p_units[key]

                        st_map = {
                            "ue": ue_st, "po": po_st, "pbt": pbt_st,
                            "vacb": vacb_st, "rem": rem_st, "ing": ing_st,
                        }

                        if sec == "":
                            p_audit["acceptedTotalRows"] += 1
                            rec["hasOfficialTotalRow"] = True
                            rec["ue"] = ue_val
                            rec["po"] = po_val
                            rec["pbt"] = round(pbt_val, 3) if pbt_val is not None else None
                            rec["vacb"] = round(vacb_val, 3) if vacb_val is not None else None
                            rec["rem"] = round(rem_val, 3) if rem_val is not None else None
                            rec["ing"] = round(ing_val, 3) if ing_val is not None else None
                            rec["status"] = st_map
                            for fn, fst in st_map.items():
                                p_audit["statusCountsTotal"][fn][fst] += 1
                            if any(v == "confidential" for v in st_map.values()):
                                p_audit["unitsWithConfidentialTotal"].append(key)
                        else:
                            p_audit["acceptedSectorRows"] += 1
                            rec["sectors"][sec] = {
                                "ue": ue_val,
                                "po": po_val,
                                "pbt": round(pbt_val, 3) if pbt_val is not None else None,
                                "vacb": round(vacb_val, 3) if vacb_val is not None else None,
                                "rem": round(rem_val, 3) if rem_val is not None else None,
                                "ing": round(ing_val, 3) if ing_val is not None else None,
                                "status": st_map,
                            }
                            for fn, fst in st_map.items():
                                p_audit["statusCountsSector"][fn][fst] += 1

            for uk, urec in p_units.items():
                _finalize_ce_unit(urec)
                if urec["confidentialSectors"]:
                    p_audit["unitsWithConfidentialSectorsCount"] += 1

            p_audit["unitsCount"] = len(p_units)
            p_audit["municipalitiesCount"] = sum(1 for k in p_units if len(k) == 5)
            p_audit["statusCountsTotal"] = {k: dict(v) for k, v in p_audit["statusCountsTotal"].items()}
            p_audit["statusCountsSector"] = {k: dict(v) for k, v in p_audit["statusCountsSector"].items()}

            part_ck = {
                "schemaVersion": "ce2024-ckpt-v1",
                "verified": True,
                "cve": cve_expected,
                "abbr": abbr,
                "audit": p_audit,
                "meta": p_meta,
                "dictionary": p_dict,
                "catalogMunKeys": p_cat_muns,
                "estratoCatalog": p_estratos,
                "units": p_units,
            }

            if cpath:
                tmp_path = cpath + ".tmp"
                with open(tmp_path, "w", encoding="utf-8") as cf:
                    json.dump(part_ck, cf, ensure_ascii=False, separators=(",", ":"))
                os.replace(tmp_path, cpath)

            global_counters["freshlyProcessedPartitions"] += 1
            log(f"    + ce2024_{abbr}.zip ({cve_expected}) -> {p_audit['unitsCount']:,} unidades ({p_audit['municipalitiesCount']:,} mun.), {p_audit['acceptedSectorRows']:,} filas sectoriales")

        # Merge verified partition into global state
        pa = part_ck["audit"]
        partition_audits.append(pa)
        if part_ck.get("meta"):
            official_meta.update(part_ck["meta"])
        if part_ck.get("dictionary"):
            dictionary_vars.update(part_ck["dictionary"])
        if part_ck.get("catalogMunKeys"):
            catalog_mun_keys = part_ck["catalogMunKeys"]
            catalog_mun_count = len(catalog_mun_keys)
        if part_ck.get("estratoCatalog"):
            estrato_catalog = part_ck["estratoCatalog"]

        for ck_field in (
            "rawRows", "skippedEstratoRows", "skippedSubDetailRows",
            "skippedOutOfScopeRows", "duplicateKeySectorRows",
            "acceptedTotalRows", "acceptedSectorRows",
        ):
            global_counters["totalRawRows" if ck_field == "rawRows" else ck_field] += pa[ck_field]

        for fn, fdict in pa["statusCountsTotal"].items():
            for fst, cnt in fdict.items():
                global_counters["statusCountsTotal"][fn][fst] += cnt
        for fn, fdict in pa["statusCountsSector"].items():
            for fst, cnt in fdict.items():
                global_counters["statusCountsSector"][fn][fst] += cnt

        for uk, urec in part_ck["units"].items():
            ce_data[uk] = urec

    nac_rec = ce_data["00"]
    log(
        f"  CE 2024 listo: Nacional UE={nac_rec['ue']:,}, Personal Ocupado={nac_rec['po']:,}, "
        f"PBT={nac_rec['pbt']:,.2f} MDP, VACB={nac_rec['vacb']:,.2f} MDP; unidades procesadas={len(ce_data):,}."
    )

    if return_audit:
        ce_audit = {
            "officialMetadata": official_meta,
            "economicReferenceYear": 2023,
            "censusExecutionYear": 2024,
            "scianVersion": "SCIAN 2023",
            "monetaryUnit": "millones de pesos (MDP)",
            "dictionaryVariables": dictionary_vars,
            "estratoCatalog": estrato_catalog,
            "catalogMunicipalityCount": catalog_mun_count,
            "catalogMunicipalityKeys": catalog_mun_keys,
            "partitionsExpected": len(ce_jobs),
            "partitionsProcessed": len(partition_audits),
            "reusedCheckpoints": global_counters["reusedCheckpoints"],
            "freshlyProcessedPartitions": global_counters["freshlyProcessedPartitions"],
            "rowCounts": {
                "totalRawRows": global_counters["totalRawRows"],
                "skippedEstratoRows": global_counters["skippedEstratoRows"],
                "skippedSubDetailRows": global_counters["skippedSubDetailRows"],
                "skippedOutOfScopeRows": global_counters["skippedOutOfScopeRows"],
                "duplicateKeySectorRows": global_counters["duplicateKeySectorRows"],
                "acceptedTotalRows": global_counters["acceptedTotalRows"],
                "acceptedSectorRows": global_counters["acceptedSectorRows"],
            },
            "statusCountsTotal": {k: dict(v) for k, v in global_counters["statusCountsTotal"].items()},
            "statusCountsSector": {k: dict(v) for k, v in global_counters["statusCountsSector"].items()},
            "partitions": partition_audits,
        }
        return ce_data, ce_audit
    return ce_data



# ==============================================================================
# 4. PARSE INEGI DENUE (EXACT MUNICIPAL UNIVERSE COUNTS + STRATIFIED POINT LAYER)
# ==============================================================================
def size_rank(per_ocu):
    s = (per_ocu or "").strip()
    if s.startswith("251"):
        return 6
    if s.startswith("101"):
        return 5
    if s.startswith("51"):
        return 4
    if s.startswith("31"):
        return 3
    if s.startswith("11"):
        return 2
    if s.startswith("6"):
        return 1
    return 0


def process_denue(checkpoint_dir=None, return_audit=False):
    log("4/5 Descargando y procesando INEGI DENUE oficial (Comercio, Industria y Servicios)...")
    if checkpoint_dir:
        os.makedirs(checkpoint_dir, exist_ok=True)

    MAX_SMALL_PER_MUN = {"comercio": 8, "industria": 8, "servicios": 10}
    ALWAYS_KEEP_RANK = {"comercio": 4, "industria": 3, "servicios": 4}  # 51+ for com/serv, 31+ for ind

    def ckpt_path_for(fname):
        return os.path.join(checkpoint_dir, f"{fname}.ckpt.json") if checkpoint_dir else None

    # Only download partitions whose verified checkpoint does not yet exist
    pending_jobs = []
    for cat, fname in DENUE_FILES:
        cpath = ckpt_path_for(fname)
        if cpath and os.path.exists(cpath):
            try:
                with open(cpath, "r", encoding="utf-8") as cf:
                    ck = json.load(cf)
                if ck.get("verified") is True and ck.get("fname") == fname and ck.get("cat") == cat:
                    continue
            except Exception:
                pass
        pending_jobs.append((cat, fname))

    downloaded_map = {}
    if pending_jobs:
        with ThreadPoolExecutor(max_workers=6) as ex:
            futs = {
                ex.submit(
                    download_file,
                    f"https://www.inegi.org.mx/contenidos/masiva/denue/{fname}",
                    os.path.join(RAW_DIR, fname),
                ): (cat, fname)
                for cat, fname in pending_jobs
            }
            for fut in as_completed(futs):
                cat, fname = futs[fut]
                downloaded_map[fname] = fut.result()

    mun_denue = defaultdict(lambda: {"comercio": 0, "industria": 0, "servicios": 0})
    mun_georef = defaultdict(lambda: {"comercio": 0, "industria": 0, "servicios": 0})
    mun_no_coords = defaultdict(lambda: {"comercio": 0, "industria": 0, "servicios": 0})
    # Stratified priority reservoir per (cvegeo, cat) so EVERY municipality has real DENUE points
    # while keeping ALL large/medium establishments (rank >= 4 for comercio/servicios, >= 3 for industria)
    # and bounding total tile payload cleanly.
    selected_pts = defaultdict(list)  # (cvegeo, cat) -> list of (rank, pt_tuple)
    tot_denue = defaultdict(int)
    tot_georef = defaultdict(int)
    tot_no_coords = defaultdict(int)
    scian2_counts = defaultdict(int)
    partition_audits = []
    edition_meta = {}
    total_dup_ids_within = 0
    total_invalid_cvegeo = 0
    total_raw_rows = 0
    min_fecha_alta = None
    max_fecha_alta = None

    for cat, fname in sorted(DENUE_FILES):
        cpath = ckpt_path_for(fname)
        part_data = None
        if cpath and os.path.exists(cpath):
            try:
                with open(cpath, "r", encoding="utf-8") as cf:
                    ck = json.load(cf)
                if ck.get("verified") is True and ck.get("fname") == fname and ck.get("cat") == cat:
                    part_data = ck
                    log(f"    = {fname} ({cat}) -> recuperado desde checkpoint verificado ({ck['validCvegeoRows']:,} reg.)")
            except Exception:
                part_data = None

        if part_data is None:
            zpath = downloaded_map.get(fname) or download_file(
                f"https://www.inegi.org.mx/contenidos/masiva/denue/{fname}",
                os.path.join(RAW_DIR, fname),
            )
            cat_i = CAT_IDX[cat]
            always_r = ALWAYS_KEEP_RANK[cat]
            cap_small = MAX_SMALL_PER_MUN[cat]

            p_mun_tot = defaultdict(int)
            p_mun_geo = defaultdict(int)
            p_mun_nogeo = defaultdict(int)
            p_selected = defaultdict(list)
            p_scian2 = defaultdict(int)
            p_seen_ids = set()
            p_raw = 0
            p_valid = 0
            p_invalid_cve = 0
            p_dup_id = 0
            p_geo = 0
            p_nogeo = 0
            p_min_fa = None
            p_max_fa = None
            p_meta = {}

            with zipfile.ZipFile(zpath) as z:
                for mname in z.namelist():
                    if "metadatos" in mname.lower() and mname.endswith(".txt"):
                        mtxt = z.read(mname).decode("utf-8-sig", errors="replace")
                        for line in mtxt.splitlines():
                            if ":" in line:
                                mk, mv = line.split(":", 1)
                                mk = mk.strip()
                                if mk in ("Identifier", "Title", "Modified", "Temporal", "Publisher", "AccrualPeriodicity"):
                                    p_meta[mk] = mv.strip()
                        break

                csvs = [n for n in z.namelist() if "conjunto_de_datos" in n and n.endswith(".csv")]
                for cname in csvs:
                    with z.open(cname) as f:
                        rdr = csv.reader(io.TextIOWrapper(f, "latin-1", errors="replace"))
                        hdr = [h.strip().lstrip("\ufeff").upper() for h in next(rdr)]
                        idx = {h: i for i, h in enumerate(hdr)}
                        i_id = idx.get("ID", 0)
                        i_nom = idx.get("NOM_ESTAB", 2)
                        i_act = idx.get("CODIGO_ACT", 4)
                        i_nact = idx.get("NOMBRE_ACT", 5)
                        i_per = idx.get("PER_OCU", 6)
                        i_ent = idx.get("CVE_ENT", 28)
                        i_mun = idx.get("CVE_MUN", 30)
                        i_lat = idx.get("LATITUD", 40)
                        i_lon = idx.get("LONGITUD", 41)
                        i_fa = idx.get("FECHA_ALTA", 42)

                        for row in rdr:
                            if len(row) <= max(i_lat, i_lon, i_mun):
                                continue
                            p_raw += 1
                            rid = row[i_id].strip()
                            if rid:
                                if rid in p_seen_ids:
                                    p_dup_id += 1
                                    continue
                                p_seen_ids.add(rid)

                            ent = row[i_ent].strip().zfill(2)
                            mun = row[i_mun].strip().zfill(3)
                            if not ent.isdigit() or not mun.isdigit() or int(ent) < 1 or int(ent) > 32 or int(mun) < 1 or int(mun) > 998:
                                p_invalid_cve += 1
                                continue
                            cvegeo = ent + mun
                            p_valid += 1
                            p_mun_tot[cvegeo] += 1

                            act_code = row[i_act].strip()
                            if len(act_code) >= 2:
                                p_scian2[act_code[:2]] += 1

                            if i_fa < len(row):
                                fa = row[i_fa].strip()
                                if len(fa) >= 7 and fa[:4].isdigit():
                                    if p_min_fa is None or fa < p_min_fa:
                                        p_min_fa = fa
                                    if p_max_fa is None or fa > p_max_fa:
                                        p_max_fa = fa

                            lat = lon = None
                            has_coord = False
                            try:
                                lat = float(row[i_lat].strip())
                                lon = float(row[i_lon].strip())
                                if valid_mx_coords(lat, lon):
                                    has_coord = True
                            except Exception:
                                has_coord = False

                            if has_coord:
                                p_geo += 1
                                p_mun_geo[cvegeo] += 1
                            else:
                                p_nogeo += 1
                                p_mun_nogeo[cvegeo] += 1
                                continue

                            per_s = row[i_per].strip()
                            sr = size_rank(per_s)
                            bucket = p_selected[cvegeo]
                            # Fast skip for micro units if municipality bucket already filled with better/equal units
                            if sr < always_r and len(bucket) >= cap_small:
                                if sr <= bucket[-1][0]:
                                    continue

                            pt = [
                                round(lat, 5),
                                round(lon, 5),
                                cat_i,
                                rid,
                                clean_str(row[i_nom], 56),
                                cvegeo,
                                clean_str(f"{act_code} {row[i_nact].strip()}", 44),
                                clean_str(per_s, 22),
                            ]
                            if sr >= always_r:
                                bucket.append((sr, pt))
                            else:
                                if len(bucket) < cap_small:
                                    bucket.append((sr, pt))
                                    if len(bucket) == cap_small:
                                        bucket.sort(key=lambda x: -x[0])
                                else:
                                    bucket[-1] = (sr, pt)
                                    bucket.sort(key=lambda x: -x[0])

            # Cap each municipality partition bucket before persisting checkpoint
            p_selected_capped = {}
            for cve, items in p_selected.items():
                items.sort(key=lambda x: -x[0])
                p_selected_capped[cve] = items[:220]

            part_data = {
                "verified": True,
                "fname": fname,
                "cat": cat,
                "zipBytes": os.path.getsize(zpath),
                "rawRows": p_raw,
                "validCvegeoRows": p_valid,
                "invalidCvegeoRows": p_invalid_cve,
                "duplicateIdsWithinPartition": p_dup_id,
                "georefRows": p_geo,
                "noCoordsRows": p_nogeo,
                "minFechaAlta": p_min_fa,
                "maxFechaAlta": p_max_fa,
                "editionMeta": p_meta,
                "scian2Counts": dict(p_scian2),
                "munTotals": dict(p_mun_tot),
                "munGeoref": dict(p_mun_geo),
                "munNoCoords": dict(p_mun_nogeo),
                "candidates": p_selected_capped,
            }
            if cpath:
                tmp_cp = cpath + ".tmp"
                with open(tmp_cp, "w", encoding="utf-8") as cf:
                    json.dump(part_data, cf, ensure_ascii=False, separators=(",", ":"))
                os.replace(tmp_cp, cpath)

        # Merge verified partition into global accumulators
        if part_data.get("editionMeta") and not edition_meta:
            edition_meta = part_data["editionMeta"]
        total_raw_rows += part_data["rawRows"]
        total_dup_ids_within += part_data["duplicateIdsWithinPartition"]
        total_invalid_cvegeo += part_data["invalidCvegeoRows"]
        tot_denue[cat] += part_data["validCvegeoRows"]
        tot_georef[cat] += part_data["georefRows"]
        tot_no_coords[cat] += part_data["noCoordsRows"]

        pmin = part_data.get("minFechaAlta")
        pmax = part_data.get("maxFechaAlta")
        if pmin and (min_fecha_alta is None or pmin < min_fecha_alta):
            min_fecha_alta = pmin
        if pmax and (max_fecha_alta is None or pmax > max_fecha_alta):
            max_fecha_alta = pmax

        for s2, cnt in part_data.get("scian2Counts", {}).items():
            scian2_counts[s2] += cnt
        for cve, cnt in part_data.get("munTotals", {}).items():
            mun_denue[cve][cat] += cnt
        for cve, cnt in part_data.get("munGeoref", {}).items():
            mun_georef[cve][cat] += cnt
        for cve, cnt in part_data.get("munNoCoords", {}).items():
            mun_no_coords[cve][cat] += cnt

        always_r = ALWAYS_KEEP_RANK[cat]
        cap_small = MAX_SMALL_PER_MUN[cat]
        for cve, items in part_data.get("candidates", {}).items():
            bucket = selected_pts[(cve, cat)]
            for sr, pt in items:
                if sr >= always_r:
                    bucket.append((sr, pt))
                else:
                    if len(bucket) < cap_small:
                        bucket.append((sr, pt))
                        if len(bucket) == cap_small:
                            bucket.sort(key=lambda x: -x[0])
                    elif sr > bucket[-1][0]:
                        bucket[-1] = (sr, pt)
                        bucket.sort(key=lambda x: -x[0])

        partition_audits.append({
            "fname": fname,
            "cat": cat,
            "zipBytes": part_data["zipBytes"],
            "rawRows": part_data["rawRows"],
            "validCvegeoRows": part_data["validCvegeoRows"],
            "invalidCvegeoRows": part_data["invalidCvegeoRows"],
            "duplicateIdsWithinPartition": part_data["duplicateIdsWithinPartition"],
            "georefRows": part_data["georefRows"],
            "noCoordsRows": part_data["noCoordsRows"],
            "scian2": part_data.get("scian2Counts", {}),
            "verified": True,
        })
        log(f"    + {fname} ({cat}) -> acumulados {tot_denue[cat]:,}")

    tile_pts = defaultdict(list)
    kept_counts = defaultdict(int)
    mun_kept = defaultdict(lambda: {"comercio": 0, "industria": 0, "servicios": 0})
    for (cvegeo, cat), items in selected_pts.items():
        # Cap extreme metro municipalities to max 220 points per category so tiles stay crisp & fast
        items.sort(key=lambda x: -x[0])
        for _, pt in items[:220]:
            tk, _, _ = tile_key(pt[0], pt[1])
            tile_pts[tk].append(pt)
            kept_counts[cat] += 1
            mun_kept[cvegeo][cat] += 1

    log(
        f"  DENUE listo: Universo oficial Comercio={tot_denue['comercio']:,}, Industria={tot_denue['industria']:,}, Servicios={tot_denue['servicios']:,}. "
        f"Puntos georreferenciados en teselas: Comercio={kept_counts['comercio']:,}, Industria={kept_counts['industria']:,}, Servicios={kept_counts['servicios']:,}."
    )
    if return_audit:
        audit = {
            "editionMeta": edition_meta,
            "partitionsCompleted": len(partition_audits),
            "partitionsExpected": len(DENUE_FILES),
            "totalRawRows": total_raw_rows,
            "totalValidCvegeoRows": sum(tot_denue.values()),
            "totalInvalidCvegeoRows": total_invalid_cvegeo,
            "duplicateIdsWithinPartitions": total_dup_ids_within,
            "totalsByCategory": dict(tot_denue),
            "georefByCategory": dict(tot_georef),
            "noCoordsByCategory": dict(tot_no_coords),
            "keptPointsByCategory": dict(kept_counts),
            "scian2Counts": dict(sorted(scian2_counts.items())),
            "fechaAltaRange": {"min": min_fecha_alta, "max": max_fecha_alta},
            "munGeoref": {k: dict(v) for k, v in mun_georef.items()},
            "munNoCoords": {k: dict(v) for k, v in mun_no_coords.items()},
            "munKept": {k: dict(v) for k, v in mun_kept.items()},
            "partitions": partition_audits,
        }
        return mun_denue, tile_pts, dict(tot_denue), dict(kept_counts), audit
    return mun_denue, tile_pts, dict(tot_denue), dict(kept_counts)


# ==============================================================================
# 5. PARSE ITER 2020 LOCALITIES & COMPUTE STRAIGHT-LINE DISTANCES + BUFFER COVERAGE
# ==============================================================================
def process_iter_spatial(hosp_grid, health_grid, school_grid):
    log("5/5 Procesando ITER 2020 (~189k localidades) para distancias en línea recta y áreas de influencia...")
    zpath = download_file(ITER_URL, os.path.join(RAW_DIR, "iter_00_cpv2020_csv.zip"))

    mun_pop = defaultdict(int)
    mun_names = {}
    # Weighted distance & buffer coverage accumulators per municipality
    mun_spatial = defaultdict(lambda: {
        "popGeo": 0,
        "locCount": 0,
        "sumDistHosp": 0.0,
        "sumDistHealth": 0.0,
        "sumDistEsc": 0.0,
        # Buffers for Health (CLUES all): 1, 3, 5, 10, 15 km
        "covHealth": [0, 0, 0, 0, 0],
        # Buffers for Hospitals (CLUES hosp): 5, 10, 15, 25, 50 km
        "covHosp": [0, 0, 0, 0, 0],
        # Buffers for Schools (SEP): 1, 3, 5, 10 km
        "covEsc": [0, 0, 0, 0],
    })
    tile_loc_pop = defaultdict(list)

    HEALTH_RADII = [1.0, 3.0, 5.0, 10.0, 15.0]
    HOSP_RADII = [5.0, 10.0, 15.0, 25.0, 50.0]
    ESC_RADII = [1.0, 3.0, 5.0, 10.0]

    loc_total = 0
    with zipfile.ZipFile(zpath) as z:
        csv_f = [n for n in z.namelist() if "conjunto_de_datos" in n and n.endswith(".csv")][0]
        with z.open(csv_f) as f:
            rdr = csv.DictReader(io.TextIOWrapper(f, "utf-8-sig", errors="replace"))
            for r in rdr:
                ent = (r.get("ENTIDAD") or "").strip().zfill(2)
                mun = (r.get("MUN") or "").strip().zfill(3)
                loc = (r.get("LOC") or "").strip().zfill(4)
                if ent == "00" or mun == "000":
                    continue
                cvegeo = ent + mun
                pob = to_int(r.get("POBTOT"))
                if loc == "0000":
                    if pob is not None:
                        mun_pop[cvegeo] = pob
                    mun_names[cvegeo] = clean_str(r.get("NOM_MUN") or "", 64)
                    continue
                if loc in ("9998", "9999") or pob is None or pob <= 0:
                    continue

                lat = parse_dms(r.get("LATITUD"), is_lon=False)
                lon = parse_dms(r.get("LONGITUD"), is_lon=True)
                if lat is None or lon is None or not valid_mx_coords(lat, lon):
                    continue
                loc_total += 1

                dh = hosp_grid.nearest_km(lat, lon)
                dc = health_grid.nearest_km(lat, lon)
                de = school_grid.nearest_km(lat, lon)

                ms = mun_spatial[cvegeo]
                ms["popGeo"] += pob
                ms["locCount"] += 1
                if dh is not None:
                    ms["sumDistHosp"] += dh * pob
                    for i, rad in enumerate(HOSP_RADII):
                        if dh <= rad:
                            ms["covHosp"][i] += pob
                if dc is not None:
                    ms["sumDistHealth"] += dc * pob
                    for i, rad in enumerate(HEALTH_RADII):
                        if dc <= rad:
                            ms["covHealth"][i] += pob
                if de is not None:
                    ms["sumDistEsc"] += de * pob
                    for i, rad in enumerate(ESC_RADII):
                        if de <= rad:
                            ms["covEsc"][i] += pob

                # Store localities >= 50 hab in spatial tile for live interactive buffer population calculation
                if pob >= 50:
                    tk, _, _ = tile_key(lat, lon)
                    tile_loc_pop[tk].append([round(lat, 4), round(lon, 4), pob])

    log(f"  ITER espacial listo: {loc_total:,} localidades habitadas evaluadas (distancias Haversine + coberturas por área de influencia).")
    return mun_pop, mun_names, mun_spatial, tile_loc_pop, loc_total


def main(from_staging=False):
    t0 = time.time()
    nac_ent_precomputed_sp = None
    if from_staging:
        (
            mun_health, clues_tiles, hosp_geo_count, clin_geo_count,
            mun_sep, sep_tiles, sep_esc, sep_campuses,
            ce_data,
            mun_denue, denue_tiles, denue_univ, denue_kept,
            mun_pop, mun_names, mun_spatial, nac_ent_precomputed_sp, tile_loc_pop, iter_locs,
        ) = load_from_staging()
    else:
        mun_health, clues_tiles, hosp_grid, health_grid, clues_op, clues_geo = process_clues()
        hosp_geo_count = hosp_grid.count
        clin_geo_count = health_grid.count - hosp_grid.count
        mun_sep, sep_tiles, school_grid, sep_esc, sep_campuses = process_sep()
        ce_data = process_ce2024()
        mun_denue, denue_tiles, denue_univ, denue_kept = process_denue()
        mun_pop, mun_names, mun_spatial, tile_loc_pop, iter_locs = process_iter_spatial(
            hosp_grid, health_grid, school_grid
        )

    # Supplement official municipal names from Marco Geoestadístico 2024 (covers post-2020 creations)
    geo_mun_dir = os.path.join("public", "data", "geo", "municipios_estatal")
    geo_mun_keys = set()
    if os.path.isdir(geo_mun_dir):
        for fp in sorted(glob.glob(os.path.join(geo_mun_dir, "*.topo.json"))):
            try:
                with open(fp, encoding="utf-8") as f:
                    topo = json.load(f)
                for obj in topo.get("objects", {}).values():
                    for g in obj.get("geometries", []):
                        props = g.get("properties", {})
                        cve = str(props.get("cvegeo") or props.get("CVEGEO") or "").strip()
                        if len(cve) == 5 and cve.isdigit() and cve[:2] in ENT_NAMES and cve[:2] != "00":
                            geo_mun_keys.add(cve)
                            if cve not in mun_names:
                                nom = clean_str(str(props.get("nomgeo") or props.get("NOMGEO") or ""), 64)
                                if nom:
                                    mun_names[cve] = nom
            except Exception:
                pass

    all_mun_keys = sorted(
        k for k in (geo_mun_keys | set(mun_pop.keys()) | set(mun_health.keys()) | set(mun_sep.keys()) | set(mun_denue.keys()))
        if len(k) == 5 and k.isdigit() and k[:2] in ENT_NAMES and k[:2] != "00" and 1 <= int(k[2:]) <= 998
    )
    log(f"Consolidando {len(all_mun_keys):,} municipios y 32 entidades + Nacional...")

    def build_summary_record(cvegeo, name, entity_name, pob, hlth, sep, ce, den, sp):
        hosp = hlth["hosp"]
        clin = hlth["clin"] + hlth["apoyo"] + hlth["asist"]
        salud_tot = hosp + clin
        esc_tot = sep["total"]

        has_ce_total = ce.get("hasOfficialTotalRow", False)
        ce_st_map = ce.get("status") or {}
        if not has_ce_total:
            ce_status = "unavailable"
        elif any(v == "confidential" for v in ce_st_map.values()):
            ce_status = "confidential"
        else:
            ce_status = "ok"

        ue_ce = ce["ue"] if has_ce_total else None
        po_ce = ce["po"] if has_ce_total else None
        vacb = round(ce["vacb"], 2) if (has_ce_total and ce["vacb"] is not None) else None
        pbt = round(ce["pbt"], 2) if (has_ce_total and ce["pbt"] is not None) else None
        ce_ue_com = ce["ueCom"] if has_ce_total else None
        ce_ue_ind = ce["ueInd"] if has_ce_total else None
        ce_ue_serv = ce["ueServ"] if has_ce_total else None
        ce_conf_sectors = list(ce.get("confidentialSectors") or [])

        com_u = den["comercio"]
        ind_u = den["industria"]
        serv_u = den["servicios"]
        den_tot = com_u + ind_u + serv_u

        pob_valid = pob if (pob is not None and pob > 0) else None
        esc_x1k = round((esc_tot / pob_valid) * 1000.0, 2) if pob_valid is not None else None
        salud_x10k = round((salud_tot / pob_valid) * 10000.0, 2) if pob_valid is not None else None
        hosp_x100k = round((hosp / pob_valid) * 100000.0, 2) if pob_valid is not None else None
        ue_x1k = round((ue_ce / pob_valid) * 1000.0, 2) if (pob_valid is not None and ue_ce is not None) else None

        if "precomputed" in sp:
            dist_hosp = sp["distHospKm"]
            dist_salud = sp["distSaludKm"]
            dist_esc = sp["distEscKm"]
            cov_salud = sp["covSalud"]
            cov_hosp = sp["covHosp"]
            cov_esc = sp["covEsc"]
        else:
            pg = sp["popGeo"]
            dist_hosp = round(sp["sumDistHosp"] / pg, 2) if pg > 0 else None
            dist_salud = round(sp["sumDistHealth"] / pg, 2) if pg > 0 else None
            dist_esc = round(sp["sumDistEsc"] / pg, 2) if pg > 0 else None

            cov_salud = [round((c / pg) * 100.0, 2) for c in sp["covHealth"]] if pg > 0 else [None] * 5
            cov_hosp = [round((c / pg) * 100.0, 2) for c in sp["covHosp"]] if pg > 0 else [None] * 5
            cov_esc = [round((c / pg) * 100.0, 2) for c in sp["covEsc"]] if pg > 0 else [None] * 4

        rec = {
            "cvegeo": cvegeo,
            "cveEnt": cvegeo[:2],
            "name": name,
            "entityName": entity_name,
            "pob": pob_valid,
            "hosp": hosp,
            "clin": clin,
            "saludTot": salud_tot,
            "saludInst": {
                "ssaImssb": hlth["inst"]["SSA_IMSSB"],
                "imss": hlth["inst"]["IMSS"],
                "issste": hlth["inst"]["ISSSTE"],
                "priv": hlth["inst"]["PRIV"],
                "otras": hlth["inst"]["OTRAS"],
            },
            "saludNivel": hlth["nivel"],
            "escTot": esc_tot,
            "escPub": sep["pub"],
            "escPriv": sep["priv"],
            "escSostNoEsp": sep.get("sostNoEsp", 0),
            "escBasica": sep["basica"],
            "escMediaSup": sep["mediaSup"],
            "escSuperior": sep["superior"],
            "escInmuebles": sep["inmuebles"],
            "denCom": com_u,
            "denInd": ind_u,
            "denServ": serv_u,
            "denTot": den_tot,
            "ceUe": ue_ce,
            "cePo": po_ce,
            "cePbt": pbt,
            "ceVacb": vacb,
            "ceUeCom": ce_ue_com,
            "ceUeInd": ce_ue_ind,
            "ceUeServ": ce_ue_serv,
            "ceStatus": ce_status,
            "escX1k": esc_x1k,
            "saludX10k": salud_x10k,
            "hospX100k": hosp_x100k,
            "ueX1k": ue_x1k,
            "distHospKm": dist_hosp,
            "distSaludKm": dist_salud,
            "distEscKm": dist_esc,
            "covSalud": cov_salud,  # [1, 3, 5, 10, 15 km]
            "covHosp": cov_hosp,    # [5, 10, 15, 25, 50 km]
            "covEsc": cov_esc,      # [1, 3, 5, 10 km]
        }
        if ce_conf_sectors:
            rec["ceConfSectors"] = ce_conf_sectors
        return rec

    # Aggregate entities and national
    def empty_hlth():
        return {"hosp": 0, "clin": 0, "apoyo": 0, "asist": 0, "inst": defaultdict(int), "nivel": [0, 0, 0]}

    def empty_sep():
        return {"total": 0, "pub": 0, "priv": 0, "sostNoEsp": 0, "basica": 0, "mediaSup": 0, "superior": 0, "otros": 0, "inmuebles": 0}

    def empty_den():
        return {"comercio": 0, "industria": 0, "servicios": 0}

    def empty_sp():
        return {
            "popGeo": 0, "locCount": 0,
            "sumDistHosp": 0.0, "sumDistHealth": 0.0, "sumDistEsc": 0.0,
            "covHealth": [0, 0, 0, 0, 0], "covHosp": [0, 0, 0, 0, 0], "covEsc": [0, 0, 0, 0],
        }

    ent_pop = defaultdict(int)
    ent_hlth = defaultdict(empty_hlth)
    ent_sep = defaultdict(empty_sep)
    ent_den = defaultdict(empty_den)
    ent_sp = defaultdict(empty_sp)

    def add_into(dst_h, dst_s, dst_d, dst_sp, h, s, d, sp):
        dst_h["hosp"] += h["hosp"]
        dst_h["clin"] += h["clin"]
        dst_h["apoyo"] += h["apoyo"]
        dst_h["asist"] += h["asist"]
        for k, v in h["inst"].items():
            dst_h["inst"][k] += v
        for i in range(3):
            dst_h["nivel"][i] += h["nivel"][i]
        for k in dst_s:
            dst_s[k] += s.get(k, 0)
        for k in dst_d:
            dst_d[k] += d[k]
        if "precomputed" not in sp:
            dst_sp["popGeo"] += sp["popGeo"]
            dst_sp["locCount"] += sp["locCount"]
            dst_sp["sumDistHosp"] += sp["sumDistHosp"]
            dst_sp["sumDistHealth"] += sp["sumDistHealth"]
            dst_sp["sumDistEsc"] += sp["sumDistEsc"]
            for i in range(5):
                dst_sp["covHealth"][i] += sp["covHealth"][i]
                dst_sp["covHosp"][i] += sp["covHosp"][i]
            for i in range(4):
                dst_sp["covEsc"][i] += sp["covEsc"][i]

    mun_records = {}
    ce_conf_total_muns = 0
    ce_unavail_muns = 0
    for cve in all_mun_keys:
        ent = cve[:2]
        pob = mun_pop.get(cve)
        h = mun_health[cve]
        s = mun_sep[cve]
        c = ce_data[cve]
        d = mun_denue[cve]
        sp = mun_spatial[cve]
        mname = mun_names.get(cve) or f"Municipio {cve}"
        ename = ENT_NAMES[ent]

        rec = build_summary_record(cve, mname, ename, pob, h, s, c, d, sp)
        if rec["ceStatus"] == "confidential":
            ce_conf_total_muns += 1
        elif rec["ceStatus"] == "unavailable":
            ce_unavail_muns += 1
        mun_records[cve] = rec

        for target in (ent, "00"):
            if pob is not None and pob > 0:
                ent_pop[target] += pob
            add_into(ent_hlth[target], ent_sep[target], ent_den[target], ent_sp[target], h, s, d, sp)

    nac_ent_units = {}
    for cve in ["00"] + [f"{i:02d}" for i in range(1, 33)]:
        sp_ent = nac_ent_precomputed_sp[cve] if (nac_ent_precomputed_sp and cve in nac_ent_precomputed_sp) else ent_sp[cve]
        nac_ent_units[cve] = build_summary_record(
            cve, ENT_NAMES[cve], ENT_NAMES[cve],
            ent_pop[cve], ent_hlth[cve], ent_sep[cve], ce_data[cve], ent_den[cve], sp_ent
        )

    # Clear stale tiles before writing fresh 2° x 2° spatial tiles
    for old_tile in glob.glob(os.path.join(TILES_DIR, "t_*.json")):
        try:
            os.remove(old_tile)
        except OSError:
            pass

    # Merge spatial tiles across all 6 categories and write optimized per-tile JSONs
    all_tile_keys = sorted(
        set(clues_tiles.keys()) | set(sep_tiles.keys()) | set(denue_tiles.keys()) | set(tile_loc_pop.keys())
    )
    tile_index = []
    total_points_tiles = 0
    total_bytes_tiles = 0

    for tk in all_tile_keys:
        parts = tk.split("_")
        lat_f, lon_f = int(parts[1]), int(parts[2])
        pts = clues_tiles.get(tk, []) + sep_tiles.get(tk, []) + denue_tiles.get(tk, [])
        locs = tile_loc_pop.get(tk, [])
        if not pts and not locs:
            continue
        counts = {k: 0 for k in CAT_KEYS}
        for p in pts:
            counts[CAT_KEYS[p[2]]] += 1
        tile_obj = {
            "id": tk,
            "bbox": [lat_f, lon_f, lat_f + TILE_DEG, lon_f + TILE_DEG],
            "points": pts,
            "locs": locs,
        }
        tpath = os.path.join(TILES_DIR, f"{tk}.json")
        raw_txt = json.dumps(tile_obj, ensure_ascii=False, separators=(",", ":"))
        with open(tpath, "w", encoding="utf-8") as f:
            f.write(raw_txt)
        sz = len(raw_txt.encode("utf-8"))
        total_bytes_tiles += sz
        total_points_tiles += len(pts)
        tile_index.append({
            "id": tk,
            "bbox": [lat_f, lon_f, lat_f + TILE_DEG, lon_f + TILE_DEG],
            "center": [round(lat_f + TILE_DEG / 2.0, 2), round(lon_f + TILE_DEG / 2.0, 2)],
            "counts": counts,
            "total": len(pts),
            "locs": len(locs),
            "bytes": sz,
        })

    # Write compact municipios.json
    mun_out = {
        "count": len(mun_records),
        "healthRadiiKm": [1, 3, 5, 10, 15],
        "hospRadiiKm": [5, 10, 15, 25, 50],
        "escRadiiKm": [1, 3, 5, 10],
        "units": mun_records,
    }
    with open(os.path.join(OUT_DIR, "municipios.json"), "w", encoding="utf-8") as f:
        json.dump(mun_out, f, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(OUT_DIR, "nacional_entidades.json"), "w", encoding="utf-8") as f:
        json.dump({
            "healthRadiiKm": [1, 3, 5, 10, 15],
            "hospRadiiKm": [5, 10, 15, 25, 50],
            "escRadiiKm": [1, 3, 5, 10],
            "units": nac_ent_units,
        }, f, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(OUT_DIR, "tile_index.json"), "w", encoding="utf-8") as f:
        json.dump({
            "tileDeg": TILE_DEG,
            "categories": CAT_KEYS,
            "tileCount": len(tile_index),
            "totalPoints": total_points_tiles,
            "totalBytes": total_bytes_tiles,
            "tiles": tile_index,
        }, f, ensure_ascii=False, separators=(",", ":"))

    nac = nac_ent_units["00"]
    manifest = {
        "schemaVersion": "1.1.0",
        "sourceId": "infraestructura_servicios_economia",
        "title": "Infraestructura, servicios y actividad económica (DENUE · CLUES · SEP · CE 2024)",
        "institutions": [
            "INEGI (DENUE 11/2026 y Censos Económicos 2024, ref. económica 2023)",
            "Secretaría de Salud / DGIS (Catálogo CLUES 2026-11)",
            "Secretaría de Educación Pública — SEP (Catálogo Nacional de Centros de Trabajo)",
        ],
        "officialUrls": {
            "denue": "https://www.inegi.org.mx/app/mapa/denue/",
            "clues": "https://www.dgis.salud.gob.mx/contenidos/intercambio/clues_gobmx.html",
            "sep": "https://www.planeacion.sep.gob.mx/",
            "censosEconomicos": "https://www.inegi.org.mx/programas/ce/2024/",
        },
        "referencePeriod": "CLUES 2026-11 · SEP CCT (corte abierto 2018-02) · DENUE 11/2026 · Censos Económicos 2024 (ref. económica 2023) · ITER 2020 (población base)",
        "entityCount": 32,
        "municipalityCount": len(mun_records),
        "tileCount": len(tile_index),
        "totalGeoreferencedPoints": total_points_tiles,
        "totalTilesSizeMb": round(total_bytes_tiles / (1024 * 1024), 2),
        "nationalTotals": {
            "poblacionBase2020": nac["pob"],
            "hospitalesClues": nac["hosp"],
            "clinicasClues": nac["clin"],
            "saludTotalClues": nac["saludTot"],
            "escuelasSepCct": nac["escTot"],
            "escuelasSepPublicas": nac["escPub"],
            "escuelasSepPrivadas": nac["escPriv"],
            "escuelasSepSostNoEsp": nac["escSostNoEsp"],
            "plantelesSepGeoref": sep_campuses,
            "denueComercioUniverso": denue_univ.get("comercio", 0),
            "denueIndustriaUniverso": denue_univ.get("industria", 0),
            "denueServiciosUniverso": denue_univ.get("servicios", 0),
            "ce2024UnidadesEconomicas": nac["ceUe"],
            "ce2024PersonalOcupado": nac["cePo"],
            "ce2024ValorAgregadoMdp": nac["ceVacb"],
            "ce2024MunicipiosTotalConfidencial": ce_conf_total_muns,
            "ce2024MunicipiosSinPublicacion": ce_unavail_muns,
            "escuelasPorMilHab": nac["escX1k"],
            "saludPorDiezMilHab": nac["saludX10k"],
            "distMediaHospKm": nac["distHospKm"],
            "distMediaSaludKm": nac["distSaludKm"],
            "distMediaEscKm": nac["distEscKm"],
            "coberturaSalud5kmPct": nac["covSalud"][2],
            "coberturaHosp15kmPct": nac["covHosp"][2],
            "coberturaEsc3kmPct": nac["covEsc"][1],
            "iterLocalidadesEvaluadas": iter_locs,
        },
        "pointLayerCoverage": {
            "hospitales": f"100% de hospitales CLUES en operación georreferenciados ({hosp_geo_count:,})",
            "clinicas": f"100% de clínicas y centros de salud CLUES en operación georreferenciados ({clin_geo_count:,})",
            "escuelas": f"100% de planteles escolares SEP activos georreferenciados ({sep_campuses:,} inmuebles que agrupan {sep_esc:,} CCT; 48 CCT con sostenimiento no especificado clasificados por separado)",
            "comercio": f"Muestra estratificada DENUE 11/2026 ({denue_kept.get('comercio',0):,} unidades medianas/grandes y cobertura en todos los municipios; totales municipales usan 100% universo: {denue_univ.get('comercio',0):,})",
            "industria": f"Muestra estratificada DENUE 11/2026 ({denue_kept.get('industria',0):,} unidades medianas/grandes y cobertura en todos los municipios; totales municipales usan 100% universo: {denue_univ.get('industria',0):,})",
            "servicios": f"Muestra estratificada DENUE 11/2026 ({denue_kept.get('servicios',0):,} unidades medianas/grandes y cobertura en todos los municipios; totales municipales usan 100% universo: {denue_univ.get('servicios',0):,})",
        },
        "methodologicalNotes": [
            "Todas las distancias se calculan mediante fórmula geodésica en línea recta (Haversine sobre esfera WGS84) entre localidades habitadas del ITER 2020 (o punto seleccionado en el mapa) y los establecimientos oficiales más cercanos. NO deben interpretarse como distancias viales ni tiempos reales de desplazamiento por carretera.",
            "La cobertura poblacional por áreas de influencia (buffers de 1, 3, 5, 10, 15, 25 y 50 km) constituye una aproximación euclidiana/geodésica sobre los centroides de 189,432 localidades habitadas del Censo 2020 y no considera barreras físicas, orografía, red carretera ni capacidad instalada.",
            "Para evitar la carga simultánea de millones de establecimientos en el navegador y operar sin API Key, las capas puntuales se particionan en teselas espaciales optimizadas de 2° × 2° cargadas dinámicamente según la extensión cartográfica visible, con agrupamiento espacial automático por nivel de zoom.",
            "Los indicadores económicos provienen de los Censos Económicos 2024 (INEGI, resultados definitivos con periodo de referencia económica 2023) y del universo completo de DENUE 11/2026, CLUES 2026-11 y SEP CCT. Los valores protegidos por confidencialidad estadística (Art. 38 de la Ley del SNIEG) y los municipios sin publicación se preservan como null y nunca se convierten a cero; los totales estatal y nacional provienen directamente de las filas agregadas oficiales del INEGI.",
            "En el Catálogo Nacional de Centros de Trabajo (SEP), los 48 centros escolares activos con sostenimiento vacío/no especificado se registran de forma independiente (escSostNoEsp) sin imputarlos como públicos ni privados. Los 9 municipios creados tras el Censo 2020 (MG 2024/2025) conservan población base ITER 2020 y tasas poblacionales como null sin redistribuciones artificiales.",
        ],
    }
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    log(f"COMPLETADO en {time.time() - t0:.1f}s!")
    log(f"  Nacional: Pob={nac['pob']:,} | Hosp={nac['hosp']:,} | Clin={nac['clin']:,} | Esc={nac['escTot']:,} (Pub={nac['escPub']:,}, Priv={nac['escPriv']:,}, NoEsp={nac['escSostNoEsp']:,}) | CE2024 UE={nac['ceUe']:,} | PO={nac['cePo']:,}")
    log(f"  Tasas nac: Esc/1k={nac['escX1k']} | Salud/10k={nac['saludX10k']} | DistHosp={nac['distHospKm']}km | DistSalud={nac['distSaludKm']}km | DistEsc={nac['distEscKm']}km")
    log(f"  Cobertura nac: Salud<=5km={nac['covSalud'][2]}% | Hosp<=15km={nac['covHosp'][2]}% | Esc<=3km={nac['covEsc'][1]}%")
    log(f"  Teselas: {len(tile_index)} archivos, {total_points_tiles:,} puntos totales, {total_bytes_tiles/(1024*1024):.2f} MB total.")


def load_from_staging(staging_root=os.path.join("data_staging", "infraestructura")):
    """Load all 4 recovered official datasets + verified ITER 2020 spatial layer from persistent staging (zero downloads)."""
    log(f"Integrando desde respaldos persistentes en {staging_root} (0 descargas)...")

    def _empty_h():
        return {"hosp": 0, "clin": 0, "apoyo": 0, "asist": 0, "inst": defaultdict(int), "nivel": [0, 0, 0]}

    def _empty_s():
        return {"total": 0, "pub": 0, "priv": 0, "sostNoEsp": 0, "basica": 0, "mediaSup": 0, "superior": 0, "otros": 0, "inmuebles": 0}

    def _empty_d():
        return {"comercio": 0, "industria": 0, "servicios": 0}

    # 1. CLUES
    mun_health = defaultdict(_empty_h)
    with open(os.path.join(staging_root, "clues", "clues_municipios.json"), encoding="utf-8") as f:
        clues_raw = json.load(f)
    for k, v in clues_raw.items():
        st = mun_health[k]
        st["hosp"] = v["hosp"]
        st["clin"] = v["clinConsultaExterna"]
        st["apoyo"] = v["apoyo"]
        st["asist"] = v["asistenciaSocial"]
        inst = v["saludInst"]
        st["inst"]["SSA_IMSSB"] = inst["ssaImssb"]
        st["inst"]["IMSS"] = inst["imss"]
        st["inst"]["ISSSTE"] = inst["issste"]
        st["inst"]["PRIV"] = inst["priv"]
        st["inst"]["OTRAS"] = inst["otras"]
        st["nivel"] = list(v["saludNivel"])
    with open(os.path.join(staging_root, "clues", "clues_tile_points.json"), encoding="utf-8") as f:
        clues_tiles = json.load(f)
    with open(os.path.join(staging_root, "clues", "clues_summary.json"), encoding="utf-8") as f:
        clues_sum = json.load(f)
    hosp_geo_count = clues_sum["hospitalesGeorreferenciados"]
    clin_geo_count = clues_sum["clinicasGeorreferenciadas"]

    # 2. SEP
    mun_sep = defaultdict(_empty_s)
    with open(os.path.join(staging_root, "sep", "sep_municipios.json"), encoding="utf-8") as f:
        sep_raw = json.load(f)
    for k, v in sep_raw.items():
        mun_sep[k] = {
            "total": v["escTot"],
            "pub": v["escPub"],
            "priv": v["escPriv"],
            "sostNoEsp": v.get("escSostNoEsp", 0),
            "basica": v["escBasica"],
            "mediaSup": v["escMediaSup"],
            "superior": v["escSuperior"],
            "otros": v.get("escOtros", 0),
            "inmuebles": v["escInmuebles"],
        }
    with open(os.path.join(staging_root, "sep", "sep_tile_points.json"), encoding="utf-8") as f:
        sep_tiles = json.load(f)
    with open(os.path.join(staging_root, "sep", "sep_summary.json"), encoding="utf-8") as f:
        sep_sum = json.load(f)
    sep_esc = sep_sum["nationalIndicators"]["escTot"]
    sep_campuses = sep_sum["nationalIndicators"]["escInmueblesGeoref"]

    # 3. CE 2024
    ce_data = defaultdict(_empty_ce_record)
    with open(os.path.join(staging_root, "ce2024", "ce2024_nacional_entidades.json"), encoding="utf-8") as f:
        for k, v in json.load(f)["units"].items():
            ce_data[k] = v
    with open(os.path.join(staging_root, "ce2024", "ce2024_municipios.json"), encoding="utf-8") as f:
        for k, v in json.load(f)["units"].items():
            ce_data[k] = v

    # 4. DENUE
    mun_denue = defaultdict(_empty_d)
    with open(os.path.join(staging_root, "denue", "denue_municipios.json"), encoding="utf-8") as f:
        den_raw = json.load(f)
    for k, v in den_raw.items():
        mun_denue[k] = {
            "comercio": v["denCom"],
            "industria": v["denInd"],
            "servicios": v["denServ"],
        }
    with open(os.path.join(staging_root, "denue", "denue_tile_points.json"), encoding="utf-8") as f:
        denue_tiles = json.load(f)
    with open(os.path.join(staging_root, "denue", "denue_summary.json"), encoding="utf-8") as f:
        den_sum = json.load(f)
    denue_univ = {
        "comercio": den_sum["universeTotals"]["comercio"],
        "industria": den_sum["universeTotals"]["industria"],
        "servicios": den_sum["universeTotals"]["servicios"],
    }
    denue_kept = {
        "comercio": den_sum["stratifiedMapSample"]["keptByCategory"]["comercio"],
        "industria": den_sum["stratifiedMapSample"]["keptByCategory"]["industria"],
        "servicios": den_sum["stratifiedMapSample"]["keptByCategory"]["servicios"],
    }

    # 5. Verified ITER 2020 spatial layer
    with open(os.path.join(staging_root, "iter2020", "iter_spatial_verified.json"), encoding="utf-8") as f:
        iter_ver = json.load(f)
    mun_pop = {}
    mun_names = {}
    mun_spatial = defaultdict(lambda: {
        "precomputed": True,
        "distHospKm": None, "distSaludKm": None, "distEscKm": None,
        "covSalud": [None] * 5, "covHosp": [None] * 5, "covEsc": [None] * 4,
    })
    for k, v in iter_ver["munSpatial"].items():
        if v["pob"] is not None:
            mun_pop[k] = v["pob"]
        if v.get("name"):
            mun_names[k] = v["name"]
        mun_spatial[k] = {
            "precomputed": True,
            "distHospKm": v["distHospKm"],
            "distSaludKm": v["distSaludKm"],
            "distEscKm": v["distEscKm"],
            "covSalud": v["covSalud"],
            "covHosp": v["covHosp"],
            "covEsc": v["covEsc"],
        }
    nac_ent_precomputed_sp = {
        k: {
            "precomputed": True,
            "distHospKm": v["distHospKm"],
            "distSaludKm": v["distSaludKm"],
            "distEscKm": v["distEscKm"],
            "covSalud": v["covSalud"],
            "covHosp": v["covHosp"],
            "covEsc": v["covEsc"],
        }
        for k, v in iter_ver["nacEntSpatial"].items()
    }
    tile_loc_pop = iter_ver["tileLocs"]
    iter_locs = iter_ver["iterLocalidadesEvaluadas"]

    return (
        mun_health, clues_tiles, hosp_geo_count, clin_geo_count,
        mun_sep, sep_tiles, sep_esc, sep_campuses,
        ce_data,
        mun_denue, denue_tiles, denue_univ, denue_kept,
        mun_pop, mun_names, mun_spatial, nac_ent_precomputed_sp, tile_loc_pop, iter_locs,
    )


if __name__ == "__main__":
    main(from_staging="--from-staging" in sys.argv)

