import type { OrganizationPublicationRegion } from '../api/types';

// Standardized regional indices («Индексы активности, влияния и устойчивости»):
//   Индекс активности   = z(A1) + z(A2)
//   Индекс влияния      = z(B1) + z(B2) + z(B3)
//   Индекс устойчивости = z(C1⁻¹) + z(C2) + z(D3)
// z is the z-score across regions ((x − mean) / std). An indicator the data does not have
// for every region is left out of its index, and an index with no indicators at all is null.

export type IndexKey = 'activity' | 'influence' | 'stability';
export type IndicatorKey = 'A1' | 'A2' | 'B1' | 'B2' | 'B3' | 'C1' | 'C2' | 'D3';

export interface IndicatorDef {
  key: IndicatorKey;
  index: IndexKey;
  format: 'number' | 'decimal' | 'percent';
  // C1 enters the stability index inverted: a high concentration is a risk.
  inverse?: boolean;
  value: (region: OrganizationPublicationRegion) => number | null;
}

const ratio = (numerator: number, denominator: number) => (denominator > 0 ? numerator / denominator : null);
const optional = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

export const INDICATORS: IndicatorDef[] = [
  { key: 'A1', index: 'activity', format: 'number', value: (r) => r.articles },
  { key: 'A2', index: 'activity', format: 'decimal', value: (r) => ratio(r.articles, r.organizations) },
  { key: 'B1', index: 'influence', format: 'decimal', value: (r) => ratio(r.citations, r.articles) },
  { key: 'B2', index: 'influence', format: 'percent', value: (r) => optional(r.citedShare) },
  // B3 uses the mean h-index: the median is 0 in every region (≈70% of authors have h = 0),
  // so it would not tell regions apart.
  { key: 'B3', index: 'influence', format: 'decimal', value: (r) => optional(r.meanHIndex) },
  { key: 'C1', index: 'stability', format: 'percent', inverse: true, value: (r) => optional(r.top10Share) },
  { key: 'C2', index: 'stability', format: 'number', value: (r) => optional(r.activeAuthors) },
  { key: 'D3', index: 'stability', format: 'percent', value: (r) => optional(r.interregionalShare) },
];

export const INDEX_KEYS: IndexKey[] = ['activity', 'influence', 'stability'];

export interface RegionIndexRow {
  region: OrganizationPublicationRegion;
  indicators: Record<IndicatorKey, number | null>;
  indices: Record<IndexKey, number | null>;
}

export interface RegionIndicesResult {
  rows: RegionIndexRow[];
  // Indicators that every region has, i.e. the ones that actually enter the indices.
  available: Set<IndicatorKey>;
}

const zScorer = (values: number[]) => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const std = Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
  return (value: number) => (std > 0 ? (value - mean) / std : 0);
};

export const computeRegionIndices = (regions: OrganizationPublicationRegion[]): RegionIndicesResult => {
  const raw = regions.map((region) => {
    const indicators = {} as Record<IndicatorKey, number | null>;
    INDICATORS.forEach((def) => {
      indicators[def.key] = def.value(region);
    });
    return { region, indicators };
  });

  const available = new Set<IndicatorKey>();
  const scorers = new Map<IndicatorKey, (value: number) => number>();
  INDICATORS.forEach((def) => {
    const values = raw.map((row) => row.indicators[def.key]);
    if (!raw.length || values.some((value) => value === null || (def.inverse && value === 0))) return;
    const inputs = (values as number[]).map((value) => (def.inverse ? 1 / value : value));
    available.add(def.key);
    scorers.set(def.key, zScorer(inputs));
  });

  const rows = raw.map(({ region, indicators }) => {
    const indices = {} as Record<IndexKey, number | null>;
    INDEX_KEYS.forEach((index) => {
      const parts = INDICATORS.filter((def) => def.index === index && available.has(def.key)).map((def) => {
        const value = indicators[def.key] as number;
        return scorers.get(def.key)!(def.inverse ? 1 / value : value);
      });
      indices[index] = parts.length ? parts.reduce((sum, part) => sum + part, 0) : null;
    });
    return { region, indicators, indices };
  });

  return { rows, available };
};
