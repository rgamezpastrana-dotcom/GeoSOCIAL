import type {
  CensusCellStatus,
  CensusRecord,
  CensusTerritorialScope,
  IndicatorDefinition,
  LoadedTabularDataset,
  TerritorialLevel,
} from '../../types';

export type MigracionIimYear = 2000 | 2010 | 2020;

export const MIGRACION_IIM_YEARS: MigracionIimYear[] = [2000, 2010, 2020];

export interface MigracionCausesProfile {
  totalMigrantes?: number | null;
  laboralPct: number | null;
  familiarPct: number | null;
  estudiosPct: number | null;
  inseguridadPct?: number | null;
  desastresPct?: number | null;
  deportacionPct?: number | null;
  otraPct?: number | null;
}

export interface MigracionUnitRecord {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  name: string;
  entityName?: string;
  vivTot: number | null;
  vivRem: number | null;
  vivEmig: number | null;
  vivCirc: number | null;
  vivRet: number | null;
  iim2020: number | null;
  gim2020: string | null;
  gim2020Code: number | null;
  lugar2020: number | null;
  iim2010: number | null;
  gim2010: string | null;
  gim2010Code: number | null;
  lugar2010: number | null;
  iim2000: number | null;
  gim2000: string | null;
  gim2000Code: number | null;
  lugar2000: number | null;
  pobTot2020: number | null;
  pctNacOtroEnt: number | null;
  pctResOtroEnt15: number | null;
  // National & State INEGI Censo 2020 Tabulados Migración
  inmigrantes15_20?: number | null;
  emigrantes15_20?: number | null;
  saldoNeto15_20?: number | null;
  tasaNetaMigInt?: number | null;
  migInternacionales?: number | null;
  retornadosIntl?: number | null;
  pctRetornoIntl?: number | null;
  duracionRetornoMeses?: number | null;
  causasMigracion?: MigracionCausesProfile | null;
  causasEmigracionIntl?: MigracionCausesProfile | null;
  causasRetornoIntl?: MigracionCausesProfile | null;
  // EIC 2025 (probabilistic survey, IC 90%)
  eic25PctHogRemesas: number | null;
  eic25PctResOtroEnt20: number | null;
  eic25PctResEua20: number | null;
  eic25PctDespInseg: number | null;
  eic25Status?: string | null;
}

export interface MigracionConapoManifest {
  schemaVersion: string;
  sourceId: 'conapo_migracion_2000_2020';
  title: string;
  institutions: string[];
  officialUrls: {
    conapoIim2020: string;
    inegiCenso2020: string;
    inegiEic2025: string;
  };
  availableYears: MigracionIimYear[];
  defaultYear: MigracionIimYear;
  entityCount: number;
  municipalityCount: number;
  gradeDistribution2020: Record<string, number>;
  transition2010To2020: Record<string, Record<string, number>>;
  transition2000To2020: Record<string, Record<string, number>>;
  methodologicalNotes: string[];
}

export interface MigracionUnitBundle {
  units: Record<string, MigracionUnitRecord>;
}

export const IIM_OFFICIAL_GRADE_ORDER = [
  { code: 0, label: 'Nulo', color: '#cbd5e1' },
  { code: 1, label: 'Muy bajo', color: '#1b7a56' },
  { code: 2, label: 'Bajo', color: '#65a30d' },
  { code: 3, label: 'Medio', color: '#eab308' },
  { code: 4, label: 'Alto', color: '#ea580c' },
  { code: 5, label: 'Muy alto', color: '#b91c1c' },
] as const;

export function getIimGradeColor(code: number | null | undefined): string {
  const found = IIM_OFFICIAL_GRADE_ORDER.find((g) => g.code === code);
  return found?.color ?? '#94a3b8';
}

export function isMigrationDivergentIndicator(code: string): boolean {
  return code === 'SALDO_NETO_MIG' || code === 'TASA_NETA_MIG';
}

export function isMigrationDp2InvertedIndicator(code: string): boolean {
  return code === 'IIM_DP2';
}

export function buildMigracionIndicators(activeYear: MigracionIimYear): IndicatorDefinition[] {
  const indicators: IndicatorDefinition[] = [
    {
      code: 'IIM_GIM',
      label: `Grado de Intensidad Migratoria México–EUA (${activeYear})`,
      shortLabel: `Grado IIM (${activeYear})`,
      domain: 'migracion',
      subgroup: 'Intensidad migratoria (CONAPO · DP2)',
      unit: 'grado oficial CONAPO',
      format: 'categorical_iim',
      description: `Clasificación oficial publicada por CONAPO mediante Distancia P2 para ${activeYear} (Nulo, Muy bajo, Bajo, Medio, Alto y Muy alto). Se conserva íntegra sin recálculo por cuantiles.`,
      territorialLevels: ['entidad', 'municipio'],
      referenceUniverse: `CONAPO · Índices de Intensidad Migratoria México–EUA ${activeYear}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      isOfficialGrade: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'IIM_DP2',
      label: `Índice de Intensidad Migratoria DP2 (${activeYear})`,
      shortLabel: `Índice IIM-DP2 (${activeYear})`,
      domain: 'migracion',
      subgroup: 'Intensidad migratoria (CONAPO · DP2)',
      unit: 'índice DP2 (menor = mayor intensidad)',
      format: 'decimal',
      description: `Valor numérico del Índice de Intensidad Migratoria México–Estados Unidos (${activeYear}, método DP2 de CONAPO). Por construcción del método DP2, un valor numérico menor refleja mayor intensidad migratoria.`,
      territorialLevels: ['entidad', 'municipio'],
      referenceUniverse: `CONAPO · Índices de Intensidad Migratoria México–EUA ${activeYear}`,
      denominatorCode: null,
      isCatalogOfficial: true,
      higherIsBetter: true,
      institutionalSource: 'conapo',
      referenceYear: activeYear,
    },
    {
      code: 'VIV_REM',
      label: 'Hogares / viviendas receptoras de remesas (2020)',
      shortLabel: 'Viviendas con remesas (%)',
      domain: 'migracion',
      subgroup: 'Remesas y migración a EUA (CONAPO 2020)',
      unit: '% de viviendas',
      format: 'percentage',
      description:
        'Porcentaje de viviendas particulares habitadas que reciben remesas del extranjero (CONAPO IIM 2020, base Censo de Población y Vivienda 2020).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Viviendas particulares habitadas (CONAPO 2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: 2020,
    },
    {
      code: 'VIV_EMIG',
      label: 'Viviendas con emigrantes en Estados Unidos (2020)',
      shortLabel: 'Emigrantes a EUA (%)',
      domain: 'migracion',
      subgroup: 'Remesas y migración a EUA (CONAPO 2020)',
      unit: '% de viviendas',
      format: 'percentage',
      description:
        'Porcentaje de viviendas particulares habitadas con emigrantes del quinquenio 2015–2020 residentes en Estados Unidos (CONAPO IIM 2020).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Viviendas particulares habitadas (CONAPO 2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: 2020,
    },
    {
      code: 'VIV_RET',
      label: 'Viviendas con migrantes de retorno de EUA (2020)',
      shortLabel: 'Retorno de EUA (%)',
      domain: 'migracion',
      subgroup: 'Migración de retorno y circular (CONAPO 2020)',
      unit: '% de viviendas',
      format: 'percentage',
      description:
        'Porcentaje de viviendas con integrantes que residían en Estados Unidos en marzo de 2015 y regresaron a México en 2020 (CONAPO IIM 2020).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Viviendas particulares habitadas (CONAPO 2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: 2020,
    },
    {
      code: 'VIV_CIRC',
      label: 'Viviendas con migrantes circulares de EUA (2020)',
      shortLabel: 'Migrantes circulares (%)',
      domain: 'migracion',
      subgroup: 'Migración de retorno y circular (CONAPO 2020)',
      unit: '% de viviendas',
      format: 'percentage',
      description:
        'Porcentaje de viviendas con integrantes que emigraron a Estados Unidos entre 2015 y 2020 y ya habían regresado al momento del Censo 2020 (CONAPO IIM 2020).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Viviendas particulares habitadas (CONAPO 2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'conapo',
      referenceYear: 2020,
    },
    {
      code: 'PCT_PNACOE',
      label: 'Población nacida en otra entidad federativa (2020)',
      shortLabel: 'Nacidos en otra entidad (%)',
      domain: 'migracion',
      subgroup: 'Migración interna (INEGI Censo 2020)',
      unit: '% población total',
      format: 'percentage',
      description:
        'Porcentaje de la población residente nacida en una entidad federativa distinta a la de residencia actual (migración interna acumulada, INEGI ITER 2020).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Población total (INEGI Censo 2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2020,
    },
    {
      code: 'PCT_PRESOE15',
      label: 'Población residente en otra entidad en 2015 (2020)',
      shortLabel: 'Residencia otra ent. 2015 (%)',
      domain: 'migracion',
      subgroup: 'Migración interna (INEGI Censo 2020)',
      unit: '% población 5+ años',
      format: 'percentage',
      description:
        'Porcentaje de la población de 5 años y más que residía en otra entidad federativa en marzo de 2015 (migración interna reciente, INEGI ITER 2020).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Población de 5 años y más (INEGI Censo 2020)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2020,
    },
    {
      code: 'TASA_NETA_MIG',
      label: 'Tasa neta de migración interna 2015–2020 (Estatal)',
      shortLabel: 'Tasa neta interna (%)',
      domain: 'migracion',
      subgroup: 'Saldo migratorio y retorno (INEGI Tabulados 2020)',
      unit: '% población 5+ años',
      format: 'percentage',
      description:
        'Saldo neto migratorio interno (inmigrantes menos emigrantes interestatales 2015–2020) como porcentaje de la población de 5 años y más. Disponible oficialmente a nivel entidad federativa (Tabulado Básico 09 INEGI).',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: 'Población de 5 años y más (INEGI Censo 2020 · Estatal)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2020,
    },
    {
      code: 'SALDO_NETO_MIG',
      label: 'Saldo neto migratorio interno 2015–2020 (personas)',
      shortLabel: 'Saldo neto interno (hab.)',
      domain: 'migracion',
      subgroup: 'Saldo migratorio y retorno (INEGI Tabulados 2020)',
      unit: 'personas',
      format: 'integer',
      description:
        'Diferencia entre inmigrantes y emigrantes interestatales entre marzo de 2015 y marzo de 2020 por entidad federativa (Tabulado Básico 09 INEGI). Positivo = atracción neta; negativo = expulsión neta.',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: 'Población de 5 años y más (INEGI Censo 2020 · Estatal)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2020,
    },
    {
      code: 'MIG_INTL_15_20',
      label: 'Emigrantes internacionales 2015–2020 (Estatal)',
      shortLabel: 'Migrantes internacionales',
      domain: 'migracion',
      subgroup: 'Saldo migratorio y retorno (INEGI Tabulados 2020)',
      unit: 'personas',
      format: 'integer',
      description:
        'Estimación oficial de población migrante internacional entre marzo de 2015 y marzo de 2020 por entidad federativa expulsora (INEGI Cuestionario Ampliado 2020, Tabulado 04).',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: 'Muestra censal 2020 (INEGI · Estatal)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2020,
    },
    {
      code: 'PCT_RET_INTL',
      label: 'Porcentaje de migrantes internacionales que retornaron (2015–2020)',
      shortLabel: 'Retorno internacional (%)',
      domain: 'migracion',
      subgroup: 'Saldo migratorio y retorno (INEGI Tabulados 2020)',
      unit: '% migrantes internacionales',
      format: 'percentage',
      description:
        'Proporción de personas migrantes internacionales del quinquenio 2015–2020 que retornaron a México antes del Censo 2020 (INEGI Cuestionario Ampliado, Tabulado 04).',
      territorialLevels: ['nacional', 'entidad'],
      referenceUniverse: 'Población migrante internacional 2015–2020 (INEGI · Estatal)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2020,
    },
    {
      code: 'EIC25_HOG_REMESAS',
      label: 'Hogares con ingresos de personas en otro país / remesas (EIC 2025)',
      shortLabel: 'Hogares c/ remesas (2025)',
      domain: 'migracion',
      subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
      unit: '% de hogares',
      format: 'percentage',
      description:
        'Estimación probabilística (IC 90%) del porcentaje de hogares donde algún integrante percibe ingresos monetarios de personas residentes en otro país (INEGI Encuesta Intercensal 2025, PCN_HOG_OPAIS).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Hogares censales (INEGI EIC 2025 · Encuesta probabilística)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2025,
    },
    {
      code: 'EIC25_RES_EUA20',
      label: 'Residencia en Estados Unidos en oct. 2020 — retorno reciente (EIC 2025)',
      shortLabel: 'Residencia EUA 2020 (2025)',
      domain: 'migracion',
      subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
      unit: '% población 5+ años',
      format: 'percentage',
      description:
        'Estimación probabilística (IC 90%) de población de 5 años y más que residía en Estados Unidos en octubre de 2020 y reside en México en 2025 (INEGI EIC 2025, PCN_PRESEUA20).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Población 5+ años (INEGI EIC 2025 · Encuesta probabilística)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2025,
    },
    {
      code: 'EIC25_RES_OE20',
      label: 'Residencia en otra entidad en oct. 2020 (EIC 2025)',
      shortLabel: 'Residencia otra ent. 2020 (2025)',
      domain: 'migracion',
      subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
      unit: '% población 5+ años',
      format: 'percentage',
      description:
        'Estimación probabilística (IC 90%) de población de 5 años y más que residía en otra entidad federativa en octubre de 2020 (INEGI EIC 2025, PCN_PRESOE20).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Población 5+ años (INEGI EIC 2025 · Encuesta probabilística)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2025,
    },
    {
      code: 'EIC25_DESP_INSEG',
      label: 'Hogares con desplazamiento forzado por inseguridad (EIC 2025)',
      shortLabel: 'Desplazamiento inseguridad (2025)',
      domain: 'migracion',
      subgroup: 'Actualización 2025 (INEGI EIC · Encuesta IC 90%)',
      unit: '% de hogares',
      format: 'percentage',
      description:
        'Estimación probabilística (IC 90%) de hogares donde al menos un integrante cambió de residencia por inseguridad delictiva o violencia (INEGI EIC 2025, PCN_DESP_INSEG).',
      territorialLevels: ['nacional', 'entidad', 'municipio'],
      referenceUniverse: 'Hogares censales (INEGI EIC 2025 · Encuesta probabilística)',
      denominatorCode: null,
      isCatalogOfficial: true,
      institutionalSource: 'inegi',
      referenceYear: 2025,
    },
  ];
  return indicators;
}

let manifestPromise: Promise<MigracionConapoManifest | null> | null = null;
let nacEntPromise: Promise<MigracionUnitBundle | null> | null = null;
let munPromise: Promise<MigracionUnitBundle | null> | null = null;

export function loadMigracionConapoManifest(): Promise<MigracionConapoManifest | null> {
  if (!manifestPromise) {
    manifestPromise = fetch('./data/migracion_conapo/manifest.json')
      .then((res) => (res.ok ? (res.json() as Promise<MigracionConapoManifest>) : null))
      .catch(() => null);
  }
  return manifestPromise;
}

export function loadMigracionConapoNacEnt(): Promise<MigracionUnitBundle | null> {
  if (!nacEntPromise) {
    nacEntPromise = fetch('./data/migracion_conapo/nacional_entidades.json')
      .then((res) => (res.ok ? (res.json() as Promise<MigracionUnitBundle>) : null))
      .catch(() => null);
  }
  return nacEntPromise;
}

export function loadMigracionConapoMunicipios(): Promise<MigracionUnitBundle | null> {
  if (!munPromise) {
    munPromise = fetch('./data/migracion_conapo/municipios.json')
      .then((res) => (res.ok ? (res.json() as Promise<MigracionUnitBundle>) : null))
      .catch(() => null);
  }
  return munPromise;
}

function unitToValues(
  unit: MigracionUnitRecord,
  activeYear: MigracionIimYear,
): {
  values: Record<string, number | null>;
  cellStatuses: Record<string, Exclude<CensusCellStatus, 'value' | 'zero'>>;
} {
  const gimCode =
    activeYear === 2000
      ? unit.gim2000Code
      : activeYear === 2010
        ? unit.gim2010Code
        : unit.gim2020Code;
  const iimVal =
    activeYear === 2000
      ? unit.iim2000
      : activeYear === 2010
        ? unit.iim2010
        : unit.iim2020;

  const values: Record<string, number | null> = {
    IIM_GIM: gimCode,
    IIM_DP2: iimVal,
    VIV_REM: unit.vivRem,
    VIV_EMIG: unit.vivEmig,
    VIV_RET: unit.vivRet,
    VIV_CIRC: unit.vivCirc,
    PCT_PNACOE: unit.pctNacOtroEnt,
    PCT_PRESOE15: unit.pctResOtroEnt15,
    TASA_NETA_MIG: unit.tasaNetaMigInt ?? null,
    SALDO_NETO_MIG: unit.saldoNeto15_20 ?? null,
    MIG_INTL_15_20: unit.migInternacionales ?? null,
    PCT_RET_INTL: unit.pctRetornoIntl ?? null,
    EIC25_HOG_REMESAS: unit.eic25PctHogRemesas,
    EIC25_RES_EUA20: unit.eic25PctResEua20,
    EIC25_RES_OE20: unit.eic25PctResOtroEnt20,
    EIC25_DESP_INSEG: unit.eic25PctDespInseg,
    POBTOT: unit.pobTot2020,
    TVIVPARHAB: unit.vivTot,
  };

  const cellStatuses: Record<string, Exclude<CensusCellStatus, 'value' | 'zero'>> = {};
  if (unit.eic25Status === 'muestra_insuficiente') {
    for (const k of ['EIC25_HOG_REMESAS', 'EIC25_RES_EUA20', 'EIC25_RES_OE20', 'EIC25_DESP_INSEG']) {
      if (values[k] === null) cellStatuses[k] = 'insufficient_sample';
    }
  }

  return { values, cellStatuses };
}

export function buildMigracionTabularDatasets(params: {
  activeYear: MigracionIimYear;
  nacEnt: MigracionUnitBundle | null;
  municipios: MigracionUnitBundle | null;
}): Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> {
  const { activeYear, nacEnt, municipios } = params;
  const result: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>> = {};
  const indicatorCodes = buildMigracionIndicators(activeYear).map((i) => i.code);
  const nowIso = new Date().toISOString();

  const resolveGradeLabel = (u: MigracionUnitRecord): string | null =>
    activeYear === 2000 ? u.gim2000 : activeYear === 2010 ? u.gim2010 : u.gim2020;

  if (nacEnt) {
    const nacUnit = nacEnt.units['00'];
    if (nacUnit) {
      const { values, cellStatuses } = unitToValues(nacUnit, activeYear);
      const rec: CensusRecord = {
        cvegeo: '00',
        cveEnt: '00',
        name: nacUnit.name,
        entityName: 'Nacional',
        level: 'nacional',
        officialGradeLabel: resolveGradeLabel(nacUnit),
        values,
        cellStatuses,
      };
      result.nacional = {
        id: `migracion_conapo_nacional_${activeYear}`,
        level: 'nacional',
        fileName: `conapo_iim_${activeYear}_inegi_nacional.json`,
        fileSizeBytes: 0,
        loadedAtIso: nowIso,
        sourceOrigin: 'hosted',
        recordCount: 1,
        detectedIndicatorCodes: indicatorCodes,
        zeroCellCount: 0,
        confidentialCellCount: 0,
        insufficientSampleCellCount: 0,
        unavailableCellCount: 0,
        suppressedCellCount: 0,
        duplicateRowsSkipped: 0,
        excludedAggregateRows: 0,
        records: [rec],
      };
    }

    const entRecords: CensusRecord[] = [];
    for (const [cve, u] of Object.entries(nacEnt.units)) {
      if (cve === '00') continue;
      const { values, cellStatuses } = unitToValues(u, activeYear);
      entRecords.push({
        cvegeo: cve,
        cveEnt: cve,
        name: u.name,
        entityName: u.name,
        level: 'entidad',
        officialGradeLabel: resolveGradeLabel(u),
        values,
        cellStatuses,
      });
    }
    result.entidad = {
      id: `migracion_conapo_entidad_${activeYear}`,
      level: 'entidad',
      fileName: `conapo_iim_${activeYear}_inegi_entidades.json`,
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: entRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      insufficientSampleCellCount: 0,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: entRecords,
    };
  }

  if (municipios) {
    const munRecords: CensusRecord[] = [];
    let miCount = 0;
    for (const [cve, u] of Object.entries(municipios.units)) {
      const { values, cellStatuses } = unitToValues(u, activeYear);
      miCount += Object.values(cellStatuses).filter((s) => s === 'insufficient_sample').length;
      munRecords.push({
        cvegeo: cve,
        cveEnt: u.cveEnt,
        cveMun: u.cveMun,
        name: u.name,
        entityName: u.entityName,
        municipalityName: u.name,
        level: 'municipio' as TerritorialLevel,
        officialGradeLabel: resolveGradeLabel(u),
        values,
        cellStatuses,
      });
    }
    result.municipio = {
      id: `migracion_conapo_municipio_${activeYear}`,
      level: 'municipio',
      fileName: `conapo_iim_${activeYear}_inegi_municipios.json`,
      fileSizeBytes: 0,
      loadedAtIso: nowIso,
      sourceOrigin: 'hosted',
      recordCount: munRecords.length,
      detectedIndicatorCodes: indicatorCodes,
      zeroCellCount: 0,
      confidentialCellCount: 0,
      insufficientSampleCellCount: miCount,
      unavailableCellCount: 0,
      suppressedCellCount: 0,
      duplicateRowsSkipped: 0,
      excludedAggregateRows: 0,
      records: munRecords,
    };
  }

  return result;
}
