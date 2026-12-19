import type {
  AdvancedQueryRule,
  CensusCellStatus,
  CensusRecord,
  TerritorialFilter,
  TerritorialLevel,
  TerritorialRankingEntry,
  ValueFilterOptions,
} from '../../types';
import { getCensusCellStatus } from './descriptiveStats';

/**
 * Filters census records according to the selected territorial hierarchy scope.
 */
export function filterCensusRecords(
  records: CensusRecord[],
  filter: TerritorialFilter,
): CensusRecord[] {
  return records.filter((record) => {
    if (record.level !== filter.level) return false;
    if (filter.cveEnt && record.cveEnt !== filter.cveEnt) return false;
    if (filter.level !== 'entidad' && filter.cveMun && record.cveMun !== filter.cveMun) {
      return false;
    }
    if (filter.level === 'localidad' && filter.cveLoc && record.cveLoc !== filter.cveLoc) {
      return false;
    }
    return true;
  });
}

function evaluateQueryRule(record: CensusRecord, rule: AdvancedQueryRule): boolean {
  const threshold = Number(rule.value.replace(/,/g, '').trim());
  if (!rule.value.trim() || !Number.isFinite(threshold)) {
    return true;
  }
  const actual = record.values[rule.indicatorCode];
  if (typeof actual !== 'number' || !Number.isFinite(actual)) {
    return false;
  }

  switch (rule.operator) {
    case '>=':
      return actual >= threshold;
    case '<=':
      return actual <= threshold;
    case '>':
      return actual > threshold;
    case '<':
      return actual < threshold;
    case '=':
      return Math.abs(actual - threshold) < 1e-9;
    default:
      return true;
  }
}

/**
 * Applies interactive value filters and multi-condition advanced queries locally.
 */
export function applyAnalyticalFilters(
  records: CensusRecord[],
  indicatorCode: string,
  valueFilter: ValueFilterOptions,
  advancedRules: AdvancedQueryRule[],
  combinator: 'AND' | 'OR',
): CensusRecord[] {
  const search = valueFilter.searchText.trim().toLowerCase();
  const minVal =
    valueFilter.minValue.trim() !== '' ? Number(valueFilter.minValue.replace(/,/g, '')) : null;
  const maxVal =
    valueFilter.maxValue.trim() !== '' ? Number(valueFilter.maxValue.replace(/,/g, '')) : null;

  const activeRules = advancedRules.filter(
    (rule) =>
      rule.indicatorCode &&
      rule.value.trim() !== '' &&
      Number.isFinite(Number(rule.value.replace(/,/g, ''))),
  );

  return records.filter((record) => {
    if (search) {
      const matchName = record.name.toLowerCase().includes(search);
      const matchKey = record.cvegeo.toLowerCase().includes(search);
      const matchEnt = record.entityName?.toLowerCase().includes(search) ?? false;
      const matchMun = record.municipalityName?.toLowerCase().includes(search) ?? false;
      if (!matchName && !matchKey && !matchEnt && !matchMun) return false;
    }

    const primaryVal = record.values[indicatorCode];
    const hasValidPrimary = typeof primaryVal === 'number' && Number.isFinite(primaryVal);

    if (valueFilter.excludeMissing && !hasValidPrimary) {
      return false;
    }

    if (minVal !== null && Number.isFinite(minVal)) {
      if (!hasValidPrimary || primaryVal < minVal) return false;
    }

    if (maxVal !== null && Number.isFinite(maxVal)) {
      if (!hasValidPrimary || primaryVal > maxVal) return false;
    }

    if (activeRules.length > 0) {
      const passes =
        combinator === 'AND'
          ? activeRules.every((rule) => evaluateQueryRule(record, rule))
          : activeRules.some((rule) => evaluateQueryRule(record, rule));
      if (!passes) return false;
    }

    return true;
  });
}

/**
 * Computes a sorted ranking of territorial units for a given indicator code,
 * preserving cellStatus ('value' | 'zero' | 'confidential' | 'unavailable')
 * and optional percentage over the official denominator.
 */
export function computeTerritorialRanking(
  records: CensusRecord[],
  indicatorCode: string,
  order: 'desc' | 'asc' = 'desc',
  denominatorCode: string | null = null,
): TerritorialRankingEntry[] {
  const validSum = records.reduce((acc, rec) => {
    const v = rec.values[indicatorCode];
    return typeof v === 'number' && Number.isFinite(v) ? acc + v : acc;
  }, 0);

  const sorted = [...records].sort((a, b) => {
    const valA = a.values[indicatorCode];
    const valB = b.values[indicatorCode];
    const aValid = typeof valA === 'number' && Number.isFinite(valA);
    const bValid = typeof valB === 'number' && Number.isFinite(valB);

    if (!aValid && !bValid) return a.name.localeCompare(b.name, 'es-MX');
    if (!aValid) return 1;
    if (!bValid) return -1;
    return order === 'desc' ? valB - valA : valA - valB;
  });

  return sorted.map((record, index) => {
    const value = record.values[indicatorCode] ?? null;
    const cellStatus = getCensusCellStatus(record, indicatorCode);
    const shareOfTotal =
      typeof value === 'number' && Number.isFinite(value) && validSum > 0
        ? (value / validSum) * 100
        : null;

    let denominatorPercentage: number | null = null;
    if (
      denominatorCode &&
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      const denomVal = record.values[denominatorCode];
      if (typeof denomVal === 'number' && Number.isFinite(denomVal) && denomVal > 0) {
        denominatorPercentage = (value / denomVal) * 100;
      }
    }

    return {
      rank: index + 1,
      cvegeo: record.cvegeo,
      cveEnt: record.cveEnt,
      name: record.name,
      entityName: record.entityName,
      municipalityName: record.municipalityName,
      level: (record.level === 'nacional' ? 'entidad' : record.level) as TerritorialLevel,
      value,
      cellStatus,
      shareOfTotal,
      denominatorPercentage,
    };
  });
}

/**
 * Builds a lookup map of CVEGEO -> numeric indicator value for fast cartographic joins.
 */
export function buildValueLookup(
  records: CensusRecord[],
  indicatorCode: string,
): Record<string, number | null> {
  const map: Record<string, number | null> = {};
  for (const record of records) {
    map[record.cvegeo] = record.values[indicatorCode] ?? null;
  }
  return map;
}

/**
 * Builds a lookup map of CVEGEO -> exact CensusCellStatus for map popups and legends.
 */
export function buildCellStatusLookup(
  records: CensusRecord[],
  indicatorCode: string,
): Record<string, CensusCellStatus> {
  const map: Record<string, CensusCellStatus> = {};
  for (const record of records) {
    map[record.cvegeo] = getCensusCellStatus(record, indicatorCode);
  }
  return map;
}
