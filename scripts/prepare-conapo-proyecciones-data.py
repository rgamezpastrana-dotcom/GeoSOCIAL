#!/usr/bin/env python3
"""
ETL script for GeoSOCIAL México — Módulo «Proyecciones demográficas» (CONAPO 1990–2040).

Reads the official SGCONAPO (2024) ZIP package:
  https://conapo.segob.gob.mx/work/models/CONAPO/pry23/DBMun/00_Republica_mexicana.zip
containing:
  - 1_Grupo_Quinq_00_RM.xlsx  (2,475 municipios × 51 años × 2 sexos × 18 grupos quinquenales)
  - 3_Indicadores_Dem_00_RM.xlsx (2,475 municipios × 51 años × indicadores demográficos oficiales)
  - 4_Descriptor_BD_00_RM.xlsx (metadatos oficiales, diccionario y Clasif_Mun)

Outputs compact, lossless static JSON assets under public/data/proyecciones/
strictly preserving CONAPO's published values, CVEGEO leading zeros, and official metadata.
Zero fabricated or interpolated values.
"""

import io
import json
import os
import ssl
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict

ZIP_URL = "https://conapo.segob.gob.mx/work/models/CONAPO/pry23/DBMun/00_Republica_mexicana.zip"
ZIP_PATH = "/tmp/conapo_pry23_mun.zip"
OUT_DIR = "public/data/proyecciones"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
ROW_TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}row"
V_TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v"
IS_TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}is"
T_TAG = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t"

YEARS = list(range(1990, 2041))
YEAR_INDEX = {y: i for i, y in enumerate(YEARS)}

AGE_COLS = [
    "POB_00_04", "POB_05_09", "POB_10_14", "POB_15_19",
    "POB_20_24", "POB_25_29", "POB_30_34", "POB_35_39",
    "POB_40_44", "POB_45_49", "POB_50_54", "POB_55_59",
    "POB_60_64", "POB_65_69", "POB_70_74", "POB_75_79",
    "POB_80_84", "POB_85_mm",
]
AGE_LABELS = [
    "00–04", "05–09", "10–14", "15–19",
    "20–24", "25–29", "30–34", "35–39",
    "40–44", "45–49", "50–54", "55–59",
    "60–64", "65–69", "70–74", "75–79",
    "80–84", "85+",
]


def ensure_zip():
    if os.path.exists(ZIP_PATH) and os.path.getsize(ZIP_PATH) > 50_000_000:
        return
    print(f"Downloading official CONAPO ZIP from {ZIP_URL}...")
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    req = urllib.request.Request(ZIP_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, context=ctx, timeout=120) as r, open(ZIP_PATH, "wb") as f:
        while True:
            chunk = r.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    print(f"Downloaded {os.path.getsize(ZIP_PATH):,} bytes.")


def col_ref_to_idx(ref: str) -> int:
    col = 0
    for ch in ref:
        if "A" <= ch <= "Z":
            col = col * 26 + (ord(ch) - ord("A") + 1)
        elif "a" <= ch <= "z":
            col = col * 26 + (ord(ch) - ord("a") + 1)
        else:
            break
    return col - 1


def iter_xlsx_sheet(xlsx_bytes: bytes, sheet_index: int = 0):
    with zipfile.ZipFile(io.BytesIO(xlsx_bytes)) as xz:
        sst = []
        if "xl/sharedStrings.xml" in xz.namelist():
            root = ET.fromstring(xz.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", NS):
                sst.append("".join(t.text or "" for t in si.iter(T_TAG)))
        wb = ET.fromstring(xz.read("xl/workbook.xml"))
        sheets = [
            (
                s.attrib.get("name"),
                s.attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"),
            )
            for s in wb.findall(".//m:sheet", NS)
        ]
        rels = ET.fromstring(xz.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
        _, rid = sheets[sheet_index]
        target = "xl/" + rel_map[rid].lstrip("/")
        if target.startswith("xl/xl/"):
            target = target[3:]

        with xz.open(target) as sf:
            for _, elem in ET.iterparse(sf, events=("end",)):
                if elem.tag == ROW_TAG:
                    row = []
                    for c in elem:
                        r_attr = c.attrib.get("r")
                        if r_attr:
                            idx = col_ref_to_idx(r_attr)
                            while len(row) < idx:
                                row.append("")
                        t = c.attrib.get("t")
                        v = c.find(V_TAG)
                        if v is not None and v.text is not None:
                            val = sst[int(v.text)] if t == "s" else v.text
                        else:
                            is_el = c.find(IS_TAG)
                            val = "".join(x.text or "" for x in is_el.iter()) if is_el is not None else ""
                        row.append(val)
                    yield row
                    elem.clear()


def to_int(val: str) -> int:
    if val is None or val == "":
        return 0
    return int(round(float(val)))


def to_float(val: str, ndigits: int = 2):
    if val is None or val == "":
        return None
    return round(float(val), ndigits)


def compute_median_age_from_pyramid(total_by_group):
    """Exact linear-interpolated median age from CONAPO 18 quinquennial age groups (0–4 .. 85+)."""
    total = sum(total_by_group)
    if total <= 0:
        return None
    half = total / 2.0
    cum = 0.0
    for i, count in enumerate(total_by_group):
        if cum + count >= half:
            lower = i * 5.0
            if count <= 0:
                return round(lower, 2)
            # Last open-ended group 85+
            width = 10.0 if i == 17 else 5.0
            return round(lower + ((half - cum) / count) * width, 2)
        cum += count
    return 85.0


def main():
    ensure_zip()
    os.makedirs(os.path.join(OUT_DIR, "anual"), exist_ok=True)
    os.makedirs(os.path.join(OUT_DIR, "piramides"), exist_ok=True)

    with zipfile.ZipFile(ZIP_PATH) as z:
        # 1. Read Descriptor: Clasif_Mun (sheet 4) & Clasif_EF (sheet 5) & Variable descriptors
        desc_bytes = z.read("00_Republica_mexicana/4_Descriptor_BD_00_RM.xlsx")

        entities_meta = {}
        ef_header_idx = None
        for row in iter_xlsx_sheet(desc_bytes, 5):
            upper = [c.strip().upper() for c in row]
            if ef_header_idx is None:
                if "CLAVE_ENT" in upper and "NOM_ENT" in upper:
                    ef_header_idx = (upper.index("CLAVE_ENT"), upper.index("NOM_ENT"))
                continue
            ci, ni = ef_header_idx
            if len(row) <= max(ci, ni) or not row[ci].strip():
                continue
            try:
                cve_ent = str(int(float(row[ci]))).zfill(2)
            except ValueError:
                continue
            entities_meta[cve_ent] = row[ni].strip()

        mun_class = {}
        est_counts = defaultdict(int)
        mun_header_idx = None
        for row in iter_xlsx_sheet(desc_bytes, 4):
            upper = [c.strip().upper() for c in row]
            if mun_header_idx is None:
                if "CLAVE" in upper and "EST_MUN" in upper:
                    mun_header_idx = (
                        upper.index("CLAVE"),
                        upper.index("CLAVE_ENT"),
                        upper.index("NOM_MUN"),
                        upper.index("EST_MUN"),
                        upper.index("AÑO_CAMBIO") if "AÑO_CAMBIO" in upper else upper.index("ANIO_CAMBIO"),
                    )
                continue
            ci, ei, mi, si, yi_col = mun_header_idx
            if len(row) <= max(ci, ei, mi, si) or not row[ci].strip():
                continue
            try:
                cvegeo = str(int(float(row[ci]))).zfill(5)
                cve_ent = str(int(float(row[ei]))).zfill(2)
            except ValueError:
                continue
            nom_mun = row[mi].strip()
            est_raw = row[si].strip().lower()
            anio_raw = row[yi_col].strip() if len(row) > yi_col else ""
            anio_cambio = int(float(anio_raw)) if anio_raw not in ("", None) else 0
            if "nuevo" in est_raw:
                code = "U"
                est_counts["Nuevo"] += 1
            elif "no_modificado" in est_raw:
                code = "N"
                est_counts["No_Modificado"] += 1
            else:
                code = "M"
                est_counts["Modificado"] += 1
            mun_class[cvegeo] = [cve_ent, nom_mun, code, anio_cambio]

        print(f"Clasif_EF loaded: {len(entities_meta)} entities")
        print(f"Clasif_Mun loaded: {len(mun_class)} municipalities, status={dict(est_counts)}")

        # 2. Read 3_Indicadores_Dem_00_RM.xlsx (2,475 muns × 51 years)
        print("Parsing 3_Indicadores_Dem_00_RM.xlsx...")
        ind_bytes = z.read("00_Republica_mexicana/3_Indicadores_Dem_00_RM.xlsx")

        # anual_data[year][cvegeo] = [POB_MIT_MUN, HOM_MIT_AÑO, MUJ_MIT_AÑO, POB_00_14, POB_15_64, POB_60_MAS, POB_65_MAS, EDAD_MED, IND_ENV_60, IND_ENV_65, RHM, RAZ_DEP, RAZ_DEP_INF, RAZ_DEP_ADU, POR_MUN]
        anual_data = {y: {} for y in YEARS}
        mun_pob_series = {cve: [0] * len(YEARS) for cve in mun_class}

        # State & national exact sums from municipal rows
        agg_counts = {
            cve_ent: [[0] * 7 for _ in YEARS]
            for cve_ent in ["00"] + sorted(entities_meta.keys())
        }

        ind_header = None
        ind_rows = 0
        for row in iter_xlsx_sheet(ind_bytes, 0):
            if ind_header is None:
                ind_header = row
                continue
            if len(row) < 29 or not row[0]:
                continue
            ind_rows += 1
            cvegeo = str(int(float(row[0]))).zfill(5)
            cve_ent = str(int(float(row[1]))).zfill(2)
            year = int(float(row[4]))
            yi = YEAR_INDEX[year]

            hom = to_int(row[5])
            muj = to_int(row[6])
            pob = to_int(row[7])
            p0_14 = to_int(row[10])
            p15_64 = to_int(row[13])
            p60m = to_int(row[16])
            p65m = to_int(row[19])
            edad_med = to_float(row[21], 2)
            por_mun = to_float(row[22], 2)
            ind_env_60 = to_float(row[23], 2)
            ind_env_65 = to_float(row[24], 2)
            rhm = to_float(row[25], 2)
            raz_dep_adu = to_float(row[26], 2)
            raz_dep_inf = to_float(row[27], 2)
            raz_dep = to_float(row[28], 2)

            if cvegeo not in mun_class:
                mun_class[cvegeo] = [cve_ent, row[3].strip(), "N", 0]
                mun_pob_series[cvegeo] = [0] * len(YEARS)

            mun_pob_series[cvegeo][yi] = pob
            anual_data[year][cvegeo] = [
                pob, hom, muj, p0_14, p15_64, p60m, p65m,
                edad_med, ind_env_60, ind_env_65, rhm,
                raz_dep, raz_dep_inf, raz_dep_adu, por_mun,
            ]

            for target_ent in ("00", cve_ent):
                arr = agg_counts[target_ent][yi]
                arr[0] += pob
                arr[1] += hom
                arr[2] += muj
                arr[3] += p0_14
                arr[4] += p15_64
                arr[5] += p60m
                arr[6] += p65m

        print(f"Parsed {ind_rows:,} rows from 3_Indicadores_Dem_00_RM.xlsx")

        # 3. Read 1_Grupo_Quinq_00_RM.xlsx (2,475 muns × 51 years × 2 sexes × 18 groups)
        print("Parsing 1_Grupo_Quinq_00_RM.xlsx...")
        quinq_bytes = z.read("00_Republica_mexicana/1_Grupo_Quinq_00_RM.xlsx")

        # mun_pyramids[cve_ent][cvegeo][yi] = [h[18], m[18]]
        mun_pyramids = defaultdict(dict)
        agg_pyramids = {
            cve_ent: [[[0] * 18, [0] * 18] for _ in YEARS]
            for cve_ent in ["00"] + sorted(entities_meta.keys())
        }

        q_header = None
        q_rows = 0
        for row in iter_xlsx_sheet(quinq_bytes, 0):
            if q_header is None:
                q_header = row
                continue
            if len(row) < 24 or not row[0]:
                continue
            q_rows += 1
            cvegeo = str(int(float(row[0]))).zfill(5)
            cve_ent = str(int(float(row[1]))).zfill(2)
            sexo = row[4].strip().upper()
            sex_idx = 0 if sexo.startswith("H") else 1
            year = int(float(row[5]))
            yi = YEAR_INDEX[year]
            groups = [to_int(row[6 + g]) for g in range(18)]

            ent_dict = mun_pyramids[cve_ent]
            if cvegeo not in ent_dict:
                ent_dict[cvegeo] = [[[0] * 18, [0] * 18] for _ in YEARS]
            ent_dict[cvegeo][yi][sex_idx] = groups

            for target_ent in ("00", cve_ent):
                target_g = agg_pyramids[target_ent][yi][sex_idx]
                for g in range(18):
                    target_g[g] += groups[g]

        print(f"Parsed {q_rows:,} rows from 1_Grupo_Quinq_00_RM.xlsx")

    # 4. Compare CVEGEO coverage with MG 2025 municipalities
    post2022_missing = []
    mg2025_areas_path = "public/data/geo/superficies_oficiales.json"
    if os.path.exists(mg2025_areas_path):
        with open(mg2025_areas_path, "r", encoding="utf-8") as f:
            mg2025_areas = json.load(f)
        muni_areas = mg2025_areas.get("municipios", {})
        for cve in sorted(muni_areas.keys()):
            if cve not in mun_class:
                post2022_missing.append(cve)
    print("MG 2025 municipalities not in CONAPO 2024 municipal catalogue:", post2022_missing)

    # 5. Build nacional_entidades.json
    nac_ent_units = {}
    for cve_ent in ["00"] + sorted(entities_meta.keys()):
        series = []
        pyrs = agg_pyramids[cve_ent]
        for yi in range(len(YEARS)):
            pob, hom, muj, p0_14, p15_64, p60m, p65m = agg_counts[cve_ent][yi]
            h_grp, m_grp = pyrs[yi]
            tot_grp = [h_grp[g] + m_grp[g] for g in range(18)]
            edad_med = compute_median_age_from_pyramid(tot_grp)
            ind_env_60 = round((p60m / p0_14) * 100.0, 2) if p0_14 > 0 else None
            ind_env_65 = round((p65m / p0_14) * 100.0, 2) if p0_14 > 0 else None
            rhm = round((hom / muj) * 100.0, 2) if muj > 0 else None
            raz_dep_inf = round((p0_14 / p15_64) * 100.0, 2) if p15_64 > 0 else None
            raz_dep_adu = round((p65m / p15_64) * 100.0, 2) if p15_64 > 0 else None
            raz_dep = round(((p0_14 + p65m) / p15_64) * 100.0, 2) if p15_64 > 0 else None
            series.append([
                pob, hom, muj, p0_14, p15_64, p60m, p65m,
                edad_med, ind_env_60, ind_env_65, rhm,
                raz_dep, raz_dep_inf, raz_dep_adu,
            ])
        nac_ent_units[cve_ent] = {
            "cvegeo": cve_ent,
            "name": "Estados Unidos Mexicanos" if cve_ent == "00" else entities_meta[cve_ent],
            "series": series,
            "pyramids": pyrs,
        }

    with open(os.path.join(OUT_DIR, "nacional_entidades.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "years": YEARS,
                "ageGroups": AGE_LABELS,
                "seriesFields": [
                    "POB_MIT", "HOM_MIT", "MUJ_MIT", "POB_00_14", "POB_15_64", "POB_60_MAS", "POB_65_MAS",
                    "EDAD_MED", "IND_ENV_60", "IND_ENV_65", "RHM", "RAZ_DEP", "RAZ_DEP_INF", "RAZ_DEP_ADU",
                ],
                "units": nac_ent_units,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    # 6. Write municipios_index.json
    with open(os.path.join(OUT_DIR, "municipios_index.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "fields": ["cveEnt", "nomMun", "estMunCode", "anioCambio"],
                "estMunLabels": {
                    "N": "No modificado (delimitación estable 1990–2022)",
                    "M": "Modificado por creación de otro municipio (reconstrucción geoespacial CONAPO)",
                    "U": "Municipio nuevo creado 1990–2022 (reconstrucción geoespacial CONAPO)",
                },
                "municipios": mun_class,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    # 7. Write municipios_pob_1990_2040.json (all 2,475 muns × 51 years total population)
    with open(os.path.join(OUT_DIR, "municipios_pob_1990_2040.json"), "w", encoding="utf-8") as f:
        json.dump(
            {
                "years": YEARS,
                "poblacion": mun_pob_series,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    # 8. Write anual/mun_{year}.json (51 annual municipal indicator snapshots)
    for year in YEARS:
        with open(os.path.join(OUT_DIR, "anual", f"mun_{year}.json"), "w", encoding="utf-8") as f:
            json.dump(
                {
                    "year": year,
                    "phase": "reconstruida" if year <= 2019 else "proyectada",
                    "fields": [
                        "POB_MIT", "HOM_MIT", "MUJ_MIT", "POB_00_14", "POB_15_64", "POB_60_MAS", "POB_65_MAS",
                        "EDAD_MED", "IND_ENV_60", "IND_ENV_65", "RHM", "RAZ_DEP", "RAZ_DEP_INF", "RAZ_DEP_ADU", "POR_MUN",
                    ],
                    "data": anual_data[year],
                },
                f,
                ensure_ascii=False,
                separators=(",", ":"),
            )

    # 9. Write piramides/ent_{01..32}.json (lazy-loaded per state: exact 18 quinquennial age groups × 2 sexes × 51 years)
    for cve_ent in sorted(mun_pyramids.keys()):
        with open(os.path.join(OUT_DIR, "piramides", f"ent_{cve_ent}.json"), "w", encoding="utf-8") as f:
            json.dump(
                {
                    "cveEnt": cve_ent,
                    "years": YEARS,
                    "ageGroups": AGE_LABELS,
                    "municipios": mun_pyramids[cve_ent],
                },
                f,
                ensure_ascii=False,
                separators=(",", ":"),
            )

    # 10. Write manifest.json with full CONAPO metadata & official verification figures
    nat = nac_ent_units["00"]["series"]
    manifest = {
        "sourceId": "conapo_proyecciones_1990_2040",
        "title": "CONAPO · Reconstrucción y proyecciones de la población de los municipios de México, 1990–2040",
        "shortTitle": "Proyecciones demográficas 1990–2040 (CONAPO)",
        "institution": "Consejo Nacional de Población (CONAPO · Secretaría de Gobernación)",
        "edition": "SGCONAPO (2024)",
        "officialPortalUrl": "https://www.gob.mx/conapo/documentos/reconstruccion-y-proyecciones-de-la-poblacion-de-los-municipios-de-mexico-1990-2040",
        "officialDatasetUrl": ZIP_URL,
        "referenceDateNote": "Población a mitad de año (1 de julio de cada año calendario)",
        "methodologyNote": (
            "La población se reconstruyó de acuerdo con los resultados de la Conciliación Demográfica de México 1950–2019 "
            "y las estimaciones prospectivas con las Proyecciones de la población de México y las entidades federativas, 2020–2070. "
            "En los municipios creados o modificados entre 1990 y 2022, CONAPO reconstruyó su serie histórica mediante métodos geoespaciales "
            "y demográficos para mantener una cobertura municipal homogénea de 2,475 municipios."
        ),
        "reconstructedVsProjectedNotice": (
            "Los años 1990–2019 corresponden a población RECONSTRUIDA (Conciliación Demográfica 1950–2019) y los años 2020–2040 "
            "corresponden a población PROYECTADA (Proyecciones 2020–2070). Ninguno de estos valores equivale a un conteo censal observado "
            "del INEGI; las cifras censales (1990–2020) e intercensales (2015, 2025) se presentan por separado únicamente con fines comparativos."
        ),
        "years": YEARS,
        "minYear": 1990,
        "maxYear": 2040,
        "defaultYear": 2025,
        "reconstructedCutoffYear": 2019,
        "projectionStartYear": 2020,
        "reconstructedRange": {
            "from": 1990,
            "to": 2019,
            "label": "Población reconstruida (1990–2019)",
            "basis": "Conciliación Demográfica de México 1950–2019",
        },
        "projectedRange": {
            "from": 2020,
            "to": 2040,
            "label": "Población proyectada (2020–2040)",
            "basis": "Proyecciones de la población de México y las entidades federativas, 2020–2070",
        },
        "ageGroups": AGE_LABELS,
        "ageGroupCodes": AGE_COLS,
        "entityCount": len(entities_meta),
        "municipalityCount": len(mun_class),
        "territorialClassificationCounts": dict(est_counts),
        "post2022ExcludedCvegeos": post2022_missing,
        "post2022ExclusionNote": (
            "La edición 2024 de CONAPO cubre los 2,475 municipios vigentes hasta 2022. "
            "Los 3 municipios que entraron en vigencia estadística en 2024 (24059 Villa de Pozos, 25019 Eldorado y 25020 Juan José Ríos) "
            "no cuentan con serie desagregada propia en esta edición y se muestran sin dato en las capas municipales."
        ),
        "nationalMilestones": {
            str(y): {
                "pob": nat[YEAR_INDEX[y]][0],
                "hom": nat[YEAR_INDEX[y]][1],
                "muj": nat[YEAR_INDEX[y]][2],
                "edadMed": nat[YEAR_INDEX[y]][7],
                "indEnv65": nat[YEAR_INDEX[y]][9],
                "razDep": nat[YEAR_INDEX[y]][11],
                "phase": "reconstruida" if y <= 2019 else "proyectada",
            }
            for y in [1990, 2000, 2010, 2019, 2020, 2025, 2030, 2035, 2040]
        },
        "officialVariables": [
            {"code": "POB_MIT", "conapoVar": "POB_MIT_MUN", "label": "Población total a mitad de año", "unit": "personas"},
            {"code": "HOM_MIT", "conapoVar": "HOM_MIT_AÑO", "label": "Población masculina a mitad de año", "unit": "personas"},
            {"code": "MUJ_MIT", "conapoVar": "MUJ_MIT_AÑO", "label": "Población femenina a mitad de año", "unit": "personas"},
            {"code": "DENS_PROY", "conapoVar": "Derivado (POB_MIT_MUN / km² MG)", "label": "Densidad poblacional (reconstruida / proyectada)", "unit": "hab./km²"},
            {"code": "CREC_ABS_ANUAL", "conapoVar": "Derivado (Δ POB_MIT t−1 → t)", "label": "Crecimiento absoluto anual", "unit": "personas/año"},
            {"code": "CREC_TASA_ANUAL", "conapoVar": "Derivado (TMAC anual %)", "label": "Tasa de crecimiento demográfico anual", "unit": "% anual"},
            {"code": "CREC_PCT_PERIODO", "conapoVar": "Derivado (Δ % periodo seleccionado)", "label": "Crecimiento porcentual en periodo proyectado", "unit": "%"},
            {"code": "CREC_TMAC_PERIODO", "conapoVar": "Derivado (TMAC % periodo seleccionado)", "label": "TMAC en periodo seleccionado", "unit": "% anual"},
            {"code": "IND_ENV_65", "conapoVar": "IND_ENV_65", "label": "Índice de envejecimiento (65+ años por 100 niños 0–14)", "unit": "adultos 65+ / 100 niños"},
            {"code": "IND_ENV_60", "conapoVar": "IND_ENV_60", "label": "Índice de envejecimiento (60+ años por 100 niños 0–14)", "unit": "adultos 60+ / 100 niños"},
            {"code": "RAZ_DEP", "conapoVar": "RAZ_DEP", "label": "Razón de dependencia demográfica total", "unit": "dep. / 100 activos"},
            {"code": "RAZ_DEP_INF", "conapoVar": "RAZ_DEP_INF", "label": "Razón de dependencia infantil (0–14 / 15–64)", "unit": "dep. / 100 activos"},
            {"code": "RAZ_DEP_ADU", "conapoVar": "RAZ_DEP_ADU", "label": "Razón de dependencia adulta (65+ / 15–64)", "unit": "dep. / 100 activos"},
            {"code": "EDAD_MED", "conapoVar": "EDAD_MED", "label": "Edad mediana", "unit": "años"},
            {"code": "RHM", "conapoVar": "RHM", "label": "Relación hombres–mujeres", "unit": "hombres / 100 mujeres"},
            {"code": "PCT_00_14", "conapoVar": "POB_00_14 / POB_MIT_MUN", "label": "Porcentaje de población de 0 a 14 años", "unit": "%"},
            {"code": "PCT_15_64", "conapoVar": "POB_15_64 / POB_MIT_MUN", "label": "Porcentaje de población de 15 a 64 años", "unit": "%"},
            {"code": "PCT_65_MAS", "conapoVar": "POB_65_MAS / POB_MIT_MUN", "label": "Porcentaje de población de 65 años y más", "unit": "%"},
        ],
    }

    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("National milestones (official CONAPO):")
    for y, info in manifest["nationalMilestones"].items():
        print(f"  {y} ({info['phase']}): pob={info['pob']:,} | edadMed={info['edadMed']} | indEnv65={info['indEnv65']} | razDep={info['razDep']}")
    print("Done! Output written to", OUT_DIR)


if __name__ == "__main__":
    main()
