#!/usr/bin/env python3
"""
ETL oficial de Estadísticas Vitales y Dinámica Poblacional — INEGI (2019–2025)
Fuentes oficiales:
  - Estadística de Nacimientos Registrados (ENR): 2019–2025
  - Estadísticas de Defunciones Registradas (EDR): 2019–2025
  - Estadística de Matrimonios (EMAT): 2019–2025
  - Estadística de Divorcios (ED): 2019–2025
  - Denominadores poblacionales oficiales a mitad de año: CONAPO 2019–2025 (SGCONAPO 2024)

Genera archivos JSON optimizados en /public/data/vitales/:
  - manifest.json
  - nacional_entidades.json
  - municipios_series.json
  - anual/mun_{year}.json (2019..2025)
"""

import csv
import glob
import io
import json
import math
import os
import sys
import time
import urllib.request
import zipfile
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
RAW_DIR = '/tmp/vitales_raw'
OUT_DIR = os.path.join(ROOT, 'public', 'data', 'vitales')
ANUAL_DIR = os.path.join(OUT_DIR, 'anual')
PROY_DIR = os.path.join(ROOT, 'public', 'data', 'proyecciones')

YEARS = [2019, 2020, 2021, 2022, 2023, 2024, 2025]

URLS = {
    'enr': {
        2019: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2019/conjunto_de_datos_natalidad_2019_csv.zip',
        2020: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2020/conjunto_de_datos_natalidad_2020_csv.zip',
        2021: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2021/conjunto_de_datos_natalidad_2021_csv.zip',
        2022: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2022/conjunto_de_datos_natalidad_2022_csv.zip',
        2023: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2023/conjunto_de_datos_enr2023_csv.zip',
        2024: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2024/conjunto_de_datos_enr2024_csv.zip',
        2025: 'https://www.inegi.org.mx/contenidos/programas/natalidad/datosabiertos/2025/conjunto_de_datos_enr2025_csv.zip',
    },
    'edr': {
        2019: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/2019/conjunto_de_datos_defunciones_registradas_2019_csv.zip',
        2020: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/2020/conjunto_de_datos_defunciones_registradas_2020_csv.zip',
        2021: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/2021/conjunto_de_datos_defunciones_registradas_2021_csv.zip',
        2022: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/2022/conjunto_de_datos_defunciones_registradas_2022_csv.zip',
        2023: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/2023/conjunto_de_datos_defunciones_registradas_2023_csv.zip',
        2024: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/defunciones/2024/conjunto_de_datos_edr2024_csv.zip',
        2025: 'https://www.inegi.org.mx/contenidos/programas/edr/datosabiertos/conjunto_de_datos_edr2025_csv.zip',
    },
    'emat': {
        2019: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_matrimonios_2019_csv.zip',
        2020: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_matrimonios_2020_csv.zip',
        2021: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_matrimonios_2021_csv.zip',
        2022: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_matrimonios_2022_csv.zip',
        2023: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_emat2023_csv.zip',
        2024: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_emat2024_csv.zip',
        2025: 'https://www.inegi.org.mx/contenidos/programas/emat/datosabiertos/conjunto_de_datos_emat2025_csv.zip',
    },
    'ed': {
        2019: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_divorcios_2019_csv.zip',
        2020: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_divorcios_2020_csv.zip',
        2021: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_divorcios_2021_csv.zip',
        2022: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_divorcios_2022_csv.zip',
        2023: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_ed2023_csv.zip',
        2024: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_ed2024_csv.zip',
        2025: 'https://www.inegi.org.mx/contenidos/programas/ed/datosabiertos/conjunto_de_datos_ed2025_csv.zip',
    },
}

# 10 fine age bands for deaths (indices 0..9) + 10 = No especificado
AGE_BAND_LABELS = [
    '<1', '1–4', '5–14', '15–24', '25–34',
    '35–44', '45–54', '55–64', '65–74', '75+'
]

# Official INEGI Leading Mortality Causes (ICD-10 aligned)
CAUSE_CATALOG = [
    {'id': 'CORAZON', 'label': 'Enfermedades del corazón', 'shortLabel': 'Corazón', 'icd10': 'I00–I09, I11, I13, I20–I51'},
    {'id': 'DIABETES', 'label': 'Diabetes mellitus', 'shortLabel': 'Diabetes', 'icd10': 'E10–E14'},
    {'id': 'TUMORES', 'label': 'Tumores malignos', 'shortLabel': 'Tumores malignos', 'icd10': 'C00–C97'},
    {'id': 'HIGADO', 'label': 'Enfermedades del hígado', 'shortLabel': 'Hígado', 'icd10': 'K70–K76'},
    {'id': 'ACCIDENTES', 'label': 'Accidentes', 'shortLabel': 'Accidentes', 'icd10': 'V01–X59'},
    {'id': 'INFLUENZA_NEUMONIA', 'label': 'Influenza y neumonía', 'shortLabel': 'Influenza y neum.', 'icd10': 'J09–J18'},
    {'id': 'CEREBROVASCULAR', 'label': 'Enfermedades cerebrovasculares', 'shortLabel': 'Cerebrovasculares', 'icd10': 'I60–I69'},
    {'id': 'AGRESIONES', 'label': 'Agresiones (homicidios)', 'shortLabel': 'Agresiones', 'icd10': 'X85–Y09, Y87.1'},
    {'id': 'COVID19', 'label': 'COVID-19', 'shortLabel': 'COVID-19', 'icd10': 'U07.1–U07.2, U09.9, U10.9'},
    {'id': 'EPOC', 'label': 'Enfermedades pulmonares obstructivas crónicas', 'shortLabel': 'EPOC', 'icd10': 'J40–J44, J47'},
    {'id': 'RENAL', 'label': 'Insuficiencia renal', 'shortLabel': 'Insuf. renal', 'icd10': 'N17–N19'},
    {'id': 'PERINATALES', 'label': 'Afecciones del periodo perinatal', 'shortLabel': 'Perinatales', 'icd10': 'P00–P96'},
    {'id': 'AUTOINFLIGIDAS', 'label': 'Lesiones autoinfligidas (suicidios)', 'shortLabel': 'Autoinfligidas', 'icd10': 'X60–X84'},
]
CAUSE_IDS = [c['id'] for c in CAUSE_CATALOG]
CAUSE_IDX = {cid: i for i, cid in enumerate(CAUSE_IDS)}
NUM_CAUSES = len(CAUSE_IDS)

ENTITY_NAMES = {
    '00': 'Estados Unidos Mexicanos',
    '01': 'Aguascalientes', '02': 'Baja California', '03': 'Baja California Sur',
    '04': 'Campeche', '05': 'Coahuila de Zaragoza', '06': 'Colima',
    '07': 'Chiapas', '08': 'Chihuahua', '09': 'Ciudad de México',
    '10': 'Durango', '11': 'Guanajuato', '12': 'Guerrero',
    '13': 'Hidalgo', '14': 'Jalisco', '15': 'México',
    '16': 'Michoacán de Ocampo', '17': 'Morelos', '18': 'Nayarit',
    '19': 'Nuevo León', '20': 'Oaxaca', '21': 'Puebla',
    '22': 'Querétaro', '23': 'Quintana Roo', '24': 'San Luis Potosí',
    '25': 'Sinaloa', '26': 'Sonora', '27': 'Tabasco',
    '28': 'Tamaulipas', '29': 'Tlaxcala', '30': 'Veracruz de Ignacio de la Llave',
    '31': 'Yucatán', '32': 'Zacatecas',
}


def classify_icd10_cause(code: str) -> int:
    """Maps official CIE-10 3/4-char code to INEGI leading mortality cause index, or -1."""
    if not code:
        return -1
    c = code.strip().upper()
    if len(c) < 3:
        return -1
    letter = c[0]
    try:
        num = int(c[1:3])
    except ValueError:
        return -1
    if letter == 'I':
        if (0 <= num <= 9) or num in (11, 13) or (20 <= num <= 51):
            return CAUSE_IDX['CORAZON']
        if 60 <= num <= 69:
            return CAUSE_IDX['CEREBROVASCULAR']
    elif letter == 'E':
        if 10 <= num <= 14:
            return CAUSE_IDX['DIABETES']
    elif letter == 'C':
        if 0 <= num <= 97:
            return CAUSE_IDX['TUMORES']
    elif letter == 'K':
        if 70 <= num <= 76:
            return CAUSE_IDX['HIGADO']
    elif letter == 'V' or letter == 'W':
        return CAUSE_IDX['ACCIDENTES']
    elif letter == 'X':
        if 0 <= num <= 59:
            return CAUSE_IDX['ACCIDENTES']
        if 60 <= num <= 84:
            return CAUSE_IDX['AUTOINFLIGIDAS']
        if 85 <= num <= 99:
            return CAUSE_IDX['AGRESIONES']
    elif letter == 'Y':
        if 0 <= num <= 9:
            return CAUSE_IDX['AGRESIONES']
        if c.startswith('Y871'):
            return CAUSE_IDX['AGRESIONES']
    elif letter == 'J':
        if 9 <= num <= 18:
            return CAUSE_IDX['INFLUENZA_NEUMONIA']
        if (40 <= num <= 44) or num == 47:
            return CAUSE_IDX['EPOC']
    elif letter == 'U':
        if c.startswith('U071') or c.startswith('U072') or c.startswith('U099') or c.startswith('U109') or c.startswith('U07'):
            return CAUSE_IDX['COVID19']
    elif letter == 'N':
        if 17 <= num <= 19:
            return CAUSE_IDX['RENAL']
    elif letter == 'P':
        if 0 <= num <= 96:
            return CAUSE_IDX['PERINATALES']
    return -1


def map_edad_agru_to_band(edad_agru_str: str) -> int:
    """
    Maps INEGI official edad_agru (1..30) to 10-band index (0..9), or 10 for unspecified:
      1 -> 0 (<1)
      2..5 -> 1 (1–4)
      6..7 -> 2 (5–14)
      8..9 -> 3 (15–24)
      10..11 -> 4 (25–34)
      12..13 -> 5 (35–44)
      14..15 -> 6 (45–54)
      16..17 -> 7 (55–64)
      18..19 -> 8 (65–74)
      20..29 -> 9 (75+)
      else -> 10 (No especificado)
    """
    try:
        v = int(edad_agru_str)
    except (ValueError, TypeError):
        return 10
    if v == 1:
        return 0
    if 2 <= v <= 5:
        return 1
    if 6 <= v <= 7:
        return 2
    if 8 <= v <= 9:
        return 3
    if 10 <= v <= 11:
        return 4
    if 12 <= v <= 13:
        return 5
    if 14 <= v <= 15:
        return 6
    if 16 <= v <= 17:
        return 7
    if 18 <= v <= 19:
        return 8
    if 20 <= v <= 29:
        return 9
    return 10


def norm_ent(s: str) -> str:
    if not s:
        return ''
    s = s.strip()
    if not s.isdigit():
        return ''
    v = int(s)
    if 1 <= v <= 32:
        return f'{v:02d}'
    return ''


def norm_mun(ent: str, mun: str) -> str:
    if not ent or not mun:
        return ''
    m = mun.strip()
    if not m.isdigit():
        return ''
    mv = int(m)
    if 1 <= mv <= 998:
        return f'{ent}{mv:03d}'
    return ''


def download_all():
    os.makedirs(RAW_DIR, exist_ok=True)
    tasks = []
    for prog, ymap in URLS.items():
        for y, url in ymap.items():
            out = os.path.join(RAW_DIR, f'{prog}_{y}.zip')
            if not os.path.exists(out) or os.path.getsize(out) < 10000:
                tasks.append((f'{prog}_{y}', url, out))
    if not tasks:
        print(f'All {len(URLS)*len(YEARS)} ZIP files already cached in {RAW_DIR}.')
        return

    print(f'Downloading {len(tasks)} official INEGI ZIP files in parallel...')
    t0 = time.time()

    def dl_one(item):
        key, url, out = item
        tmp = out + '.part'
        for attempt in range(4):
            try:
                req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
                with urllib.request.urlopen(req, timeout=180) as r, open(tmp, 'wb') as f:
                    while True:
                        chunk = r.read(1024 * 1024)
                        if not chunk:
                            break
                        f.write(chunk)
                os.replace(tmp, out)
                mb = os.path.getsize(out) / 1e6
                print(f'  [OK] {key:10s} ({mb:5.1f} MB)', flush=True)
                return
            except Exception as e:
                if os.path.exists(tmp):
                    try:
                        os.remove(tmp)
                    except OSError:
                        pass
                if attempt == 3:
                    raise RuntimeError(f'Failed downloading {key} ({url}): {e}')
                time.sleep(2 ** (attempt + 1))

    with ThreadPoolExecutor(max_workers=6) as ex:
        list(ex.map(dl_one, tasks))
    print(f'Downloads completed in {time.time() - t0:.1f}s.', flush=True)


def open_main_csv(zip_path: str):
    zf = zipfile.ZipFile(zip_path)
    candidates = [
        n for n in zf.namelist()
        if 'conjunto_de_datos' in n.lower() and n.lower().endswith('.csv') and '__MACOSX' not in n
    ]
    if not candidates:
        candidates = [n for n in zf.namelist() if n.lower().endswith('.csv') and 'catalogo' not in n.lower()]
    # pick largest csv
    candidates.sort(key=lambda n: zf.getinfo(n).file_size, reverse=True)
    return zf, candidates[0]


def make_unit_bucket():
    return {
        # Births (registration year Y)
        'nacRes': 0, 'nacResH': 0, 'nacResM': 0,
        'nacOcur': 0, 'nacReg': 0,
        'nacResSameYr': 0, 'nacResExtemp': 0,
        'nacMadreMenor20': 0,
        # Deaths (registration year Y)
        'defRes': 0, 'defResH': 0, 'defResM': 0,
        'defOcur': 0, 'defReg': 0,
        'defResSameYr': 0, 'defResExtemp': 0,
        # Deaths by 10 fine age bands (total, H, M) — residence basis
        'defAgeT': [0] * 11,
        'defAgeH': [0] * 11,
        'defAgeM': [0] * 11,
        # Deaths by 13 leading causes (total, H, M) — residence basis
        'causesT': [0] * NUM_CAUSES,
        'causesH': [0] * NUM_CAUSES,
        'causesM': [0] * NUM_CAUSES,
        # Marriages (registration year Y)
        'matRes': 0, 'matReg': 0, 'matMismoSexo': 0,
        'matEdadSum': 0, 'matEdadN': 0,
        # Divorces (registration year Y)
        'divRes': 0, 'divReg': 0, 'divJud': 0, 'divAdm': 0,
    }


def is_valid_mun_cvegeo(cve: str) -> bool:
    if not isinstance(cve, str) or len(cve) != 5 or not cve.isdigit():
        return False
    ent = int(cve[:2])
    mun = int(cve[2:])
    return (1 <= ent <= 32) and (1 <= mun <= 998)


def load_conapo_denominators():
    """Loads official CONAPO mid-year population denominators (2019–2025) and official municipal catalog."""
    # National & entities
    with open(os.path.join(PROY_DIR, 'nacional_entidades.json'), encoding='utf-8') as f:
        ne = json.load(f)
    ne_years = ne['years']
    ne_denom = {}  # (cvegeo, year) -> dict
    for cve, u in ne['units'].items():
        for y in YEARS:
            idx = ne_years.index(y)
            s = u['series'][idx]
            # seriesFields: POB_MIT, HOM_MIT, MUJ_MIT, POB_00_14, POB_15_64, POB_60_MAS, POB_65_MAS
            ne_denom[(cve, y)] = {
                'pob': int(round(s[0])),
                'hom': int(round(s[1])),
                'muj': int(round(s[2])),
                'p0_14': int(round(s[3])),
                'p15_64': int(round(s[4])),
                'p65p': int(round(s[6])),
            }

    # Municipality metadata (names + entityName) — strictly validated 5-digit official CVEGEOs
    mun_meta = {}
    idx_path = os.path.join(PROY_DIR, 'municipios_index.json')
    if os.path.exists(idx_path):
        with open(idx_path, encoding='utf-8') as f:
            raw_idx = json.load(f)
        if isinstance(raw_idx, dict):
            items = raw_idx.get('municipios') or raw_idx.get('municipalities') or {}
        else:
            items = raw_idx
        if isinstance(items, dict):
            for cve, info in items.items():
                if not is_valid_mun_cvegeo(cve):
                    continue
                if isinstance(info, list) and len(info) >= 2:
                    # Format in municipios_index.json: [cveEnt, nomMun, estMun, anioCreacion]
                    mun_meta[cve] = {
                        'name': str(info[1]).strip() or cve,
                        'entityName': ENTITY_NAMES.get(cve[:2], ''),
                    }
                elif isinstance(info, dict):
                    mun_meta[cve] = {
                        'name': info.get('name') or info.get('nomMun') or cve,
                        'entityName': info.get('entityName') or ENTITY_NAMES.get(cve[:2], ''),
                    }
        elif isinstance(items, list):
            for info in items:
                if not isinstance(info, dict):
                    continue
                cve = info.get('cvegeo')
                if is_valid_mun_cvegeo(cve):
                    mun_meta[cve] = {
                        'name': info.get('name') or info.get('nomMun') or cve,
                        'entityName': info.get('entityName') or ENTITY_NAMES.get(cve[:2], ''),
                    }

    # Supplement official Marco Geoestadístico 2024 municipalities (covers 2,478 polygons including 2024 creations)
    geo_mun_dir = os.path.join(ROOT, 'public', 'data', 'geo', 'municipios_estatal')
    if os.path.isdir(geo_mun_dir):
        for fp in sorted(glob.glob(os.path.join(geo_mun_dir, '*.topo.json'))):
            try:
                with open(fp, encoding='utf-8') as f:
                    topo = json.load(f)
                for obj in topo.get('objects', {}).values():
                    for g in obj.get('geometries', []):
                        props = g.get('properties', {})
                        cve = str(props.get('cvegeo') or props.get('CVEGEO') or '').strip()
                        if not is_valid_mun_cvegeo(cve):
                            continue
                        if cve not in mun_meta:
                            nom = str(props.get('nomgeo') or props.get('NOMGEO') or cve).strip()
                            ent = str(props.get('nom_ent') or props.get('NOM_ENT') or ENTITY_NAMES.get(cve[:2], '')).strip()
                            mun_meta[cve] = {
                                'name': nom or cve,
                                'entityName': ent or ENTITY_NAMES.get(cve[:2], ''),
                            }
            except Exception:
                pass

    # Fallback to INPI/ITER 2020 names if any official municipality is still missing
    iter_path = os.path.join(ROOT, 'public', 'data', 'diversidad_inpi', 'municipios.json')
    if os.path.exists(iter_path):
        with open(iter_path, encoding='utf-8') as f:
            div_m = json.load(f).get('units', {})
        for cve, u in div_m.items():
            if is_valid_mun_cvegeo(cve) and cve not in mun_meta:
                mun_meta[cve] = {
                    'name': u.get('name', cve),
                    'entityName': u.get('entityName', ENTITY_NAMES.get(cve[:2], '')),
                }

    # Annual municipal CONAPO mid-year denominators
    mun_denom = {}  # (cvegeo, year) -> dict
    for y in YEARS:
        p = os.path.join(PROY_DIR, 'anual', f'mun_{y}.json')
        with open(p, encoding='utf-8') as f:
            d = json.load(f)
        for cve, arr in d['data'].items():
            if not is_valid_mun_cvegeo(cve):
                continue
            mun_denom[(cve, y)] = {
                'pob': int(round(arr[0])),
                'hom': int(round(arr[1])),
                'muj': int(round(arr[2])),
                'p0_14': int(round(arr[3])),
                'p15_64': int(round(arr[4])),
                'p65p': int(round(arr[6])),
            }

    return ne_denom, mun_denom, mun_meta


def safe_rate(num: int, den: int | None, mult: float) -> float | None:
    if den is None or den <= 0:
        return None
    return round((num / den) * mult, 2)


def stability_code(events: int, pop: int | None) -> str:
    """
    Epidemiological rate stability flag (Poisson RSE = 100 / sqrt(events)):
      'S' = Estable (events >= 20 and pop >= 10,000 -> RSE <= 22.4%)
      'M' = Precaución (10 <= events < 20 or 2,500 <= pop < 10,000)
      'U' = Alta inestabilidad (events < 10 or pop < 2,500 -> RSE > 31.6%)
    """
    if pop is None or pop < 2500 or events < 10:
        return 'U'
    if pop < 10000 or events < 20:
        return 'M'
    return 'S'


def _make_ocur_arr():
    return [0] * 8


def process_single_year(y: int):
    """Parses ENR, EDR, EMAT, and ED microdata for a single registration year y."""
    t0 = time.time()
    print(f'Processing year {y}...', flush=True)

    ne_y = defaultdict(make_unit_bucket)
    mun_y = defaultdict(make_unit_bucket)
    ne_ocur_local = {oy: defaultdict(_make_ocur_arr) for oy in YEARS}
    mun_ocur_local = {oy: defaultdict(_make_ocur_arr) for oy in YEARS}
    year_set = set(YEARS)

    # ---- 1. ENR (Nacimientos) ----
    zf, csv_name = open_main_csv(os.path.join(RAW_DIR, f'enr_{y}.zip'))
    with zf, zf.open(csv_name) as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding='latin-1', errors='replace'))
        header = [c.strip().lower().lstrip('\ufeffï»¿') for c in next(reader)]
        idx = {c: i for i, c in enumerate(header)}
        i_er = idx['ent_resid']; i_mr = idx['mun_resid']
        i_eo = idx['ent_ocurr']; i_mo = idx['mun_ocurr']
        i_eg = idx['ent_regis']; i_mg = idx['mun_regis']
        i_sx = idx['sexo']
        i_an = idx.get('ano_nac', idx.get('anio_nac'))
        i_em = idx.get('edad_madn')

        nac_n = ne_y['00']
        rows_n = 0

        for row in reader:
            if len(row) <= i_sx:
                continue
            rows_n += 1
            sx = row[i_sx].strip()
            is_h = (sx == '1')
            is_m = (sx == '2')

            # Occurrence year
            oy = -1
            if i_an is not None:
                try:
                    oy = int(row[i_an])
                except ValueError:
                    oy = -1
            same_yr = (oy == y)
            extemp = (1900 <= oy < y)

            madre_u20 = False
            if i_em is not None:
                try:
                    em = int(row[i_em])
                    if 10 <= em <= 19:
                        madre_u20 = True
                except ValueError:
                    pass

            # National total (all registered events)
            nac_n['nacRes'] += 1
            nac_n['nacOcur'] += 1
            nac_n['nacReg'] += 1
            if is_h:
                nac_n['nacResH'] += 1
            elif is_m:
                nac_n['nacResM'] += 1
            if same_yr:
                nac_n['nacResSameYr'] += 1
            elif extemp:
                nac_n['nacResExtemp'] += 1
            if madre_u20:
                nac_n['nacMadreMenor20'] += 1

            if oy in year_set:
                oc_n = ne_ocur_local[oy]['00']
                oc_n[0] += 1
                oc_n[3] += 1
                if is_h:
                    oc_n[1] += 1
                elif is_m:
                    oc_n[2] += 1

            # Residence entity & municipality
            er = norm_ent(row[i_er])
            if er:
                be = ne_y[er]
                be['nacRes'] += 1
                if is_h:
                    be['nacResH'] += 1
                elif is_m:
                    be['nacResM'] += 1
                if same_yr:
                    be['nacResSameYr'] += 1
                elif extemp:
                    be['nacResExtemp'] += 1
                if madre_u20:
                    be['nacMadreMenor20'] += 1
                if oy in year_set:
                    oc_e = ne_ocur_local[oy][er]
                    oc_e[0] += 1
                    if is_h:
                        oc_e[1] += 1
                    elif is_m:
                        oc_e[2] += 1
                mr = norm_mun(er, row[i_mr])
                if mr:
                    bm = mun_y[mr]
                    bm['nacRes'] += 1
                    if is_h:
                        bm['nacResH'] += 1
                    elif is_m:
                        bm['nacResM'] += 1
                    if same_yr:
                        bm['nacResSameYr'] += 1
                    elif extemp:
                        bm['nacResExtemp'] += 1
                    if madre_u20:
                        bm['nacMadreMenor20'] += 1
                    if oy in year_set:
                        oc_m = mun_ocur_local[oy][mr]
                        oc_m[0] += 1
                        if is_h:
                            oc_m[1] += 1
                        elif is_m:
                            oc_m[2] += 1

            # Occurrence entity & municipality
            eo = norm_ent(row[i_eo])
            if eo:
                ne_y[eo]['nacOcur'] += 1
                if oy in year_set:
                    ne_ocur_local[oy][eo][3] += 1
                mo = norm_mun(eo, row[i_mo])
                if mo:
                    mun_y[mo]['nacOcur'] += 1
                    if oy in year_set:
                        mun_ocur_local[oy][mo][3] += 1

            # Registration entity & municipality
            eg = norm_ent(row[i_eg])
            if eg:
                ne_y[eg]['nacReg'] += 1
                mg = norm_mun(eg, row[i_mg])
                if mg:
                    mun_y[mg]['nacReg'] += 1

    # ---- 2. EDR (Defunciones) ----
    zf, csv_name = open_main_csv(os.path.join(RAW_DIR, f'edr_{y}.zip'))
    with zf, zf.open(csv_name) as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding='latin-1', errors='replace'))
        header = [c.strip().lower().lstrip('\ufeffï»¿') for c in next(reader)]
        idx = {c: i for i, c in enumerate(header)}
        i_er = idx['ent_resid']; i_mr = idx['mun_resid']
        i_eo = idx['ent_ocurr']; i_mo = idx['mun_ocurr']
        i_eg = idx['ent_regis']; i_mg = idx['mun_regis']
        i_sx = idx['sexo']
        i_ao = idx['anio_ocur']
        i_cd = idx['causa_def']
        i_ea = idx['edad_agru']

        def_n = ne_y['00']
        rows_d = 0

        for row in reader:
            if len(row) <= i_ea:
                continue
            rows_d += 1
            sx = row[i_sx].strip()
            is_h = (sx == '1')
            is_m = (sx == '2')

            try:
                oy = int(row[i_ao])
            except ValueError:
                oy = -1
            same_yr = (oy == y)
            extemp = (1900 <= oy < y)

            band = map_edad_agru_to_band(row[i_ea])
            cidx = classify_icd10_cause(row[i_cd])

            # National
            def_n['defRes'] += 1
            def_n['defOcur'] += 1
            def_n['defReg'] += 1
            def_n['defAgeT'][band] += 1
            if is_h:
                def_n['defResH'] += 1
                def_n['defAgeH'][band] += 1
            elif is_m:
                def_n['defResM'] += 1
                def_n['defAgeM'][band] += 1
            if same_yr:
                def_n['defResSameYr'] += 1
            elif extemp:
                def_n['defResExtemp'] += 1
            if cidx >= 0:
                def_n['causesT'][cidx] += 1
                if is_h:
                    def_n['causesH'][cidx] += 1
                elif is_m:
                    def_n['causesM'][cidx] += 1

            if oy in year_set:
                oc_n = ne_ocur_local[oy]['00']
                oc_n[4] += 1
                oc_n[7] += 1
                if is_h:
                    oc_n[5] += 1
                elif is_m:
                    oc_n[6] += 1

            # Residence
            er = norm_ent(row[i_er])
            if er:
                be = ne_y[er]
                be['defRes'] += 1
                be['defAgeT'][band] += 1
                if is_h:
                    be['defResH'] += 1
                    be['defAgeH'][band] += 1
                elif is_m:
                    be['defResM'] += 1
                    be['defAgeM'][band] += 1
                if same_yr:
                    be['defResSameYr'] += 1
                elif extemp:
                    be['defResExtemp'] += 1
                if cidx >= 0:
                    be['causesT'][cidx] += 1
                    if is_h:
                        be['causesH'][cidx] += 1
                    elif is_m:
                        be['causesM'][cidx] += 1
                if oy in year_set:
                    oc_e = ne_ocur_local[oy][er]
                    oc_e[4] += 1
                    if is_h:
                        oc_e[5] += 1
                    elif is_m:
                        oc_e[6] += 1

                mr = norm_mun(er, row[i_mr])
                if mr:
                    bm = mun_y[mr]
                    bm['defRes'] += 1
                    bm['defAgeT'][band] += 1
                    if is_h:
                        bm['defResH'] += 1
                        bm['defAgeH'][band] += 1
                    elif is_m:
                        bm['defResM'] += 1
                        bm['defAgeM'][band] += 1
                    if same_yr:
                        bm['defResSameYr'] += 1
                    elif extemp:
                        bm['defResExtemp'] += 1
                    if cidx >= 0:
                        bm['causesT'][cidx] += 1
                        if is_h:
                            bm['causesH'][cidx] += 1
                        elif is_m:
                            bm['causesM'][cidx] += 1
                    if oy in year_set:
                        oc_m = mun_ocur_local[oy][mr]
                        oc_m[4] += 1
                        if is_h:
                            oc_m[5] += 1
                        elif is_m:
                            oc_m[6] += 1

            # Occurrence
            eo = norm_ent(row[i_eo])
            if eo:
                ne_y[eo]['defOcur'] += 1
                if oy in year_set:
                    ne_ocur_local[oy][eo][7] += 1
                mo = norm_mun(eo, row[i_mo])
                if mo:
                    mun_y[mo]['defOcur'] += 1
                    if oy in year_set:
                        mun_ocur_local[oy][mo][7] += 1

            # Registration
            eg = norm_ent(row[i_eg])
            if eg:
                ne_y[eg]['defReg'] += 1
                mg = norm_mun(eg, row[i_mg])
                if mg:
                    mun_y[mg]['defReg'] += 1

    # ---- 3. EMAT (Matrimonios) ----
    zf, csv_name = open_main_csv(os.path.join(RAW_DIR, f'emat_{y}.zip'))
    with zf, zf.open(csv_name) as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding='latin-1', errors='replace'))
        header = [c.strip().lower().lstrip('\ufeffï»¿') for c in next(reader)]
        idx = {c: i for i, c in enumerate(header)}
        i_eg = idx['ent_regis']; i_mg = idx['mun_regis']
        i_er1 = idx.get('entrh_con1'); i_mr1 = idx.get('munrh_con1')
        i_tc = idx.get('tipo_con')
        i_ec1 = idx.get('edad_con1'); i_ec2 = idx.get('edad_con2')

        mat_n = ne_y['00']
        rows_m = 0

        for row in reader:
            if len(row) <= i_mg:
                continue
            rows_m += 1
            mismo = (i_tc is not None and row[i_tc].strip() in ('2', '3'))
            e_sum = 0; e_cnt = 0
            for ie in (i_ec1, i_ec2):
                if ie is not None and ie < len(row):
                    try:
                        ev = int(row[ie])
                        if 12 <= ev <= 98:
                            e_sum += ev
                            e_cnt += 1
                    except ValueError:
                        pass

            mat_n['matRes'] += 1
            mat_n['matReg'] += 1
            if mismo:
                mat_n['matMismoSexo'] += 1
            mat_n['matEdadSum'] += e_sum
            mat_n['matEdadN'] += e_cnt

            if i_er1 is not None and i_mr1 is not None and i_mr1 < len(row):
                er = norm_ent(row[i_er1])
                if er:
                    be = ne_y[er]
                    be['matRes'] += 1
                    if mismo:
                        be['matMismoSexo'] += 1
                    be['matEdadSum'] += e_sum
                    be['matEdadN'] += e_cnt
                    mr = norm_mun(er, row[i_mr1])
                    if mr:
                        bm = mun_y[mr]
                        bm['matRes'] += 1
                        if mismo:
                            bm['matMismoSexo'] += 1
                        bm['matEdadSum'] += e_sum
                        bm['matEdadN'] += e_cnt

            eg = norm_ent(row[i_eg])
            if eg:
                ne_y[eg]['matReg'] += 1
                mg = norm_mun(eg, row[i_mg])
                if mg:
                    mun_y[mg]['matReg'] += 1

    # ---- 4. ED (Divorcios) ----
    zf, csv_name = open_main_csv(os.path.join(RAW_DIR, f'ed_{y}.zip'))
    with zf, zf.open(csv_name) as f:
        reader = csv.reader(io.TextIOWrapper(f, encoding='latin-1', errors='replace'))
        header = [c.strip().lower().lstrip('\ufeffï»¿') for c in next(reader)]
        idx = {c: i for i, c in enumerate(header)}
        i_eg = idx['ent_regis']; i_mg = idx['mun_regis']
        i_er1 = idx.get('ent_rhdiv1'); i_mr1 = idx.get('mun_rhdiv1')
        i_td = idx.get('tipo_div')

        div_n = ne_y['00']
        rows_v = 0

        for row in reader:
            if len(row) <= i_mg:
                continue
            rows_v += 1
            td = row[i_td].strip() if (i_td is not None and i_td < len(row)) else ''
            is_jud = (td == '1')
            is_adm = (td == '2')

            div_n['divRes'] += 1
            div_n['divReg'] += 1
            if is_jud:
                div_n['divJud'] += 1
            elif is_adm:
                div_n['divAdm'] += 1

            if i_er1 is not None and i_mr1 is not None and i_mr1 < len(row):
                er = norm_ent(row[i_er1])
                if er:
                    be = ne_y[er]
                    be['divRes'] += 1
                    if is_jud:
                        be['divJud'] += 1
                    elif is_adm:
                        be['divAdm'] += 1
                    mr = norm_mun(er, row[i_mr1])
                    if mr:
                        bm = mun_y[mr]
                        bm['divRes'] += 1
                        if is_jud:
                            bm['divJud'] += 1
                        elif is_adm:
                            bm['divAdm'] += 1

            eg = norm_ent(row[i_eg])
            if eg:
                ne_y[eg]['divReg'] += 1
                mg = norm_mun(eg, row[i_mg])
                if mg:
                    mun_y[mg]['divReg'] += 1

    print(
        f'  Year {y} done in {time.time() - t0:.1f}s: '
        f'ENR={rows_n:,} EDR={rows_d:,} EMAT={rows_m:,} ED={rows_v:,}',
        flush=True,
    )
    return (
        y,
        dict(ne_y),
        dict(mun_y),
        {oy: dict(d) for oy, d in ne_ocur_local.items()},
        {oy: dict(d) for oy, d in mun_ocur_local.items()},
    )


def process_all():
    download_all()
    ne_denom, mun_denom, mun_meta = load_conapo_denominators()

    # Main containers: reg_year -> unit_cve -> bucket
    ne_by_reg = {y: defaultdict(make_unit_bucket) for y in YEARS}
    mun_by_reg = {y: defaultdict(make_unit_bucket) for y in YEARS}

    # Occurrence-year cross-file aggregates (residence basis) for 2019..2025:
    # ocur_year -> unit_cve -> [nacRes, nacResH, nacResM, nacOcur, defRes, defResH, defResM, defOcur]
    ne_by_ocur = {y: defaultdict(_make_ocur_arr) for y in YEARS}
    mun_by_ocur = {y: defaultdict(_make_ocur_arr) for y in YEARS}

    max_workers = min(4, os.cpu_count() or 2, len(YEARS))
    if max_workers > 1:
        with ProcessPoolExecutor(max_workers=max_workers) as ex:
            results = list(ex.map(process_single_year, YEARS))
    else:
        results = [process_single_year(y) for y in YEARS]

    for y, ne_y_dict, mun_y_dict, ne_oc_loc, mun_oc_loc in results:
        ne_by_reg[y].update(ne_y_dict)
        mun_by_reg[y].update(mun_y_dict)
        for oy in YEARS:
            for cve, arr in ne_oc_loc[oy].items():
                dst = ne_by_ocur[oy][cve]
                for i in range(8):
                    dst[i] += arr[i]
            for cve, arr in mun_oc_loc[oy].items():
                dst = mun_by_ocur[oy][cve]
                for i in range(8):
                    dst[i] += arr[i]

    # ==================== BUILD OUTPUT JSON BUNDLES ====================
    os.makedirs(ANUAL_DIR, exist_ok=True)

    # 1. nacional_entidades.json
    ne_units = {}
    all_ne_keys = ['00'] + [f'{i:02d}' for i in range(1, 33)]
    for cve in all_ne_keys:
        years_out = {}
        for y in YEARS:
            b = ne_by_reg[y][cve]
            oc = ne_by_ocur[y][cve]
            den = ne_denom.get((cve, y))
            pob = den['pob'] if den else None
            hom = den['hom'] if den else None
            muj = den['muj'] if den else None
            p0_14 = den['p0_14'] if den else None
            p15_64 = den['p15_64'] if den else None
            p65p = den['p65p'] if den else None

            d_age_t = b['defAgeT']
            d_age_h = b['defAgeH']
            d_age_m = b['defAgeM']
            def_0_14 = d_age_t[0] + d_age_t[1] + d_age_t[2]
            def_15_64 = d_age_t[3] + d_age_t[4] + d_age_t[5] + d_age_t[6] + d_age_t[7]
            def_65p = d_age_t[8] + d_age_t[9]

            years_out[str(y)] = {
                'pob': pob, 'hom': hom, 'muj': muj,
                'p0_14': p0_14, 'p15_64': p15_64, 'p65p': p65p,
                # Births (registration year)
                'nacRes': b['nacRes'], 'nacResH': b['nacResH'], 'nacResM': b['nacResM'],
                'nacOcur': b['nacOcur'], 'nacReg': b['nacReg'],
                'nacResSameYr': b['nacResSameYr'], 'nacResExtemp': b['nacResExtemp'],
                'nacMadreMenor20': b['nacMadreMenor20'],
                # Births (occurrence year aggregated across 2019–2025 files)
                'nacOcurYrRes': oc[0], 'nacOcurYrResH': oc[1], 'nacOcurYrResM': oc[2], 'nacOcurYrLoc': oc[3],
                # Deaths (registration year)
                'defRes': b['defRes'], 'defResH': b['defResH'], 'defResM': b['defResM'],
                'defOcur': b['defOcur'], 'defReg': b['defReg'],
                'defResSameYr': b['defResSameYr'], 'defResExtemp': b['defResExtemp'],
                # Deaths (occurrence year aggregated across 2019–2025 files)
                'defOcurYrRes': oc[4], 'defOcurYrResH': oc[5], 'defOcurYrResM': oc[6], 'defOcurYrLoc': oc[7],
                # Deaths age & causes (residence)
                'defAgeT': d_age_t, 'defAgeH': d_age_h, 'defAgeM': d_age_m,
                'def0_14': def_0_14, 'def15_64': def_15_64, 'def65p': def_65p,
                'defInfantil': d_age_t[0],
                'causesT': b['causesT'], 'causesH': b['causesH'], 'causesM': b['causesM'],
                # Nuptiality
                'matRes': b['matRes'], 'matReg': b['matReg'], 'matMismoSexo': b['matMismoSexo'],
                'matEdadProm': round(b['matEdadSum'] / b['matEdadN'], 1) if b['matEdadN'] > 0 else None,
                'divRes': b['divRes'], 'divReg': b['divReg'], 'divJud': b['divJud'], 'divAdm': b['divAdm'],
                # Rates (residence basis, official CONAPO mid-year denominators)
                'tbn': safe_rate(b['nacRes'], pob, 1000.0),
                'tbm': safe_rate(b['defRes'], pob, 1000.0),
                'tbmH': safe_rate(b['defResH'], hom, 1000.0),
                'tbmM': safe_rate(b['defResM'], muj, 1000.0),
                'tcn': safe_rate(b['nacRes'] - b['defRes'], pob, 1000.0),
                'tmi': safe_rate(d_age_t[0], b['nacRes'], 1000.0),
                'tMat': safe_rate(b['matRes'], pob, 1000.0),
                'tDiv': safe_rate(b['divRes'], pob, 1000.0),
                'divPor100Mat': round((b['divRes'] / b['matRes']) * 100.0, 1) if b['matRes'] > 0 else None,
            }
        ne_units[cve] = {
            'cvegeo': cve,
            'cveEnt': cve,
            'name': ENTITY_NAMES[cve],
            'years': years_out,
        }

    with open(os.path.join(OUT_DIR, 'nacional_entidades.json'), 'w', encoding='utf-8') as f:
        json.dump({'years': YEARS, 'ageBands': AGE_BAND_LABELS, 'causes': CAUSE_IDS, 'units': ne_units}, f, ensure_ascii=False, separators=(',', ':'))

    # 2. Gather universe of valid official municipalities (union of CONAPO/meta + observed)
    all_mun_cves = sorted(set(mun_meta.keys()) | {cve for (cve, _) in mun_denom.keys()})
    # Compact municipal 7-year time series: cve -> [[nacRes, defRes, matRes, divRes, pob, nacOcurYrRes, defOcurYrRes], ...]
    mun_series = {}
    for cve in all_mun_cves:
        rows = []
        for y in YEARS:
            b = mun_by_reg[y].get(cve)
            oc = mun_by_ocur[y].get(cve)
            den = mun_denom.get((cve, y))
            rows.append([
                b['nacRes'] if b else 0,
                b['defRes'] if b else 0,
                b['matRes'] if b else 0,
                b['divRes'] if b else 0,
                den['pob'] if den else None,
                oc[0] if oc else 0,
                oc[4] if oc else 0,
            ])
        mun_series[cve] = rows

    with open(os.path.join(OUT_DIR, 'municipios_series.json'), 'w', encoding='utf-8') as f:
        json.dump({
            'years': YEARS,
            'fields': ['nacRes', 'defRes', 'matRes', 'divRes', 'pob', 'nacOcurYrRes', 'defOcurYrRes'],
            'series': mun_series,
        }, f, ensure_ascii=False, separators=(',', ':'))

    # 3. Per-year municipal files anual/mun_{y}.json (compact, ~500 KB each)
    stability_summary_by_year = {}
    for y in YEARS:
        units_y = {}
        stab_counts = {'S': 0, 'M': 0, 'U': 0}
        for cve in all_mun_cves:
            b = mun_by_reg[y].get(cve)
            oc = mun_by_ocur[y].get(cve)
            den = mun_denom.get((cve, y))
            meta = mun_meta.get(cve, {'name': cve, 'entityName': ENTITY_NAMES.get(cve[:2], '')})
            pob = den['pob'] if den else None
            hom = den['hom'] if den else None
            muj = den['muj'] if den else None
            p0_14 = den['p0_14'] if den else None
            p15_64 = den['p15_64'] if den else None
            p65p = den['p65p'] if den else None

            nac_res = b['nacRes'] if b else 0
            def_res = b['defRes'] if b else 0
            st = stability_code(def_res, pob)
            stab_counts[st] += 1

            d_age_t = b['defAgeT'] if b else [0] * 11
            d_age_h = b['defAgeH'] if b else [0] * 11
            d_age_m = b['defAgeM'] if b else [0] * 11
            causes_t = b['causesT'] if b else [0] * NUM_CAUSES

            # Compact record keys to keep per-year municipal file small & fast
            units_y[cve] = {
                'n': meta['name'],
                'e': meta['entityName'],
                'p': [pob, hom, muj, p0_14, p15_64, p65p],
                # Births: [res, resH, resM, ocur, reg, sameYr, extemp, madreU20, ocurYrRes, ocurYrLoc]
                'b': [
                    nac_res,
                    b['nacResH'] if b else 0,
                    b['nacResM'] if b else 0,
                    b['nacOcur'] if b else 0,
                    b['nacReg'] if b else 0,
                    b['nacResSameYr'] if b else 0,
                    b['nacResExtemp'] if b else 0,
                    b['nacMadreMenor20'] if b else 0,
                    oc[0] if oc else 0,
                    oc[3] if oc else 0,
                ],
                # Deaths: [res, resH, resM, ocur, reg, sameYr, extemp, ocurYrRes, ocurYrResH, ocurYrResM, ocurYrLoc]
                'd': [
                    def_res,
                    b['defResH'] if b else 0,
                    b['defResM'] if b else 0,
                    b['defOcur'] if b else 0,
                    b['defReg'] if b else 0,
                    b['defResSameYr'] if b else 0,
                    b['defResExtemp'] if b else 0,
                    oc[4] if oc else 0,
                    oc[5] if oc else 0,
                    oc[6] if oc else 0,
                    oc[7] if oc else 0,
                ],
                # Age bands (10 bands, excluding unspecified at index 10 to save bytes): total, H, M
                'da': [d_age_t[:10], d_age_h[:10], d_age_m[:10]],
                # 13 mortality causes (residence basis)
                'c': causes_t,
                # Nuptiality: [matRes, matReg, matMismo, divRes, divReg, divJud, divAdm]
                'nu': [
                    b['matRes'] if b else 0,
                    b['matReg'] if b else 0,
                    b['matMismoSexo'] if b else 0,
                    b['divRes'] if b else 0,
                    b['divReg'] if b else 0,
                    b['divJud'] if b else 0,
                    b['divAdm'] if b else 0,
                ],
                'st': st,
            }
        stability_summary_by_year[str(y)] = stab_counts
        out_y = os.path.join(ANUAL_DIR, f'mun_{y}.json')
        with open(out_y, 'w', encoding='utf-8') as f:
            json.dump({'year': y, 'count': len(units_y), 'units': units_y}, f, ensure_ascii=False, separators=(',', ':'))
        print(f'  Wrote anual/mun_{y}.json ({os.path.getsize(out_y)/1e6:.2f} MB) | stability={stab_counts}', flush=True)

    # 4. manifest.json
    national_summary = []
    for y in YEARS:
        ny = ne_units['00']['years'][str(y)]
        national_summary.append({
            'year': y,
            'pob': ny['pob'],
            'nacReg': ny['nacRes'],
            'nacSameYr': ny['nacResSameYr'],
            'nacExtemp': ny['nacResExtemp'],
            'nacOcurYr': ny['nacOcurYrRes'],
            'defReg': ny['defRes'],
            'defSameYr': ny['defResSameYr'],
            'defExtemp': ny['defResExtemp'],
            'defOcurYr': ny['defOcurYrRes'],
            'crecNatural': ny['nacRes'] - ny['defRes'],
            'matReg': ny['matRes'],
            'divReg': ny['divRes'],
            'tbn': ny['tbn'],
            'tbm': ny['tbm'],
            'tcn': ny['tcn'],
            'tmi': ny['tmi'],
            'tMat': ny['tMat'],
            'tDiv': ny['tDiv'],
        })

    manifest = {
        'schemaVersion': '1.0',
        'sourceId': 'inegi_vitales_2019_2025',
        'title': 'Estadísticas vitales y dinámica poblacional (INEGI 2019–2025)',
        'institutions': ['INEGI (Registros Administrativos de Estadísticas Vitales)', 'CONAPO (Denominadores poblacionales a mitad de año 2019–2025)'],
        'officialUrls': {
            'natalidad': 'https://www.inegi.org.mx/programas/natalidad/',
            'mortalidad': 'https://www.inegi.org.mx/programas/edr/',
            'matrimonios': 'https://www.inegi.org.mx/programas/emat/',
            'divorcios': 'https://www.inegi.org.mx/programas/ed/',
            'conapoDenominadores': 'https://www.gob.mx/conapo/documentos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040',
        },
        'availableYears': YEARS,
        'defaultYear': 2024,
        'latestYear': 2025,
        'entityCount': 32,
        'municipalityCount': len(all_mun_cves),
        'ageBands': AGE_BAND_LABELS,
        'causeCatalog': CAUSE_CATALOG,
        'stabilityCriteria': {
            'stable': 'Eventos ≥ 20 y población a mitad de año ≥ 10,000 hab. (Error estándar relativo Poisson RSE ≤ 22.4%).',
            'moderate': 'Entre 10 y 19 eventos o población entre 2,500 y 9,999 hab. (RSE 22.4%–31.6%; interpretar con cautela).',
            'unstable': 'Menos de 10 eventos o población < 2,500 hab. (RSE > 31.6%; alta varianza aleatoria anual, preferir conteos absolutos o agregados multianuales).',
        },
        'stabilitySummaryByYear': stability_summary_by_year,
        'nationalAnnualSummary': national_summary,
        'methodologicalNotes': [
            'Residencia habitual vs. ocurrencia y registro: para el cálculo de tasas demográficas (natalidad, mortalidad, crecimiento natural, nupcialidad y divorcialidad) se emplea estrictamente el municipio de residencia habitual (numerador compatible con la población residente CONAPO a mitad de año). El lugar de ocurrencia o registro refleja concentración hospitalaria o administrativa y no debe dividirse entre la población residente local.',
            'Año de registro vs. año de ocurrencia: los registros anuales del INEGI incluyen eventos ocurridos en años previos (registro extemporáneo, especialmente relevante en nacimientos). La serie por año de ocurrencia integra registros de las bases 2019–2025; por ello, el año más reciente (2025) aún puede recibir registros extemporáneos en publicaciones posteriores.',
            'Escalas de tasas: las tasas generales (natalidad, mortalidad, crecimiento natural, nupcialidad, divorcialidad) se expresan por cada 1,000 habitantes; la mortalidad infantil por cada 1,000 nacidos vivos; y las tasas por causa específica de mortalidad (CIE-10) por cada 100,000 habitantes.',
            'Estabilidad estadística: en municipios con poblaciones pequeñas (< 10,000 hab.) o menos de 20 eventos anuales, el error estándar relativo de Poisson supera 22.4% y las tasas crudas anuales presentan fluctuaciones aleatorias severas.',
            'Cobertura municipal y denominadores CONAPO: el archivo cubre los 2,478 municipios del Marco Geoestadístico 2024; 2,475 cuentan con denominadores poblacionales oficiales CONAPO (SGCONAPO 2024) y los 3 municipios de creación reciente incorporados en 2024 (24059 Villa de Pozos, 25019 Eldorado y 25020 Juan José Ríos) muestran conteos oficiales del INEGI con tasas marcadas como no disponibles hasta la publicación de denominadores CONAPO compatibles.',
        ],
    }

    with open(os.path.join(OUT_DIR, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print('=== COMPLETE! National 2019-2025 Summary ===')
    for r in national_summary:
        print(
            f"  {r['year']}: Pob={r['pob']:,} | NacReg={r['nacReg']:,} (OcurYr={r['nacOcurYr']:,}) | "
            f"DefReg={r['defReg']:,} (OcurYr={r['defOcurYr']:,}) | Mat={r['matReg']:,} | Div={r['divReg']:,} | "
            f"TBN={r['tbn']} TBM={r['tbm']} TCN={r['tcn']} TMI={r['tmi']}"
        )


if __name__ == '__main__':
    process_all()
