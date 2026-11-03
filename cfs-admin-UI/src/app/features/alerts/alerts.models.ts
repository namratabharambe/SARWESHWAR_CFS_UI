export interface AlertKpiSummary {
  critical: number;
  criticalTrend: string;
  criticalTrendDown: boolean;
  high: number;
  highTrend: string;
  highTrendDown: boolean;
  medium: number;
  mediumTrend: string;
  mediumTrendUp: boolean;
  low: number;
  lowTrend: string;
  lowTrendDown: boolean;
  total: number;
  totalTrend: string;
  totalTrendUp: boolean;
}

export interface DonutSegment {
  label: string;
  value?: number;
  percent: number;
  color: string;
  active?: boolean;
}

export interface QuickAccessCard {
  id: string;
  title: string;
  description: string;
  route: string;
  icon: string;
  bgClass: string;
  iconColorClass: string;
}

export interface AlertCenterNavItem {
  id: string;
  label: string;
  route: string;
  icon: 'dashboard' | 'grid' | 'rules' | 'incident' | 'exceptions' | 'alarms' | 'inbox' | 'escalation' | 'device-health';
}

