import * as topojsonClient from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import { parseCsvMatrix } from '../data/csvParser';
import type {
  CartographicDetailScale,
  ClassBreak,
  DataImportValidation,
  GeoJsonGeometry,
  GeometricLayerId,
  IndexedGeoFeature,
  LoadedCartographicAsset,
  LoadedCartographyLayer,
  TerritorialFeatureCollection,
  TerritorialGeoFeature,
  TerritorialLevel,
} from '../../types';
import { NO_DATA_FILL_COLOR } from './colorRamps';
import {
  buildEntidadKey,
  buildLocalidadKey,
  buildMunicipioKey,
  isSpecialAggregateLocalityCode,
  padGeostatisticalCode,
} from './geostatisticalKeys';
import { computeGeometryMetrics, ensurePointFeature } from './progressiveLoader';

function mapLayerIdToLevel(layerId: GeometricLayerId): TerritorialLevel {
  if (layerId === 'entidades') return 'entidad';
  if (layerId === 'municipios') return 'municipio';
  return 'localidad';
}

function detectAmbito(
  properties: Record<string, unknown> | null | undefined,
): 'Urbana' | 'Rural' | 'Desconocido' {
  if (!properties) return 'Desconocido';
  const raw =
    properties['AMBITO'] ??
    properties['ambito'] ??
    properties['TIPO'] ??
    properties['tipo'];
  if (typeof raw !== 'string') return 'Desconocido';
  const normalized = raw.trim().toLowerCase();
  if (normalized.startsWith('u')) return 'Urbana';
  if (normalized.startsWith('r')) return 'Rural';
  return 'Desconocido';
}

/**
 * Extracts a normalized INEGI territorial key (CVEGEO) from GeoJSON feature properties,
 * strictly preserving leading zeros (Entidad=2, Municipio=5, Localidad=9) and flagging
 * special aggregate codes (00, 000, 0000, 9998, 9999).
 */
export function extractFeatureKey(
  properties: Record<string, unknown> | null | undefined,
  level: TerritorialLevel,
): { cvegeo: string; matchedField: string; isExcludedSpecial?: boolean } {
  if (!properties) return { cvegeo: '', matchedField: '' };

  const normalizedEntries = Object.entries(properties).reduce<Record<string, unknown>>(
    (acc, [key, val]) => {
      acc[key.toUpperCase()] = val;
      return acc;
    },
    {},
  );

  const rawCvegeo = normalizedEntries['CVEGEO'] ?? normalizedEntries['CVE_GEO'];
  const rawEnt = normalizedEntries['CVE_ENT'] ?? normalizedEntries['ENTIDAD'];
  const rawMun = normalizedEntries['CVE_MUN'] ?? normalizedEntries['MUN'];
  const rawLoc = normalizedEntries['CVE_LOC'] ?? normalizedEntries['LOC'];

  if (level === 'entidad') {
    if (rawEnt !== undefined && rawEnt !== '') {
      const ent = buildEntidadKey(rawEnt);
      if (ent === '00') return { cvegeo: '', matchedField: 'CVE_ENT', isExcludedSpecial: true };
      return { cvegeo: ent, matchedField: 'CVE_ENT' };
    }
    if (rawCvegeo !== undefined && rawCvegeo !== '') {
      const ent = buildEntidadKey(rawCvegeo);
      if (ent === '00') return { cvegeo: '', matchedField: 'CVEGEO', isExcludedSpecial: true };
      return { cvegeo: ent, matchedField: 'CVEGEO' };
    }
    return { cvegeo: '', matchedField: '' };
  }

  if (level === 'municipio') {
    if (rawEnt !== undefined && rawMun !== undefined && rawEnt !== '' && rawMun !== '') {
      const munKey = buildMunicipioKey(rawEnt, rawMun);
      if (munKey.startsWith('00') || munKey.endsWith('000')) {
        return { cvegeo: '', matchedField: 'CVE_ENT+CVE_MUN', isExcludedSpecial: true };
      }
      return { cvegeo: munKey, matchedField: 'CVE_ENT+CVE_MUN' };
    }
    if (rawCvegeo !== undefined && String(rawCvegeo).replace(/\D/g, '').length >= 4) {
      const munKey = padGeostatisticalCode(rawCvegeo, 5);
      if (munKey.startsWith('00') || munKey.endsWith('000')) {
        return { cvegeo: '', matchedField: 'CVEGEO', isExcludedSpecial: true };
      }
      return { cvegeo: munKey, matchedField: 'CVEGEO' };
    }
    return { cvegeo: '', matchedField: '' };
  }

  // Localidad (9 digits: ENTIDAD(2) + MUN(3) + LOC(4))
  if (
    rawEnt !== undefined &&
    rawMun !== undefined &&
    rawLoc !== undefined &&
    rawEnt !== '' &&
    rawMun !== '' &&
    rawLoc !== ''
  ) {
    if (isSpecialAggregateLocalityCode(rawLoc)) {
      return { cvegeo: '', matchedField: 'CVE_ENT+CVE_MUN+CVE_LOC', isExcludedSpecial: true };
    }
    const locKey = buildLocalidadKey(rawEnt, rawMun, rawLoc);
    if (locKey.startsWith('00') || locKey.slice(2, 5) === '000' || locKey.endsWith('0000')) {
      return { cvegeo: '', matchedField: 'CVE_ENT+CVE_MUN+CVE_LOC', isExcludedSpecial: true };
    }
    return { cvegeo: locKey, matchedField: 'CVE_ENT+CVE_MUN+CVE_LOC' };
  }
  if (rawCvegeo !== undefined && String(rawCvegeo).replace(/\D/g, '').length >= 8) {
    const locKey = padGeostatisticalCode(rawCvegeo, 9);
    const locPart = locKey.slice(5, 9);
    if (
      locKey.startsWith('00') ||
      locKey.slice(2, 5) === '000' ||
      locPart === '0000' ||
      locPart === '9998' ||
      locPart === '9999'
    ) {
      return { cvegeo: '', matchedField: 'CVEGEO', isExcludedSpecial: true };
    }
    return { cvegeo: locKey, matchedField: 'CVEGEO' };
  }
  return { cvegeo: '', matchedField: '' };
}

export function extractFeatureName(
  properties: Record<string, unknown> | null | undefined,
  fallbackKey: string,
): string {
  if (!properties) return fallbackKey || 'Sin nombre';
  const candidates = [
    'NOMGEO',
    'NOM_LOC',
    'NOM_MUN',
    'NOM_ENT',
    'NOMBRE',
    'NAME',
    'nomgeo',
    'nom_loc',
    'nom_mun',
    'nom_ent',
  ];
  for (const field of candidates) {
    const val = properties[field];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return fallbackKey || 'Unidad territorial';
}

/**
 * Parses AGEEML / ITER official CSV files with decimal coordinates (LAT_DEC/LON_DEC)
 * into official geographic Point features for localities without polygon delimitation.
 */
function parseAgeemlPointsCsv(rawText: string): TerritorialFeatureCollection | null {
  const matrix = parseCsvMatrix(rawText);
  if (matrix.length < 2) return null;

  const headers = matrix[0].map((h) => h.trim().toUpperCase());
  const latIdx = headers.findIndex((h) =>
    ['LAT_DEC', 'LATITUD_DEC', 'LAT', 'Y'].includes(h),
  );
  const lonIdx = headers.findIndex((h) =>
    ['LON_DEC', 'LONGITUD_DEC', 'LONG_DEC', 'LON', 'LNG', 'X'].includes(h),
  );

  if (latIdx === -1 || lonIdx === -1) return null;

  const features: TerritorialGeoFeature[] = [];
  for (let rowIdx = 1; rowIdx < matrix.length; rowIdx += 1) {
    const row = matrix[rowIdx];
    const lat = Number(row[latIdx]);
    let lon = Number(row[lonIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    // Mexico lies in Western Hemisphere; handle positive western longitudes if present in raw AGEEML exports
    if (lon > 0 && lon > 80 && lon < 125) {
      lon = -lon;
    }
    if (lat < 12 || lat > 34 || lon < -120 || lon > -84) continue;

    const props: Record<string, unknown> = {};
    for (let i = 0; i < headers.length; i += 1) {
      props[headers[i]] = row[i] ?? '';
    }

    features.push({
      type: 'Feature',
      properties: props,
      geometry: {
        type: 'Point',
        coordinates: [lon, lat],
      },
    });
  }

  return features.length > 0 ? { type: 'FeatureCollection', features } : null;
}

/**
 * Ingests and indexes an official INEGI Marco Geoestadístico 2020 GeoJSON
 * (or AGEEML coordinate CSV for point localities) into a spatial-indexed cartographic layer.
 */
export function ingestOfficialCartographicAsset(
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  layerId: GeometricLayerId,
): { asset: LoadedCartographicAsset | null; validation: DataImportValidation } {
  const warnings: string[] = [];
  const errors: string[] = [];
  const level = mapLayerIdToLevel(layerId);

  let rawCollection: TerritorialFeatureCollection | null = null;
  let sourceFormat: 'topojson' | 'geojson' = 'geojson';
  let borderMesh: GeoJsonGeometry | null = null;
  let dissolvedStateBorderMesh: GeoJsonGeometry | null = null;

  if (fileName.toLowerCase().endsWith('.csv') && layerId === 'localidades_rurales') {
    rawCollection = parseAgeemlPointsCsv(rawText);
    if (!rawCollection) {
      return {
        asset: null,
        validation: {
          ok: false,
          warnings,
          errors: [
            'El archivo CSV no contiene columnas de coordenadas decimales válidas (LAT_DEC / LON_DEC) dentro del territorio de México.',
          ],
        },
      };
    }
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        asset: null,
        validation: {
          ok: false,
          warnings,
          errors: ['El archivo no contiene JSON válido conforme al estándar GeoJSON o TopoJSON.'],
        },
      };
    }

    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as { type?: string }).type === 'Topology' &&
      (parsed as { objects?: Record<string, unknown> }).objects
    ) {
      const topology = parsed as Topology;
      const objectNames = Object.keys(topology.objects);
      const preferredName =
        layerId === 'entidades'
          ? (objectNames.find((k) => k === 'entidades' || k === 'entidad') ?? objectNames[0])
          : layerId === 'municipios'
            ? (objectNames.find((k) => k === 'municipios') ?? objectNames[0])
            : objectNames[0];

      const targetObj = preferredName ? topology.objects[preferredName] : undefined;
      if (!targetObj || targetObj.type !== 'GeometryCollection') {
        return {
          asset: null,
          validation: {
            ok: false,
            warnings,
            errors: ['El archivo TopoJSON no contiene una colección de geometrías válida.'],
          },
        };
      }

      const decoded = topojsonClient.feature(
        topology,
        targetObj as GeometryCollection,
      ) as unknown as TerritorialFeatureCollection;
      rawCollection = decoded;
      sourceFormat = 'topojson';

      // Extract EVERY shared & exterior border strictly ONCE (single-pass TopoJSON mesh)
      const meshLines = topojsonClient.mesh(topology, targetObj as GeometryCollection);
      if (meshLines && meshLines.coordinates.length > 0) {
        borderMesh = meshLines as unknown as GeoJsonGeometry;
      }

      // If the municipal TopoJSON also bundles its exact dissolved state outline, extract it once too
      if (layerId === 'municipios' && topology.objects['entidad']) {
        const entObj = topology.objects['entidad'];
        if (entObj.type === 'GeometryCollection') {
          const entMesh = topojsonClient.mesh(topology, entObj as GeometryCollection);
          if (entMesh && entMesh.coordinates.length > 0) {
            dissolvedStateBorderMesh = entMesh as unknown as GeoJsonGeometry;
          }
        }
      }
    } else if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as { type?: string }).type !== 'FeatureCollection' ||
      !Array.isArray((parsed as { features?: unknown }).features)
    ) {
      return {
        asset: null,
        validation: {
          ok: false,
          warnings,
          errors: [
            'El archivo debe ser un GeoJSON ("FeatureCollection") o TopoJSON ("Topology") oficial.',
          ],
        },
      };
    } else {
      rawCollection = parsed as TerritorialFeatureCollection;
    }
  }

  if (rawCollection.features.length === 0) {
    return {
      asset: null,
      validation: {
        ok: false,
        warnings,
        errors: ['El archivo cartográfico no contiene geometrías (0 features).'],
      },
    };
  }

  let matchedCount = 0;
  let detectedField = 'CVEGEO';
  let polygonCount = 0;
  let pointCount = 0;
  let convertedNonPolygonCount = 0;
  let excludedSpecialCount = 0;

  const indexedFeatures: IndexedGeoFeature[] = [];
  const normalizedFeatures: TerritorialGeoFeature[] = [];

  for (let i = 0; i < rawCollection.features.length; i += 1) {
    const rawFeature = rawCollection.features[i];
    const props = rawFeature.properties ?? {};
    const { cvegeo, matchedField, isExcludedSpecial } = extractFeatureKey(props, level);

    if (isExcludedSpecial) {
      excludedSpecialCount += 1;
      continue;
    }

    const ambito = detectAmbito(props);

    if (cvegeo) {
      matchedCount += 1;
      if (matchedField) detectedField = matchedField;
    }

    const name = extractFeatureName(props, cvegeo);
    const metrics = computeGeometryMetrics(rawFeature.geometry);

    // Localidades rurales are strictly represented as geographic points.
    // Localidades urbanas preserve official polygons, or represent as point if no polygon exists.
    let finalFeature: TerritorialGeoFeature = {
      type: 'Feature',
      geometry: rawFeature.geometry ?? null,
      properties: {
        ...props,
        CVEGEO: cvegeo || (typeof props.CVEGEO === 'string' ? props.CVEGEO : ''),
        CVE_ENT: cvegeo
          ? cvegeo.slice(0, 2)
          : typeof props.CVE_ENT === 'string'
            ? props.CVE_ENT
            : '',
        ...(cvegeo.length >= 5 ? { CVE_MUN: cvegeo.slice(2, 5) } : {}),
        ...(cvegeo.length >= 9 ? { CVE_LOC: cvegeo.slice(5, 9) } : {}),
      },
    };

    let hasPolygonGeometry = metrics.hasPolygonGeometry;
    if (layerId === 'localidades_rurales') {
      if (hasPolygonGeometry) {
        convertedNonPolygonCount += 1;
      }
      finalFeature = ensurePointFeature(finalFeature, metrics.centroid);
      hasPolygonGeometry = false;
    }

    if (hasPolygonGeometry) polygonCount += 1;
    else pointCount += 1;

    normalizedFeatures.push(finalFeature);
    indexedFeatures.push({
      id: `${layerId}-${cvegeo || i}-${i}`,
      cvegeo,
      cveEnt: cvegeo ? cvegeo.slice(0, 2) : '',
      cveMun: cvegeo.length >= 5 ? cvegeo.slice(2, 5) : '',
      cveLoc: cvegeo.length >= 9 ? cvegeo.slice(5, 9) : '',
      name,
      ambito,
      hasPolygonGeometry,
      bbox: metrics.bbox,
      centroid: metrics.centroid,
      feature: finalFeature,
    });
  }

  if (matchedCount === 0) {
    errors.push(
      `No se encontraron claves geoestadísticas compatibles para "${layerId}" (se esperan CVEGEO o CVE_ENT / CVE_MUN / CVE_LOC).`,
    );
    return { asset: null, validation: { ok: false, warnings, errors } };
  }

  if ((layerId === 'entidades' || layerId === 'municipios') && polygonCount === 0) {
    errors.push(
      'Esta capa requiere geometrías poligonales oficiales (Polygon o MultiPolygon) del Marco Geoestadístico.',
    );
    return { asset: null, validation: { ok: false, warnings, errors } };
  }

  const processedFeatures = rawCollection.features.length - excludedSpecialCount;
  if (matchedCount < processedFeatures) {
    warnings.push(
      `${processedFeatures - matchedCount} geometrías carecen de clave geoestadística completa.`,
    );
  }

  if (excludedSpecialCount > 0) {
    warnings.push(
      `Se excluyeron ${excludedSpecialCount} registros agregados especiales (claves 00/000/0000 o LOC 9998/9999) que no corresponden a geometrías individuales.`,
    );
  }

  if (convertedNonPolygonCount > 0) {
    warnings.push(
      `${convertedNonPolygonCount} localidades rurales se convirtieron a representación puntual conforme a su punto geográfico representativo.`,
    );
  }

  if (layerId === 'localidades_urbanas' && pointCount > 0) {
    warnings.push(
      `${pointCount} localidades sin delimitación poligonal oficial se representarán mediante puntos geográficos.`,
    );
  }

  const entityKey =
    layerId === 'municipios' && indexedFeatures.length > 0 ? indexedFeatures[0].cveEnt : '';

  const asset: LoadedCartographicAsset = {
    id: `asset-${layerId}-${Date.now()}`,
    layerId,
    fileName,
    fileSizeBytes,
    loadedAtIso: new Date().toISOString(),
    featureCount: indexedFeatures.length,
    polygonCount,
    pointCount,
    matchedKeyField: detectedField,
    indexedFeatures,
    geojson: {
      type: 'FeatureCollection',
      features: normalizedFeatures,
    },
    sourceFormat,
    borderMesh,
    dissolvedStateBorderMesh,
    ...(entityKey && borderMesh ? { borderMeshByEntity: { [entityKey]: borderMesh } } : {}),
    ...(entityKey && dissolvedStateBorderMesh
      ? { dissolvedStateBorderMeshByEntity: { [entityKey]: dissolvedStateBorderMesh } }
      : {}),
  };

  return { asset, validation: { ok: true, warnings, errors } };
}

/**
 * Convenience wrapper for multi-scale official TopoJSON ingestion with explicit LOD tag.
 */
export function ingestOfficialTopoJsonAsset(
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  layerId: GeometricLayerId,
  detailScale: CartographicDetailScale,
): { asset: LoadedCartographicAsset | null; validation: DataImportValidation } {
  const result = ingestOfficialCartographicAsset(rawText, fileName, fileSizeBytes, layerId);
  if (result.asset) {
    result.asset.detailScale = detailScale;
  }
  return result;
}

/**
 * Legacy helper retained for backward compatibility with existing consumers.
 */
export function parseAndValidateGeoJson(
  rawText: string,
  fileName: string,
  fileSizeBytes: number,
  level: TerritorialLevel,
): { layer: LoadedCartographyLayer | null; validation: DataImportValidation } {
  const mappedLayerId: GeometricLayerId =
    level === 'entidad'
      ? 'entidades'
      : level === 'municipio'
        ? 'municipios'
        : 'localidades_urbanas';

  const { asset, validation } = ingestOfficialCartographicAsset(
    rawText,
    fileName,
    fileSizeBytes,
    mappedLayerId,
  );

  if (!asset || !validation.ok) {
    return { layer: null, validation };
  }

  return {
    layer: {
      id: asset.id,
      level,
      fileName: asset.fileName,
      fileSizeBytes: asset.fileSizeBytes,
      loadedAtIso: asset.loadedAtIso,
      featureCount: asset.featureCount,
      matchedKeyField: asset.matchedKeyField,
      geojson: asset.geojson,
    },
    validation,
  };
}

/**
 * Resolves the choropleth fill color for a numeric indicator value given computed class breaks.
 */
export function resolveChoroplethColor(
  value: number | null | undefined,
  breaks: ClassBreak[],
): string {
  if (value === null || value === undefined || Number.isNaN(value) || breaks.length === 0) {
    return NO_DATA_FILL_COLOR;
  }

  if (breaks[0]?.isOfficialGrade) {
    const code = Math.round(value);
    const exact = breaks.find((b) => b.min === code);
    return exact ? exact.color : NO_DATA_FILL_COLOR;
  }

  for (let i = 0; i < breaks.length; i += 1) {
    const current = breaks[i];
    const isLast = i === breaks.length - 1;
    if (
      current.min === current.max
        ? value === current.min
        : isLast
          ? value >= current.min && value <= current.max
          : value >= current.min && value < current.max
    ) {
      return current.color;
    }
  }

  return value < breaks[0].min ? breaks[0].color : breaks[breaks.length - 1].color;
}
