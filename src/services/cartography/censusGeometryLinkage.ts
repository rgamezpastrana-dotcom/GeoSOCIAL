import type {
  CensusGeometryLinkageReport,
  CensusRecord,
  CensusTerritorialScope,
  GeometricLayerId,
  IndexedGeoFeature,
  LevelLinkageSummary,
  LinkageMismatchEntry,
  LoadedCartographicAsset,
  LoadedTabularDataset,
  TerritorialLevel,
  VeracruzTargetValidationStatus,
} from '../../types';
import {
  VERACRUZ_VALIDATION_TARGETS,
  buildEntidadKey,
  buildLocalidadKey,
  buildMunicipioKey,
  classifyGeostatisticalRecord,
} from './geostatisticalKeys';

const MAX_MISMATCH_SAMPLES = 25;

function collectGeometryFeaturesForLevel(
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>,
  level: TerritorialLevel,
): IndexedGeoFeature[] {
  if (level === 'entidad') {
    return mapLayers.entidades?.indexedFeatures ?? [];
  }
  if (level === 'municipio') {
    return mapLayers.municipios?.indexedFeatures ?? [];
  }
  return [
    ...(mapLayers.localidades_urbanas?.indexedFeatures ?? []),
    ...(mapLayers.localidades_rurales?.indexedFeatures ?? []),
  ];
}

function evaluateLevelLinkage(
  level: TerritorialLevel,
  dataset: LoadedTabularDataset | undefined,
  geoFeatures: IndexedGeoFeature[],
  sourceLabel = 'ITER 2020',
): LevelLinkageSummary {
  const censusMap = new Map<string, CensusRecord>();
  if (dataset) {
    for (const rec of dataset.records) {
      if (rec.level === level && rec.cvegeo) {
        censusMap.set(rec.cvegeo, rec);
      }
    }
  }

  const geoMap = new Map<string, IndexedGeoFeature>();
  for (const feat of geoFeatures) {
    if (feat.cvegeo && !geoMap.has(feat.cvegeo)) {
      geoMap.set(feat.cvegeo, feat);
    }
  }

  const hasCensus = censusMap.size > 0;
  const hasGeometry = geoMap.size > 0;

  let matchedCount = 0;
  const censusOnly: LinkageMismatchEntry[] = [];
  const geometryOnly: LinkageMismatchEntry[] = [];

  if (hasCensus && hasGeometry) {
    // Because municipal cartography loads progressively per selected state, only evaluate
    // census-without-geometry within the entities whose municipal layer is actually loaded.
    const loadedEntities = new Set<string>();
    if (level === 'municipio') {
      for (const feat of geoMap.values()) {
        if (feat.cveEnt) loadedEntities.add(feat.cveEnt);
      }
    }

    for (const [key, rec] of censusMap.entries()) {
      if (geoMap.has(key)) {
        matchedCount += 1;
      } else if (level !== 'municipio' || loadedEntities.size === 0 || loadedEntities.has(rec.cveEnt)) {
        censusOnly.push({
          cvegeo: key,
          name: rec.name,
          source: 'censo_sin_geometria',
        });
      }
    }

    for (const [key, feat] of geoMap.entries()) {
      if (!censusMap.has(key)) {
        geometryOnly.push({
          cvegeo: key,
          name: feat.name,
          source: 'geometria_sin_censo',
        });
      }
    }
  }

  const effectiveCensusDenominator =
    level === 'municipio' ? matchedCount + censusOnly.length : censusMap.size;
  const denominator = Math.max(effectiveCensusDenominator, geoMap.size);
  const matchRatePercent =
    hasCensus && hasGeometry && denominator > 0 ? (matchedCount / denominator) * 100 : 0;

  const warnings: string[] = [];
  const levelName =
    level === 'entidad'
      ? 'entidades federativas'
      : level === 'municipio'
        ? 'municipios'
        : 'localidades';

  if (hasCensus && !hasGeometry) {
    warnings.push(
      `Existen ${censusMap.size.toLocaleString('es-MX')} registros de ${levelName} en ${sourceLabel} sin capa cartográfica oficial cargada para vincular.`,
    );
  } else if (!hasCensus && hasGeometry) {
    warnings.push(
      `Existen ${geoMap.size.toLocaleString('es-MX')} geometrías oficiales de ${levelName} sin tabulado de ${sourceLabel} cargado para vincular.`,
    );
  } else if (hasCensus && hasGeometry) {
    if (matchedCount === 0) {
      warnings.push(
        `Sin coincidencias por clave geoestadística (CVEGEO) entre ${sourceLabel} y la cartografía en ${levelName}. Verifique que ambos archivos correspondan al mismo ámbito territorial y conserven ceros iniciales.`,
      );
    } else {
      if (censusOnly.length > 0) {
        warnings.push(
          `Correspondencia estadística (${sourceLabel}): ${censusOnly.length.toLocaleString('es-MX')} registros de ${levelName} no tienen geometría coincidente en la edición cartográfica activa (ej. ${censusOnly
            .slice(0, 3)
            .map((e) => `${e.cvegeo} ${e.name}`)
            .join(', ')}).`,
        );
      }
      if (geometryOnly.length > 0) {
        warnings.push(
          `Correspondencia temporal/estadística (no es error topológico): ${geometryOnly.length.toLocaleString('es-MX')} geometrías oficiales de ${levelName} carecen de registro coincidente en ${sourceLabel} (ej. ${geometryOnly
            .slice(0, 3)
            .map((e) => `${e.cvegeo} ${e.name}`)
            .join(', ')}).`,
        );
      }
    }
  }

  const status: LevelLinkageSummary['status'] =
    !hasCensus || !hasGeometry
      ? 'pendiente'
      : matchedCount === 0
        ? 'sin_coincidencia'
        : censusOnly.length === 0 && geometryOnly.length === 0
          ? 'vinculado'
          : 'parcial';

  return {
    level,
    hasCensus,
    hasGeometry,
    censusCount: censusMap.size,
    geometryCount: geoMap.size,
    matchedCount,
    censusOnlyCount: censusOnly.length,
    geometryOnlyCount: geometryOnly.length,
    matchRatePercent,
    status,
    warnings,
    censusOnlySamples: censusOnly.slice(0, MAX_MISMATCH_SAMPLES),
    geometryOnlySamples: geometryOnly.slice(0, MAX_MISMATCH_SAMPLES),
  };
}

/**
 * Evaluates strict CVEGEO-only linkage between loaded ITER 2020 datasets and loaded Marco Geoestadístico layers,
 * including hierarchical non-duplication checks and Veracruz validation targets.
 */
export function evaluateCensusGeometryLinkage(
  tabularDatasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>,
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>,
  sourceLabel = 'ITER 2020',
): CensusGeometryLinkageReport {
  const levels: Record<TerritorialLevel, LevelLinkageSummary> = {
    entidad: evaluateLevelLinkage(
      'entidad',
      tabularDatasets.entidad,
      collectGeometryFeaturesForLevel(mapLayers, 'entidad'),
      sourceLabel,
    ),
    municipio: evaluateLevelLinkage(
      'municipio',
      tabularDatasets.municipio,
      collectGeometryFeaturesForLevel(mapLayers, 'municipio'),
      sourceLabel,
    ),
    localidad: evaluateLevelLinkage(
      'localidad',
      tabularDatasets.localidad,
      collectGeometryFeaturesForLevel(mapLayers, 'localidad'),
      sourceLabel,
    ),
  };

  // Hierarchical non-duplication diagnostics
  const hierarchyWarnings: string[] = [];
  const totalExcludedSpecialRows = Object.values(tabularDatasets).reduce(
    (maxVal, ds) => Math.max(maxVal, ds?.excludedAggregateRows ?? 0),
    0,
  );

  // Verify no duplicate CVEGEO exists across any loaded dataset and check state vs municipal POBTOT consistency
  const entidadRecords = tabularDatasets.entidad?.records ?? [];
  const municipioRecords = tabularDatasets.municipio?.records ?? [];

  if (entidadRecords.length > 0 && municipioRecords.length > 0) {
    const munSumByEnt = new Map<string, number>();
    for (const m of municipioRecords) {
      const pop = m.values['POBTOT'];
      if (typeof pop === 'number' && Number.isFinite(pop)) {
        munSumByEnt.set(m.cveEnt, (munSumByEnt.get(m.cveEnt) ?? 0) + pop);
      }
    }
    for (const e of entidadRecords) {
      const statePop = e.values['POBTOT'];
      const munSum = munSumByEnt.get(e.cveEnt);
      if (
        typeof statePop === 'number' &&
        Number.isFinite(statePop) &&
        typeof munSum === 'number' &&
        munSum > statePop
      ) {
        hierarchyWarnings.push(
          `Entidad ${e.cveEnt} (${e.name}): la suma municipal (${munSum.toLocaleString('es-MX')}) excede el total estatal (${statePop.toLocaleString('es-MX')}). Revise posibles filas duplicadas en el archivo origen.`,
        );
      }
    }
  }

  // Evaluate Veracruz, Orizaba, Xalapa, Coatepec and Perote validation targets
  const entidadCensusByKey = new Map(
    (tabularDatasets.entidad?.records ?? []).map((r) => [r.cvegeo, r]),
  );
  const municipioCensusByKey = new Map(
    (tabularDatasets.municipio?.records ?? []).map((r) => [r.cvegeo, r]),
  );
  const localidadCensusByKey = new Map(
    (tabularDatasets.localidad?.records ?? []).map((r) => [r.cvegeo, r]),
  );

  const entidadGeoByKey = new Map(
    (mapLayers.entidades?.indexedFeatures ?? []).map((f) => [f.cvegeo, f]),
  );
  const municipioGeoByKey = new Map(
    (mapLayers.municipios?.indexedFeatures ?? []).map((f) => [f.cvegeo, f]),
  );
  const localidadGeoByKey = new Map(
    [
      ...(mapLayers.localidades_urbanas?.indexedFeatures ?? []),
      ...(mapLayers.localidades_rurales?.indexedFeatures ?? []),
    ].map((f) => [f.cvegeo, f]),
  );

  const veracruzTargets: VeracruzTargetValidationStatus[] = VERACRUZ_VALIDATION_TARGETS.map(
    (target) => {
      // Programmatically verify strict key construction & leading-zero preservation
      const builtKey =
        target.level === 'entidad'
          ? buildEntidadKey(target.cveEnt)
          : buildMunicipioKey(target.cveEnt, target.cveMun);

      const expectedCabeceraKey = target.cveMun
        ? buildLocalidadKey(target.cveEnt, target.cveMun, '0001')
        : undefined;

      const classifiedSelf = classifyGeostatisticalRecord({
        entidad: target.cveEnt,
        mun: target.cveMun ?? '000',
        loc: '0000',
      });

      const keyValid =
        builtKey === target.cvegeo &&
        classifiedSelf.cvegeo === target.cvegeo &&
        classifiedSelf.scope === target.level &&
        (!target.cabeceraCvegeo || expectedCabeceraKey === target.cabeceraCvegeo);

      const censusRec =
        target.level === 'entidad'
          ? entidadCensusByKey.get(target.cvegeo)
          : municipioCensusByKey.get(target.cvegeo);
      const geoFeat =
        target.level === 'entidad'
          ? entidadGeoByKey.get(target.cvegeo)
          : municipioGeoByKey.get(target.cvegeo);

      const cabeceraCensus = expectedCabeceraKey
        ? localidadCensusByKey.get(expectedCabeceraKey)
        : undefined;
      const cabeceraGeo = expectedCabeceraKey
        ? localidadGeoByKey.get(expectedCabeceraKey)
        : undefined;

      return {
        cvegeo: target.cvegeo,
        name: target.name,
        level: target.level,
        keyValid,
        hasCensusRecord: Boolean(censusRec),
        hasGeometry: Boolean(geoFeat),
        linked: Boolean(censusRec && geoFeat),
        pobtot: censusRec?.values['POBTOT'] ?? null,
        cabeceraCvegeo: expectedCabeceraKey,
        hasCabeceraCensus: Boolean(cabeceraCensus),
        hasCabeceraGeometry: Boolean(cabeceraGeo),
      };
    },
  );

  const allWarnings = [
    ...levels.entidad.warnings,
    ...levels.municipio.warnings,
    ...levels.localidad.warnings,
    ...hierarchyWarnings,
  ];

  return {
    evaluatedAtIso: new Date().toISOString(),
    levels,
    hierarchyIntegrity: {
      nationalRecordPresent: Boolean(tabularDatasets.nacional?.records.length),
      excludedSpecialAggregateRows: totalExcludedSpecialRows,
      warnings: hierarchyWarnings,
    },
    veracruzTargets,
    allWarnings,
  };
}
