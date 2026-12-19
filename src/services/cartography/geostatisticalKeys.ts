import type { CensusTerritorialScope, TerritorialLevel } from '../../types';

export type SpecialRecordKind =
  | 'nacional_total'
  | 'entidad_total'
  | 'municipio_total'
  | 'localidad_individual'
  | 'especial_agregado_9998_9999'
  | 'invalido';

export interface GeostatisticalKeyParts {
  scope: CensusTerritorialScope | 'excluded_aggregate' | null;
  specialKind: SpecialRecordKind;
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cveLoc?: string;
}

export interface ValidationTerritoryTarget {
  cvegeo: string;
  cveEnt: string;
  cveMun?: string;
  cabeceraCvegeo?: string;
  name: string;
  level: TerritorialLevel;
  /** Approximate reference center [lat, lng] used only to pan viewport when no GeoJSON is loaded */
  fallbackCenter: [number, number];
  fallbackZoom: number;
}

/**
 * Official INEGI reference targets for initial linkage validation (Veracruz and 4 municipalities).
 * Contains strictly official AGEEML/MG geostatistical keys and pan-only reference coordinates.
 * Contains ZERO census values and ZERO polygons.
 */
export const VERACRUZ_VALIDATION_TARGETS: ValidationTerritoryTarget[] = [
  {
    cvegeo: '30',
    cveEnt: '30',
    name: 'Veracruz de Ignacio de la Llave',
    level: 'entidad',
    fallbackCenter: [19.55, -96.6],
    fallbackZoom: 7,
  },
  {
    cvegeo: '30118',
    cveEnt: '30',
    cveMun: '118',
    cabeceraCvegeo: '301180001',
    name: 'Orizaba',
    level: 'municipio',
    fallbackCenter: [18.8505, -97.1036],
    fallbackZoom: 12,
  },
  {
    cvegeo: '30087',
    cveEnt: '30',
    cveMun: '087',
    cabeceraCvegeo: '300870001',
    name: 'Xalapa',
    level: 'municipio',
    fallbackCenter: [19.5438, -96.9102],
    fallbackZoom: 11,
  },
  {
    cvegeo: '30038',
    cveEnt: '30',
    cveMun: '038',
    cabeceraCvegeo: '300380001',
    name: 'Coatepec',
    level: 'municipio',
    fallbackCenter: [19.4536, -96.9612],
    fallbackZoom: 11,
  },
  {
    cvegeo: '30128',
    cveEnt: '30',
    cveMun: '128',
    cabeceraCvegeo: '301280001',
    name: 'Perote',
    level: 'municipio',
    fallbackCenter: [19.5632, -97.2423],
    fallbackZoom: 11,
  },
];

/**
 * Normalizes a numeric/string geostatistical code preserving mandatory leading zeros.
 * Returns '' when input contains no digits.
 */
export function padGeostatisticalCode(value: unknown, length: number): string {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return digits.padStart(length, '0').slice(-length);
}

/** Entidad federativa: ENTIDAD (2 caracteres con ceros iniciales) */
export function buildEntidadKey(entidad: unknown): string {
  return padGeostatisticalCode(entidad, 2);
}

/** Municipio: ENTIDAD (2) + MUN (3) = 5 caracteres con ceros iniciales */
export function buildMunicipioKey(entidad: unknown, mun: unknown): string {
  const ent = padGeostatisticalCode(entidad, 2);
  const m = padGeostatisticalCode(mun, 3);
  if (!ent || !m) return '';
  return `${ent}${m}`;
}

/** Localidad: ENTIDAD (2) + MUN (3) + LOC (4) = 9 caracteres con ceros iniciales */
export function buildLocalidadKey(entidad: unknown, mun: unknown, loc: unknown): string {
  const ent = padGeostatisticalCode(entidad, 2);
  const m = padGeostatisticalCode(mun, 3);
  const l = padGeostatisticalCode(loc, 4);
  if (!ent || !m || !l) return '';
  return `${ent}${m}${l}`;
}

/**
 * Returns true if a locality code corresponds to INEGI ITER special aggregate rows (9998 or 9999)
 * representing grouped 1- and 2-dwelling localities that must NEVER be mapped as individual localities.
 */
export function isSpecialAggregateLocalityCode(loc: unknown): boolean {
  const padded = padGeostatisticalCode(loc, 4);
  return padded === '9998' || padded === '9999';
}

/**
 * Identifies and classifies an INEGI geostatistical record strictly from its
 * ENTIDAD (2), MUN (3), LOC (4) or CVEGEO (2/5/9) identifiers, preserving leading zeros.
 */
export function classifyGeostatisticalRecord(
  fields: {
    cvegeo?: unknown;
    entidad?: unknown;
    mun?: unknown;
    loc?: unknown;
  },
  explicitTargetLevel?: TerritorialLevel,
): GeostatisticalKeyParts {
  const hasEnt =
    fields.entidad !== undefined &&
    fields.entidad !== null &&
    String(fields.entidad).replace(/\D/g, '').length > 0;
  const hasMun =
    fields.mun !== undefined &&
    fields.mun !== null &&
    String(fields.mun).replace(/\D/g, '').length > 0;
  const hasLoc =
    fields.loc !== undefined &&
    fields.loc !== null &&
    String(fields.loc).replace(/\D/g, '').length > 0;

  if (hasEnt && (hasMun || hasLoc)) {
    const cveEnt = buildEntidadKey(fields.entidad);
    const cveMun = hasMun ? padGeostatisticalCode(fields.mun, 3) : '000';
    const cveLoc = hasLoc ? padGeostatisticalCode(fields.loc, 4) : '0000';

    if (!cveEnt) {
      return { scope: null, specialKind: 'invalido', cvegeo: '', cveEnt: '' };
    }

    // LOC 9998 y 9999: registros agregados especiales (no son localidades individuales)
    if (cveLoc === '9998' || cveLoc === '9999') {
      return {
        scope: 'excluded_aggregate',
        specialKind: 'especial_agregado_9998_9999',
        cvegeo: `${cveEnt}${cveMun}${cveLoc}`,
        cveEnt,
        cveMun,
        cveLoc,
      };
    }

    // ENTIDAD 00: totales nacionales
    if (cveEnt === '00' && cveMun === '000' && cveLoc === '0000') {
      return {
        scope: 'nacional',
        specialKind: 'nacional_total',
        cvegeo: '00',
        cveEnt: '00',
      };
    }

    // MUN 000 y LOC 0000 (con ENTIDAD != 00): totales estatales
    if (cveEnt !== '00' && cveMun === '000' && cveLoc === '0000') {
      return {
        scope: 'entidad',
        specialKind: 'entidad_total',
        cvegeo: cveEnt,
        cveEnt,
      };
    }

    // LOC 0000 (con ENTIDAD != 00 y MUN != 000): totales municipales
    if (cveEnt !== '00' && cveMun !== '000' && cveLoc === '0000') {
      return {
        scope: 'municipio',
        specialKind: 'municipio_total',
        cvegeo: `${cveEnt}${cveMun}`,
        cveEnt,
        cveMun,
      };
    }

    // Localidad individual válida (9 caracteres)
    if (cveEnt !== '00' && cveMun !== '000' && cveLoc !== '0000') {
      return {
        scope: 'localidad',
        specialKind: 'localidad_individual',
        cvegeo: `${cveEnt}${cveMun}${cveLoc}`,
        cveEnt,
        cveMun,
        cveLoc,
      };
    }

    return { scope: null, specialKind: 'invalido', cvegeo: '', cveEnt: '' };
  }

  // Fallback when only composite CVEGEO is provided
  const rawCvegeo =
    fields.cvegeo !== undefined && fields.cvegeo !== null
      ? String(fields.cvegeo).trim().replace(/\D/g, '')
      : '';

  if (rawCvegeo.length > 0) {
    if (rawCvegeo === '00' || rawCvegeo === '0' || rawCvegeo === '00000' || rawCvegeo === '000000000') {
      return {
        scope: 'nacional',
        specialKind: 'nacional_total',
        cvegeo: '00',
        cveEnt: '00',
      };
    }

    const inferredLevel: TerritorialLevel =
      explicitTargetLevel ??
      (rawCvegeo.length <= 2 ? 'entidad' : rawCvegeo.length <= 5 ? 'municipio' : 'localidad');

    if (inferredLevel === 'entidad') {
      const cveEnt = padGeostatisticalCode(rawCvegeo, 2);
      if (cveEnt === '00') {
        return { scope: 'nacional', specialKind: 'nacional_total', cvegeo: '00', cveEnt: '00' };
      }
      return { scope: 'entidad', specialKind: 'entidad_total', cvegeo: cveEnt, cveEnt };
    }

    if (inferredLevel === 'municipio') {
      const full = padGeostatisticalCode(rawCvegeo, 5);
      const cveEnt = full.slice(0, 2);
      const cveMun = full.slice(2, 5);
      if (cveEnt === '00' && cveMun === '000') {
        return { scope: 'nacional', specialKind: 'nacional_total', cvegeo: '00', cveEnt: '00' };
      }
      if (cveMun === '000') {
        return { scope: 'entidad', specialKind: 'entidad_total', cvegeo: cveEnt, cveEnt };
      }
      return {
        scope: 'municipio',
        specialKind: 'municipio_total',
        cvegeo: full,
        cveEnt,
        cveMun,
      };
    }

    const full = padGeostatisticalCode(rawCvegeo, 9);
    const cveEnt = full.slice(0, 2);
    const cveMun = full.slice(2, 5);
    const cveLoc = full.slice(5, 9);

    if (cveLoc === '9998' || cveLoc === '9999') {
      return {
        scope: 'excluded_aggregate',
        specialKind: 'especial_agregado_9998_9999',
        cvegeo: full,
        cveEnt,
        cveMun,
        cveLoc,
      };
    }
    if (cveEnt === '00' && cveMun === '000' && cveLoc === '0000') {
      return { scope: 'nacional', specialKind: 'nacional_total', cvegeo: '00', cveEnt: '00' };
    }
    if (cveMun === '000' && cveLoc === '0000') {
      return { scope: 'entidad', specialKind: 'entidad_total', cvegeo: cveEnt, cveEnt };
    }
    if (cveLoc === '0000') {
      return {
        scope: 'municipio',
        specialKind: 'municipio_total',
        cvegeo: `${cveEnt}${cveMun}`,
        cveEnt,
        cveMun,
      };
    }

    return {
      scope: 'localidad',
      specialKind: 'localidad_individual',
      cvegeo: full,
      cveEnt,
      cveMun,
      cveLoc,
    };
  }

  if (hasEnt) {
    const cveEnt = buildEntidadKey(fields.entidad);
    if (cveEnt === '00') {
      return { scope: 'nacional', specialKind: 'nacional_total', cvegeo: '00', cveEnt: '00' };
    }
    if (cveEnt) {
      return { scope: 'entidad', specialKind: 'entidad_total', cvegeo: cveEnt, cveEnt };
    }
  }

  return { scope: null, specialKind: 'invalido', cvegeo: '', cveEnt: '' };
}

/**
 * Strips Spanish diacritics and normalizes text for accent-insensitive territorial search.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Parses a valid 2-, 5-, or 9-character CVEGEO into its exact hierarchical components.
 */
export function parseCvegeoHierarchy(cvegeo: string): {
  level: TerritorialLevel;
  cveEnt: string;
  cveMun: string;
  cveLoc: string;
} | null {
  const clean = cvegeo.trim();
  if (/^\d{2}$/.test(clean) && clean !== '00') {
    return { level: 'entidad', cveEnt: clean, cveMun: '', cveLoc: '' };
  }
  if (/^\d{5}$/.test(clean) && clean.slice(0, 2) !== '00' && clean.slice(2, 5) !== '000') {
    return { level: 'municipio', cveEnt: clean.slice(0, 2), cveMun: clean.slice(2, 5), cveLoc: '' };
  }
  if (
    /^\d{9}$/.test(clean) &&
    clean.slice(0, 2) !== '00' &&
    clean.slice(2, 5) !== '000' &&
    clean.slice(5, 9) !== '0000' &&
    clean.slice(5, 9) !== '9998' &&
    clean.slice(5, 9) !== '9999'
  ) {
    return {
      level: 'localidad',
      cveEnt: clean.slice(0, 2),
      cveMun: clean.slice(2, 5),
      cveLoc: clean.slice(5, 9),
    };
  }
  return null;
}
