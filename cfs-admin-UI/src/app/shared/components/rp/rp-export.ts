import { RpKpiData, RpSeries, RpSlice } from './rp-widgets';

export interface RpSection {
  title: string;
  head: string[];
  rows: (string | number)[][];
}

export const kpiSection = (kpis: RpKpiData[]): RpSection => ({
  title: 'KPIs',
  head: ['Metric', 'Value', 'Change', 'Data Source'],
  rows: kpis.map((k) => [k.label, k.unit ? `${k.value} ${k.unit}` : k.value, k.delta ?? '', k.demo ? 'Demo' : 'Live']),
});

export const seriesSection = (title: string, labels: string[], series: RpSeries[]): RpSection => ({
  title,
  head: ['Label', ...series.map((s) => s.name)],
  rows: labels.map((l, i) => [l, ...series.map((s) => s.data[i] ?? 0)]),
});

export const sliceSection = (title: string, slices: RpSlice[]): RpSection => {
  const total = slices.reduce((a, s) => a + s.value, 0) || 1;
  return { title, head: ['Category', 'Count', 'Share %'], rows: slices.map((s) => [s.label, s.value, Math.round((s.value / total) * 100)]) };
};

const esc = (v: string | number): string => `"${String(v).replace(/"/g, '""')}"`;

/** Downloads the sections as one CSV: a title block, then each section under its own heading, separated by a blank line. */
export function downloadCsv(file: string, reportName: string, range: string, sections: RpSection[]): void {
  const lines: string[] = [[esc('Report'), esc(reportName)].join(','), [esc('Date Range'), esc(range)].join(','), [esc('Generated'), esc(new Date().toLocaleString())].join(',')];
  for (const s of sections) {
    lines.push('', esc(s.title), s.head.map(esc).join(','), ...s.rows.map((r) => r.map(esc).join(',')));
  }
  // BOM so Excel reads UTF-8 (arrows, dashes) correctly.
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `${file}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
