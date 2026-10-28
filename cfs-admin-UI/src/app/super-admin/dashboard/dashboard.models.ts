import { Tone } from '../shared/stat-card.component';

export type DateRange = 'Last 7 Days' | 'Last 30 Days' | 'Last 90 Days';
export type ChartRange = 'Last 12 Months' | 'Last 6 Months';

export interface Kpi {
  id: string;
  label: string;
  value: string;
  unit?: string;
  sub: string;
  subTone: 'green' | 'neutral';
  icon: string;
  tone: Tone;
}

export interface MonthPoint {
  month: string;
  value: number;
}

export interface SiteStatusSlice {
  label: string;
  count: number;
  color: string;
}


export interface ActivityItem {
  icon: string;
  title: string;
  detail: string;
  time: string;
}
