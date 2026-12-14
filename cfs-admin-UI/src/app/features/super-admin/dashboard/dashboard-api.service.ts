import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiUrlService } from 'core/services/api.url.service';

export interface DashboardSummary {
  totalTenants: number;
  tenantsAdded: number;
  totalSites: number;
  sitesAdded: number;
  activeUsers: number;
  activeUsersChangePercent: number;
  subscriptionValue: { amount: number; currency: string; status: string };
}
export interface TenantGrowthPoint { month: string; newTenants: number; runningTotal: number }
export interface ActiveUsersPoint { month: string; activeUsers: number }
export interface SitesByStatus { active: number; maintenance: number; inactive: number; suspended: number; total: number }
export interface RecentActivity { id: number; type: string; title: string; description: string; time: string; iconKey: string }
export interface ApiNotification { id: string; title: string; message?: string; type?: string; isRead: boolean; createdAt: string }

/** The Admin API's dashboard and notification endpoints (SystemAdmin). */
@Injectable({ providedIn: 'root' })
export class DashboardApi {
  private readonly http = inject(HttpClient);
  private readonly base = inject(ApiUrlService).apiUrl;

  summary(from: Date, to: Date): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${this.base}/dashboard/summary`, { params: { from: from.toISOString(), to: to.toISOString() } });
  }
  tenantGrowth(months: number): Observable<TenantGrowthPoint[]> {
    return this.http.get<TenantGrowthPoint[]>(`${this.base}/dashboard/tenant-growth`, { params: { months } });
  }
  activeUsersTrend(months: number): Observable<ActiveUsersPoint[]> {
    return this.http.get<ActiveUsersPoint[]>(`${this.base}/dashboard/active-users-trend`, { params: { months } });
  }
  sitesByStatus(): Observable<SitesByStatus> {
    return this.http.get<SitesByStatus>(`${this.base}/dashboard/sites-by-status`);
  }
  recentActivity(): Observable<RecentActivity[]> {
    return this.http.get<RecentActivity[]>(`${this.base}/dashboard/recent-activity`);
  }
  notifications(): Observable<{ items: ApiNotification[]; unreadCount: number }> {
    return this.http.get<{ items: ApiNotification[]; unreadCount: number }>(`${this.base}/notifications`);
  }
  markRead(id: string): Observable<unknown> {
    return this.http.post(`${this.base}/notifications/${id}/read`, {});
  }
  markAllRead(): Observable<unknown> {
    return this.http.post(`${this.base}/notifications/read-all`, {});
  }
}

/** "10 mins ago" style text for an ISO timestamp. */
export const ago = (iso: string): string => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};
