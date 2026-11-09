import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChaStore } from '../cha.store';

const HOURS = ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00'];
const SERIES = [
  { k: 'Gate In', c: '#0069bc', v: [30, 18, 60, 80, 70, 40] },
  { k: 'Under Process', c: '#f59e0b', v: [20, 25, 45, 55, 50, 30] },
  { k: 'Exam', c: '#8b5cf6', v: [10, 12, 25, 30, 28, 15] },
  { k: 'Released', c: '#059669', v: [15, 20, 40, 65, 75, 50] },
];

@Component({
  selector: 'app-cha-dashboard',
  imports: [RouterLink],
  template: `
    <div class="title"><h1>Dashboard</h1></div>

    <div class="grid g5">
      @for (k of kpis(); track k.label) {
        <a class="card kpi" [class.bad]="k.bad" [routerLink]="k.link">
          <i class="t-{{ k.tone }}"><span class="material-icons-outlined">{{ k.icon }}</span></i>
          <div><small>{{ k.label }}</small><strong>{{ k.value }}</strong><em>{{ k.delta }}</em></div>
        </a>
      }
    </div>

    <div class="grid g32 mt">
      <div class="card">
        <h2>Cargo Movement (Last 24 Hours)</h2>
        <div class="bars" role="img" aria-label="Cargo movement bar chart">
          @for (h of chart().hours; track h; let i = $index) {
            <div class="col">@for (s of chart().series; track s.k) { <i [style.height.%]="s.v[i]" [style.background]="s.c" [attr.title]="s.n ? s.k + ': ' + s.n[i] : null"></i> }</div>
          }
        </div>
        <div class="xs">@for (h of chart().hours; track h) { <span>{{ h }}</span> }</div>
        <div class="legend">@for (s of chart().series; track s.k) { <span><i [style.background]="s.c"></i>{{ s.k }}</span> }</div>
      </div>

      <div class="card">
        <h2>Request Status</h2>
        <div class="donut">
          <div class="ring" [style.background]="ring()"><div><span><strong>{{ store.countOf('All') }}</strong><small>Total Requests</small></span></div></div>
          <ul>@for (s of status(); track s.k) { <li><span><i [style.background]="s.c"></i>{{ s.k }}</span><b>{{ s.n }}</b></li> }</ul>
        </div>
      </div>
    </div>

    <div class="card mt">
      <h2>Recent Activities <a routerLink="/cha/audit">View All</a></h2>
      <ul class="act">
        @for (a of store.recent(); track a.at + a.details) {
          <li><i class="t-info"><span class="material-icons">bolt</span></i><span>{{ a.action }} — {{ a.details }}</span><small>{{ a.at }}</small></li>
        } @empty { <li><span>No recent activity.</span></li> }
      </ul>
    </div>
  `,
})
export class DashboardComponent {
  readonly store = inject(ChaStore);
  readonly chart = computed<{ hours: string[]; series: { k: string; c: string; v: number[]; n?: number[] }[] }>(() =>
    this.store.live() ? this.store.liveMovement() : { hours: HOURS, series: SERIES });

  readonly kpis = computed(() => {
    if (!this.store.live()) {
      return [
        { label: 'Total Containers', value: '1,428', delta: '↑ 12% vs last week', icon: 'inventory_2', tone: 'info', link: '/cha/containers' },
        { label: 'Under Customs Hold', value: this.store.activeHolds(), delta: '↓ 5%', bad: true, icon: 'front_hand', tone: 'error', link: '/cha/holds' },
        { label: 'Assessment Pending', value: 86, delta: '↑ 8%', icon: 'pending_actions', tone: 'warning', link: '/cha/requests' },
        { label: 'Examination Scheduled', value: 42, delta: '↑ 24%', icon: 'fact_check', tone: 'info', link: '/cha/appointments' },
        { label: 'Ready for Delivery', value: 980, delta: '↑ 18%', icon: 'local_shipping', tone: 'success', link: '/cha/containers' },
      ];
    }
    // Live: every figure is counted from real data. No percentages: there is no history to compare against.
    const s = this.store.liveStats();
    const note = this.store.loading() ? 'Loading…' : '';
    return [
      { label: 'Total Containers', value: s.total, delta: note, icon: 'inventory_2', tone: 'info', link: '/cha/containers' },
      { label: 'Under Customs Hold', value: s.held, delta: note, bad: s.held > 0, icon: 'front_hand', tone: 'error', link: '/cha/holds' },
      { label: 'Pending Requests', value: this.store.countOf('Pending'), delta: note, icon: 'pending_actions', tone: 'warning', link: '/cha/requests' },
      { label: 'Overstay (> 7 days)', value: s.overstay, delta: note, bad: s.overstay > 0, icon: 'schedule', tone: 'warning', link: '/cha/containers' },
      { label: 'Released / Gate Out', value: s.released, delta: note, icon: 'local_shipping', tone: 'success', link: '/cha/containers' },
    ];
  });

  readonly status = computed(() => {
    const colours: Record<string, string> = { Pending: '#0069bc', Approved: '#059669', Rejected: '#ef4444', 'In Progress': '#f59e0b', Cancelled: '#94a3b8' };
    return Object.entries(colours).map(([k, c]) => ({ k, c, n: this.store.countOf(k) }));
  });

  readonly ring = computed(() => {
    const parts = this.status().filter((s) => s.n);
    const total = parts.reduce((t, s) => t + s.n, 0) || 1;
    let at = 0;
    return `conic-gradient(${parts.map((s) => `${s.c} ${at}% ${(at += (s.n / total) * 100)}%`).join(',')})`;
  });
}
