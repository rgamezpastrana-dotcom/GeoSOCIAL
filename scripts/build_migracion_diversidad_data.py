#!/usr/bin/env python3
"""
Builds static, 100% official JSON data bundles for GeoSOCIAL México:
  1. public/data/migracion_conapo/  (CONAPO IIM 2000-2020 DP2 + INEGI Censo 2020 + EIC 2025)
  2. public/data/diversidad_inpi/   (INPI Indicadores 2020 + INEGI Censo 2020 Etnicidad/ITER + EIC 2025)

Strictly preserves official values, conceptual distinctions (HLI vs. Hogares Indígenas vs.
Autoadscripción vs. Afromexicana), sampling precision (EE, IC 90%, CV%), and confidentiality
/ insufficient sample markers without inventing or imputing data.
"""

import csv
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict

TMP_DIR = '/tmp/geosocial_stage8'
PUBLIC_DIR = os.path.join(os.getcwd(), 'public', 'data')
OUT_MIG = os.path.join(PUBLIC_DIR, 'migracion_conapo')
OUT_DIV = os.path.join(PUBLIC_DIR, 'diversidad_inpi')

NS = {
    'a': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
}


def col_to_idx(ref: str) -> int:
    m = re.match(r'^([A-Z]+)', ref)
    if not m:
        return 0
    col = 0
    for ch in m.group(1):
        col = col * 26 + (ord(ch) - 64)
    return col - 1


def read_xlsx_sheet(path: str, sheet_name: str | None = None) -> list[list[str]]:
    with zipfile.ZipFile(path) as z:
        ss: list[str] = []
        if 'xl/sharedStrings.xml' in z.namelist():
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            for si in root.findall('a:si', NS):
                ss.append(''.join(t.text or '' for t in si.findall('.//a:t', NS)))
        wb = ET.fromstring(z.read('xl/workbook.xml'))
        rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        rmap = {r.attrib['Id']: r.attrib['Target'] for r in rels}
        target = None
        for s in wb.findall('.//a:sheet', NS):
            if sheet_name is None or s.attrib['name'] == sheet_name:
                rid = s.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']
                target = rmap[rid].lstrip('/')
                if not target.startswith('xl/'):
                    target = 'xl/' + target
                break
        if target is None:
            raise ValueError(f'Sheet {sheet_name} not found in {path}')
        sroot = ET.fromstring(z.read(target))
        rows: list[list[str]] = []
        for r in sroot.findall('.//a:sheetData/a:row', NS):
            vals: dict[int, str] = {}
            for c in r.findall('a:c', NS):
                idx = col_to_idx(c.attrib.get('r', 'A1'))
                t = c.attrib.get('t')
                v = c.find('a:v', NS)
                if t == 's' and v is not None and v.text is not None:
                    val = ss[int(v.text)]
                elif t == 'inlineStr':
                    it = c.find('.//a:t', NS)
                    val = it.text if it is not None and it.text else ''
                elif v is not None and v.text is not None:
                    val = v.text
                else:
                    val = ''
                vals[idx] = val
            if vals:
                mx = max(vals.keys())
                rows.append([vals.get(i, '') for i in range(mx + 1)])
        return rows


def to_num(val) -> float | None:
    if val is None:
        return None
    s = str(val).strip()
    if s in ('', '-', '*', '**', 'N/D', 'ND', 'NA', 'N/A', 'S/D', 'MI', 'null', 'None'):
        return None
    s = s.replace(',', '')
    try:
        v = float(s)
        if v != v:  # NaN
            return None
        return v
    except ValueError:
        return None


def r_num(val: float | None, digits: int = 2) -> float | None:
    if val is None:
        return None
    return round(val, digits)


def r_int(val: float | None) -> int | None:
    if val is None:
        return None
    return int(round(val))


def norm_ent(raw: str) -> str:
    s = re.sub(r'\D', '', str(raw).strip())
    if not s:
        return '00'
    n = int(s)
    return '00' if n == 0 else f'{n:02d}'


def norm_mun(raw: str) -> str:
    s = re.sub(r'\D', '', str(raw).strip())
    if not s:
        return ''
    n = int(s)
    if n == 0:
        return '00'
    return f'{n:05d}'


def extract_ent_from_label(label: str) -> str | None:
    s = label.strip()
    if not s:
        return None
    if s.lower().startswith('estados unidos mexicanos') or s.lower() == 'nacional':
        return '00'
    m = re.match(r'^(\d{1,2})\s+', s)
    if m:
        return f'{int(m.group(1)):02d}'
    return None


GIM_GRADE_TO_CODE = {
    'Nulo': 0,
    'Muy bajo': 1,
    'Bajo': 2,
    'Medio': 3,
    'Alto': 4,
    'Muy alto': 5,
}


def norm_gim_grade(raw: str | None) -> tuple[str | None, int | None]:
    if not raw:
        return None, None
    s = raw.strip().replace('Muy-alto', 'Muy alto').replace('Muy-bajo', 'Muy bajo')
    if s in ('', '-', 'N/D', 'NA'):
        return None, None
    if s in GIM_GRADE_TO_CODE:
        return s, GIM_GRADE_TO_CODE[s]
    # Case-insensitive match
    for k, code in GIM_GRADE_TO_CODE.items():
        if k.lower() == s.lower():
            return k, code
    return None, None


def norm_tipomun_ind(raw: str | None) -> tuple[int | None, str | None, str | None]:
    """Official INPI 4-category municipal indigenous typology."""
    if not raw:
        return None, None, None
    s = raw.strip()
    if not s:
        return None, None, None
    low = s.lower()
    if '40% y más' in low:
        return 4, 'Municipio indígena (40% y más de PI)', s
    if 'más de 5,000' in low or 'agrupaciones lingüísticas' in low:
        return 3, 'Presencia indígena (<40% y ≥5,000 PI o ag. <5k)', s
    if 'menos de 5,000' in low:
        return 2, 'Población indígena dispersa (<40% y <5,000 PI)', s
    if 'sin pi' in low:
        return 1, 'Sin población indígena en hogares', s
    return None, None, s


def norm_tipomun_afro(raw: str | None) -> tuple[int | None, str | None, str | None]:
    """Official INPI 5-category municipal afromexican typology."""
    if not raw:
        return None, None, None
    s = raw.strip()
    if not s:
        return None, None, None
    if s == '[70%+)':
        return 5, '70% y más población afromexicana', s
    if s == '[30%-70%)':
        return 4, '30% a menos de 70% afromexicana', s
    if s == '(30%-5000)':
        return 3, '<30% y 5,000 o más personas afromexicanas', s
    if s == '(30%-4999]':
        return 2, '<30% y menos de 5,000 personas afromexicanas', s
    if s.lower() == 'sin pafro':
        return 1, 'Sin población afromexicana registrada', s
    return None, None, s


def load_iter2020_all():
    """Load official ITER 2020 national, state, and municipal rows."""
    ent_rows = {}
    with open(os.path.join(PUBLIC_DIR, 'iter2020', 'nacional_entidades.csv'), encoding='utf-8-sig') as f:
        for row in csv.DictReader(f):
            ent = norm_ent(row.get('ENTIDAD', ''))
            mun = str(row.get('MUN', '')).strip().zfill(3)
            loc = str(row.get('LOC', '')).strip().zfill(4)
            if mun == '000' and loc == '0000':
                ent_rows[ent] = row

    mun_rows = {}
    mun_dir = os.path.join(PUBLIC_DIR, 'iter2020', 'municipios')
    for fn in sorted(os.listdir(mun_dir)):
        if not fn.endswith('.csv'):
            continue
        with open(os.path.join(mun_dir, fn), encoding='utf-8-sig') as f:
            for row in csv.DictReader(f):
                ent = norm_ent(row.get('ENTIDAD', ''))
                mun = str(row.get('MUN', '')).strip().zfill(3)
                loc = str(row.get('LOC', '')).strip().zfill(4)
                if mun != '000' and loc == '0000':
                    mun_rows[f'{ent}{mun}'] = row
    return ent_rows, mun_rows


def load_eic2025_all():
    """Load official EIC 2025 national, state, and municipal indicators."""
    def unpack_rec(rec, codes):
        vals = rec.get('v', [])
        v_map = {}
        if isinstance(vals, list):
            for idx, code in enumerate(codes):
                if idx < len(vals):
                    v_map[code] = vals[idx]
        elif isinstance(vals, dict):
            v_map = vals
        return {
            'cvegeo': rec.get('cvegeo'),
            'samplingStatus': rec.get('samplingStatus'),
            'v': v_map,
        }

    with open(os.path.join(PUBLIC_DIR, 'eic2025', 'nacional_entidades.json'), encoding='utf-8') as f:
        d = json.load(f)
    codes = d.get('indicatorCodes', [])
    ent_eic = {}
    if isinstance(d.get('nacional'), dict):
        rec_nac = unpack_rec(d['nacional'], codes)
        ent_eic['00'] = rec_nac
    for rec in d.get('entidades', []):
        u = unpack_rec(rec, codes)
        if u['cvegeo']:
            ent_eic[u['cvegeo']] = u

    mun_eic = {}
    mun_dir = os.path.join(PUBLIC_DIR, 'eic2025', 'municipios')
    for fn in sorted(os.listdir(mun_dir)):
        if not fn.endswith('.json'):
            continue
        with open(os.path.join(mun_dir, fn), encoding='utf-8') as f:
            dm = json.load(f)
        mcodes = dm.get('indicatorCodes', codes)
        for rec in dm.get('records', []):
            u = unpack_rec(rec, mcodes)
            if u['cvegeo']:
                mun_eic[u['cvegeo']] = u
    return ent_eic, mun_eic


def iter_pct(row: dict | None, num_key: str, den_key: str) -> float | None:
    if not row:
        return None
    n = to_num(row.get(num_key))
    d = to_num(row.get(den_key))
    if n is None or d is None or d <= 0:
        return None
    return round((n / d) * 100.0, 2)


def build_migracion(iter_ent, iter_mun, eic_ent, eic_mun):
    os.makedirs(OUT_MIG, exist_ok=True)

    # 1. CONAPO IIM 2020 state & municipal
    conapo_e_2020 = {}
    with open(os.path.join(TMP_DIR, 'conapo_2020_e.csv'), encoding='latin-1') as f:
        for row in csv.DictReader(f):
            ent = norm_ent(row.get('CVE_ENT', ''))
            conapo_e_2020[ent] = row

    conapo_m_2020 = {}
    with open(os.path.join(TMP_DIR, 'conapo_2020_m.csv'), encoding='latin-1') as f:
        for row in csv.DictReader(f):
            cve = norm_mun(row.get('CVE_GEO', ''))
            if len(cve) == 5:
                conapo_m_2020[cve] = row

    # 2. CONAPO IIM historical 2000-2020 (DP2)
    conapo_e_hist = {}
    conapo_m_hist = {}
    with zipfile.ZipFile(os.path.join(TMP_DIR, 'conapo_2000_2020.zip')) as z:
        for row in csv.DictReader(z.read('IIM_DP2e_2000-2020.csv').decode('latin-1').splitlines()):
            ent = norm_ent(row.get('CVE_ENT', ''))
            conapo_e_hist[ent] = row
        for row in csv.DictReader(z.read('IIM_DP2m_2000-2020.csv').decode('latin-1').splitlines()):
            cve = norm_mun(row.get('CVE_GEO', ''))
            if len(cve) == 5:
                conapo_m_hist[cve] = row

    # 3. INEGI Censo 2020 Basic Migration Tabulado 09 (Internal net migration 2015-2020 by state)
    inegi_net_mig = {}
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inegi_b_mig.xlsx'), '09'):
        if len(r) >= 6 and r[1].strip() == 'Total':
            ent = extract_ent_from_label(r[0])
            if ent:
                p5 = to_num(r[2])
                inmig = to_num(r[3])
                emig = to_num(r[4])
                saldo = to_num(r[5])
                inegi_net_mig[ent] = {
                    'pob5ymas': r_int(p5),
                    'inmigrantes': r_int(inmig),
                    'emigrantes': r_int(emig),
                    'saldoNeto': r_int(saldo),
                    'tasaNetaPct': r_num((saldo / p5) * 100.0, 2) if (saldo is not None and p5 and p5 > 0) else None,
                    'tasaInmigPct': r_num((inmig / p5) * 100.0, 2) if (inmig is not None and p5 and p5 > 0) else None,
                    'tasaEmigPct': r_num((emig / p5) * 100.0, 2) if (emig is not None and p5 and p5 > 0) else None,
                }

    # 4. INEGI Censo 2020 Basic Migration Tabulado 07 (Causes of internal/recent migration 2015-2020)
    inegi_mig_causes = {}
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inegi_b_mig.xlsx'), '07'):
        if len(r) >= 12 and r[1].strip() == 'Total' and r[2].strip() == 'Total':
            ent = extract_ent_from_label(r[0])
            if ent:
                tot = to_num(r[3])
                buscar = to_num(r[4])
                cambio = to_num(r[5])
                familia = to_num(r[6])
                union = to_num(r[7])
                estudio = to_num(r[8])
                inseg = to_num(r[9])
                desastre = to_num(r[10])
                deport = to_num(r[11])
                if tot and tot > 0:
                    inegi_mig_causes[ent] = {
                        'totalMigrantes': r_int(tot),
                        'laboralPct': r_num(((buscar or 0) + (cambio or 0)) / tot * 100.0, 2),
                        'familiarPct': r_num(((familia or 0) + (union or 0)) / tot * 100.0, 2),
                        'estudiosPct': r_num((estudio or 0) / tot * 100.0, 2),
                        'inseguridadPct': r_num((inseg or 0) / tot * 100.0, 2),
                        'desastresPct': r_num((desastre or 0) / tot * 100.0, 2),
                        'deportacionPct': r_num((deport or 0) / tot * 100.0, 2),
                    }

    # 5. INEGI Censo 2020 Ampliado Tabulados 04, 12, 14, 15 (International migration & return 2015-2020)
    inegi_intl = defaultdict(dict)
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inegi_a_mig.xlsx'), '04'):
        if len(r) >= 6 and r[1].strip() == 'Total' and r[2].strip() == 'Valor':
            ent = extract_ent_from_label(r[0])
            if ent:
                tot_intl = to_num(r[3])
                pct_emig = to_num(r[4])
                pct_ret = to_num(r[5])
                inegi_intl[ent].update({
                    'migrantesInternacionales': r_int(tot_intl),
                    'pctPermaneceExtranjero': r_num(pct_emig, 2),
                    'pctRetornoInternacional': r_num(pct_ret, 2),
                })

    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inegi_a_mig.xlsx'), '12'):
        if len(r) >= 10 and r[1].strip() == 'Valor':
            ent = extract_ent_from_label(r[0])
            if ent:
                inegi_intl[ent].update({
                    'retornadosInternacionales': r_int(to_num(r[2])),
                    'retornoMenor1AnioPct': r_num(to_num(r[3]), 2),
                    'retorno1a3AniosPct': r_num(to_num(r[6]), 2),
                    'retorno3a5AniosPct': r_num(to_num(r[7]), 2),
                    'duracionPromedioMeses': r_num(to_num(r[9]), 1),
                })

    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inegi_a_mig.xlsx'), '14'):
        if len(r) >= 8 and r[1].strip() == 'Valor':
            ent = extract_ent_from_label(r[0])
            if ent:
                inegi_intl[ent]['causasRetorno'] = {
                    'laboralPct': r_num(to_num(r[3]), 2),
                    'familiarPct': r_num(to_num(r[4]), 2),
                    'estudiosPct': r_num(to_num(r[5]), 2),
                    'deportacionPct': r_num(to_num(r[6]), 2),
                    'otraPct': r_num(to_num(r[7]), 2),
                }

    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inegi_a_mig.xlsx'), '15'):
        if len(r) >= 7 and r[1].strip() == 'Valor':
            ent = extract_ent_from_label(r[0])
            if ent:
                inegi_intl[ent]['causasEmigracion'] = {
                    'laboralPct': r_num(to_num(r[3]), 2),
                    'familiarPct': r_num(to_num(r[4]), 2),
                    'estudiosPct': r_num(to_num(r[5]), 2),
                    'otraPct': r_num(to_num(r[6]), 2),
                }

    # Build national + 32 states payload
    ent_names = {}
    for ent, r in iter_ent.items():
        ent_names[ent] = 'Estados Unidos Mexicanos' if ent == '00' else r.get('NOM_ENT', '').strip()

    ent_records = {}
    for ent in sorted(set(conapo_e_2020.keys()) | set(iter_ent.keys())):
        c20 = conapo_e_2020.get(ent, {})
        ch = conapo_e_hist.get(ent, {})
        it = iter_ent.get(ent)
        eic = eic_ent.get(ent, {})
        eic_v = eic.get('v', {}) if isinstance(eic, dict) else {}

        gim20, gim20_c = norm_gim_grade(c20.get('GIM-DP2'))
        gim10, gim10_c = norm_gim_grade(ch.get('GIM-DP2-2010'))
        gim00, gim00_c = norm_gim_grade(ch.get('GIM-DP2-2000'))

        nm = inegi_net_mig.get(ent, {})
        intl = inegi_intl.get(ent, {})
        causes = inegi_mig_causes.get(ent, {})

        ent_records[ent] = {
            'cvegeo': ent,
            'cveEnt': ent,
            'name': ent_names.get(ent, c20.get('NOM_ENT', '').strip()),
            'vivTot': r_int(to_num(c20.get('VIV_TOT'))),
            'vivRem': r_num(to_num(c20.get('VIV_REM')), 2),
            'vivEmig': r_num(to_num(c20.get('VIV_EMIG')), 2),
            'vivCirc': r_num(to_num(c20.get('VIV_CIRC')), 2),
            'vivRet': r_num(to_num(c20.get('VIV_RET')), 2),
            'iim2020': r_num(to_num(c20.get('IIM-DP2')), 4),
            'gim2020': gim20,
            'gim2020Code': gim20_c,
            'lugar2020': r_int(to_num(c20.get('LUGAR'))),
            'iim2010': r_num(to_num(ch.get('IIM-DP2-2010')), 4),
            'gim2010': gim10,
            'gim2010Code': gim10_c,
            'lugar2010': r_int(to_num(ch.get('LUGAR-2010'))),
            'iim2000': r_num(to_num(ch.get('IIM-DP2-2000')), 4),
            'gim2000': gim00,
            'gim2000Code': gim00_c,
            'lugar2000': r_int(to_num(ch.get('LUGAR-2000'))),
            # INEGI Censo 2020 ITER
            'pobTot2020': r_int(to_num(it.get('POBTOT'))) if it else None,
            'pctNacOtroEnt': iter_pct(it, 'PNACOE', 'POBTOT'),
            'pctResOtroEnt15': iter_pct(it, 'PRESOE15', 'P_5YMAS'),
            # INEGI Censo 2020 Tabulados Migración (Estatal y Nacional)
            'inmigrantes15_20': nm.get('inmigrantes'),
            'emigrantes15_20': nm.get('emigrantes'),
            'saldoNeto15_20': nm.get('saldoNeto'),
            'tasaNetaMigInt': nm.get('tasaNetaPct'),
            'migInternacionales': intl.get('migrantesInternacionales'),
            'retornadosIntl': intl.get('retornadosInternacionales'),
            'pctRetornoIntl': intl.get('pctRetornoInternacional'),
            'duracionRetornoMeses': intl.get('duracionPromedioMeses'),
            'causasMigracion': causes or None,
            'causasEmigracionIntl': intl.get('causasEmigracion'),
            'causasRetornoIntl': intl.get('causasRetorno'),
            # INEGI EIC 2025 (Encuesta probabilística IC 90%)
            'eic25PctHogRemesas': r_num(to_num(eic_v.get('PCN_HOG_OPAIS')), 2),
            'eic25PctResOtroEnt20': r_num(to_num(eic_v.get('PCN_PRESOE20')), 2),
            'eic25PctResEua20': r_num(to_num(eic_v.get('PCN_PRESEUA20')), 2),
            'eic25PctDespInseg': r_num(to_num(eic_v.get('PCN_DESP_INSEG')), 2),
        }

    # Build municipal payload (2,469 municipalities)
    mun_records = {}
    grade_counts_2020 = defaultdict(int)
    transition_10_20 = defaultdict(lambda: defaultdict(int))
    transition_00_20 = defaultdict(lambda: defaultdict(int))

    for cve in sorted(conapo_m_2020.keys()):
        c20 = conapo_m_2020[cve]
        ch = conapo_m_hist.get(cve, {})
        it = iter_mun.get(cve)
        eic = eic_mun.get(cve, {})
        eic_v = eic.get('v', {}) if isinstance(eic, dict) else {}

        gim20, gim20_c = norm_gim_grade(c20.get('GIM-DP2'))
        gim10, gim10_c = norm_gim_grade(ch.get('GIM-DP2-2010'))
        gim00, gim00_c = norm_gim_grade(ch.get('GIM-DP2-2000'))

        if gim20:
            grade_counts_2020[gim20] += 1
        if gim10 and gim20:
            transition_10_20[gim10][gim20] += 1
        if gim00 and gim20:
            transition_00_20[gim00][gim20] += 1

        cve_ent = cve[:2]
        mun_records[cve] = {
            'cvegeo': cve,
            'cveEnt': cve_ent,
            'cveMun': cve[2:],
            'name': (it.get('NOM_MUN', '').strip() if it else '') or c20.get('NOM_MUN', '').strip(),
            'entityName': ent_names.get(cve_ent, ''),
            'vivTot': r_int(to_num(c20.get('VIV_TOT'))),
            'vivRem': r_num(to_num(c20.get('VIV_REM')), 2),
            'vivEmig': r_num(to_num(c20.get('VIV_EMIG')), 2),
            'vivCirc': r_num(to_num(c20.get('VIV_CIRC')), 2),
            'vivRet': r_num(to_num(c20.get('VIV_RET')), 2),
            'iim2020': r_num(to_num(c20.get('IIM-DP2')), 4),
            'gim2020': gim20,
            'gim2020Code': gim20_c,
            'lugar2020': r_int(to_num(c20.get('LUGAR'))),
            'iim2010': r_num(to_num(ch.get('IIM-DP2-2010')), 4),
            'gim2010': gim10,
            'gim2010Code': gim10_c,
            'lugar2010': r_int(to_num(ch.get('LUGAR-2010'))),
            'iim2000': r_num(to_num(ch.get('IIM-DP2-2000')), 4),
            'gim2000': gim00,
            'gim2000Code': gim00_c,
            'lugar2000': r_int(to_num(ch.get('LUGAR-2000'))),
            'pobTot2020': r_int(to_num(it.get('POBTOT'))) if it else None,
            'pctNacOtroEnt': iter_pct(it, 'PNACOE', 'POBTOT'),
            'pctResOtroEnt15': iter_pct(it, 'PRESOE15', 'P_5YMAS'),
            'eic25PctHogRemesas': r_num(to_num(eic_v.get('PCN_HOG_OPAIS')), 2),
            'eic25PctResOtroEnt20': r_num(to_num(eic_v.get('PCN_PRESOE20')), 2),
            'eic25PctResEua20': r_num(to_num(eic_v.get('PCN_PRESEUA20')), 2),
            'eic25PctDespInseg': r_num(to_num(eic_v.get('PCN_DESP_INSEG')), 2),
            'eic25Status': eic.get('samplingStatus') if isinstance(eic, dict) else None,
        }

    manifest = {
        'schemaVersion': '1.0.0',
        'sourceId': 'conapo_migracion_2000_2020',
        'title': 'Índices de Intensidad Migratoria México–Estados Unidos (CONAPO 2000–2020) y Movilidad Territorial (INEGI 2020–2025)',
        'institutions': [
            'Consejo Nacional de Población (CONAPO)',
            'Instituto Nacional de Estadística y Geografía (INEGI)',
        ],
        'officialUrls': {
            'conapoIim2020': 'https://www.gob.mx/conapo/documentos/indices-de-intensidad-migratoria-mexico-estados-unidos-2020',
            'inegiCenso2020': 'https://www.inegi.org.mx/programas/ccpv/2020/',
            'inegiEic2025': 'https://www.inegi.org.mx/programas/eic/2025/',
        },
        'availableYears': [2000, 2010, 2020],
        'defaultYear': 2020,
        'entityCount': 32,
        'municipalityCount': len(mun_records),
        'gradeDistribution2020': dict(grade_counts_2020),
        'transition2010To2020': {k: dict(v) for k, v in transition_10_20.items()},
        'transition2000To2020': {k: dict(v) for k, v in transition_00_20.items()},
        'methodologicalNotes': [
            'Los Índices y Grados de Intensidad Migratoria México–Estados Unidos (IIM-DP2 y GIM-DP2) provienen íntegramente de CONAPO (método de Distancia P2, serie 2000, 2010 y 2020). En el método DP2, un valor numérico MENOR del índice corresponde a MAYOR intensidad migratoria.',
            'Los grados oficiales publicados por CONAPO (Nulo, Muy bajo, Bajo, Medio, Alto y Muy alto) se conservan íntegros sin recálculo por cuantiles. En 2020 existen 12 municipios con grado oficial «Nulo» (0% en los 4 indicadores migratorios).',
            'Los indicadores de saldo neto migratorio interno (2015–2020), migración internacional de retorno, duración promedio y causas de emigración/retorno provienen de los Tabulados Oficiales Básico y Ampliado de Migración del Censo 2020 (INEGI) a nivel nacional y por entidad federativa.',
            'Los indicadores 2025 (hogares con ingresos del extranjero/remesas, residencia en otra entidad o EUA en 2020 y desplazamiento por inseguridad) provienen de la Encuesta Intercensal 2025 (INEGI) y constituyen estimaciones probabilísticas (IC 90%), no conteos censales exhaustivos.',
        ],
    }

    with open(os.path.join(OUT_MIG, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    with open(os.path.join(OUT_MIG, 'nacional_entidades.json'), 'w', encoding='utf-8') as f:
        json.dump({'units': ent_records}, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(OUT_MIG, 'municipios.json'), 'w', encoding='utf-8') as f:
        json.dump({'units': mun_records}, f, ensure_ascii=False, separators=(',', ':'))

    print(f'[MIGRACION] Wrote {len(ent_records)} ent/nac + {len(mun_records)} mun records.')


def build_diversidad(iter_ent, iter_mun, eic_ent, eic_mun):
    os.makedirs(OUT_DIV, exist_ok=True)

    # 1. INPI 1: Autoadscripción indígena nacional y estatal (Muestra Censal 2020, 3+ años)
    auto_ent = defaultdict(dict)
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_1_auto_ent.xlsx'), 'Autoadscripción'):
        if len(r) < 8:
            continue
        cve_raw = r[0].strip()
        if not re.match(r'^\d{1,2}$', cve_raw):
            continue
        ent = norm_ent(cve_raw)
        tipo = r[3].strip()
        est = r[4].strip()
        p3 = to_num(r[5])
        si = to_num(r[6])
        if tipo == 'Población':
            if est == 'Estimación':
                auto_ent[ent]['pob3ymasMuestra'] = r_int(p3)
                auto_ent[ent]['autoInd'] = r_int(si)
            elif est == 'Error estándar':
                auto_ent[ent]['autoIndEe'] = r_num(si, 1)
            elif est == 'Límite inferior de confianza':
                auto_ent[ent]['autoIndIcInf'] = r_int(si)
            elif est == 'Límite superior de confianza':
                auto_ent[ent]['autoIndIcSup'] = r_int(si)
            elif est == 'Coeficiente de variación':
                auto_ent[ent]['autoIndCv'] = r_num(si * 100.0, 2) if si is not None else None
        elif tipo == 'Porcentaje':
            if est == 'Estimación':
                auto_ent[ent]['pctAutoInd'] = r_num(si * 100.0, 2) if si is not None else None
            elif est == 'Error estándar':
                auto_ent[ent]['pctAutoIndEe'] = r_num(si * 100.0, 3) if si is not None else None
            elif est == 'Límite inferior de confianza':
                auto_ent[ent]['pctAutoIndIcInf'] = r_num(si * 100.0, 2) if si is not None else None
            elif est == 'Límite superior de confianza':
                auto_ent[ent]['pctAutoIndIcSup'] = r_num(si * 100.0, 2) if si is not None else None
            elif est == 'Coeficiente de variación':
                auto_ent[ent]['pctAutoIndCv'] = r_num(si * 100.0, 2) if si is not None else None

    # 2. INPI 2: Autoadscripción indígena municipal (Muestra Censal 2020, 3+ años)
    auto_mun = defaultdict(dict)
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_2_auto_mun.xlsx'), 'Autoadscripción'):
        if len(r) < 10:
            continue
        cve_raw = r[0].strip()
        if not re.match(r'^\d{4,5}$', cve_raw):
            continue
        cve = norm_mun(cve_raw)
        cob = r[4].strip()
        tipo = r[5].strip()
        est = r[6].strip()
        p3 = to_num(r[7])
        si = to_num(r[8])
        auto_mun[cve]['cobertura'] = cob
        if 'muestra insuficiente' in cob.lower():
            continue
        if tipo == 'Población':
            if est == 'Estimación':
                auto_mun[cve]['pob3ymasMuestra'] = r_int(p3)
                auto_mun[cve]['autoInd'] = r_int(si)
            elif est == 'Error estándar':
                auto_mun[cve]['autoIndEe'] = r_num(si, 1)
            elif est == 'Límite inferior de confianza':
                auto_mun[cve]['autoIndIcInf'] = r_int(max(0.0, si)) if si is not None else None
            elif est == 'Límite superior de confianza':
                auto_mun[cve]['autoIndIcSup'] = r_int(si)
            elif est == 'Coeficiente de variación':
                auto_mun[cve]['autoIndCv'] = r_num(si * 100.0, 2) if si is not None else None
        elif tipo == 'Porcentaje':
            if est == 'Estimación':
                auto_mun[cve]['pctAutoInd'] = r_num(si * 100.0, 2) if si is not None else None
            elif est == 'Coeficiente de variación':
                auto_mun[cve]['pctAutoIndCv'] = r_num(si * 100.0, 2) if si is not None else None

    # 3. INPI 3: Población indígena en hogares y afromexicana estatal/nacional
    hog_ent = {}
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_3_hog_ent.xlsx'), 'Entidad'):
        if len(r) >= 7 and re.match(r'^\d{1,2}$', r[0].strip()):
            ent = norm_ent(r[0])
            hog_ent[ent] = {
                'name': r[1].strip(),
                'pobTotal': r_int(to_num(r[2])),
                'pHogInd': r_int(to_num(r[3])),
                'pctPHogInd': r_num(to_num(r[4]), 2),
                'pobAfro': r_int(to_num(r[5])),
                'pctPobAfro': r_num(to_num(r[6]), 2),
            }

    # 4. INPI 4: Población indígena en hogares y afromexicana municipal + Tipologías oficiales INPI
    hog_mun = {}
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_4_hog_mun.xlsx'), 'Municipio'):
        if len(r) >= 13 and re.match(r'^\d{4,5}$', r[0].strip()):
            cve = norm_mun(r[1] or r[0])
            t_ind_code, t_ind_short, t_ind_raw = norm_tipomun_ind(r[9])
            t_afro_code, t_afro_short, t_afro_raw = norm_tipomun_afro(r[12])
            hog_mun[cve] = {
                'cveEnt': norm_ent(r[2]),
                'entityName': r[3].strip(),
                'name': r[5].strip(),
                'pobTotal': r_int(to_num(r[6])),
                'pHogInd': r_int(to_num(r[7])),
                'pctPHogInd': r_num(to_num(r[8]), 2),
                'tipoMunIndCode': t_ind_code,
                'tipoMunIndLabel': t_ind_short,
                'tipoMunIndOfficial': t_ind_raw,
                'pobAfro': r_int(to_num(r[10])),
                'pctPobAfro': r_num(to_num(r[11]), 2),
                'tipoMunAfroCode': t_afro_code,
                'tipoMunAfroLabel': t_afro_short,
                'tipoMunAfroOfficial': t_afro_raw,
            }

    # 5. INPI 6, 7, 8: 68 pueblos indígenas (Catálogo INALI) nacional, estatal y municipal
    pueblos_nac = []
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_6_pueblos_nac.xlsx'), 'PUEBLO-NACIONAL'):
        if len(r) >= 4 and re.match(r'^\d+$', r[0].strip()):
            cnt = r_int(to_num(r[3]))
            if cnt and cnt > 0:
                pueblos_nac.append({
                    'code': r[0].strip(),
                    'lengua': r[1].strip(),
                    'pueblo': r[2].strip(),
                    'pHogInd': cnt,
                })
    pueblos_nac.sort(key=lambda x: x['pHogInd'], reverse=True)

    pueblos_ent = defaultdict(list)
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_7_pueblos_ent.xlsx'), 'ENT-PUEBLO'):
        if len(r) >= 7 and re.match(r'^\d+$', r[1].strip()):
            ent = norm_ent(r[4])
            cnt = r_int(to_num(r[6]))
            if cnt and cnt > 0:
                pueblos_ent[ent].append({
                    'code': r[1].strip(),
                    'lengua': r[2].strip(),
                    'pueblo': r[3].strip(),
                    'pHogInd': cnt,
                })
    for ent in pueblos_ent:
        pueblos_ent[ent].sort(key=lambda x: x['pHogInd'], reverse=True)

    pueblos_mun_raw = defaultdict(list)
    for r in read_xlsx_sheet(os.path.join(TMP_DIR, 'inpi_8_pueblos_mun.xlsx'), 'MUN-PUEBLO'):
        if len(r) >= 10 and re.match(r'^\d{4,5}$', r[1].strip()):
            cve = norm_mun(r[1])
            cnt = r_int(to_num(r[9]))
            if cnt and cnt > 0:
                pueblos_mun_raw[cve].append((cnt, r[4].strip(), r[3].strip()))
    pueblos_mun_top = {}
    for cve, lst in pueblos_mun_raw.items():
        lst.sort(key=lambda x: x[0], reverse=True)
        pueblos_mun_top[cve] = {
            'count': len(lst),
            'dominant': lst[0][1],
            'top': [{'pueblo': p, 'lengua': l, 'pHogInd': c} for c, p, l in lst[:5]],
        }

    # 6. INEGI Censo 2020 Etnicidad (direct socioeconomic indicators for HLI and Afromexican by state)
    etn_path = os.path.join(TMP_DIR, 'inegi_b_etn.xlsx')

    def parse_alfab_sheet(sheet_name: str):
        out = {}
        for r in read_xlsx_sheet(etn_path, sheet_name):
            if len(r) >= 9 and r[1].strip() == 'Total':
                ent = extract_ent_from_label(r[0])
                if not ent:
                    continue
                tot15 = to_num(r[2])
                alf_tot = to_num(r[3])
                alf_m = to_num(r[4])
                alf_f = to_num(r[5])
                analf_tot = to_num(r[6])
                analf_m = to_num(r[7])
                analf_f = to_num(r[8])
                if tot15 and tot15 > 0:
                    den_m = (alf_m or 0) + (analf_m or 0)
                    den_f = (alf_f or 0) + (analf_f or 0)
                    out[ent] = {
                        'pob15ymas': r_int(tot15),
                        'pctAlfab': r_num((alf_tot / tot15) * 100.0, 2) if alf_tot is not None else None,
                        'pctAnalf': r_num((analf_tot / tot15) * 100.0, 2) if analf_tot is not None else None,
                        'pctAnalfM': r_num(((analf_m or 0) / den_m) * 100.0, 2) if den_m > 0 else None,
                        'pctAnalfF': r_num(((analf_f or 0) / den_f) * 100.0, 2) if den_f > 0 else None,
                    }
        return out

    def parse_econ_sheet(sheet_name: str):
        out = {}
        for r in read_xlsx_sheet(etn_path, sheet_name):
            if len(r) >= 8 and r[1].strip() == 'Total' and r[2].strip() == 'Total':
                ent = extract_ent_from_label(r[0])
                if not ent:
                    continue
                p12 = to_num(r[3])
                pea = to_num(r[4])
                ocup = to_num(r[5])
                desoc = to_num(r[6])
                pnea = to_num(r[7])
                if p12 and p12 > 0:
                    out[ent] = {
                        'pob12ymas': r_int(p12),
                        'pea': r_int(pea),
                        'pctPea': r_num((pea / p12) * 100.0, 2) if pea is not None else None,
                        'pctOcupDePea': r_num((ocup / pea) * 100.0, 2) if (ocup is not None and pea and pea > 0) else None,
                        'pctDesocDePea': r_num((desoc / pea) * 100.0, 2) if (desoc is not None and pea and pea > 0) else None,
                        'pctPnea': r_num((pnea / p12) * 100.0, 2) if pnea is not None else None,
                    }
        return out

    def parse_hog_sheet(sheet_name: str):
        out = {}
        for r in read_xlsx_sheet(etn_path, sheet_name):
            if len(r) >= 10:
                ent = extract_ent_from_label(r[0])
                if not ent:
                    continue
                tot = to_num(r[1])
                fam = to_num(r[2])
                nuc = to_num(r[3])
                amp = to_num(r[4])
                unip = to_num(r[8])
                if tot and tot > 0:
                    out[ent] = {
                        'hogares': r_int(tot),
                        'pctFamiliar': r_num((fam / tot) * 100.0, 2) if fam is not None else None,
                        'pctNuclear': r_num((nuc / tot) * 100.0, 2) if nuc is not None else None,
                        'pctAmpliado': r_num((amp / tot) * 100.0, 2) if amp is not None else None,
                        'pctUnipersonal': r_num((unip / tot) * 100.0, 2) if unip is not None else None,
                    }
        return out

    hli_alfab = parse_alfab_sheet('06')
    hli_econ = parse_econ_sheet('08')
    hog_ind_censal = parse_hog_sheet('10')
    afro_alfab = parse_alfab_sheet('16')
    afro_econ = parse_econ_sheet('18')
    hog_afro_censal = parse_hog_sheet('20')

    # Helper to extract ITER 2020 HLI + socio-housing context
    def extract_iter_context(it: dict | None):
        if not it:
            return {}
        p3 = to_num(it.get('P_3YMAS'))
        hli = to_num(it.get('P3YM_HLI'))
        mono = to_num(it.get('P3HLINHE'))
        bili = to_num(it.get('P3HLI_HE'))
        vph = to_num(it.get('TVIVPARHAB'))
        piso_t = to_num(it.get('VPH_PISOTI'))
        sin_agua = to_num(it.get('VPH_AGUAFV'))
        sin_dren = to_num(it.get('VPH_NODREN'))
        sin_elec = to_num(it.get('VPH_S_ELEC'))
        p15 = to_num(it.get('P_15YMAS'))
        analf = to_num(it.get('P15YM_AN'))
        p6_14 = (to_num(it.get('P_6A11')) or 0) + (to_num(it.get('P_12A14')) or 0)
        inas_6_14 = (to_num(it.get('P6A11_NOA')) or 0) + (to_num(it.get('P12A14NOA')) or 0)
        p12 = to_num(it.get('P_12YMAS'))
        pea = to_num(it.get('PEA'))
        ocup = to_num(it.get('POCUPADA'))
        graproes = to_num(it.get('GRAPROES'))
        prom_ocup_c = to_num(it.get('PRO_OCUP_C'))
        return {
            'pob3ymas': r_int(p3),
            'p3ymHli': r_int(hli),
            'pctHli': r_num((hli / p3) * 100.0, 2) if (hli is not None and p3 and p3 > 0) else None,
            'p3hliNhe': r_int(mono),
            'pctMonolingueDeHli': r_num((mono / hli) * 100.0, 2) if (mono is not None and hli and hli > 0) else None,
            'p3hliHe': r_int(bili),
            'pctBilingueDeHli': r_num((bili / hli) * 100.0, 2) if (bili is not None and hli and hli > 0) else None,
            # Territorial socio-housing context (ITER 2020 total population/dwellings of the unit)
            'ctxGraproes': r_num(graproes, 2),
            'ctxPctAnalf': r_num((analf / p15) * 100.0, 2) if (analf is not None and p15 and p15 > 0) else None,
            'ctxPctInasist6_14': r_num((inas_6_14 / p6_14) * 100.0, 2) if p6_14 > 0 else None,
            'ctxPctPea': r_num((pea / p12) * 100.0, 2) if (pea is not None and p12 and p12 > 0) else None,
            'ctxPctOcup': r_num((ocup / pea) * 100.0, 2) if (ocup is not None and pea and pea > 0) else None,
            'ctxVph': r_int(vph),
            'ctxPctPisoTierra': r_num((piso_t / vph) * 100.0, 2) if (piso_t is not None and vph and vph > 0) else None,
            'ctxPctSinAgua': r_num((sin_agua / vph) * 100.0, 2) if (sin_agua is not None and vph and vph > 0) else None,
            'ctxPctSinDrenaje': r_num((sin_dren / vph) * 100.0, 2) if (sin_dren is not None and vph and vph > 0) else None,
            'ctxPctSinElec': r_num((sin_elec / vph) * 100.0, 2) if (sin_elec is not None and vph and vph > 0) else None,
            'ctxPromOcupCuarto': r_num(prom_ocup_c, 2),
        }

    # Build national + 32 states payload
    ent_records = {}
    for ent in sorted(hog_ent.keys()):
        h = hog_ent[ent]
        a = auto_ent.get(ent, {})
        it_ctx = extract_iter_context(iter_ent.get(ent))
        eic = eic_ent.get(ent, {})
        eic_v = eic.get('v', {}) if isinstance(eic, dict) else {}

        pue_list = pueblos_nac[:15] if ent == '00' else pueblos_ent.get(ent, [])[:12]
        pue_count = len(pueblos_nac) if ent == '00' else len(pueblos_ent.get(ent, []))

        ent_records[ent] = {
            'cvegeo': ent,
            'cveEnt': ent,
            'name': h['name'],
            'pobTotal': h['pobTotal'],
            # 1. Criterio lingüístico (INEGI ITER 2020, 3+ años)
            **it_ctx,
            # 2. Criterio de hogar indígena (INPI / INEGI Censo 2020, población total)
            'pHogInd': h['pHogInd'],
            'pctPHogInd': h['pctPHogInd'],
            # 3. Criterio de autoadscripción indígena (INPI Muestra Censal 2020, 3+ años, IC 90%)
            'autoInd': a.get('autoInd'),
            'pctAutoInd': a.get('pctAutoInd'),
            'autoIndEe': a.get('autoIndEe'),
            'autoIndCv': a.get('autoIndCv'),
            'autoIndIcInf': a.get('autoIndIcInf'),
            'autoIndIcSup': a.get('autoIndIcSup'),
            'autoIndCobertura': 'Muestra censal 2020 (IC 90%)',
            # 4. Población afromexicana o afrodescendiente (Censo 2020, población total)
            'pobAfro': h['pobAfro'],
            'pctPobAfro': h['pctPobAfro'],
            # 5. Condiciones educativas, económicas y hogares DIRECTAS por grupo poblacional (INEGI Etnicidad 2020)
            'hliEduc': hli_alfab.get(ent),
            'hliEcon': hli_econ.get(ent),
            'hogIndCensal': hog_ind_censal.get(ent),
            'afroEduc': afro_alfab.get(ent),
            'afroEcon': afro_econ.get(ent),
            'hogAfroCensal': hog_afro_censal.get(ent),
            # 6. Pueblos indígenas presentes (INPI / INALI 2020)
            'numPueblos': pue_count,
            'puebloDominante': pue_list[0]['pueblo'] if pue_list else None,
            'topPueblos': pue_list,
            # 7. EIC 2025 (Encuesta probabilística IC 90%)
            'eic25PctAutoInd': r_num(to_num(eic_v.get('PCN_POB_IND')), 2),
            'eic25PctHli': r_num(to_num(eic_v.get('PCN_P3YM_HLI')), 2),
            'eic25PctMonolingue': r_num(to_num(eic_v.get('PCN_P3HLINHE')), 2),
            'eic25PctComprende': r_num(to_num(eic_v.get('PCN_P3NHLI_CLI')), 2),
            'eic25PHogInd': r_int(to_num(eic_v.get('PHOG_IND'))),
            'eic25PctAfro': r_num(to_num(eic_v.get('PCN_POB_AFRO')), 2),
        }

    # Build municipal payload (2,469 municipalities) + weighted typology aggregates
    mun_records = {}
    typo_ind_agg = defaultdict(lambda: defaultdict(float))
    typo_afro_agg = defaultdict(lambda: defaultdict(float))
    typo_ind_labels = {}
    typo_afro_labels = {}
    insufficient_sample_munis = []

    for cve in sorted(hog_mun.keys()):
        h = hog_mun[cve]
        a = auto_mun.get(cve, {})
        it = iter_mun.get(cve)
        it_ctx = extract_iter_context(it)
        eic = eic_mun.get(cve, {})
        eic_v = eic.get('v', {}) if isinstance(eic, dict) else {}
        pue_info = pueblos_mun_top.get(cve)

        cob = a.get('cobertura', 'Sin cobertura')
        if 'muestra insuficiente' in cob.lower():
            insufficient_sample_munis.append({'cvegeo': cve, 'name': h['name'], 'entityName': h['entityName']})

        mun_records[cve] = {
            'cvegeo': cve,
            'cveEnt': h['cveEnt'],
            'cveMun': cve[2:],
            'name': h['name'],
            'entityName': h['entityName'],
            'pobTotal': h['pobTotal'],
            **it_ctx,
            'pHogInd': h['pHogInd'],
            'pctPHogInd': h['pctPHogInd'],
            'tipoMunIndCode': h['tipoMunIndCode'],
            'tipoMunIndLabel': h['tipoMunIndLabel'],
            'autoInd': a.get('autoInd'),
            'pctAutoInd': a.get('pctAutoInd'),
            'autoIndEe': a.get('autoIndEe'),
            'autoIndCv': a.get('autoIndCv'),
            'autoIndIcInf': a.get('autoIndIcInf'),
            'autoIndIcSup': a.get('autoIndIcSup'),
            'autoIndCobertura': cob,
            'pobAfro': h['pobAfro'],
            'pctPobAfro': h['pctPobAfro'],
            'tipoMunAfroCode': h['tipoMunAfroCode'],
            'tipoMunAfroLabel': h['tipoMunAfroLabel'],
            'numPueblos': pue_info['count'] if pue_info else 0,
            'puebloDominante': pue_info['dominant'] if pue_info else None,
            'topPueblos': pue_info['top'] if pue_info else [],
            'eic25PctAutoInd': r_num(to_num(eic_v.get('PCN_POB_IND')), 2),
            'eic25PctHli': r_num(to_num(eic_v.get('PCN_P3YM_HLI')), 2),
            'eic25PctAfro': r_num(to_num(eic_v.get('PCN_POB_AFRO')), 2),
            'eic25Status': eic.get('samplingStatus') if isinstance(eic, dict) else None,
        }

        # Accumulate STRICTLY numerator/denominator sums by INPI typology (NEVER sum percentages!)
        if it:
            def acc_bucket(bucket_map, label_map, code, label):
                if code is None:
                    return
                label_map[code] = label
                b = bucket_map[code]
                b['munCount'] += 1
                b['pobTot'] += to_num(it.get('POBTOT')) or 0
                b['pHogInd'] += h['pHogInd'] or 0
                b['pobAfro'] += h['pobAfro'] or 0
                b['p3'] += to_num(it.get('P_3YMAS')) or 0
                b['hli'] += to_num(it.get('P3YM_HLI')) or 0
                b['p15'] += to_num(it.get('P_15YMAS')) or 0
                b['analf'] += to_num(it.get('P15YM_AN')) or 0
                b['p12'] += to_num(it.get('P_12YMAS')) or 0
                b['pea'] += to_num(it.get('PEA')) or 0
                b['vph'] += to_num(it.get('TVIVPARHAB')) or 0
                b['pisoT'] += to_num(it.get('VPH_PISOTI')) or 0
                b['sinAgua'] += to_num(it.get('VPH_AGUAFV')) or 0
                b['sinDren'] += to_num(it.get('VPH_NODREN')) or 0
                b['sinElec'] += to_num(it.get('VPH_S_ELEC')) or 0
                gp = to_num(it.get('GRAPROES'))
                p15v = to_num(it.get('P_15YMAS'))
                if gp is not None and p15v and p15v > 0:
                    b['graproesWeightedNum'] += gp * p15v
                    b['graproesWeightedDen'] += p15v

            acc_bucket(typo_ind_agg, typo_ind_labels, h['tipoMunIndCode'], h['tipoMunIndLabel'])
            acc_bucket(typo_afro_agg, typo_afro_labels, h['tipoMunAfroCode'], h['tipoMunAfroLabel'])

    def finalize_agg(agg_map, label_map):
        out = []
        for code in sorted(agg_map.keys(), reverse=True):
            b = agg_map[code]
            out.append({
                'code': code,
                'label': label_map[code],
                'municipalityCount': int(b['munCount']),
                'pobTotal': int(round(b['pobTot'])),
                'pHogInd': int(round(b['pHogInd'])),
                'pobAfro': int(round(b['pobAfro'])),
                'pctHli': r_num((b['hli'] / b['p3']) * 100.0, 2) if b['p3'] > 0 else None,
                'pctAnalf': r_num((b['analf'] / b['p15']) * 100.0, 2) if b['p15'] > 0 else None,
                'graproes': r_num(b['graproesWeightedNum'] / b['graproesWeightedDen'], 2) if b['graproesWeightedDen'] > 0 else None,
                'pctPea': r_num((b['pea'] / b['p12']) * 100.0, 2) if b['p12'] > 0 else None,
                'pctPisoTierra': r_num((b['pisoT'] / b['vph']) * 100.0, 2) if b['vph'] > 0 else None,
                'pctSinAgua': r_num((b['sinAgua'] / b['vph']) * 100.0, 2) if b['vph'] > 0 else None,
                'pctSinDrenaje': r_num((b['sinDren'] / b['vph']) * 100.0, 2) if b['vph'] > 0 else None,
                'pctSinElec': r_num((b['sinElec'] / b['vph']) * 100.0, 2) if b['vph'] > 0 else None,
            })
        return out

    manifest = {
        'schemaVersion': '1.0.0',
        'sourceId': 'inpi_diversidad_2020',
        'title': 'Indicadores Socioeconómicos de los Pueblos Indígenas y Afromexicano (INPI 2020) y Etnicidad (INEGI 2020–2025)',
        'institutions': [
            'Instituto Nacional de los Pueblos Indígenas (INPI)',
            'Instituto Nacional de Estadística y Geografía (INEGI)',
        ],
        'officialUrls': {
            'inpiIndicadores2020': 'https://www.inpi.gob.mx/indicadores2020/',
            'inegiCenso2020': 'https://www.inegi.org.mx/programas/ccpv/2020/',
            'inegiEic2025': 'https://www.inegi.org.mx/programas/eic/2025/',
            'inaliCatalogo': 'http://site.inali.gob.mx/pdf/catalogo_lenguas_indigenas.pdf',
        },
        'referenceYear': 2020,
        'entityCount': 32,
        'municipalityCount': len(mun_records),
        'pueblosCount': len(pueblos_nac),
        'insufficientSampleAutoadscripcion': insufficient_sample_munis,
        'nationalConceptualComparison': {
            'hablantesLenguaIndigena3ymas': ent_records['00']['p3ymHli'],
            'pctHablantesLenguaIndigena': ent_records['00']['pctHli'],
            'poblacionIndigenaEnHogares': ent_records['00']['pHogInd'],
            'pctPoblacionIndigenaEnHogares': ent_records['00']['pctPHogInd'],
            'poblacionIndigenaAutoadscrita3ymas': ent_records['00']['autoInd'],
            'pctPoblacionIndigenaAutoadscrita': ent_records['00']['pctAutoInd'],
            'poblacionAfromexicana': ent_records['00']['pobAfro'],
            'pctPoblacionAfromexicana': ent_records['00']['pctPobAfro'],
        },
        'typologyAggregatesIndigena': finalize_agg(typo_ind_agg, typo_ind_labels),
        'typologyAggregatesAfromexicana': finalize_agg(typo_afro_agg, typo_afro_labels),
        'pueblosNacional': pueblos_nac,
        'conceptualDistinctionNotes': [
            'Criterio lingüístico (Hablantes de lengua indígena, 3+ años · Censo 2020): personas de 3 años y más que declaran hablar alguna lengua indígena (7.36 millones, 6.1% de 3+ años). NO equivale a población indígena en hogares ni a autoadscripción.',
            'Criterio de hogar (Población indígena en hogares · Metodología INPI, Censo 2020): total de personas que habitan en hogares censales donde la persona de referencia, su cónyuge o alguno de sus ascendientes declara hablar lengua indígena (11.98 millones, 9.5% de la población total).',
            'Criterio de autoadscripción indígena (INPI · Muestra Censal 2020, 3+ años): personas de 3 años y más que se reconocen indígenas conforme a su cultura (23.23 millones, 19.4% de 3+ años). Proviene del Cuestionario Ampliado (estimación muestral con EE, IC 90% y CV% oficial; 786 municipios censados, 1,679 muestreados y 3 con muestra insuficiente preservados sin dato).',
            'Población afromexicana o afrodescendiente (Censo 2020 · población total): personas que se autorreconocen afrodescendientes, negras o afromexicanas (2.58 millones, 2.0% de la población total).',
            'Condiciones educativas, económicas y de vivienda: a nivel nacional y por entidad federativa se reportan las tasas directas específicas de población hablante de lengua indígena y población afromexicana (Tabulados de Etnicidad 06, 08, 16 y 18 del Censo 2020); a nivel municipal se presentan los indicadores socioeconómicos y de vivienda del municipio (ITER 2020) cruzados con la tipología oficial municipal del INPI, diferenciando explícitamente contexto municipal frente a tasa específica de subpoblación.',
        ],
    }

    with open(os.path.join(OUT_DIV, 'manifest.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    with open(os.path.join(OUT_DIV, 'nacional_entidades.json'), 'w', encoding='utf-8') as f:
        json.dump({'units': ent_records}, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(OUT_DIV, 'municipios.json'), 'w', encoding='utf-8') as f:
        json.dump({'units': mun_records}, f, ensure_ascii=False, separators=(',', ':'))

    print(f'[DIVERSIDAD] Wrote {len(ent_records)} ent/nac + {len(mun_records)} mun records ({len(pueblos_nac)} pueblos).')
    print('[DIVERSIDAD] National 4-concept check:', manifest['nationalConceptualComparison'])
    print('[DIVERSIDAD] Insufficient sample munis:', insufficient_sample_munis)


if __name__ == '__main__':
    iter_ent, iter_mun = load_iter2020_all()
    eic_ent, eic_mun = load_eic2025_all()
    print(f'Loaded ITER 2020: {len(iter_ent)} ent/nac, {len(iter_mun)} mun | EIC 2025: {len(eic_ent)} ent/nac, {len(eic_mun)} mun')
    build_migracion(iter_ent, iter_mun, eic_ent, eic_mun)
    build_diversidad(iter_ent, iter_mun, eic_ent, eic_mun)
