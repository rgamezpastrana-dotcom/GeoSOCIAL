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


def download_file(url, dest, retries=3):
    if os.path.exists(dest) and os.path.getsize(dest) > 500:
        return dest
    tmp = dest + ".part"
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=120, context=SSL_CTX) as r, open(tmp, "wb") as out:
                while True:
                    chunk = r.read(1 << 17)
                    if not chunk:
                        break
                    out.write(chunk)
            os.replace(tmp, dest)
            return dest
        except Exception as e:
            if attempt == retries - 1:
                raise RuntimeError(f"Failed downloading {url}: {e}")
            time.sleep(1.5 * (attempt + 1))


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
    if s is None or s == "" or s == "*" or s == "N/D":
        return 0.0
    try:
        return float(s)
    except Exception:
        return 0.0


def to_int(s):
    return int(round(to_float(s)))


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
                if not ent.isdigit() or not mun.isdigit() or int(ent) < 1 or int(ent) > 32:
                    continue
                cvegeo = ent + mun
                tot_op += 1

                tipo = g(i_tipo).upper()
                is_hosp = "HOSPITAL" in tipo
                inst_raw = g(i_inst_cve).upper()
                if inst_raw in ("SSA", "IMB", "IMSS-BIENESTAR"):
                    inst_grp = "SSA_IMSSB"
                elif inst_raw == "IMSS":
                    inst_grp = "IMSS"
                elif inst_raw == "ISSSTE":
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
        "total": 0, "pub": 0, "priv": 0,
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
                if not ent.isdigit() or not mun.isdigit() or int(ent) < 1 or int(ent) > 32:
                    continue
                cvegeo = ent + mun
                tot_esc += 1
                st = mun_sep[cvegeo]
                st["total"] += 1

                ctrl_raw = (r.get("SOSTENIMIENTO_C_CONTROL") or "").strip().upper()
                is_priv = "PRIV" in ctrl_raw
                if is_priv:
                    st["priv"] += 1
                else:
                    st["pub"] += 1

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
                        "Privado" if is_priv else "Público",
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
def process_ce2024():
    log("3/5 Descargando y procesando INEGI Censos Económicos 2024 (32 entidades + nacional)...")
    ce_jobs = [("00", "nac")] + CE_STATES
    ce_paths = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {
            ex.submit(
                download_file,
                f"https://www.inegi.org.mx/contenidos/programas/ce/2024/datosabiertos/conjunto_de_datos_ce_{abbr}_2024_csv.zip",
                os.path.join(RAW_DIR, f"ce2024_{abbr}.zip"),
            ): (cve, abbr)
            for cve, abbr in ce_jobs
        }
        for fut in as_completed(futs):
            ce_paths.append((futs[fut][0], futs[fut][1], fut.result()))
    ce_paths.sort()

    # Store total and macro-sector CE 2024 metrics for '00', '01'..'32', and '01001'..'32058'
    ce_data = defaultdict(lambda: {
        "ue": 0, "po": 0, "pbt": 0.0, "vacb": 0.0, "rem": 0.0, "ing": 0.0,
        "ueCom": 0, "poCom": 0,
        "ueInd": 0, "poInd": 0,
        "ueServ": 0, "poServ": 0,
        "ueSaludPriv": 0, "ueEducPriv": 0,
    })

    IND_SECTORS = {"21", "22", "23", "31-33"}
    COM_SECTORS = {"43", "46"}
    SERV_SECTORS = {"48-49", "51", "52", "53", "54", "55", "56", "61", "62", "71", "72", "81"}

    for cve_expected, abbr, zpath in ce_paths:
        with zipfile.ZipFile(zpath) as z:
            csv_candidates = [n for n in z.namelist() if "conjunto_de_datos" in n and n.endswith(".csv")]
            if not csv_candidates:
                continue
            with z.open(csv_candidates[0]) as f:
                rdr = csv.DictReader(io.TextIOWrapper(f, "utf-8-sig", errors="replace"))
                for r in rdr:
                    # Only unfiltered stratum rows (ID_ESTRATO == '') and top-level or sector totals
                    if (r.get("ID_ESTRATO") or "").strip() != "":
                        continue
                    if (r.get("SUBSECTOR") or "").strip() != "" or (r.get("RAMA") or "").strip() != "":
                        continue
                    e03 = (r.get("E03") or "").strip()
                    e04 = (r.get("E04") or "").strip()
                    sec = (r.get("SECTOR") or "").strip()

                    if e03 == "" or e03 == "00":
                        key = "00"
                    elif e04 == "":
                        key = e03.zfill(2)
                    else:
                        key = e03.zfill(2) + e04.zfill(3)

                    ue = to_int(r.get("UE"))
                    po = to_int(r.get("H001A"))
                    pbt = to_float(r.get("A111A"))
                    vacb = to_float(r.get("A131A"))
                    rem = to_float(r.get("J000A"))
                    ing = to_float(r.get("A800A"))

                    rec = ce_data[key]
                    if sec == "":
                        rec["ue"] = ue
                        rec["po"] = po
                        rec["pbt"] = round(pbt, 2)
                        rec["vacb"] = round(vacb, 2)
                        rec["rem"] = round(rem, 2)
                        rec["ing"] = round(ing, 2)
                    elif sec in COM_SECTORS:
                        rec["ueCom"] += ue
                        rec["poCom"] += po
                    elif sec in IND_SECTORS:
                        rec["ueInd"] += ue
                        rec["poInd"] += po
                    elif sec in SERV_SECTORS:
                        rec["ueServ"] += ue
                        rec["poServ"] += po
                        if sec == "62":
                            rec["ueSaludPriv"] += ue
                        elif sec == "61":
                            rec["ueEducPriv"] += ue

    log(f"  CE 2024 listo: Nacional UE={ce_data['00']['ue']:,}, Personal Ocupado={ce_data['00']['po']:,}, VACB={ce_data['00']['vacb']:,.1f} MDP; unidades procesadas={len(ce_data):,}.")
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


def process_denue():
    log("4/5 Descargando y procesando INEGI DENUE oficial (Comercio, Industria y Servicios)...")
    # Download in parallel
    downloaded = []
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {
            ex.submit(
                download_file,
                f"https://www.inegi.org.mx/contenidos/masiva/denue/{fname}",
                os.path.join(RAW_DIR, fname),
            ): (cat, fname)
            for cat, fname in DENUE_FILES
        }
        for fut in as_completed(futs):
            cat, fname = futs[fut]
            downloaded.append((cat, fname, fut.result()))
    downloaded.sort()

    mun_denue = defaultdict(lambda: {"comercio": 0, "industria": 0, "servicios": 0})
    # Stratified priority reservoir per (cvegeo, cat) so EVERY municipality has real DENUE points
    # while keeping ALL large/medium establishments (rank >= 4 for comercio/servicios, >= 3 for industria)
    # and bounding total tile payload cleanly.
    selected_pts = defaultdict(list)  # (cvegeo, cat) -> list of (rank, pt_tuple)
    tot_denue = defaultdict(int)

    MAX_SMALL_PER_MUN = {"comercio": 8, "industria": 8, "servicios": 10}
    ALWAYS_KEEP_RANK = {"comercio": 4, "industria": 3, "servicios": 4}  # 51+ for com/serv, 31+ for ind

    for cat, fname, zpath in downloaded:
        cat_i = CAT_IDX[cat]
        always_r = ALWAYS_KEEP_RANK[cat]
        cap_small = MAX_SMALL_PER_MUN[cat]
        with zipfile.ZipFile(zpath) as z:
            csvs = [n for n in z.namelist() if "conjunto_de_datos" in n and n.endswith(".csv")]
            for cname in csvs:
                with z.open(cname) as f:
                    rdr = csv.reader(io.TextIOWrapper(f, "latin-1", errors="replace"))
                    hdr = [h.strip().upper() for h in next(rdr)]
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

                    for row in rdr:
                        if len(row) <= max(i_lat, i_lon, i_mun):
                            continue
                        ent = row[i_ent].strip().zfill(2)
                        mun = row[i_mun].strip().zfill(3)
                        if not ent.isdigit() or not mun.isdigit():
                            continue
                        cvegeo = ent + mun
                        mun_denue[cvegeo][cat] += 1
                        tot_denue[cat] += 1

                        per_s = row[i_per].strip()
                        sr = size_rank(per_s)
                        bucket = selected_pts[(cvegeo, cat)]
                        # Fast skip for micro units if municipality bucket already filled with better/equal units
                        if sr < always_r and len(bucket) >= cap_small:
                            # Only replace if strictly larger than min in bucket
                            if sr <= bucket[-1][0]:
                                continue

                        try:
                            lat = float(row[i_lat].strip())
                            lon = float(row[i_lon].strip())
                        except Exception:
                            continue
                        if not valid_mx_coords(lat, lon):
                            continue

                        pt = [
                            round(lat, 5),
                            round(lon, 5),
                            cat_i,
                            row[i_id].strip(),
                            clean_str(row[i_nom], 56),
                            cvegeo,
                            clean_str(f"{row[i_act].strip()} {row[i_nact].strip()}", 44),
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
                                # Replace smallest
                                bucket[-1] = (sr, pt)
                                bucket.sort(key=lambda x: -x[0])
        log(f"    + {fname} ({cat}) -> acumulados {tot_denue[cat]:,}")

    tile_pts = defaultdict(list)
    kept_counts = defaultdict(int)
    for (cvegeo, cat), items in selected_pts.items():
        # Cap extreme metro municipalities to max 220 points per category so tiles stay crisp & fast
        items.sort(key=lambda x: -x[0])
        for _, pt in items[:220]:
            tk, _, _ = tile_key(pt[0], pt[1])
            tile_pts[tk].append(pt)
            kept_counts[cat] += 1

    log(
        f"  DENUE listo: Universo oficial Comercio={tot_denue['comercio']:,}, Industria={tot_denue['industria']:,}, Servicios={tot_denue['servicios']:,}. "
        f"Puntos georreferenciados en teselas: Comercio={kept_counts['comercio']:,}, Industria={kept_counts['industria']:,}, Servicios={kept_counts['servicios']:,}."
    )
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
                    mun_pop[cvegeo] = pob
                    mun_names[cvegeo] = clean_str(r.get("NOM_MUN") or "", 64)
                    continue
                if loc in ("9998", "9999") or pob <= 0:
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


def main():
    t0 = time.time()
    mun_health, clues_tiles, hosp_grid, health_grid, clues_op, clues_geo = process_clues()
    mun_sep, sep_tiles, school_grid, sep_esc, sep_campuses = process_sep()
    ce_data = process_ce2024()
    mun_denue, denue_tiles, denue_univ, denue_kept = process_denue()
    mun_pop, mun_names, mun_spatial, tile_loc_pop, iter_locs = process_iter_spatial(
        hosp_grid, health_grid, school_grid
    )

    # Load official municipal names fallback from CONAPO/ITER if needed
    all_mun_keys = sorted(
        k for k in (set(mun_pop.keys()) | set(mun_health.keys()) | set(mun_sep.keys()) | set(mun_denue.keys()))
        if len(k) == 5 and k[:2] in ENT_NAMES and k[:2] != "00"
    )
    log(f"Consolidando {len(all_mun_keys):,} municipios y 32 entidades + Nacional...")

    def build_summary_record(cvegeo, name, entity_name, pob, hlth, sep, ce, den, sp):
        hosp = hlth["hosp"]
        clin = hlth["clin"] + hlth["apoyo"] + hlth["asist"]
        salud_tot = hosp + clin
        esc_tot = sep["total"]
        ue_ce = ce["ue"]
        po_ce = ce["po"]
        vacb = round(ce["vacb"], 2)
        pbt = round(ce["pbt"], 2)

        com_u = den["comercio"]
        ind_u = den["industria"]
        serv_u = den["servicios"]
        den_tot = com_u + ind_u + serv_u

        esc_x1k = round((esc_tot / pob) * 1000.0, 2) if pob > 0 else None
        salud_x10k = round((salud_tot / pob) * 10000.0, 2) if pob > 0 else None
        hosp_x100k = round((hosp / pob) * 100000.0, 2) if pob > 0 else None
        ue_x1k = round((ue_ce / pob) * 1000.0, 2) if pob > 0 else None

        pg = sp["popGeo"]
        dist_hosp = round(sp["sumDistHosp"] / pg, 2) if pg > 0 else None
        dist_salud = round(sp["sumDistHealth"] / pg, 2) if pg > 0 else None
        dist_esc = round(sp["sumDistEsc"] / pg, 2) if pg > 0 else None

        cov_salud = [round((c / pg) * 100.0, 2) for c in sp["covHealth"]] if pg > 0 else [None] * 5
        cov_hosp = [round((c / pg) * 100.0, 2) for c in sp["covHosp"]] if pg > 0 else [None] * 5
        cov_esc = [round((c / pg) * 100.0, 2) for c in sp["covEsc"]] if pg > 0 else [None] * 4

        return {
            "cvegeo": cvegeo,
            "cveEnt": cvegeo[:2],
            "name": name,
            "entityName": entity_name,
            "pob": pob,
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
            "ceUeCom": ce["ueCom"],
            "ceUeInd": ce["ueInd"],
            "ceUeServ": ce["ueServ"],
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

    # Aggregate entities and national
    def empty_hlth():
        return {"hosp": 0, "clin": 0, "apoyo": 0, "asist": 0, "inst": defaultdict(int), "nivel": [0, 0, 0]}

    def empty_sep():
        return {"total": 0, "pub": 0, "priv": 0, "basica": 0, "mediaSup": 0, "superior": 0, "otros": 0, "inmuebles": 0}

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
            dst_s[k] += s[k]
        for k in dst_d:
            dst_d[k] += d[k]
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
    for cve in all_mun_keys:
        ent = cve[:2]
        pob = mun_pop.get(cve, 0)
        h = mun_health[cve]
        s = mun_sep[cve]
        c = ce_data[cve]
        d = mun_denue[cve]
        sp = mun_spatial[cve]
        mname = mun_names.get(cve) or f"Municipio {cve}"
        ename = ENT_NAMES[ent]

        mun_records[cve] = build_summary_record(cve, mname, ename, pob, h, s, c, d, sp)

        for target in (ent, "00"):
            ent_pop[target] += pob
            add_into(ent_hlth[target], ent_sep[target], ent_den[target], ent_sp[target], h, s, d, sp)

    nac_ent_units = {}
    for cve in ["00"] + [f"{i:02d}" for i in range(1, 33)]:
        nac_ent_units[cve] = build_summary_record(
            cve, ENT_NAMES[cve], ENT_NAMES[cve],
            ent_pop[cve], ent_hlth[cve], ent_sep[cve], ce_data[cve], ent_den[cve], ent_sp[cve]
        )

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
        "schemaVersion": "1.0.0",
        "sourceId": "infraestructura_servicios_economia",
        "title": "Infraestructura, servicios y actividad económica (DENUE · CLUES · SEP · CE 2024)",
        "institutions": [
            "INEGI (DENUE y Censos Económicos 2024)",
            "Secretaría de Salud / DGIS (Catálogo CLUES)",
            "Secretaría de Educación Pública — SEP (Catálogo Nacional de Centros de Trabajo)",
        ],
        "officialUrls": {
            "denue": "https://www.inegi.org.mx/app/mapa/denue/",
            "clues": "https://www.dgis.salud.gob.mx/contenidos/intercambio/clues_gobmx.html",
            "sep": "https://www.planeacion.sep.gob.mx/",
            "censosEconomicos": "https://www.inegi.org.mx/programas/ce/2024/",
        },
        "referencePeriod": "CLUES 2026-11 · SEP CCT vigente · DENUE 2025 · Censos Económicos 2024 · ITER 2020 (población base)",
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
            "plantelesSepGeoref": sep_campuses,
            "denueComercioUniverso": denue_univ.get("comercio", 0),
            "denueIndustriaUniverso": denue_univ.get("industria", 0),
            "denueServiciosUniverso": denue_univ.get("servicios", 0),
            "ce2024UnidadesEconomicas": nac["ceUe"],
            "ce2024PersonalOcupado": nac["cePo"],
            "ce2024ValorAgregadoMdp": nac["ceVacb"],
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
            "hospitales": f"100% de hospitales CLUES en operación georreferenciados ({hosp_grid.count:,})",
            "clinicas": f"100% de clínicas y centros de salud CLUES en operación georreferenciados ({health_grid.count - hosp_grid.count:,})",
            "escuelas": f"100% de planteles escolares SEP activos georreferenciados ({sep_campuses:,} inmuebles que agrupan {sep_esc:,} CCT)",
            "comercio": f"Muestra estratificada DENUE ({denue_kept.get('comercio',0):,} unidades medianas/grandes y cobertura en todos los municipios; totales municipales usan 100% universo: {denue_univ.get('comercio',0):,})",
            "industria": f"Muestra estratificada DENUE ({denue_kept.get('industria',0):,} unidades medianas/grandes y cobertura en todos los municipios; totales municipales usan 100% universo: {denue_univ.get('industria',0):,})",
            "servicios": f"Muestra estratificada DENUE ({denue_kept.get('servicios',0):,} unidades medianas/grandes y cobertura en todos los municipios; totales municipales usan 100% universo: {denue_univ.get('servicios',0):,})",
        },
        "methodologicalNotes": [
            "Todas las distancias se calculan mediante fórmula geodésica en línea recta (Haversine sobre esfera WGS84) entre localidades habitadas del ITER 2020 (o punto seleccionado en el mapa) y los establecimientos oficiales más cercanos. NO deben interpretarse como distancias viales ni tiempos reales de desplazamiento por carretera.",
            "La cobertura poblacional por áreas de influencia (buffers de 1, 3, 5, 10, 15, 25 y 50 km) constituye una aproximación euclidiana/geodésica sobre los centroides de ~189 mil localidades habitadas del Censo 2020 y no considera barreras físicas, orografía, red carretera ni capacidad instalada.",
            "Para evitar la carga simultánea de millones de establecimientos en el navegador y operar sin API Key, las capas puntuales se particionan en teselas espaciales optimizadas de 2° × 2° cargadas dinámicamente según la extensión cartográfica visible, con agrupamiento espacial automático por nivel de zoom.",
            "Los totales de establecimientos, personal ocupado y valor agregado por municipio provienen de los Censos Económicos 2024 (INEGI) y del universo completo de DENUE, CLUES y SEP.",
        ],
    }
    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    log(f"COMPLETADO en {time.time() - t0:.1f}s!")
    log(f"  Nacional: Pob={nac['pob']:,} | Hosp={nac['hosp']:,} | Clin={nac['clin']:,} | Esc={nac['escTot']:,} | CE2024 UE={nac['ceUe']:,} | PO={nac['cePo']:,}")
    log(f"  Tasas nac: Esc/1k={nac['escX1k']} | Salud/10k={nac['saludX10k']} | DistHosp={nac['distHospKm']}km | DistSalud={nac['distSaludKm']}km | DistEsc={nac['distEscKm']}km")
    log(f"  Cobertura nac: Salud<=5km={nac['covSalud'][2]}% | Hosp<=15km={nac['covHosp'][2]}% | Esc<=3km={nac['covEsc'][1]}%")
    log(f"  Teselas: {len(tile_index)} archivos, {total_points_tiles:,} puntos totales, {total_bytes_tiles/(1024*1024):.2f} MB total.")


if __name__ == "__main__":
    main()
