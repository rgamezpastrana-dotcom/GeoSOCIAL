import type {
  CartographicEditionId,
  CartographicEditionMode,
  CensusTerritorialScope,
  GeometricLayerId,
  LoadedCartographicAsset,
  LoadedTabularDataset,
  PartialCoverageStatus,
  RuntimeTemporalCompatibilityDiagnostics,
  StatisticalSourceReferenceYear,
  TemporalCompatibilityCatalog,
  TemporalCompatibilityIssue,
  TerritorialModificationCategory,
} from '../../types';
import { FEDERAL_ENTITIES } from '../../config';

export const INCOMPATIBLE_TERRITORIAL_LABEL =
  'Sin correspondencia territorial para el año seleccionado';

export const TEMPORAL_CATEGORY_LABELS: Record<TerritorialModificationCategory, string> = {
  nueva_creacion: 'Nueva creación',
  dividido_o_fusionado: 'Dividido / segregado',
  delimitacion_modificada: 'Delimitación modificada',
  geometria_sin_dato: 'Geometría sin dato estadístico',
  dato_sin_geometria: 'Registro estadístico sin geometría',
};

const STATE_NAME_BY_CODE = new Map<string, string>(
  FEDERAL_ENTITIES.map((e) => [e.cveEnt, e.name]),
);

/**
 * Resolves which official INEGI Marco Geoestadístico edition should be active
 * given the user's selected mode and the reference year of the active statistical source.
 *
 * - 'source_matched' (default): MG 2020 for 2020 census data (ITER 2020), MG dic. 2025 for 2025 data.
 * - 'latest': always MG dic. 2025, triggering full temporal-compatibility diagnostics & hatch rendering.
 */
export function resolveActiveCartographicEdition(
  mode: CartographicEditionMode,
  statisticalSourceYear: StatisticalSourceReferenceYear,
): CartographicEditionId {
  if (mode === 'latest') return 'mg_2025';
  return statisticalSourceYear >= 2024 ? 'mg_2025' : 'mg_2020';
}

export function getEditionDisplayMetadata(editionId: CartographicEditionId): {
  year: number;
  label: string;
  shortLabel: string;
} {
  if (editionId === 'mg_2020') {
    return {
      year: 2020,
      label: 'INEGI. Marco Geoestadístico, Censo de Población y Vivienda 2020',
      shortLabel: 'MG 2020 (Censo 2020)',
    };
  }
  return {
    year: 2025,
    label: 'INEGI. Marco Geoestadístico, diciembre de 2025',
    shortLabel: 'MG diciembre 2025',
  };
}

export function getStatisticalSourceDisplayLabel(year: StatisticalSourceReferenceYear): string {
  if (year === 2025) return 'INEGI. Encuesta Intercensal 2025';
  if (year === 2024) return 'INEGI. Censos Económicos 2024';
  return 'INEGI. Censo de Población y Vivienda 2020 (ITER 2020)';
}

function createEmptyCategoryCounts(): Record<TerritorialModificationCategory, number> {
  return {
    nueva_creacion: 0,
    dividido_o_fusionado: 0,
    delimitacion_modificada: 0,
    geometria_sin_dato: 0,
    dato_sin_geometria: 0,
  };
}

export interface EvaluateTemporalCompatibilityInput {
  catalog: TemporalCompatibilityCatalog | null;
  editionMode: CartographicEditionMode;
  activeEditionId: CartographicEditionId;
  statisticalSourceYear: StatisticalSourceReferenceYear;
  statisticalSourceLabel?: string;
  tabularDatasets: Partial<Record<CensusTerritorialScope, LoadedTabularDataset>>;
  mapLayers: Partial<Record<GeometricLayerId, LoadedCartographicAsset>>;
  selectedCveEnt: string;
}

/**
 * Evaluates full temporal compatibility between the active Marco Geoestadístico edition
 * and the active statistical source, automatically detecting all five incompatibility categories:
 *   1. nueva_creacion
 *   2. dividido_o_fusionado
 *   3. delimitacion_modificada (same CVEGEO whose boundary/area shifted)
 *   4. geometria_sin_dato
 *   5. dato_sin_geometria
 *
 * Strictly separates temporal/statistical correspondence issues from real topological geometry errors.
 */
export function evaluateTemporalCompatibility(
  input: EvaluateTemporalCompatibilityInput,
): RuntimeTemporalCompatibilityDiagnostics {
  const {
    catalog,
    editionMode,
    activeEditionId,
    statisticalSourceYear,
    statisticalSourceLabel: sourceLabelOverride,
    tabularDatasets,
    mapLayers,
    selectedCveEnt,
  } = input;

  const editionMeta = getEditionDisplayMetadata(activeEditionId);
  const statisticalSourceLabel =
    sourceLabelOverride || getStatisticalSourceDisplayLabel(statisticalSourceYear);
  const isTemporallyAligned = editionMeta.year === statisticalSourceYear;

  const issuesByCvegeo: Record<string, TemporalCompatibilityIssue> = {};
  const incompatibleMapCvegeos = new Set<string>();
  const boundaryChangedCvegeos = new Set<string>();
  const densityIncompatibleCvegeos = new Set<string>();
  const excludedFromExactCalcCvegeos = new Set<string>();

  const munDataset = tabularDatasets.municipio;
  const munLayer = mapLayers.municipios;
  const censusMunByKey = new Map(
    (munDataset?.records ?? []).filter((r) => r.level === 'municipio').map((r) => [r.cvegeo, r]),
  );
  const geoMunByKey = new Map(
    (munLayer?.indexedFeatures ?? []).filter((f) => Boolean(f.cvegeo)).map((f) => [f.cvegeo, f]),
  );

  const isCustomNonIterSource = Boolean(
    input.statisticalSourceLabel &&
      !/ITER 2020|Censo 2020/i.test(input.statisticalSourceLabel),
  );
  const adaptCatalogReason = (rawReason: string): string => {
    if (!isCustomNonIterSource) return rawReason;
    return rawReason
      .replace(/\bel Censo 2020\b/gi, statisticalSourceLabel)
      .replace(/\bCenso 2020\b/gi, statisticalSourceLabel)
      .replace(/\bITER 2020\b/gi, statisticalSourceLabel);
  };

  // 1. Cross-edition catalog issues (e.g. MG 2025 geometries paired with 2020-aligned datasets)
  if (!isTemporallyAligned && catalog) {
    if (activeEditionId === 'mg_2025' && statisticalSourceYear === 2020) {
      // 1a. Newly created post-2020 municipalities -> diagonal gray hatch, never 0, never duplicated
      for (const entry of catalog.newlyCreatedPost2020) {
        const issue: TemporalCompatibilityIssue = {
          cvegeo: entry.cvegeo,
          cveEnt: entry.cveEnt,
          cveMun: entry.cveMun,
          name: entry.nomgeo,
          stateName: entry.stateName,
          level: 'municipio',
          category: 'nueva_creacion',
          categoryLabel: TEMPORAL_CATEGORY_LABELS.nueva_creacion,
          reason: adaptCatalogReason(entry.reason),
          renderAsIncompatibleHatch: true,
          excludeFromExactCalculations: true,
          excludeFromDensity: true,
          area2020Km2: entry.area2020Km2,
          area2025Km2: entry.area2025Km2,
          areaDeltaKm2: entry.areaDeltaKm2,
          areaDeltaPct: entry.areaDeltaPct,
          originCvegeos: entry.originCvegeos,
          originNames: entry.originNames,
        };
        issuesByCvegeo[entry.cvegeo] = issue;
        incompatibleMapCvegeos.add(entry.cvegeo);
        densityIncompatibleCvegeos.add(entry.cvegeo);
        excludedFromExactCalcCvegeos.add(entry.cvegeo);
      }

      // 1b. Split / origin municipalities whose territory shrank after 2020 -> NEVER divide 2020 pop by 2025 area
      for (const entry of catalog.splitOrOriginModified) {
        const issue: TemporalCompatibilityIssue = {
          cvegeo: entry.cvegeo,
          cveEnt: entry.cveEnt,
          cveMun: entry.cveMun,
          name: entry.nomgeo,
          stateName: entry.stateName,
          level: 'municipio',
          category: 'dividido_o_fusionado',
          categoryLabel: TEMPORAL_CATEGORY_LABELS.dividido_o_fusionado,
          reason: adaptCatalogReason(entry.reason),
          renderAsIncompatibleHatch: false,
          excludeFromExactCalculations: true,
          excludeFromDensity: true,
          area2020Km2: entry.area2020Km2,
          area2025Km2: entry.area2025Km2,
          areaDeltaKm2: entry.areaDeltaKm2,
          areaDeltaPct: entry.areaDeltaPct,
          segregatedMunicipalities: entry.segregatedMunicipalities,
        };
        issuesByCvegeo[entry.cvegeo] = issue;
        boundaryChangedCvegeos.add(entry.cvegeo);
        densityIncompatibleCvegeos.add(entry.cvegeo);
        excludedFromExactCalcCvegeos.add(entry.cvegeo);
      }

      // 1c. Same-CVEGEO municipalities whose boundary/area changed significantly between MG 2020 and MG 2025
      for (const entry of catalog.boundaryModifiedSameKey) {
        if (issuesByCvegeo[entry.cvegeo]) continue;
        const issue: TemporalCompatibilityIssue = {
          cvegeo: entry.cvegeo,
          cveEnt: entry.cveEnt,
          cveMun: entry.cveMun,
          name: entry.nomgeo,
          stateName: entry.stateName,
          level: 'municipio',
          category: 'delimitacion_modificada',
          categoryLabel: TEMPORAL_CATEGORY_LABELS.delimitacion_modificada,
          reason: adaptCatalogReason(entry.reason),
          renderAsIncompatibleHatch: false,
          excludeFromExactCalculations: false,
          excludeFromDensity: true,
          area2020Km2: entry.area2020Km2,
          area2025Km2: entry.area2025Km2,
          areaDeltaKm2: entry.areaDeltaKm2,
          areaDeltaPct: entry.areaDeltaPct,
        };
        issuesByCvegeo[entry.cvegeo] = issue;
        boundaryChangedCvegeos.add(entry.cvegeo);
        densityIncompatibleCvegeos.add(entry.cvegeo);
      }
    } else if (activeEditionId === 'mg_2020' && statisticalSourceYear >= 2025) {
      // Reverse mismatch: 2025 data projected on older 2020 geometry
      for (const entry of catalog.newlyCreatedPost2020) {
        const issue: TemporalCompatibilityIssue = {
          cvegeo: entry.cvegeo,
          cveEnt: entry.cveEnt,
          cveMun: entry.cveMun,
          name: entry.nomgeo,
          stateName: entry.stateName,
          level: 'municipio',
          category: 'dato_sin_geometria',
          categoryLabel: TEMPORAL_CATEGORY_LABELS.dato_sin_geometria,
          reason: `Registro estadístico ${statisticalSourceYear} sin polígono municipal en el Marco Geoestadístico 2020 (creado en ${entry.creationYear ?? 'post-2020'}).`,
          renderAsIncompatibleHatch: false,
          excludeFromExactCalculations: true,
          excludeFromDensity: true,
          area2020Km2: null,
          area2025Km2: entry.area2025Km2,
          areaDeltaKm2: null,
          areaDeltaPct: null,
        };
        issuesByCvegeo[entry.cvegeo] = issue;
        densityIncompatibleCvegeos.add(entry.cvegeo);
        excludedFromExactCalcCvegeos.add(entry.cvegeo);
      }
      for (const entry of [...catalog.splitOrOriginModified, ...catalog.boundaryModifiedSameKey]) {
        if (issuesByCvegeo[entry.cvegeo]) continue;
        const issue: TemporalCompatibilityIssue = {
          cvegeo: entry.cvegeo,
          cveEnt: entry.cveEnt,
          cveMun: entry.cveMun,
          name: entry.nomgeo,
          stateName: entry.stateName,
          level: 'municipio',
          category: entry.category,
          categoryLabel: TEMPORAL_CATEGORY_LABELS[entry.category],
          reason: adaptCatalogReason(entry.reason),
          renderAsIncompatibleHatch: false,
          excludeFromExactCalculations: entry.category === 'dividido_o_fusionado',
          excludeFromDensity: true,
          area2020Km2: entry.area2020Km2,
          area2025Km2: entry.area2025Km2,
          areaDeltaKm2: entry.areaDeltaKm2,
          areaDeltaPct: entry.areaDeltaPct,
        };
        issuesByCvegeo[entry.cvegeo] = issue;
        boundaryChangedCvegeos.add(entry.cvegeo);
        densityIncompatibleCvegeos.add(entry.cvegeo);
      }
    }
  }

  // 2. Runtime live cross-check on loaded municipal geometries vs loaded municipal statistical records
  //    Catches any custom/uploaded geometry_sin_dato or dato_sin_geometria beyond the catalog.
  if (censusMunByKey.size > 0 && geoMunByKey.size > 0) {
    const loadedEntities = new Set<string>();
    for (const feat of geoMunByKey.values()) {
      if (feat.cveEnt) loadedEntities.add(feat.cveEnt);
      if (!censusMunByKey.has(feat.cvegeo) && !issuesByCvegeo[feat.cvegeo]) {
        const issue: TemporalCompatibilityIssue = {
          cvegeo: feat.cvegeo,
          cveEnt: feat.cveEnt,
          cveMun: feat.cveMun,
          name: feat.name || feat.cvegeo,
          stateName: STATE_NAME_BY_CODE.get(feat.cveEnt) ?? `Entidad ${feat.cveEnt}`,
          level: 'municipio',
          category: 'geometria_sin_dato',
          categoryLabel: TEMPORAL_CATEGORY_LABELS.geometria_sin_dato,
          reason: `La geometría ${feat.cvegeo} (${feat.name}) no dispone de registro estadístico coincidente en ${statisticalSourceLabel}.`,
          renderAsIncompatibleHatch: true,
          excludeFromExactCalculations: true,
          excludeFromDensity: true,
          area2020Km2: null,
          area2025Km2: null,
          areaDeltaKm2: null,
          areaDeltaPct: null,
        };
        issuesByCvegeo[feat.cvegeo] = issue;
        incompatibleMapCvegeos.add(feat.cvegeo);
        densityIncompatibleCvegeos.add(feat.cvegeo);
        excludedFromExactCalcCvegeos.add(feat.cvegeo);
      }
    }

    // Check records belonging to loaded entities that lack a geometry in the active layer
    for (const rec of censusMunByKey.values()) {
      if (!loadedEntities.has(rec.cveEnt)) continue;
      if (!geoMunByKey.has(rec.cvegeo) && !issuesByCvegeo[rec.cvegeo]) {
        const issue: TemporalCompatibilityIssue = {
          cvegeo: rec.cvegeo,
          cveEnt: rec.cveEnt,
          cveMun: rec.cveMun,
          name: rec.name || rec.cvegeo,
          stateName: STATE_NAME_BY_CODE.get(rec.cveEnt) ?? `Entidad ${rec.cveEnt}`,
          level: 'municipio',
          category: 'dato_sin_geometria',
          categoryLabel: TEMPORAL_CATEGORY_LABELS.dato_sin_geometria,
          reason: `El registro estadístico ${rec.cvegeo} (${rec.name}) no tiene polígono correspondiente en la capa cartográfica activa (${editionMeta.shortLabel}).`,
          renderAsIncompatibleHatch: false,
          excludeFromExactCalculations: true,
          excludeFromDensity: true,
          area2020Km2: null,
          area2025Km2: null,
          areaDeltaKm2: null,
          areaDeltaPct: null,
        };
        issuesByCvegeo[rec.cvegeo] = issue;
        densityIncompatibleCvegeos.add(rec.cvegeo);
        excludedFromExactCalcCvegeos.add(rec.cvegeo);
      }
    }
  }

  const categoryPriority: Record<TerritorialModificationCategory, number> = {
    nueva_creacion: 1,
    dividido_o_fusionado: 2,
    delimitacion_modificada: 3,
    geometria_sin_dato: 4,
    dato_sin_geometria: 5,
  };

  const nationalIssues = Object.values(issuesByCvegeo).sort((a, b) => {
    const pDiff = categoryPriority[a.category] - categoryPriority[b.category];
    if (pDiff !== 0) return pDiff;
    return a.cvegeo.localeCompare(b.cvegeo);
  });

  const scopedIssues = selectedCveEnt
    ? nationalIssues.filter((item) => item.cveEnt === selectedCveEnt)
    : nationalIssues;

  const nationalCountsByCategory = createEmptyCategoryCounts();
  for (const item of nationalIssues) {
    nationalCountsByCategory[item.category] += 1;
  }

  const scopedCountsByCategory = createEmptyCategoryCounts();
  for (const item of scopedIssues) {
    scopedCountsByCategory[item.category] += 1;
  }

  // Evaluate partial territorial coverage for municipal/regional density and exact calculations
  const totalGeoMunicipalitiesInScope = selectedCveEnt
    ? Array.from(geoMunByKey.values()).filter((f) => f.cveEnt === selectedCveEnt).length ||
      Array.from(censusMunByKey.values()).filter((r) => r.cveEnt === selectedCveEnt).length +
        scopedCountsByCategory.nueva_creacion
    : catalog?.editions[activeEditionId]?.municipalitiesCount ??
      (activeEditionId === 'mg_2025' ? 2478 : 2469);

  const excludedInScopeCount = scopedIssues.filter((i) => i.excludeFromDensity).length;
  const validInScopeCount = Math.max(0, totalGeoMunicipalitiesInScope - excludedInScopeCount);
  const scopeLabel = selectedCveEnt
    ? STATE_NAME_BY_CODE.get(selectedCveEnt) ?? `Entidad ${selectedCveEnt}`
    : 'Estados Unidos Mexicanos';

  const partialCoverage: PartialCoverageStatus =
    excludedInScopeCount > 0
      ? {
          isPartial: true,
          scopeLabel,
          validMunicipalitiesCount: validInScopeCount,
          totalMunicipalitiesInGeometryCount: totalGeoMunicipalitiesInScope,
          excludedCount: excludedInScopeCount,
          reason: `Cobertura territorial parcial en ${scopeLabel}: ${validInScopeCount.toLocaleString('es-MX')} de ${totalGeoMunicipalitiesInScope.toLocaleString('es-MX')} municipios conservan correspondencia territorial exacta entre ${statisticalSourceLabel} y ${editionMeta.shortLabel}; ${excludedInScopeCount.toLocaleString('es-MX')} municipio(s) excluido(s) por creación posterior o modificación de límites.`,
        }
      : {
          isPartial: false,
          scopeLabel,
          validMunicipalitiesCount: totalGeoMunicipalitiesInScope,
          totalMunicipalitiesInGeometryCount: totalGeoMunicipalitiesInScope,
          excludedCount: 0,
          reason: null,
        };

  let summaryNotice: string;
  if (isTemporallyAligned && nationalIssues.length === 0) {
    summaryNotice = `Correspondencia temporal exacta (1:1): ${editionMeta.shortLabel} coincide íntegra y geométricamente con ${statisticalSourceLabel} (${(catalog?.exactMatch2020Summary.mg2020Municipalities ?? 2469).toLocaleString('es-MX')} municipios sin inconsistencias de clave ni de delimitación).`;
  } else if (!isTemporallyAligned) {
    summaryNotice = `Modo cartografía reciente (${editionMeta.shortLabel}) frente a ${statisticalSourceLabel}: se identificaron ${nationalIssues.length.toLocaleString('es-MX')} diferencias de correspondencia temporal (${nationalCountsByCategory.nueva_creacion} nueva creación, ${nationalCountsByCategory.dividido_o_fusionado} divididos/segregados, ${nationalCountsByCategory.delimitacion_modificada} con delimitación modificada). Estas alertas son administrativas/temporales y no constituyen errores topológicos de las geometrías.`;
  } else {
    summaryNotice = `Se detectaron ${nationalIssues.length.toLocaleString('es-MX')} diferencias de correspondencia estadística entre las capas cargadas y ${statisticalSourceLabel}.`;
  }

  return {
    evaluatedAtIso: new Date().toISOString(),
    editionMode,
    activeEditionId,
    activeEditionYear: editionMeta.year,
    activeEditionLabel: editionMeta.label,
    activeEditionShortLabel: editionMeta.shortLabel,
    statisticalSourceYear,
    statisticalSourceLabel,
    isTemporallyAligned,
    exactMatch2020Summary: catalog?.exactMatch2020Summary ?? null,
    nationalIssues,
    scopedIssues,
    issuesByCvegeo,
    incompatibleMapCvegeos,
    boundaryChangedCvegeos,
    densityIncompatibleCvegeos,
    excludedFromExactCalcCvegeos,
    scopedCountsByCategory,
    nationalCountsByCategory,
    partialCoverage,
    summaryNotice,
  };
}
