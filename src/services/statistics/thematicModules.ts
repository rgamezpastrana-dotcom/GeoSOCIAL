import { OFFICIAL_QUINQUENNIAL_AGE_GROUPS } from '../../config';
import type { CensusCellStatus, CensusRecord } from '../../types';
import { getCensusCellStatus } from './descriptiveStats';

export interface MetricItem {
  code: string;
  label: string;
  shortLabel: string;
  absolute: number | null;
  percentage: number | null;
  denominatorCode: string | null;
  status: CensusCellStatus;
  femaleAbsolute?: number | null;
  maleAbsolute?: number | null;
  femalePercentage?: number | null;
  malePercentage?: number | null;
}

export interface QuinquennialPyramidRow {
  code: string;
  label: string;
  shortLabel: string;
  total: number | null;
  male: number | null;
  female: number | null;
  malePctOfTotal: number | null;
  femalePctOfTotal: number | null;
}

export interface UrbanRuralDistribution {
  available: boolean;
  classificationSource: string;
  totalClassifiedLocalities: number;
  urbanLocalities: number;
  ruralLocalities: number;
  urbanPopulation: number;
  ruralPopulation: number;
  urbanSharePct: number | null;
  ruralSharePct: number | null;
}

export interface DemographyModuleProfile {
  pobtot: number | null;
  pobfem: number | null;
  pobmas: number | null;
  femalePct: number | null;
  malePct: number | null;
  relHM: number | null;
  promHnv: number | null;
  areaKm2: number | null;
  densityPerKm2: number | null;
  largeAgeGroups: MetricItem[];
  dependencyTotal: number | null;
  dependencyYouth: number | null;
  dependencyOldAge: number | null;
  pyramid: QuinquennialPyramidRow[];
  hasPyramidData: boolean;
  urbanRural: UrbanRuralDistribution;
}

export interface EducationModuleProfile {
  graproes: number | null;
  graproesF: number | null;
  graproesM: number | null;
  literacyItems: MetricItem[];
  attendanceItems: MetricItem[];
  attainment15Plus: MetricItem[];
  postBasic18Plus: MetricItem;
}

export interface IndigenousAfroModuleProfile {
  hli3Plus: MetricItem;
  hli3Bilingual: MetricItem;
  hli3Monolingual: MetricItem;
  hli5Plus: MetricItem;
  hli5Bilingual: MetricItem;
  hli5Monolingual: MetricItem;
  indigenousHouseholdsPop: MetricItem;
  afromexican: MetricItem;
}

export interface MigrationModuleProfile {
  birthplaceItems: MetricItem[];
  residence2015Items: MetricItem[];
}

export interface DisabilityModuleProfile {
  summaryItems: MetricItem[];
  disabilityCategories: MetricItem[];
  limitationCategories: MetricItem[];
}

export interface SexCompositionSplit {
  label: string;
  code: string;
  femaleCode: string;
  maleCode: string;
  femaleAbsolute: number | null;
  maleAbsolute: number | null;
  femaleSharePct: number | null;
  maleSharePct: number | null;
}

export interface EconomyEmploymentModuleProfile {
  p12Plus: number | null;
  p12PlusF: number | null;
  p12PlusM: number | null;
  pea: MetricItem;
  peInac: MetricItem;
  occupied: MetricItem;
  unemployed: MetricItem;
  participationRate: number | null;
  participationRateF: number | null;
  participationRateM: number | null;
  occupationRate: number | null;
  occupationRateF: number | null;
  occupationRateM: number | null;
  unemploymentRate: number | null;
  unemploymentRateF: number | null;
  unemploymentRateM: number | null;
  hasSexBreakdown: boolean;
  sexSplits: SexCompositionSplit[];
}

export interface HealthInstitutionMetricItem extends MetricItem {
  pctOfTotalPop: number | null;
}

export interface HealthModuleProfile {
  pobtot: number | null;
  affiliated: MetricItem;
  unaffiliated: MetricItem;
  institutions: HealthInstitutionMetricItem[];
  institutionalSum: number | null;
  institutionalSumRatioPct: number | null;
}

function readNum(rec: CensusRecord | null, code: string): { val: number | null; status: CensusCellStatus } {
  if (!rec) return { val: null, status: 'unavailable' };
  const status = getCensusCellStatus(rec, code);
  if (status === 'confidential' || status === 'unavailable') {
    return { val: null, status };
  }
  return { val: rec.values[code] as number, status };
}

function pct(num: number | null, den: number | null): number | null {
  if (num === null || den === null || den <= 0) return null;
  return (num / den) * 100;
}

function buildItem(
  rec: CensusRecord | null,
  code: string,
  label: string,
  shortLabel: string,
  denominatorCode: string | null,
  femaleCode?: string,
  maleCode?: string,
  femaleDenCode?: string,
  maleDenCode?: string,
): MetricItem {
  const main = readNum(rec, code);
  const den = denominatorCode ? readNum(rec, denominatorCode) : { val: null, status: 'unavailable' as CensusCellStatus };
  const f = femaleCode ? readNum(rec, femaleCode) : { val: null, status: 'unavailable' as CensusCellStatus };
  const m = maleCode ? readNum(rec, maleCode) : { val: null, status: 'unavailable' as CensusCellStatus };
  const fDen = femaleDenCode ? readNum(rec, femaleDenCode) : den;
  const mDen = maleDenCode ? readNum(rec, maleDenCode) : den;

  return {
    code,
    label,
    shortLabel,
    absolute: main.val,
    percentage: pct(main.val, den.val),
    denominatorCode,
    status: main.status,
    femaleAbsolute: femaleCode ? f.val : undefined,
    maleAbsolute: maleCode ? m.val : undefined,
    femalePercentage: femaleCode ? pct(f.val, fDen.val) : undefined,
    malePercentage: maleCode ? pct(m.val, mDen.val) : undefined,
  };
}

/**
 * Computes official Urban vs. Rural distribution ONLY when a valid territorial
 * classification exists (Marco Geoestadístico ambito or ITER 2020 TAMLOC).
 */
export function computeUrbanRuralDistribution(
  localityRecords: CensusRecord[],
  ambitoLookup: Record<string, 'URBANO' | 'RURAL'>,
  scopeCveEnt: string,
  scopeCveMun: string,
): UrbanRuralDistribution {
  const matching = localityRecords.filter((rec) => {
    if (rec.level !== 'localidad') return false;
    if (scopeCveEnt && rec.cveEnt !== scopeCveEnt) return false;
    if (scopeCveMun && rec.cveMun !== scopeCveMun) return false;
    return true;
  });

  if (matching.length === 0) {
    return {
      available: false,
      classificationSource: '',
      totalClassifiedLocalities: 0,
      urbanLocalities: 0,
      ruralLocalities: 0,
      urbanPopulation: 0,
      ruralPopulation: 0,
      urbanSharePct: null,
      ruralSharePct: null,
    };
  }

  let urbanLocalities = 0;
  let ruralLocalities = 0;
  let urbanPopulation = 0;
  let ruralPopulation = 0;
  let usedMgAmbito = false;
  let usedTamloc = false;

  for (const rec of matching) {
    const mgAmbito = ambitoLookup[rec.cvegeo] ?? rec.ambito ?? null;
    let resolvedAmbito: 'URBANO' | 'RURAL' | null = mgAmbito;
    if (mgAmbito) {
      usedMgAmbito = true;
    } else if (typeof rec.tamloc === 'number' && Number.isFinite(rec.tamloc) && rec.tamloc >= 1) {
      resolvedAmbito = rec.tamloc >= 5 ? 'URBANO' : 'RURAL';
      usedTamloc = true;
    }

    if (!resolvedAmbito) continue;

    const pob = rec.values['POBTOT'];
    const validPob = typeof pob === 'number' && Number.isFinite(pob) ? pob : 0;

    if (resolvedAmbito === 'URBANO') {
      urbanLocalities += 1;
      urbanPopulation += validPob;
    } else {
      ruralLocalities += 1;
      ruralPopulation += validPob;
    }
  }

  const totalClassifiedLocalities = urbanLocalities + ruralLocalities;
  const totalPop = urbanPopulation + ruralPopulation;
  if (totalClassifiedLocalities === 0) {
    return {
      available: false,
      classificationSource: '',
      totalClassifiedLocalities: 0,
      urbanLocalities: 0,
      ruralLocalities: 0,
      urbanPopulation: 0,
      ruralPopulation: 0,
      urbanSharePct: null,
      ruralSharePct: null,
    };
  }

  const sourceParts: string[] = [];
  if (usedMgAmbito) sourceParts.push('Ámbito Marco Geoestadístico (INEGI)');
  if (usedTamloc) sourceParts.push('TAMLOC ITER 2020 (<2,500 hab. rural / ≥2,500 urbana)');

  return {
    available: true,
    classificationSource: sourceParts.join(' · '),
    totalClassifiedLocalities,
    urbanLocalities,
    ruralLocalities,
    urbanPopulation,
    ruralPopulation,
    urbanSharePct: totalPop > 0 ? (urbanPopulation / totalPop) * 100 : null,
    ruralSharePct: totalPop > 0 ? (ruralPopulation / totalPop) * 100 : null,
  };
}

export function buildDemographyProfile(
  record: CensusRecord | null,
  areaKm2Lookup: Record<string, number>,
  urbanRural: UrbanRuralDistribution,
  densityIncompatibleCvegeos?: Set<string>,
): DemographyModuleProfile {
  const pobtot = readNum(record, 'POBTOT').val;
  const pobfem = readNum(record, 'POBFEM').val;
  const pobmas = readNum(record, 'POBMAS').val;
  const relHM = readNum(record, 'REL_H_M').val;
  const promHnv = readNum(record, 'PROM_HNV').val;

  const areaKm2 = record && areaKm2Lookup[record.cvegeo] ? areaKm2Lookup[record.cvegeo] : null;
  const isDensityIncompatible = Boolean(record && densityIncompatibleCvegeos?.has(record.cvegeo));
  const densityPerKm2 =
    !isDensityIncompatible && pobtot !== null && areaKm2 !== null && areaKm2 > 0
      ? pobtot / areaKm2
      : null;

  const p014 = readNum(record, 'POB0_14').val;
  const p1564 = readNum(record, 'POB15_64').val;
  const p65 = readNum(record, 'POB65_MAS').val;

  const dependencyTotal =
    p014 !== null && p1564 !== null && p65 !== null && p1564 > 0
      ? ((p014 + p65) / p1564) * 100
      : null;
  const dependencyYouth =
    p014 !== null && p1564 !== null && p1564 > 0 ? (p014 / p1564) * 100 : null;
  const dependencyOldAge =
    p65 !== null && p1564 !== null && p1564 > 0 ? (p65 / p1564) * 100 : null;

  const largeAgeGroups: MetricItem[] = [
    buildItem(record, 'POB0_14', '0 a 14 años', '0–14 años', 'POBTOT'),
    buildItem(record, 'POB15_64', '15 a 64 años', '15–64 años', 'POBTOT'),
    buildItem(record, 'POB65_MAS', '65 años y más', '65+ años', 'POBTOT'),
  ];

  const pyramid: QuinquennialPyramidRow[] = OFFICIAL_QUINQUENNIAL_AGE_GROUPS.map((g) => {
    const total = readNum(record, g.code).val;
    const female = readNum(record, g.femaleCode).val;
    const male = readNum(record, g.maleCode).val;
    return {
      code: g.code,
      label: g.label,
      shortLabel: g.shortLabel,
      total,
      male,
      female,
      malePctOfTotal: pct(male, pobtot),
      femalePctOfTotal: pct(female, pobtot),
    };
  });

  const hasPyramidData = pyramid.some((row) => row.male !== null && row.female !== null);

  return {
    pobtot,
    pobfem,
    pobmas,
    femalePct: pct(pobfem, pobtot),
    malePct: pct(pobmas, pobtot),
    relHM,
    promHnv,
    areaKm2,
    densityPerKm2,
    largeAgeGroups,
    dependencyTotal,
    dependencyYouth,
    dependencyOldAge,
    pyramid,
    hasPyramidData,
    urbanRural,
  };
}

export function buildEducationProfile(record: CensusRecord | null): EducationModuleProfile {
  return {
    graproes: readNum(record, 'GRAPROES').val,
    graproesF: readNum(record, 'GRAPROES_F').val,
    graproesM: readNum(record, 'GRAPROES_M').val,
    literacyItems: [
      buildItem(
        record,
        'P15YM_AN',
        'Población de 15 años y más analfabeta',
        '15+ años analfabeta',
        'P_15YMAS',
        'P15YM_AN_F',
        'P15YM_AN_M',
        'P_15YMAS_F',
        'P_15YMAS_M',
      ),
      buildItem(
        record,
        'P8A14AN',
        'Población de 8 a 14 años analfabeta',
        '8–14 años analfabeta',
        'P_8A14',
        'P8A14AN_F',
        'P8A14AN_M',
        'P_8A14_F',
        'P_8A14_M',
      ),
    ],
    attendanceItems: [
      buildItem(
        record,
        'P3A5_NOA',
        '3 a 5 años que no asiste',
        '3–5 años (no asiste)',
        'P_3A5',
        'P3A5_NOA_F',
        'P3A5_NOA_M',
        'P_3A5_F',
        'P_3A5_M',
      ),
      buildItem(
        record,
        'P6A11_NOA',
        '6 a 11 años que no asiste',
        '6–11 años (no asiste)',
        'P_6A11',
        'P6A11_NOAF',
        'P6A11_NOAM',
        'P_6A11_F',
        'P_6A11_M',
      ),
      buildItem(
        record,
        'P12A14NOA',
        '12 a 14 años que no asiste',
        '12–14 años (no asiste)',
        'P_12A14',
        'P12A14NOAF',
        'P12A14NOAM',
        'P_12A14_F',
        'P_12A14_M',
      ),
      buildItem(
        record,
        'P15A17A',
        '15 a 17 años que asiste',
        '15–17 años (asiste)',
        'P_15A17',
        'P15A17A_F',
        'P15A17A_M',
        'P_15A17_F',
        'P_15A17_M',
      ),
      buildItem(
        record,
        'P18A24A',
        '18 a 24 años que asiste',
        '18–24 años (asiste)',
        'P_18A24',
        'P18A24A_F',
        'P18A24A_M',
        'P_18A24_F',
        'P_18A24_M',
      ),
    ],
    attainment15Plus: [
      buildItem(record, 'P15YM_SE', 'Sin escolaridad (15+)', 'Sin escolaridad', 'P_15YMAS', 'P15YM_SE_F', 'P15YM_SE_M', 'P_15YMAS_F', 'P_15YMAS_M'),
      buildItem(record, 'P15PRI_IN', 'Primaria incompleta (15+)', 'Primaria incomp.', 'P_15YMAS', 'P15PRI_INF', 'P15PRI_INM', 'P_15YMAS_F', 'P_15YMAS_M'),
      buildItem(record, 'P15PRI_CO', 'Primaria completa (15+)', 'Primaria completa', 'P_15YMAS', 'P15PRI_COF', 'P15PRI_COM', 'P_15YMAS_F', 'P_15YMAS_M'),
      buildItem(record, 'P15SEC_IN', 'Secundaria incompleta (15+)', 'Secundaria incomp.', 'P_15YMAS', 'P15SEC_INF', 'P15SEC_INM', 'P_15YMAS_F', 'P_15YMAS_M'),
      buildItem(record, 'P15SEC_CO', 'Secundaria completa (15+)', 'Secundaria completa', 'P_15YMAS', 'P15SEC_COF', 'P15SEC_COM', 'P_15YMAS_F', 'P_15YMAS_M'),
    ],
    postBasic18Plus: buildItem(
      record,
      'P18YM_PB',
      'Educación posbásica (18+ años)',
      'Posbásica (18+)',
      'P_18YMAS',
      'P18YM_PB_F',
      'P18YM_PB_M',
      'P_18YMAS_F',
      'P_18YMAS_M',
    ),
  };
}

export function buildIndigenousAfroProfile(record: CensusRecord | null): IndigenousAfroModuleProfile {
  return {
    hli3Plus: buildItem(
      record,
      'P3YM_HLI',
      'Hablante de lengua indígena (3+ años)',
      'HLI 3+ años',
      'P_3YMAS',
      'P3YM_HLI_F',
      'P3YM_HLI_M',
      'P_3YMAS_F',
      'P_3YMAS_M',
    ),
    hli3Bilingual: buildItem(
      record,
      'P3HLI_HE',
      'HLI que también habla español (3+)',
      'HLI bilingüe (3+)',
      'P3YM_HLI',
      'P3HLI_HE_F',
      'P3HLI_HE_M',
      'P3YM_HLI_F',
      'P3YM_HLI_M',
    ),
    hli3Monolingual: buildItem(
      record,
      'P3HLINHE',
      'HLI que no habla español (3+)',
      'HLI monolingüe (3+)',
      'P3YM_HLI',
      'P3HLINHE_F',
      'P3HLINHE_M',
      'P3YM_HLI_F',
      'P3YM_HLI_M',
    ),
    hli5Plus: buildItem(record, 'P5_HLI', 'Hablante de lengua indígena (5+ años)', 'HLI 5+ años', 'P_5YMAS'),
    hli5Bilingual: buildItem(record, 'P5_HLI_HE', 'HLI que habla español (5+)', 'HLI bilingüe (5+)', 'P5_HLI'),
    hli5Monolingual: buildItem(record, 'P5_HLI_NHE', 'HLI que no habla español (5+)', 'HLI monolingüe (5+)', 'P5_HLI'),
    indigenousHouseholdsPop: buildItem(
      record,
      'PHOG_IND',
      'Población en hogares censales indígenas',
      'Hogares indígenas',
      'POBHOG',
    ),
    afromexican: buildItem(
      record,
      'POB_AFRO',
      'Población afromexicana o afrodescendiente',
      'Pob. afromexicana',
      'POBTOT',
      'POB_AFRO_F',
      'POB_AFRO_M',
      'POBFEM',
      'POBMAS',
    ),
  };
}

export function buildMigrationProfile(record: CensusRecord | null): MigrationModuleProfile {
  return {
    birthplaceItems: [
      buildItem(
        record,
        'PNACENT',
        'Nacida en la entidad',
        'Nacida en entidad',
        'POBTOT',
        'PNACENT_F',
        'PNACENT_M',
        'POBFEM',
        'POBMAS',
      ),
      buildItem(
        record,
        'PNACOE',
        'Nacida en otra entidad',
        'Nacida otra entidad',
        'POBTOT',
        'PNACOE_F',
        'PNACOE_M',
        'POBFEM',
        'POBMAS',
      ),
    ],
    residence2015Items: [
      buildItem(
        record,
        'PRES2015',
        'Residía en la entidad en 2015 (5+)',
        'Residente entidad 2015',
        'P_5YMAS',
        'PRES2015_F',
        'PRES2015_M',
        'P_5YMAS_F',
        'P_5YMAS_M',
      ),
      buildItem(
        record,
        'PRESOE15',
        'Residía en otra entidad en 2015 (5+)',
        'Otra entidad 2015',
        'P_5YMAS',
        'PRESOE15_F',
        'PRESOE15_M',
        'P_5YMAS_F',
        'P_5YMAS_M',
      ),
    ],
  };
}

export function buildDisabilityProfile(record: CensusRecord | null): DisabilityModuleProfile {
  return {
    summaryItems: [
      buildItem(record, 'PCON_DISC', 'Población con discapacidad', 'Con discapacidad', 'POBTOT'),
      buildItem(record, 'PCON_LIMI', 'Población con limitación', 'Con limitación', 'POBTOT'),
      buildItem(record, 'PCLIM_PMEN', 'Problema o condición mental', 'Condición mental', 'POBTOT'),
      buildItem(record, 'PSIND_LIM', 'Sin discapacidad ni limitación', 'Sin limitación', 'POBTOT'),
    ],
    disabilityCategories: [
      buildItem(record, 'PCDISC_MOT', 'Caminar, subir o bajar', 'Motriz (caminar)', 'PCON_DISC'),
      buildItem(record, 'PCDISC_VIS', 'Ver, aun usando lentes', 'Visual', 'PCON_DISC'),
      buildItem(record, 'PCDISC_AUD', 'Oír, aun usando aparato', 'Auditiva', 'PCON_DISC'),
      buildItem(record, 'PCDISC_MOT2', 'Bañarse, vestirse o comer', 'Autocuidado', 'PCON_DISC'),
      buildItem(record, 'PCDISC_MEN', 'Recordar o concentrarse', 'Memoria/concent.', 'PCON_DISC'),
      buildItem(record, 'PCDISC_LENG', 'Hablar o comunicarse', 'Habla/comunic.', 'PCON_DISC'),
    ],
    limitationCategories: [
      buildItem(record, 'PCLIM_VIS', 'Ver, aun usando lentes', 'Lim. visual', 'PCON_LIMI'),
      buildItem(record, 'PCLIM_CSB', 'Caminar, subir o bajar', 'Lim. motriz', 'PCON_LIMI'),
      buildItem(record, 'PCLIM_OAUD', 'Oír, aun usando aparato', 'Lim. auditiva', 'PCON_LIMI'),
      buildItem(record, 'PCLIM_RE_CO', 'Recordar o concentrarse', 'Lim. memoria', 'PCON_LIMI'),
      buildItem(record, 'PCLIM_HACO', 'Hablar o comunicarse', 'Lim. habla', 'PCON_LIMI'),
      buildItem(record, 'PCLIM_MOT2', 'Bañarse, vestirse o comer', 'Lim. autocuidado', 'PCON_LIMI'),
    ],
  };
}

/**
 * Builds the official Economy & Employment profile strictly from ITER 2020 fields
 * (12+ years universe P_12YMAS and economically active universe PEA).
 * Never infers wages, income, poverty, or GDP.
 */
export function buildEconomyEmploymentProfile(
  record: CensusRecord | null,
): EconomyEmploymentModuleProfile {
  const p12Plus = readNum(record, 'P_12YMAS').val;
  const p12PlusF = readNum(record, 'P_12YMAS_F').val;
  const p12PlusM = readNum(record, 'P_12YMAS_M').val;

  const pea = buildItem(
    record,
    'PEA',
    'Población económicamente activa',
    'PEA (12+ años)',
    'P_12YMAS',
    'PEA_F',
    'PEA_M',
    'P_12YMAS_F',
    'P_12YMAS_M',
  );
  const peInac = buildItem(
    record,
    'PE_INAC',
    'Población no económicamente activa',
    'No econ. activa (PNEA)',
    'P_12YMAS',
    'PE_INAC_F',
    'PE_INAC_M',
    'P_12YMAS_F',
    'P_12YMAS_M',
  );
  const occupied = buildItem(
    record,
    'POCUPADA',
    'Población ocupada',
    'Población ocupada',
    'PEA',
    'POCUPADA_F',
    'POCUPADA_M',
    'PEA_F',
    'PEA_M',
  );
  const unemployed = buildItem(
    record,
    'PDESOCUP',
    'Población desocupada',
    'Población desocupada',
    'PEA',
    'PDESOCUP_F',
    'PDESOCUP_M',
    'PEA_F',
    'PEA_M',
  );

  const buildSplit = (
    label: string,
    code: string,
    femaleCode: string,
    maleCode: string,
    item: MetricItem,
  ): SexCompositionSplit => {
    const fVal = item.femaleAbsolute ?? null;
    const mVal = item.maleAbsolute ?? null;
    const sum = fVal !== null && mVal !== null ? fVal + mVal : item.absolute;
    return {
      label,
      code,
      femaleCode,
      maleCode,
      femaleAbsolute: fVal,
      maleAbsolute: mVal,
      femaleSharePct: pct(fVal, sum),
      maleSharePct: pct(mVal, sum),
    };
  };

  const sexSplits: SexCompositionSplit[] = [
    buildSplit('PEA', 'PEA', 'PEA_F', 'PEA_M', pea),
    buildSplit('Ocupada', 'POCUPADA', 'POCUPADA_F', 'POCUPADA_M', occupied),
    buildSplit('Desocupada', 'PDESOCUP', 'PDESOCUP_F', 'PDESOCUP_M', unemployed),
    buildSplit('No econ. activa', 'PE_INAC', 'PE_INAC_F', 'PE_INAC_M', peInac),
  ];

  const hasSexBreakdown = sexSplits.some(
    (s) => s.femaleAbsolute !== null && s.maleAbsolute !== null,
  );

  return {
    p12Plus,
    p12PlusF,
    p12PlusM,
    pea,
    peInac,
    occupied,
    unemployed,
    participationRate: pea.percentage,
    participationRateF: pea.femalePercentage ?? null,
    participationRateM: pea.malePercentage ?? null,
    occupationRate: occupied.percentage,
    occupationRateF: occupied.femalePercentage ?? null,
    occupationRateM: occupied.malePercentage ?? null,
    unemploymentRate: unemployed.percentage,
    unemploymentRateF: unemployed.femalePercentage ?? null,
    unemploymentRateM: unemployed.malePercentage ?? null,
    hasSexBreakdown,
    sexSplits,
  };
}

/**
 * Builds the official Health Services Affiliation profile from ITER 2020.
 * Institutions are non-mutually-exclusive (a person can report multiple affiliations);
 * affiliation measures self-reported entitlement, not effective care availability or quality.
 */
export function buildHealthProfile(record: CensusRecord | null): HealthModuleProfile {
  const pobtot = readNum(record, 'POBTOT').val;
  const affiliated = buildItem(
    record,
    'PDER_SS',
    'Población afiliada a servicios de salud',
    'Con afiliación',
    'POBTOT',
  );
  const unaffiliated = buildItem(
    record,
    'PSINDER',
    'Población sin afiliación a servicios de salud',
    'Sin afiliación',
    'POBTOT',
  );

  const institutionDefs: Array<[string, string, string]> = [
    ['PDER_IMSS', 'Instituto Mexicano del Seguro Social (IMSS)', 'IMSS'],
    ['PDER_SEGP', 'INSABI / Seguro Popular', 'INSABI / Seg. Popular'],
    ['PDER_ISTE', 'ISSSTE', 'ISSSTE'],
    ['PDER_ISTEE', 'ISSSTE estatal', 'ISSSTE estatal'],
    ['PDER_IMSSB', 'IMSS-Bienestar', 'IMSS-Bienestar'],
    ['PAFIL_PDOM', 'PEMEX, Defensa o Marina', 'PEMEX / Defensa / Marina'],
    ['PAFIL_IPRIV', 'Institución privada', 'Institución privada'],
    ['PAFIL_OTRAI', 'Otra institución de salud', 'Otra institución'],
  ];

  const institutions: HealthInstitutionMetricItem[] = institutionDefs
    .map(([code, label, shortLabel]) => {
      const base = buildItem(record, code, label, shortLabel, 'PDER_SS');
      return {
        ...base,
        pctOfTotalPop: pct(base.absolute, pobtot),
      };
    })
    .sort((a, b) => (b.absolute ?? -1) - (a.absolute ?? -1));

  const validInstitutionValues = institutions
    .map((inst) => inst.absolute)
    .filter((v): v is number => v !== null);
  const institutionalSum =
    validInstitutionValues.length > 0
      ? validInstitutionValues.reduce((acc, v) => acc + v, 0)
      : null;

  return {
    pobtot,
    affiliated,
    unaffiliated,
    institutions,
    institutionalSum,
    institutionalSumRatioPct: pct(institutionalSum, affiliated.absolute),
  };
}
