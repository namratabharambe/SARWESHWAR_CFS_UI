/** Dwell tiers (whole days), light to severe. The one list used for dwell everywhere: Inventory, Dwell Monitoring, Reports. */
export const DWELL_BUCKETS = [
  { label: '0-3', min: 0, max: 3, color: '#0b7a47' },
  { label: '4-7', min: 4, max: 7, color: '#5fbf7f' },
  { label: '8-14', min: 8, max: 14, color: '#f5b324' },
  { label: '15-30', min: 15, max: 30, color: '#f07a2a' },
  { label: '> 30', min: 31, max: Infinity, color: '#d93025' },
] as const;
