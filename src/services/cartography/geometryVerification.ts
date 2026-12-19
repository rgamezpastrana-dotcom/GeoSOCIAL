import type {
  GeoJsonGeometry,
  GeometricCoincidenceReport,
  IndexedGeoFeature,
  LoadedCartographicAsset,
  StateGeometryCheckResult,
} from '../../types';
import { computeRingAreaAndCentroid } from './progressiveLoader';

/**
 * Ray-casting point-in-ring test for a GeoJSON ring [[lng, lat], ...].
 */
function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-15) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(lng: number, lat: number, rings: number[][][]): boolean {
  if (!rings || rings.length === 0) return false;
  if (!pointInRing(lng, lat, rings[0])) return false;
  // Exclude interior holes
  for (let i = 1; i < rings.length; i += 1) {
    if (pointInRing(lng, lat, rings[i])) return false;
  }
  return true;
}

function pointInGeometry(lat: number, lng: number, geometry: GeoJsonGeometry | null): boolean {
  if (!geometry) return false;
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(lng, lat, geometry.coordinates as number[][][]);
  }
  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    return polys.some((rings) => pointInPolygonRings(lng, lat, rings));
  }
  return false;
}

function computeGeometryAreaDeg2(geometry: GeoJsonGeometry | null): number {
  if (!geometry) return 0;

  const polygonArea = (rings: number[][][]): number => {
    if (!rings || rings.length === 0) return 0;
    let total = computeRingAreaAndCentroid(rings[0]).area;
    for (let i = 1; i < rings.length; i += 1) {
      total -= computeRingAreaAndCentroid(rings[i]).area;
    }
    return Math.max(0, total);
  };

  if (geometry.type === 'Polygon') {
    return polygonArea(geometry.coordinates as number[][][]);
  }
  if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][];
    return polys.reduce((acc, rings) => acc + polygonArea(rings), 0);
  }
  return 0;
}

/**
 * Verifies geometric coincidence between loaded official Federal Entity (state)
 * and Municipal boundary layers from INEGI's Marco Geoestadístico 2020.
 */
export function verifyStateMunicipalCoincidence(
  statesAsset: LoadedCartographicAsset | undefined,
  municipalitiesAsset: LoadedCartographicAsset | undefined,
): GeometricCoincidenceReport | null {
  if (!statesAsset || !municipalitiesAsset) {
    return null;
  }

  const BBOX_TOLERANCE_DEG = 0.008; // ~850 m WGS84 boundary generalization tolerance

  const stateMap = new Map<string, IndexedGeoFeature>();
  for (const state of statesAsset.indexedFeatures) {
    if (state.cveEnt) {
      stateMap.set(state.cveEnt, state);
    }
  }

  const municipalitiesByState = new Map<string, IndexedGeoFeature[]>();
  const orphanMunicipalities: string[] = [];

  for (const mun of municipalitiesAsset.indexedFeatures) {
    if (!mun.cveEnt || !stateMap.has(mun.cveEnt)) {
      orphanMunicipalities.push(mun.cvegeo || mun.name);
      continue;
    }
    const list = municipalitiesByState.get(mun.cveEnt) ?? [];
    list.push(mun);
    municipalitiesByState.set(mun.cveEnt, list);
  }

  const stateResults: StateGeometryCheckResult[] = [];
  let statesWithFullCoincidence = 0;

  for (const [cveEnt, stateFeat] of Array.from(stateMap.entries()).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const muns = municipalitiesByState.get(cveEnt) ?? [];
    const stateAreaDeg2 = computeGeometryAreaDeg2(stateFeat.feature.geometry);
    let municipalitiesAreaDeg2 = 0;
    let containedCentroids = 0;
    let bboxWithinTolerance = 0;
    const issues: string[] = [];

    for (const mun of muns) {
      municipalitiesAreaDeg2 += computeGeometryAreaDeg2(mun.feature.geometry);

      const withinBBox =
        mun.bbox[0] >= stateFeat.bbox[0] - BBOX_TOLERANCE_DEG &&
        mun.bbox[1] >= stateFeat.bbox[1] - BBOX_TOLERANCE_DEG &&
        mun.bbox[2] <= stateFeat.bbox[2] + BBOX_TOLERANCE_DEG &&
        mun.bbox[3] <= stateFeat.bbox[3] + BBOX_TOLERANCE_DEG;

      if (withinBBox) {
        bboxWithinTolerance += 1;
      }

      const centroidInside = pointInGeometry(
        mun.centroid[0],
        mun.centroid[1],
        stateFeat.feature.geometry,
      );
      if (centroidInside) {
        containedCentroids += 1;
      }
    }

    const areaDeltaPercent =
      stateAreaDeg2 > 0
        ? (Math.abs(municipalitiesAreaDeg2 - stateAreaDeg2) / stateAreaDeg2) * 100
        : 0;

    if (muns.length === 0) {
      issues.push('Sin municipios asociados en la capa municipal cargada.');
    }
    if (containedCentroids < muns.length) {
      issues.push(
        `${muns.length - containedCentroids} municipio(s) con centroide fuera del polígono estatal.`,
      );
    }
    if (bboxWithinTolerance < muns.length) {
      issues.push(
        `${muns.length - bboxWithinTolerance} municipio(s) exceden la envolvente estatal (>0.008°).`,
      );
    }
    if (muns.length > 0 && areaDeltaPercent > 2.0) {
      issues.push(
        `Diferencia de área agregada de ${areaDeltaPercent.toFixed(2)}% respecto al polígono estatal.`,
      );
    }

    let status: StateGeometryCheckResult['status'] = 'coincidente';
    if (
      muns.length === 0 ||
      containedCentroids < muns.length ||
      areaDeltaPercent > 5.0
    ) {
      status = 'discrepancia';
    } else if (bboxWithinTolerance < muns.length || areaDeltaPercent > 2.0) {
      status = 'advertencia';
    } else {
      statesWithFullCoincidence += 1;
    }

    stateResults.push({
      cveEnt,
      stateName: stateFeat.name,
      municipalityCount: muns.length,
      containedCentroids,
      bboxWithinTolerance,
      stateAreaDeg2,
      municipalitiesAreaDeg2,
      areaDeltaPercent,
      status,
      issues,
    });
  }

  const totalVerifiedStates = stateResults.filter((r) => r.municipalityCount > 0).length;
  const overallCoincidenceRate =
    totalVerifiedStates > 0 ? (statesWithFullCoincidence / totalVerifiedStates) * 100 : 0;

  return {
    verifiedAtIso: new Date().toISOString(),
    statesFileName: statesAsset.fileName,
    municipalitiesFileName: municipalitiesAsset.fileName,
    totalStates: stateResults.length,
    totalMunicipalities: municipalitiesAsset.featureCount,
    orphanMunicipalities,
    statesWithFullCoincidence,
    overallCoincidenceRate,
    stateResults,
  };
}
