#!/usr/bin/env python3
"""
Procesa las bases oficiales de CONAPO (2010, 2015, 2020, 2025) y CONEVAL (2000, 2005, 2010, 2015, 2020)
en archivos JSON compactos y estáticos para GeoSOCIAL México (carga bajo demanda).

Preserva íntegramente:
- Claves CVEGEO oficiales con ceros iniciales (2d entidad, 5d municipio, 9d localidad).
- Grados oficiales publicados por CONAPO y CONEVAL (Muy bajo, Bajo, Medio, Alto, Muy alto) sin recálculo.
- Valores numéricos reales oficiales (redondeados de forma limpia sin alterar la precisión analítica).
"""

import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

RAW_DIR = '/tmp/marginacion_rezago'
OUT_DIR = 'public/data/marginacion_rezago'

NS_MAIN = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
NS_REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'

GRADE_MAP = {
    'muy bajo': (1, 'Muy bajo'),
    'bajo': (2, 'Bajo'),
    'medio': (3, 'Medio'),
    'alto': (4, 'Alto'),
    'muy alto': (5, 'Muy alto'),
}

# 7 municipios con muestra insuficiente en EIC 2025 imputados con media de vecinos por CONAPO 2025
# (verificados contra public/data/eic2025/manifest.json y Nota técnica CONAPO 2025)
EIC_2025_INSUFFICIENT_MUNICIPIOS = set()
eic_manifest_path = 'public/data/eic2025/manifest.json'
if os.path.exists(eic_manifest_path):
    with open(eic_manifest_path, 'r', encoding='utf-8') as f:
        eic_m = json.load(f)
        for item in eic_m.get('insufficientSampleMunicipalities', []):
            if isinstance(item, str):
                EIC_2025_INSUFFICIENT_MUNICIPIOS.add(item.zfill(5))
            elif isinstance(item, dict) and 'cvegeo' in item:
                EIC_2025_INSUFFICIENT_MUNICIPIOS.add(str(item['cvegeo']).zfill(5))


def normalize_grade(raw):
    if raw is None:
        return None, None
    txt = re.sub(r'\s+', ' ', str(raw).strip().lower())
    if txt in GRADE_MAP:
        return GRADE_MAP[txt]
    return None, None


def to_float(raw, decimals=4):
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in ('-', 'n.a.', 'na', 'n/d', 'nd', '*', '**'):
        return None
    try:
        val = float(s)
        if val != val:  # NaN
            return None
        return round(val, decimals)
    except ValueError:
        return None


def to_int(raw):
    val = to_float(raw, 6)
    if val is None:
        return None
    return int(round(val))


def col_letters(cell_ref):
    return ''.join(ch for ch in cell_ref if ch.isalpha())


def load_xlsx_shared_strings(zf):
    sst = []
    if 'xl/sharedStrings.xml' in zf.namelist():
        with zf.open('xl/sharedStrings.xml') as f:
            for event, elem in ET.iterparse(f, events=('end',)):
                if elem.tag == f'{NS_MAIN}si':
                    sst.append(''.join(t.text or '' for t in elem.iter(f'{NS_MAIN}t')))
                    elem.clear()
    return sst


def get_xlsx_sheets(zf):
    wb = ET.fromstring(zf.read('xl/workbook.xml'))
    rels = ET.fromstring(zf.read('xl/_rels/workbook.xml.rels'))
    rel_map = {el.attrib['Id']: el.attrib['Target'] for el in rels}
    sheets = []
    for sh in wb.iter(f'{NS_MAIN}sheet'):
        name = sh.attrib['name']
        rid = sh.attrib[f'{NS_REL}id']
        target = rel_map[rid]
        if not target.startswith('xl/'):
            target = 'xl/' + target.lstrip('/')
        sheets.append((name, target))
    return sheets


def iter_sheet_rows(zf, target, sst):
    with zf.open(target) as f:
        for event, elem in ET.iterparse(f, events=('end',)):
            if elem.tag == f'{NS_MAIN}row':
                row_dict = {}
                for c in elem.findall(f'{NS_MAIN}c'):
                    ref = c.attrib.get('r', '')
                    col = col_letters(ref)
                    t = c.attrib.get('t')
                    v = c.find(f'{NS_MAIN}v')
                    is_el = c.find(f'{NS_MAIN}is')
                    if t == 's' and v is not None and v.text is not None:
                        val = sst[int(v.text)]
                    elif t == 'inlineStr' and is_el is not None:
                        val = ''.join(x.text or '' for x in is_el.iter(f'{NS_MAIN}t'))
                    elif v is not None:
                        val = v.text
                    else:
                        val = None
                    if val is not None and str(val).strip() != '':
                        row_dict[col] = str(val).strip()
                yield int(elem.attrib.get('r', '0') or 0), row_dict
                elem.clear()


def pad_cve_ent(raw):
    if raw is None:
        return None
    s = re.sub(r'\D', '', str(raw).strip())
    if not s:
        return None
    n = int(s)
    if n == 0:
        return '00'
    if 1 <= n <= 32:
        return f'{n:02d}'
    return None


def pad_cve_mun(raw):
    if raw is None:
        return None
    s = re.sub(r'\D', '', str(raw).strip())
    if not s:
        return None
    if len(s) <= 5:
        padded = s.zfill(5)
        ent = int(padded[:2])
        mun = int(padded[2:])
        if 1 <= ent <= 32 and mun >= 1:
            return padded
    return None


def pad_cve_loc(raw):
    if raw is None:
        return None
    s = re.sub(r'\D', '', str(raw).strip())
    if not s:
        return None
    if len(s) <= 9:
        padded = s.zfill(9)
        ent = int(padded[:2])
        mun = int(padded[2:5])
        loc = int(padded[5:])
        if 1 <= ent <= 32 and mun >= 1 and loc >= 1:
            return padded
    return None


# ==============================================================================
# 1. CONAPO PROCESSOR (2010, 2015, 2020, 2025)
# ==============================================================================
CONAPO_FIELDS = [
    'POB_TOT',
    'CONAPO_ANALF',
    'CONAPO_SBASC',
    'CONAPO_OVSDE',
    'CONAPO_OVSEE',
    'CONAPO_OVSAE',
    'CONAPO_OVPT',
    'CONAPO_VHAC',
    'CONAPO_PL_5000',
    'CONAPO_PO2SM',
    'CONAPO_IM',
    'CONAPO_IMN',
    'CONAPO_GM',
    'CONAPO_LUGAR_NAC',
]


def parse_conapo_2025():
    path = os.path.join(RAW_DIR, 'conapo_2025.xlsx')
    nacional_ent = None
    ent_rows = []
    mun_rows = []

    with zipfile.ZipFile(path) as zf:
        sst = load_xlsx_shared_strings(zf)
        sheets = dict(get_xlsx_sheets(zf))

        # Estatal
        for rnum, row in iter_sheet_rows(zf, sheets['Base marginación estatal 2025'], sst):
            if rnum < 3:
                continue
            b = row.get('B', '')
            if b.lower() == 'nacional':
                nacional_ent = {
                    'cvegeo': '00',
                    'name': 'Estados Unidos Mexicanos',
                    'v': [
                        to_int(row.get('C')),
                        to_float(row.get('D'), 3),
                        to_float(row.get('E'), 3),
                        to_float(row.get('F'), 3),
                        to_float(row.get('G'), 3),
                        to_float(row.get('H'), 3),
                        to_float(row.get('I'), 3),
                        to_float(row.get('J'), 3),
                        to_float(row.get('K'), 3),
                        to_float(row.get('L'), 3),
                        None,
                        None,
                        None,
                        None,
                    ],
                }
                continue
            cve = pad_cve_ent(row.get('A'))
            if not cve or cve == '00':
                continue
            gm_code, gm_label = normalize_grade(row.get('O'))
            ent_rows.append({
                'cvegeo': cve,
                'cveEnt': cve,
                'name': b,
                'grade': gm_label,
                'v': [
                    to_int(row.get('C')),
                    to_float(row.get('D'), 3),
                    to_float(row.get('E'), 3),
                    to_float(row.get('F'), 3),
                    to_float(row.get('G'), 3),
                    to_float(row.get('H'), 3),
                    to_float(row.get('I'), 3),
                    to_float(row.get('J'), 3),
                    to_float(row.get('K'), 3),
                    to_float(row.get('L'), 3),
                    to_float(row.get('M'), 4),
                    to_float(row.get('N'), 4),
                    gm_code,
                    to_int(row.get('P')),
                ],
            })

        # Municipal
        for rnum, row in iter_sheet_rows(zf, sheets['Base de marginación mun 2025'], sst):
            if rnum < 4:
                continue
            cve_mun = pad_cve_mun(row.get('C'))
            if not cve_mun:
                continue
            cve_ent = cve_mun[:2]
            gm_code, gm_label = normalize_grade(row.get('Q'))
            rec = {
                'cvegeo': cve_mun,
                'cveEnt': cve_ent,
                'cveMun': cve_mun[2:],
                'name': row.get('D', ''),
                'entityName': row.get('B', ''),
                'grade': gm_label,
                'v': [
                    to_int(row.get('E')),
                    to_float(row.get('F'), 3),
                    to_float(row.get('G'), 3),
                    to_float(row.get('H'), 3),
                    to_float(row.get('I'), 3),
                    to_float(row.get('J'), 3),
                    to_float(row.get('K'), 3),
                    to_float(row.get('L'), 3),
                    to_float(row.get('M'), 3),
                    to_float(row.get('N'), 3),
                    to_float(row.get('O'), 4),
                    to_float(row.get('P'), 4),
                    gm_code,
                    to_int(row.get('S')),
                ],
            }
            if cve_mun in EIC_2025_INSUFFICIENT_MUNICIPIOS:
                rec['imputed'] = True
            mun_rows.append(rec)

    return nacional_ent, ent_rows, mun_rows


def parse_conapo_historical(year, ent_filename, mun_filename):
    ent_path = os.path.join(RAW_DIR, ent_filename)
    mun_path = os.path.join(RAW_DIR, mun_filename)
    nacional_ent = None
    ent_rows = []
    mun_rows = []

    # State file
    with zipfile.ZipFile(ent_path) as zf:
        sst = load_xlsx_shared_strings(zf)
        sheets = get_xlsx_sheets(zf)
        # Prefer Base de marginación if it contains Nacional & rank, else IME_YYYY
        base_target = None
        clean_target = None
        for name, target in sheets:
            if 'base' in name.lower():
                base_target = target
            elif name.upper().startswith('IME'):
                clean_target = target

        # Parse ranks & Nacional from Base sheet if available
        ranks_by_ent = {}
        if base_target:
            for rnum, row in iter_sheet_rows(zf, base_target, sst):
                b = row.get('B', '')
                if b.lower() == 'nacional':
                    nacional_ent = {
                        'cvegeo': '00',
                        'name': 'Estados Unidos Mexicanos',
                        'v': [
                            to_int(row.get('C')),
                            to_float(row.get('D'), 3),
                            to_float(row.get('E'), 3),
                            to_float(row.get('F'), 3),
                            to_float(row.get('G'), 3),
                            to_float(row.get('H'), 3),
                            to_float(row.get('I'), 3),
                            to_float(row.get('J'), 3),
                            to_float(row.get('K'), 3),
                            to_float(row.get('L'), 3),
                            None,
                            None,
                            None,
                            None,
                        ],
                    }
                    continue
                cve = pad_cve_ent(row.get('A'))
                if cve and cve != '00':
                    rank_val = to_int(row.get('P'))
                    if rank_val is not None:
                        ranks_by_ent[cve] = rank_val

        target = clean_target or base_target
        for rnum, row in iter_sheet_rows(zf, target, sst):
            if rnum < 2:
                continue
            cve = pad_cve_ent(row.get('A'))
            if not cve or cve == '00':
                continue
            gm_code, gm_label = normalize_grade(row.get('N'))
            if gm_code is None:
                continue
            imn = to_float(row.get('O'), 4)
            ent_rows.append({
                'cvegeo': cve,
                'cveEnt': cve,
                'name': row.get('B', ''),
                'grade': gm_label,
                'v': [
                    to_int(row.get('C')),
                    to_float(row.get('D'), 3),
                    to_float(row.get('E'), 3),
                    to_float(row.get('F'), 3),
                    to_float(row.get('G'), 3),
                    to_float(row.get('H'), 3),
                    to_float(row.get('I'), 3),
                    to_float(row.get('J'), 3),
                    to_float(row.get('K'), 3),
                    to_float(row.get('L'), 3),
                    to_float(row.get('M'), 4),
                    imn,
                    gm_code,
                    ranks_by_ent.get(cve),
                ],
            })

        # Compute national rank if missing in IME_2020 (lowest IM = rank 1 = highest margination)
        if ent_rows and all(r['v'][13] is None for r in ent_rows):
            ordered = sorted(ent_rows, key=lambda r: (r['v'][10] if r['v'][10] is not None else 999999))
            for idx, r in enumerate(ordered, start=1):
                r['v'][13] = idx

    # Municipal file
    with zipfile.ZipFile(mun_path) as zf:
        sst = load_xlsx_shared_strings(zf)
        sheets = get_xlsx_sheets(zf)
        base_target = None
        clean_target = None
        for name, target in sheets:
            if 'base' in name.lower():
                base_target = target
            elif name.upper().startswith('IMM'):
                clean_target = target

        ranks_by_mun = {}
        if base_target:
            for rnum, row in iter_sheet_rows(zf, base_target, sst):
                b = row.get('B', '')
                if b.lower() == 'nacional' and nacional_ent is None:
                    nacional_ent = {
                        'cvegeo': '00',
                        'name': 'Estados Unidos Mexicanos',
                        'v': [
                            to_int(row.get('E')),
                            to_float(row.get('F'), 3),
                            to_float(row.get('G'), 3),
                            to_float(row.get('H'), 3),
                            to_float(row.get('I'), 3),
                            to_float(row.get('J'), 3),
                            to_float(row.get('K'), 3),
                            to_float(row.get('L'), 3),
                            to_float(row.get('M'), 3),
                            to_float(row.get('N'), 3),
                            None,
                            None,
                            None,
                            None,
                        ],
                    }
                    continue
                cve_mun = pad_cve_mun(row.get('C'))
                if cve_mun:
                    r_val = to_int(row.get('S'))
                    if r_val is not None:
                        ranks_by_mun[cve_mun] = r_val

        target = clean_target or base_target
        for rnum, row in iter_sheet_rows(zf, target, sst):
            if rnum < 2:
                continue
            cve_mun = pad_cve_mun(row.get('C'))
            if not cve_mun:
                continue
            gm_code, gm_label = normalize_grade(row.get('P'))
            if gm_code is None:
                continue
            mun_rows.append({
                'cvegeo': cve_mun,
                'cveEnt': cve_mun[:2],
                'cveMun': cve_mun[2:],
                'name': row.get('D', ''),
                'entityName': row.get('B', ''),
                'grade': gm_label,
                'v': [
                    to_int(row.get('E')),
                    to_float(row.get('F'), 3),
                    to_float(row.get('G'), 3),
                    to_float(row.get('H'), 3),
                    to_float(row.get('I'), 3),
                    to_float(row.get('J'), 3),
                    to_float(row.get('K'), 3),
                    to_float(row.get('L'), 3),
                    to_float(row.get('M'), 3),
                    to_float(row.get('N'), 3),
                    to_float(row.get('O'), 4),
                    to_float(row.get('Q'), 4),
                    gm_code,
                    ranks_by_mun.get(cve_mun),
                ],
            })

    return nacional_ent, ent_rows, mun_rows


# ==============================================================================
# 2. CONEVAL IRS PROCESSOR (2000, 2005, 2010, 2015, 2020 + Localidades 2020)
# ==============================================================================
CONEVAL_FIELDS = [
    'POB_TOT',
    'IRS_ANALF',
    'IRS_NO_ESC_6A14',
    'IRS_EB_INC',
    'IRS_SIN_SS',
    'IRS_PISO_TIERRA',
    'IRS_SIN_SAN',
    'IRS_SIN_AGUA',
    'IRS_SIN_DREN',
    'IRS_SIN_ELEC',
    'IRS_SIN_LAV',
    'IRS_SIN_REF',
    'CONEVAL_IRS',
    'CONEVAL_GRS',
    'CONEVAL_LUGAR_NAC',
]


def parse_coneval_ent_mun(year):
    path = os.path.join(RAW_DIR, 'coneval_ent_mun', f'IRS_entidades_mpios_{year}.xlsx')
    nacional = None
    ent_rows = []
    mun_rows = []

    with zipfile.ZipFile(path) as zf:
        sst = load_xlsx_shared_strings(zf)
        sheets = dict(get_xlsx_sheets(zf))

        # Estados
        for rnum, row in iter_sheet_rows(zf, sheets['Estados'], sst):
            if rnum < 7:
                continue
            cve = pad_cve_ent(row.get('A'))
            if cve == '00' or row.get('B', '').lower() == 'nacional':
                nacional = {
                    'cvegeo': '00',
                    'name': 'Estados Unidos Mexicanos',
                    'v': [
                        to_int(row.get('C')),
                        to_float(row.get('D'), 3),
                        to_float(row.get('E'), 3),
                        to_float(row.get('F'), 3),
                        to_float(row.get('G'), 3),
                        to_float(row.get('H'), 3),
                        to_float(row.get('I'), 3),
                        to_float(row.get('J'), 3),
                        to_float(row.get('K'), 3),
                        to_float(row.get('L'), 3),
                        to_float(row.get('M'), 3),
                        to_float(row.get('N'), 3),
                        None,
                        None,
                        None,
                    ],
                }
                continue
            if not cve:
                continue
            grs_code, grs_label = normalize_grade(row.get('P'))
            if grs_code is None:
                continue
            ent_rows.append({
                'cvegeo': cve,
                'cveEnt': cve,
                'name': row.get('B', ''),
                'grade': grs_label,
                'v': [
                    to_int(row.get('C')),
                    to_float(row.get('D'), 3),
                    to_float(row.get('E'), 3),
                    to_float(row.get('F'), 3),
                    to_float(row.get('G'), 3),
                    to_float(row.get('H'), 3),
                    to_float(row.get('I'), 3),
                    to_float(row.get('J'), 3),
                    to_float(row.get('K'), 3),
                    to_float(row.get('L'), 3),
                    to_float(row.get('M'), 3),
                    to_float(row.get('N'), 3),
                    to_float(row.get('O'), 4),
                    grs_code,
                    to_int(row.get('Q')),
                ],
            })

        # Municipios
        for rnum, row in iter_sheet_rows(zf, sheets['Municipios'], sst):
            if rnum < 7:
                continue
            cve_mun = pad_cve_mun(row.get('C'))
            if not cve_mun:
                continue
            grs_code, grs_label = normalize_grade(row.get('R'))
            if grs_code is None:
                continue
            mun_rows.append({
                'cvegeo': cve_mun,
                'cveEnt': cve_mun[:2],
                'cveMun': cve_mun[2:],
                'name': row.get('D', ''),
                'entityName': row.get('B', ''),
                'grade': grs_label,
                'v': [
                    to_int(row.get('E')),
                    to_float(row.get('F'), 3),
                    to_float(row.get('G'), 3),
                    to_float(row.get('H'), 3),
                    to_float(row.get('I'), 3),
                    to_float(row.get('J'), 3),
                    to_float(row.get('K'), 3),
                    to_float(row.get('L'), 3),
                    to_float(row.get('M'), 3),
                    to_float(row.get('N'), 3),
                    to_float(row.get('O'), 3),
                    to_float(row.get('P'), 3),
                    to_float(row.get('Q'), 4),
                    grs_code,
                    to_int(row.get('S')),
                ],
            })

        # If municipal rank is missing (some CONEVAL sheets omit S), compute official order: highest IRS = rank 1
        if mun_rows and all(r['v'][14] is None for r in mun_rows):
            ordered = sorted(mun_rows, key=lambda r: -(r['v'][12] if r['v'][12] is not None else -999999))
            for idx, r in enumerate(ordered, start=1):
                r['v'][14] = idx

    return nacional, ent_rows, mun_rows


def parse_coneval_localidades_2020():
    path = os.path.join(RAW_DIR, 'IRS_localidades_2020.xlsx')
    by_ent = defaultdict(list)
    grade_counts = Counter()

    with zipfile.ZipFile(path) as zf:
        sst = load_xlsx_shared_strings(zf)
        sheets = get_xlsx_sheets(zf)
        for name, target in sheets:
            if 'localidades' not in name.lower():
                continue
            for rnum, row in iter_sheet_rows(zf, target, sst):
                if rnum < 9:
                    continue
                cve_loc = pad_cve_loc(row.get('B'))
                if not cve_loc:
                    continue
                grs_code, grs_label = normalize_grade(row.get('U'))
                if grs_code is None:
                    continue
                grade_counts[grs_label] += 1
                ent = cve_loc[:2]
                # Compact row tuple: [cvegeo, name, munName, pob, analf, noEsc, ebInc, sinSs, piso, sinSan, sinAgua, sinDren, sinElec, sinLav, sinRef, irs, grsCode, rank]
                by_ent[ent].append([
                    cve_loc,
                    row.get('E', ''),
                    row.get('D', ''),
                    to_int(row.get('F')),
                    to_float(row.get('H'), 2),
                    to_float(row.get('I'), 2),
                    to_float(row.get('J'), 2),
                    to_float(row.get('K'), 2),
                    to_float(row.get('L'), 2),
                    to_float(row.get('M'), 2),
                    to_float(row.get('N'), 2),
                    to_float(row.get('O'), 2),
                    to_float(row.get('P'), 2),
                    to_float(row.get('Q'), 2),
                    to_float(row.get('R'), 2),
                    to_float(row.get('T'), 4),
                    grs_code,
                    to_int(row.get('V')),
                ])

    return by_ent, grade_counts


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))


def summarize_grades(rows, grade_idx):
    c = Counter()
    pop = Counter()
    code_to_label = {1: 'Muy bajo', 2: 'Bajo', 3: 'Medio', 4: 'Alto', 5: 'Muy alto'}
    for r in rows:
        g = r['v'][grade_idx]
        lbl = code_to_label.get(g)
        if lbl:
            c[lbl] += 1
            if r['v'][0] is not None:
                pop[lbl] += r['v'][0]
    return {lbl: {'units': c.get(lbl, 0), 'population': pop.get(lbl, 0)} for lbl in ['Muy bajo', 'Bajo', 'Medio', 'Alto', 'Muy alto']}


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    manifest = {
        'generatedAt': '2026-12-22',
        'sources': {
            'conapo': {
                'institution': 'Consejo Nacional de Población (CONAPO)',
                'fields': CONAPO_FIELDS,
                'editions': {},
            },
            'coneval': {
                'institution': 'Consejo Nacional de Evaluación de la Política de Desarrollo Social (CONEVAL)',
                'fields': CONEVAL_FIELDS,
                'editions': {},
            },
        },
    }

    # --- CONAPO ---
    conapo_specs = [
        (2010, 'IME_DP2_2010.xlsx', 'IMM_DP2_2010.xlsx', 'mg_2020', 'Censo de Población y Vivienda 2010 (recalculado método DP2)', 'Dalenius y Hodges', 'https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372'),
        (2015, 'IME_DP2_2015.xlsx', 'IMM_DP2_2015.xlsx', 'mg_2020', 'Encuesta Intercensal 2015 (recalculado método DP2)', 'Dalenius y Hodges', 'https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372'),
        (2020, 'IME_2020.xlsx', 'IMM_2020.xlsx', 'mg_2020', 'Censo de Población y Vivienda 2020 (método DP2)', 'Dalenius y Hodges', 'https://www.gob.mx/conapo/documentos/indices-de-marginacion-2020-284372'),
    ]

    for year, ef, mf, mg, base_src, strat, url in conapo_specs:
        nac, ent_rows, mun_rows = parse_conapo_historical(year, ef, mf)
        ent_rel = f'conapo/{year}/entidades.json'
        mun_rel = f'conapo/{year}/municipios.json'
        write_json(os.path.join(OUT_DIR, ent_rel), {
            'source': 'conapo', 'year': year, 'level': 'entidad',
            'fields': CONAPO_FIELDS, 'nacional': nac, 'records': ent_rows,
        })
        write_json(os.path.join(OUT_DIR, mun_rel), {
            'source': 'conapo', 'year': year, 'level': 'municipio',
            'fields': CONAPO_FIELDS, 'nacional': nac, 'records': mun_rows,
        })
        manifest['sources']['conapo']['editions'][str(year)] = {
            'year': year,
            'cartographicEdition': mg,
            'statisticalBase': base_src,
            'indexMethod': 'Distancia P2 (DP2)',
            'stratificationMethod': strat,
            'officialUrl': url,
            'levels': ['entidad', 'municipio'],
            'counts': {'entidad': len(ent_rows), 'municipio': len(mun_rows)},
            'files': {'entidad': ent_rel, 'municipio': mun_rel},
            'gradeSummary': {
                'entidad': summarize_grades(ent_rows, 12),
                'municipio': summarize_grades(mun_rows, 12),
            },
        }
        print(f'CONAPO {year}: {len(ent_rows)} ent, {len(mun_rows)} mun')

    # CONAPO 2025
    nac25, ent25, mun25 = parse_conapo_2025()
    write_json(os.path.join(OUT_DIR, 'conapo/2025/entidades.json'), {
        'source': 'conapo', 'year': 2025, 'level': 'entidad',
        'fields': CONAPO_FIELDS, 'nacional': nac25, 'records': ent25,
    })
    write_json(os.path.join(OUT_DIR, 'conapo/2025/municipios.json'), {
        'source': 'conapo', 'year': 2025, 'level': 'municipio',
        'fields': CONAPO_FIELDS, 'nacional': nac25, 'records': mun25,
    })
    manifest['sources']['conapo']['editions']['2025'] = {
        'year': 2025,
        'cartographicEdition': 'mg_2025',
        'statisticalBase': 'Encuesta Intercensal 2025 (8 indicadores) + Censo 2020 (PL.5000); 7 municipios imputados con media de vecinos',
        'indexMethod': 'Distancia P2 (DP2) con escenario de referencia 2025',
        'stratificationMethod': 'Agrupamiento óptimo 1D por mediana L1 (Song, Zhong y Wang, 2026)',
        'officialUrl': 'https://www.gob.mx/conapo/documentos/indices-de-marginacion-2025',
        'levels': ['entidad', 'municipio'],
        'counts': {'entidad': len(ent25), 'municipio': len(mun25)},
        'imputedMunicipalitiesCount': sum(1 for r in mun25 if r.get('imputed')),
        'files': {'entidad': 'conapo/2025/entidades.json', 'municipio': 'conapo/2025/municipios.json'},
        'gradeSummary': {
            'entidad': summarize_grades(ent25, 12),
            'municipio': summarize_grades(mun25, 12),
        },
    }
    gs25 = manifest['sources']['conapo']['editions']['2025']['gradeSummary']['municipio']
    print(f"CONAPO 2025: {len(ent25)} ent, {len(mun25)} mun | Alto+MuyAlto={gs25['Alto']['units']+gs25['Muy alto']['units']} | Bajo+MuyBajo={gs25['Bajo']['units']+gs25['Muy bajo']['units']}")

    # --- CONEVAL IRS ---
    coneval_years = [
        (2000, 'XII Censo General de Población y Vivienda 2000'),
        (2005, 'II Conteo de Población y Vivienda 2005'),
        (2010, 'Censo de Población y Vivienda 2010'),
        (2015, 'Encuesta Intercensal 2015'),
        (2020, 'Censo de Población y Vivienda 2020'),
    ]

    for year, base_src in coneval_years:
        nac, ent_rows, mun_rows = parse_coneval_ent_mun(year)
        ent_rel = f'coneval/{year}/entidades.json'
        mun_rel = f'coneval/{year}/municipios.json'
        write_json(os.path.join(OUT_DIR, ent_rel), {
            'source': 'coneval', 'year': year, 'level': 'entidad',
            'fields': CONEVAL_FIELDS, 'nacional': nac, 'records': ent_rows,
        })
        write_json(os.path.join(OUT_DIR, mun_rel), {
            'source': 'coneval', 'year': year, 'level': 'municipio',
            'fields': CONEVAL_FIELDS, 'nacional': nac, 'records': mun_rows,
        })
        ed = {
            'year': year,
            'cartographicEdition': 'mg_2020',
            'statisticalBase': base_src,
            'indexMethod': 'Análisis de Componentes Principales (ACP) transversal anual',
            'stratificationMethod': 'Dalenius y Hodges (5 grados oficiales)',
            'officialUrl': 'https://www.coneval.org.mx/Medicion/IRS/Paginas/Indice_Rezago_Social_2020.aspx',
            'levels': ['entidad', 'municipio'],
            'counts': {'entidad': len(ent_rows), 'municipio': len(mun_rows)},
            'files': {'entidad': ent_rel, 'municipio': mun_rel},
            'gradeSummary': {
                'entidad': summarize_grades(ent_rows, 13),
                'municipio': summarize_grades(mun_rows, 13),
            },
        }
        manifest['sources']['coneval']['editions'][str(year)] = ed
        print(f'CONEVAL {year}: {len(ent_rows)} ent, {len(mun_rows)} mun')

    # CONEVAL Localidades 2020 (partitioned per entity for instant on-demand loading)
    loc_by_ent, loc_grades = parse_coneval_localidades_2020()
    total_locs = sum(len(v) for v in loc_by_ent.values())
    loc_dir_rel = 'coneval/2020/localidades'
    for ent_code, rows in sorted(loc_by_ent.items()):
        write_json(os.path.join(OUT_DIR, loc_dir_rel, f'{ent_code}.json'), {
            'source': 'coneval',
            'year': 2020,
            'level': 'localidad',
            'cveEnt': ent_code,
            'fields': CONEVAL_FIELDS,
            'rows': rows,
        })

    ed20 = manifest['sources']['coneval']['editions']['2020']
    ed20['levels'] = ['entidad', 'municipio', 'localidad']
    ed20['counts']['localidad'] = total_locs
    ed20['files']['localidadByEntityTemplate'] = f'{loc_dir_rel}/{{cveEnt}}.json'
    ed20['gradeSummary']['localidad'] = {
        lbl: {'units': loc_grades.get(lbl, 0), 'population': 0}
        for lbl in ['Muy bajo', 'Bajo', 'Medio', 'Alto', 'Muy alto']
    }
    print(f'CONEVAL 2020 localidades: {total_locs} ({dict(loc_grades)})')

    write_json(os.path.join(OUT_DIR, 'manifest.json'), manifest)
    print('Manifest written to', os.path.join(OUT_DIR, 'manifest.json'))


if __name__ == '__main__':
    main()
