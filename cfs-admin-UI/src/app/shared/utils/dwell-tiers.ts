/** Dwell tiers (whole days), light to severe. The one list used for dwell everywhere: Inventory, Dwell Monitoring, Reports. */
export const DWELL_BUCKETS = [
  { label: '0-3', min: 0, max: 3, color: '#0b7a47' },
  { label: '4-7', min: 4, max: 7, color: '#5fbf7f' },
  { label: '8-14', min: 8, max: 14, color: '#f5b324' },
  { label: '15-30', min: 15, max: 30, color: '#f07a2a' },
  { label: '> 30', min: 31, max: Infinity, color: '#d93025' },
] as const;

export interface ParsedDwellSummary {
  inYard: number | null;
  avgDwellValue: string | null;
  avgDwellUnit: string;
}

const pickProp = (obj: unknown, keys: string[]): unknown => {
  if (!obj || typeof obj !== 'object') return undefined;
  const r = obj as Record<string, unknown>;
  for (const k of keys) {
    const pascal = k.charAt(0).toUpperCase() + k.slice(1);
    const v = r[k] ?? r[pascal];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
};

/** Extracts live in-yard count and average dwell time from GET /inventory/dwell/summary. */
export function parseDwellSummary(raw: unknown): ParsedDwellSummary {
  const payload =
    (pickProp(raw, ['data', 'result', 'summary']) as unknown) ?? raw;
  if (!payload || typeof payload !== 'object') {
    return { inYard: null, avgDwellValue: null, avgDwellUnit: '' };
  }

  let inYard: number | null = null;
  const rawTotal = pickProp(payload, ['inYard', 'totalInYard', 'totalContainers', 'total', 'count']);
  if (rawTotal !== undefined && !isNaN(Number(rawTotal))) {
    inYard = Number(rawTotal);
  } else {
    const tiers = pickProp(payload, ['tiers', 'distribution', 'buckets']);
    if (Array.isArray(tiers) && tiers.length > 0) {
      const nums = tiers.map((x) =>
        typeof x === 'number' ? x : Number(pickProp(x, ['count', 'containers', 'total']) ?? NaN),
      );
      if (nums.every((x) => Number.isFinite(x))) {
        inYard = nums.reduce((a, b) => a + b, 0);
      }
    }
  }

  const rawDwell = pickProp(payload, ['avgDwellDays', 'avgDwell', 'averageDwellDays', 'avgDwellTime', 'averageDwellTime']);
  let avgDwellValue: string | null = null;
  let avgDwellUnit = '';
  if (typeof rawDwell === 'number' && Number.isFinite(rawDwell)) {
    avgDwellValue = String(Math.round(rawDwell * 10) / 10);
    avgDwellUnit = 'days';
  } else if (typeof rawDwell === 'string') {
    const m = /^\s*([\d.]+)\s*(\D*)$/.exec(rawDwell);
    if (m) {
      avgDwellValue = String(Math.round(Number(m[1]) * 10) / 10);
      avgDwellUnit = m[2].trim() || 'days';
    }
  }

  return { inYard, avgDwellValue, avgDwellUnit };
}
