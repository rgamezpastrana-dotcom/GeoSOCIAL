#!/usr/bin/env python3
"""
ETL oficial para el módulo «Pobreza y carencias sociales» de GeoSOCIAL México.

Fuentes oficiales utilizadas (100% reales, sin estimaciones artificiales):
1. CONEVAL — Medición de la pobreza municipal y estatal 2010, 2015 y 2020:
   https://www.coneval.org.mx/Medicion/Paginas/Pobreza-municipio-2010-2020.aspx
   Archivo: Concentrado_indicadores_de_pobreza_2020.xlsx
   Niveles: Nacional (suma calibrada de 32 entidades), Entidad federativa (32) y Municipio (2,456–2,469).

2. INEGI — Medición de Pobreza Multidimensional (PM) 2024 (serie 2016–2024, ediciones post-2020: 2022 y 2024):
   https://www.inegi.org.mx/desarrollosocial/pm/
   Archivos: pm_ef_2024.xlsx y pm_ip_2024.xlsx
   Niveles: Nacional y Entidad federativa (32) únicamente (ENIGH no tiene desagregación municipal oficial).

Genera JSON estáticos compactos en public/data/pobreza/:
  - manifest.json
  - 2010/entidades.json, 2010/municipios.json
  - 2015/entidades.json, 2015/municipios.json
  - 2020/entidades.json, 2020/municipios.json
  - 2022/entidades.json
  - 2024/entidades.json
"""

import json
import os
import re
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

RAW_DIR = Path("/tmp/pobreza_oficial")
OUT_DIR = Path("/app/applet/public/data/pobreza")

CONEVAL_XLSX = RAW_DIR / "Concentrado_indicadores_de_pobreza_2020.xlsx"
INEGI_EF_XLSX = RAW_DIR / "pm_ef_2024.xlsx"
INEGI_IP_XLSX = RAW_DIR / "pm_ip_2024.xlsx"

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}

INDICATOR_ORDER = [
    "POB_REF_POB",
    "POB_POBREZA",
    "POB_MODERADA",
    "POB_EXTREMA",
    "POB_VUL_CAR",
    "POB_VUL_ING",
    "POB_NO_POB_VUL",
    "POB_IC_REZE",
    "POB_IC_SALUD",
    "POB_IC_SEGSOC",
    "POB_IC_CV",
    "POB_IC_SBV",
    "POB_IC_ALI",
    "POB_PRIV_1MAS",
    "POB_PRIV_3MAS",
    "POB_LPI",
    "POB_LPEI",
]

# Official 32 Mexican states (clave 01..32) + INEGI sheet abbreviation in pm_ef_2024.xlsx
ENTITIES = [
    ("01", "Aguascalientes", "Ags."),
    ("02", "Baja California", "BC"),
    ("03", "Baja California Sur", "BCS"),
    ("04", "Campeche", "Camp."),
    ("05", "Coahuila de Zaragoza", "Coah."),
    ("06", "Colima", "Col."),
    ("07", "Chiapas", "Chis."),
    ("08", "Chihuahua", "Chih."),
    ("09", "Ciudad de México", "CDMX"),
    ("10", "Durango", "Dgo."),
    ("11", "Guanajuato", "Gto."),
    ("12", "Guerrero", "Gro."),
    ("13", "Hidalgo", "Hgo."),
    ("14", "Jalisco", "Jal."),
    ("15", "México", "Mex."),
    ("16", "Michoacán de Ocampo", "Mich."),
    ("17", "Morelos", "Mor."),
    ("18", "Nayarit", "Nay."),
    ("19", "Nuevo León", "NL"),
    ("20", "Oaxaca", "Oax."),
    ("21", "Puebla", "Pue."),
    ("22", "Querétaro", "Qro."),
    ("23", "Quintana Roo", "Q. Roo"),
    ("24", "San Luis Potosí", "SLP"),
    ("25", "Sinaloa", "Sin."),
    ("26", "Sonora", "Son."),
    ("27", "Tabasco", "Tab."),
    ("28", "Tamaulipas", "Tamps."),
    ("29", "Tlaxcala", "Tlax."),
    ("30", "Veracruz de Ignacio de la Llave", "Ver."),
    ("31", "Yucatán", "Yuc."),
    ("32", "Zacatecas", "Zac."),
]

ENT_NAME_BY_CODE = {code: name for code, name, _ in ENTITIES}


def norm_text(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", s.strip().lower())


def col_to_idx(col: str) -> int:
    n = 0
    for ch in col:
        if ch.isalpha():
            n = n * 26 + (ord(ch.upper()) - ord("A") + 1)
    return n


def load_xlsx_sheet_rows(xlsx_path: Path, sheet_name: str):
    """Returns dict[row_num] -> dict[col_idx] = str value."""
    with zipfile.ZipFile(xlsx_path) as z:
        ss = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("m:si", NS):
                ss.append("".join(t.text or "" for t in si.findall(".//m:t", NS)))
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
        target = None
        for s in wb.findall(".//m:sheet", NS):
            if s.attrib["name"] == sheet_name:
                rid = s.attrib[
                    "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
                ]
                target = rel_map[rid]
                if not target.startswith("xl/"):
                    target = "xl/" + target.lstrip("/")
                break
        if target is None:
            raise ValueError(f"Sheet {sheet_name!r} not found in {xlsx_path}")

        rows = {}
        with z.open(target) as f:
            for _, elem in ET.iterparse(f, events=("end",)):
                if elem.tag.endswith("}row"):
                    rn = int(elem.attrib.get("r", "0"))
                    row_dict = {}
                    for c in elem:
                        rref = c.attrib.get("r", "")
                        col_letters = re.sub(r"[0-9]+", "", rref)
                        if not col_letters:
                            continue
                        tp = c.attrib.get("t")
                        v = c.find("m:v", NS)
                        is_el = c.find("m:is", NS)
                        val = None
                        if tp == "s" and v is not None and v.text is not None:
                            val = ss[int(v.text)]
                        elif tp == "inlineStr" and is_el is not None:
                            val = "".join(t.text or "" for t in is_el.findall(".//m:t", NS))
                        elif v is not None and v.text is not None:
                            val = v.text
                        if val is not None:
                            row_dict[col_to_idx(col_letters)] = val
                    if row_dict:
                        rows[rn] = row_dict
                    elem.clear()
        return rows


def parse_num(raw):
    if raw is None:
        return None
    s = str(raw).strip()
    if not s or s.lower() in ("n.d.", "nd", "n.d", "n/d", "na", "n.a.", "*", "-", "--"):
        return None
    try:
        return float(s.replace(",", ""))
    except ValueError:
        return None


def map_coneval_block_label(label: str):
    n = norm_text(label)
    if n == "pobreza":
        return "POB_POBREZA"
    if n == "pobreza extrema":
        return "POB_EXTREMA"
    if n == "pobreza moderada":
        return "POB_MODERADA"
    if "vulnerables por carencia" in n:
        return "POB_VUL_CAR"
    if "vulnerables por ingreso" in n:
        return "POB_VUL_ING"
    if "no pobre y no vulnerable" in n:
        return "POB_NO_POB_VUL"
    if "rezago educativo" in n:
        return "POB_IC_REZE"
    if "servicios de salud" in n:
        return "POB_IC_SALUD"
    if "seguridad social" in n:
        return "POB_IC_SEGSOC"
    if "calidad y espacios" in n:
        return "POB_IC_CV"
    if "servicios basicos" in n:
        return "POB_IC_SBV"
    if "alimentacion" in n:
        return "POB_IC_ALI"
    if "al menos una carencia" in n:
        return "POB_PRIV_1MAS"
    if "tres o mas carencias" in n or "al menos tres carencias" in n:
        return "POB_PRIV_3MAS"
    if "linea de pobreza extrema por ingresos" in n:
        return "POB_LPEI"
    if "linea de pobreza por ingresos" in n:
        return "POB_LPI"
    return None


def extract_coneval_sheet(sheet_name: str, is_municipal: bool):
    rows = load_xlsx_sheet_rows(CONEVAL_XLSX, sheet_name)
    r5 = rows[5]
    r6 = rows[6]

    # Map population columns by year
    pop_col = {}
    for ci, txt in r5.items():
        nt = norm_text(txt)
        if "poblacion" in nt:
            for yr in (2010, 2015, 2020):
                if str(yr) in nt:
                    pop_col[yr] = ci

    # Map indicator blocks across R5 & R6
    block_starts = sorted((ci, map_coneval_block_label(txt)) for ci, txt in r5.items() if map_coneval_block_label(txt))
    # For each column in r6, assign it to the latest block_start <= ci
    col_map = {2010: {}, 2015: {}, 2020: {}}  # year -> code -> {'pct': ci, 'per': ci, 'car': ci}
    for ci, subtxt in r6.items():
        ns = norm_text(subtxt)
        code = None
        for b_ci, b_code in block_starts:
            if b_ci <= ci:
                code = b_code
            else:
                break
        if not code:
            continue
        yr = None
        for y in (2010, 2015, 2020):
            if str(y) in ns:
                yr = y
                break
        if not yr:
            continue
        kind = None
        if "porcentaje" in ns:
            kind = "pct"
        elif "personas" in ns:
            kind = "per"
        elif "carencias promedio" in ns:
            kind = "car"
        if kind:
            col_map[yr].setdefault(code, {})[kind] = ci

    by_year = {2010: [], 2015: [], 2020: []}
    max_pct_diff = {2010: 0.0, 2015: 0.0, 2020: 0.0}

    for rn in sorted(rows.keys()):
        if rn < 9:
            continue
        row = rows[rn]
        cve_ent_raw = str(row.get(2, "")).strip()
        if not re.match(r"^\d{1,2}$", cve_ent_raw):
            continue
        cve_ent = cve_ent_raw.zfill(2)
        ent_name = ENT_NAME_BY_CODE.get(cve_ent, str(row.get(3, "")).strip())
        if is_municipal:
            cve_mun_raw = str(row.get(4, "")).strip()
            if not re.match(r"^\d{4,5}$", cve_mun_raw):
                continue
            cvegeo = cve_mun_raw.zfill(5)
            cve_mun = cvegeo[2:5]
            name = str(row.get(5, "")).strip()
        else:
            cvegeo = cve_ent
            cve_mun = None
            name = ent_name

        for yr in (2010, 2015, 2020):
            pop_val = parse_num(row.get(pop_col[yr]))
            values = {}
            unavailable_codes = []
            if pop_val is None:
                values["POB_REF_POB"] = None
                unavailable_codes.append("POB_REF_POB")
            else:
                values["POB_REF_POB"] = int(round(pop_val))

            for code in INDICATOR_ORDER:
                if code == "POB_REF_POB":
                    continue
                spec = col_map[yr].get(code, {})
                per_val = parse_num(row.get(spec.get("per")))
                pct_val = parse_num(row.get(spec.get("pct")))
                if per_val is None:
                    values[code] = None
                    unavailable_codes.append(code)
                else:
                    per_int = int(round(per_val))
                    values[code] = per_int
                    if pct_val is not None and pop_val and pop_val > 0:
                        calc_pct = (per_int / pop_val) * 100.0
                        diff = abs(calc_pct - pct_val)
                        if diff > max_pct_diff[yr]:
                            max_pct_diff[yr] = diff

            rec = {
                "cvegeo": cvegeo,
                "cveEnt": cve_ent,
                "name": name,
                "v": [values[c] for c in INDICATOR_ORDER],
            }
            if is_municipal:
                rec["cveMun"] = cve_mun
                rec["entityName"] = ent_name
            if unavailable_codes:
                rec["nd"] = unavailable_codes
            by_year[yr].append(rec)

    print(
        f"[CONEVAL {'mun' if is_municipal else 'ent'}] rows/year:",
        {y: len(by_year[y]) for y in (2010, 2015, 2020)},
        "max |calc% - pub%|:",
        {y: round(max_pct_diff[y], 4) for y in (2010, 2015, 2020)},
    )
    return by_year


def build_national_from_states(state_records):
    """Exact sum of compatible numerators & denominators across all 32 states."""
    totals = [0] * len(INDICATOR_ORDER)
    for rec in state_records:
        for i, val in enumerate(rec["v"]):
            if val is not None:
                totals[i] += val
    return {
        "cvegeo": "00",
        "cveEnt": "00",
        "name": "Estados Unidos Mexicanos",
        "v": totals,
    }


def map_inegi_row_label(label: str):
    n = norm_text(label)
    if n == "poblacion en situacion de pobreza":
        return "POB_POBREZA"
    if n == "poblacion en situacion de pobreza moderada":
        return "POB_MODERADA"
    if n == "poblacion en situacion de pobreza extrema":
        return "POB_EXTREMA"
    if n == "poblacion vulnerable por carencias sociales":
        return "POB_VUL_CAR"
    if n == "poblacion vulnerable por ingresos":
        return "POB_VUL_ING"
    if n == "poblacion no pobre y no vulnerable":
        return "POB_NO_POB_VUL"
    if n == "poblacion con al menos una carencia social":
        return "POB_PRIV_1MAS"
    if "al menos tres carencias" in n or "tres o mas carencias" in n:
        return "POB_PRIV_3MAS"
    if n == "rezago educativo":
        return "POB_IC_REZE"
    if "servicios de salud" in n:
        return "POB_IC_SALUD"
    if "seguridad social" in n:
        return "POB_IC_SEGSOC"
    if "calidad y espacios" in n:
        return "POB_IC_CV"
    if "servicios basicos" in n:
        return "POB_IC_SBV"
    if "alimentacion" in n:
        return "POB_IC_ALI"
    if "linea de pobreza extrema por ingresos" in n:
        return "POB_LPEI"
    if "linea de pobreza por ingresos" in n:
        return "POB_LPI"
    return None


def extract_inegi_post2020():
    """
    Extracts official INEGI Pobreza Multidimensional (PM 2024 workbook) for 2022 and 2024
    at Nacional ('00') and Entidad Federativa ('01'..'32') levels ONLY.
    Also extracts official 2024 precision estimators (EE, IC95%, CV%) from 'IP <Ent>' sheets.
    """
    # 1) Read exact Población total (miles de personas) from pm_ip_2024.xlsx Cuadro 4
    c4 = load_xlsx_sheet_rows(INEGI_IP_XLSX, "Cuadro 4")
    # Row 7 has years E=2016(5), F=2018(6), G=2020(7), H=2022(8), I=2024(9)
    pop_by_name_year = {2022: {}, 2024: {}}
    for rn in sorted(c4.keys()):
        if rn < 8:
            continue
        row = c4[rn]
        name = str(row.get(1, "")).strip()
        if not name:
            continue
        p22 = parse_num(row.get(8))
        p24 = parse_num(row.get(9))
        if p22 is not None and p24 is not None:
            pop_by_name_year[2022][norm_text(name)] = int(round(p22 * 1000.0))
            pop_by_name_year[2024][norm_text(name)] = int(round(p24 * 1000.0))

    # 2) Read each sheet in pm_ef_2024.xlsx ('EUM' + 32 entities)
    # In each sheet:
    #   Col 1 (A) or Col 2 (B) = indicator label
    #   Col 5..9 (E..I) = Miles de personas (or Millones on EUM? Check R7/R8!) for 2016, 2018, 2020, 2022(H=8), 2024(I=9)
    #   Col 11..15 (K..O) = Porcentaje for 2016, 2018, 2020, 2022(N=14), 2024(O=15)
    targets = [("00", "Estados Unidos Mexicanos", "EUM")] + ENTITIES
    by_year_ent = {2022: [], 2024: []}
    national_by_year = {}
    max_pct_diff = {2022: 0.0, 2024: 0.0}

    for cve, ent_name, sheet_abbr in targets:
        rows = load_xlsx_sheet_rows(INEGI_EF_XLSX, sheet_abbr)
        # Detect unit multiplier from rows 3..8 (Row 5 holds "(miles de personas)" / "(millones de personas)")
        header_blob = " ".join(
            str(rows.get(r, {}).get(c, "")) for r in range(3, 9) for c in range(1, 16)
        ).lower()
        if "millones" in header_blob:
            mult = 1_000_000.0
        elif "miles" in header_blob:
            mult = 1_000.0
        else:
            raise ValueError(f"Could not detect unit multiplier on sheet {sheet_abbr}: {header_blob}")

        # Also load 2024 precision sheet 'IP <sheet_abbr>'
        ip_sheet = f"IP {sheet_abbr}"
        ip_rows = load_xlsx_sheet_rows(INEGI_EF_XLSX, ip_sheet)
        # In IP sheets: K(11)=Pct Est, L(12)=SE, M(13)=IC95 Low, N(14)=IC95 High, O(15)=CV%
        # And E(5)=Pop Est(miles/millones), F(6)=SE, G(7)=IC95 Low, H(8)=IC95 High, I(9)=CV%
        ip_map = {}
        for rn, r in ip_rows.items():
            if rn < 10 or rn > 30:
                continue
            lbl = str(r.get(1) or r.get(2) or "").strip()
            code = map_inegi_row_label(lbl)
            if not code:
                continue
            # Store percentage precision tuple [se, ciLow95, ciHigh95, cvPercent]
            se = parse_num(r.get(12))
            lo = parse_num(r.get(13))
            hi = parse_num(r.get(14))
            cv = parse_num(r.get(15))
            if cv is not None or se is not None:
                ip_map[code] = [
                    round(se, 3) if se is not None else None,
                    round(lo, 3) if lo is not None else None,
                    round(hi, 3) if hi is not None else None,
                    round(cv, 2) if cv is not None else None,
                ]

        for yr, per_col, pct_col in [(2022, 8, 14), (2024, 9, 15)]:
            pop_ref = pop_by_name_year[yr].get(norm_text(ent_name))
            if pop_ref is None:
                raise ValueError(f"Missing population for {ent_name} ({yr})")
            vals = {"POB_REF_POB": pop_ref}
            for rn, r in rows.items():
                if rn < 9 or rn > 30:
                    continue
                lbl = str(r.get(1) or r.get(2) or "").strip()
                code = map_inegi_row_label(lbl)
                if not code:
                    continue
                per_raw = parse_num(r.get(per_col))
                pct_raw = parse_num(r.get(pct_col))
                if per_raw is None:
                    vals[code] = None
                else:
                    per_int = int(round(per_raw * mult))
                    vals[code] = per_int
                    if pct_raw is not None and pop_ref > 0:
                        calc_pct = (per_int / pop_ref) * 100.0
                        diff = abs(calc_pct - pct_raw)
                        if diff > max_pct_diff[yr]:
                            max_pct_diff[yr] = diff

            missing = [c for c in INDICATOR_ORDER if c not in vals]
            if missing:
                raise ValueError(f"Missing indicators {missing} for {ent_name} ({yr})")

            rec = {
                "cvegeo": cve,
                "cveEnt": cve,
                "name": ent_name,
                "v": [vals[c] for c in INDICATOR_ORDER],
            }
            if yr == 2024 and ip_map:
                rec["p"] = ip_map

            if cve == "00":
                national_by_year[yr] = rec
            else:
                by_year_ent[yr].append(rec)

    print(
        "[INEGI PM 2022/2024] entities/year:",
        {y: len(by_year_ent[y]) for y in (2022, 2024)},
        "max |calc% - pub%|:",
        {y: round(max_pct_diff[y], 4) for y in (2022, 2024)},
    )
    return by_year_ent, national_by_year


def write_json(path: Path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    coneval_ent = extract_coneval_sheet("Concentrado estatal", is_municipal=False)
    coneval_mun = extract_coneval_sheet("Concentrado municipal", is_municipal=True)
    inegi_ent, inegi_nat = extract_inegi_post2020()

    editions = []

    # 1) CONEVAL 2010, 2015, 2020 (Entidad + Municipio + Nacional de referencia)
    for yr in (2010, 2015, 2020):
        nat_rec = build_national_from_states(coneval_ent[yr])
        ent_file = f"{yr}/entidades.json"
        mun_file = f"{yr}/municipios.json"

        write_json(
            OUT_DIR / ent_file,
            {
                "year": yr,
                "institution": "CONEVAL",
                "level": "entidad",
                "codes": INDICATOR_ORDER,
                "national": nat_rec,
                "records": coneval_ent[yr],
            },
        )
        write_json(
            OUT_DIR / mun_file,
            {
                "year": yr,
                "institution": "CONEVAL",
                "level": "municipio",
                "codes": INDICATOR_ORDER,
                "records": coneval_mun[yr],
            },
        )

        valid_mun = sum(1 for r in coneval_mun[yr] if r["v"][0] is not None)
        nd_mun = len(coneval_mun[yr]) - valid_mun
        pop_tot = nat_rec["v"][0]
        pob_tot = nat_rec["v"][1]
        ext_tot = nat_rec["v"][3]

        editions.append(
            {
                "year": yr,
                "institution": "CONEVAL",
                "institutionFull": "Consejo Nacional de Evaluación de la Política de Desarrollo Social (CONEVAL)",
                "sourceTitle": f"Medición de la pobreza municipal y estatal {yr} (CONEVAL)",
                "methodologyTag": "CONEVAL 2010–2020 (MCS-ENIGH / MEC + Censo/EIC · Estimación en áreas pequeñas)",
                "officialUrl": "https://www.coneval.org.mx/Medicion/Paginas/Pobreza-municipio-2010-2020.aspx",
                "cartographyEdition": "mg_2020",
                "levels": ["entidad", "municipio"],
                "hasPrecisionMetrics": False,
                "confidenceLevelPercent": None,
                "files": {
                    "entidad": ent_file,
                    "municipio": mun_file,
                },
                "counts": {
                    "entidad": len(coneval_ent[yr]),
                    "municipio": len(coneval_mun[yr]),
                    "municipioValid": valid_mun,
                    "municipioUnavailable": nd_mun,
                },
                "nationalSummary": {
                    "populationRef": pop_tot,
                    "povertyPersons": pob_tot,
                    "povertyPct": round((pob_tot / pop_tot) * 100.0, 2) if pop_tot else None,
                    "extremePovertyPersons": ext_tot,
                    "extremePovertyPct": round((ext_tot / pop_tot) * 100.0, 2) if pop_tot else None,
                },
                "availabilityNote": (
                    f"Cobertura nacional (32 entidades) y {valid_mun:,} municipios con estimación oficial CONEVAL"
                    + (f" ({nd_mun} municipios de creación posterior o sin dato oficial 'n.d.')." if nd_mun else ".")
                ),
            }
        )

    # 2) INEGI post-2020: 2022 y 2024 (Nacional + Entidad únicamente; SIN municipal fabricado)
    for yr in (2022, 2024):
        nat_rec = inegi_nat[yr]
        ent_file = f"{yr}/entidades.json"

        write_json(
            OUT_DIR / ent_file,
            {
                "year": yr,
                "institution": "INEGI",
                "level": "entidad",
                "codes": INDICATOR_ORDER,
                "national": nat_rec,
                "records": inegi_ent[yr],
            },
        )

        pop_tot = nat_rec["v"][0]
        pob_tot = nat_rec["v"][1]
        ext_tot = nat_rec["v"][3]

        editions.append(
            {
                "year": yr,
                "institution": "INEGI",
                "institutionFull": "Instituto Nacional de Estadística y Geografía (INEGI)",
                "sourceTitle": f"Medición de Pobreza Multidimensional {yr} (INEGI · ENIGH {yr})",
                "methodologyTag": (
                    "INEGI Pobreza Multidimensional (serie 2016–2024, ENIGH · metodología CONEVAL; "
                    + ("con indicadores de precisión al 95% de confianza)" if yr == 2024 else "sin desagregación municipal oficial)")
                ),
                "officialUrl": "https://www.inegi.org.mx/desarrollosocial/pm/",
                "cartographyEdition": "mg_2025" if yr >= 2024 else "mg_2020",
                "levels": ["entidad"],
                "hasPrecisionMetrics": yr == 2024,
                "confidenceLevelPercent": 95 if yr == 2024 else None,
                "files": {
                    "entidad": ent_file,
                },
                "counts": {
                    "entidad": len(inegi_ent[yr]),
                    "municipio": 0,
                    "municipioValid": 0,
                    "municipioUnavailable": 0,
                },
                "nationalSummary": {
                    "populationRef": pop_tot,
                    "povertyPersons": pob_tot,
                    "povertyPct": round((pob_tot / pop_tot) * 100.0, 2) if pop_tot else None,
                    "extremePovertyPersons": ext_tot,
                    "extremePovertyPct": round((ext_tot / pop_tot) * 100.0, 2) if pop_tot else None,
                },
                "availabilityNote": (
                    f"Medición oficial INEGI {yr} (ENIGH {yr}) publicada exclusivamente a nivel nacional y por entidad federativa (32 entidades). "
                    "No existe publicación oficial municipal para este año."
                ),
            }
        )

    manifest = {
        "moduleId": "pobreza_carencias",
        "sourceId": "pobreza_coneval_inegi",
        "title": "Pobreza y carencias sociales (CONEVAL 2010–2020 · INEGI 2022–2024)",
        "updatedAt": "2025-08-13",
        "defaultYear": 2020,
        "codes": INDICATOR_ORDER,
        "aggregationRule": (
            "Los resultados porcentuales regionales o agregados se calculan estrictamente como "
            "(Σ personas del indicador / Σ población de referencia de pobreza) × 100. "
            "Nunca se suman porcentajes municipales."
        ),
        "editions": editions,
    }
    write_json(OUT_DIR / "manifest.json", manifest)

    print("\n=== SUMMARY ===")
    for ed in editions:
        s = ed["nationalSummary"]
        print(
            f"  {ed['year']} [{ed['institution']}] levels={ed['levels']} "
            f"pop={s['populationRef']:,} pobreza={s['povertyPersons']:,} ({s['povertyPct']}%) "
            f"extrema={s['extremePovertyPersons']:,} ({s['extremePovertyPct']}%)"
        )


if __name__ == "__main__":
    main()
