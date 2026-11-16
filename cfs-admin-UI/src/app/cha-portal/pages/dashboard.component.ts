import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DateRangePresetPickerComponent } from '../../shared/components/molecules/date-picker/date-range-preset-picker.component';
import { ChaStore, rangeBuckets } from '../cha.store';

// Board figures (PN120 screen 2), shown for the demo account only. Hour-of-day pattern for each series.
const DEMO_SERIES = [
  { k: 'Gate In', c: '#0069bc', v: [12, 8, 6, 5, 7, 10, 18, 28, 36, 40, 44, 48, 52, 46, 42, 45, 50, 47, 38, 32, 26, 20, 16, 14] },
  { k: 'Under Process', c: '#f59e0b', v: [6, 4, 3, 3, 4, 6, 10, 14, 18, 20, 22, 24, 22, 20, 19, 21, 23, 20, 16, 14, 11, 9, 8, 7] },
  { k: 'Exam', c: '#8b5cf6', v: [2, 1, 1, 1, 1, 2, 4, 6, 8, 9, 10, 11, 10, 9, 9, 10, 11, 9, 7, 6, 5, 4, 3, 2] },
  { k: 'Released', c: '#16a34a', v: [8, 6, 4, 3, 4, 6, 12, 20, 26, 30, 34, 38, 42, 40, 36, 38, 42, 40, 32, 26, 20, 15, 12, 10] },
];
const DEMO_STATUS: Record<string, number> = { Pending: 96, Approved: 198, Rejected: 22, 'In Progress': 58, Cancelled: 12 };
const DEMO_ACTIVITY = [
  { icon: 'check_circle', tone: 'info', text: 'Container GESU1234567 released', when: '12 mins ago' },
  { icon: 'fact_check', tone: 'info', text: 'Examination scheduled for TCLU9876543', when: '45 mins ago' },
  { icon: 'description', tone: 'info', text: 'Document uploaded - BOE', when: '1 hour ago' },
  { icon: 'payments', tone: 'success', text: 'Payment confirmed - INV-2024-458', when: '2 hours ago' },
  { icon: 'lock_open', tone: 'warning', text: 'Customs hold removed - MSMU1234567', when: '3 hours ago' },
];
const STATUS_COLOURS: Record<string, string> = { Pending: '#0069bc', Approved: '#16a34a', Rejected: '#ef4444', 'In Progress': '#f59e0b', Cancelled: '#94a3b8' };
const DAY = 86_400_000;

/** Repeatable pseudo-random number in [0, 1) for a seed, so demo figures stay the same for the same range. */
const seeded = (seed: number) => {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Icon for an action the user took in this session. */
const actionIcon = (a: string) =>
  /hold/i.test(a) ? 'front_hand' : /document/i.test(a) ? 'description' : /payment/i.test(a) ? 'payments' : /appointment/i.test(a) ? 'event' : /request/i.test(a) ? 'assignment' : 'bolt';

/** A round axis step: 1, 2, 5, 10, 20, 50... */
const niceStep = (x: number) => {
  const p = 10 ** Math.floor(Math.log10(x));
  const f = x / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};

@Component({
  selector: 'app-cha-dashboard',
  imports: [RouterLink, DateRangePresetPickerComponent],
  template: `
    <div class="title">
      <h1>Dashboard</h1><span class="sp"></span>
      <app-date-range-preset-picker [value]="store.dashRange()" (valueChange)="store.dashRange.set($event)" />
    </div>

    <div class="grid g5">
      @for (k of kpis(); track k.label) {
        <a class="card kpi" [class.bad]="k.bad" [routerLink]="k.link" [title]="k.label + ': ' + k.value + ' (' + store.dashRange().label + ')'">
          <i class="t-{{ k.tone }}"><span class="material-icons-outlined">{{ k.icon }}</span></i>
          <div><small>{{ k.label }}</small><strong>{{ k.value }}</strong>@if (k.delta) { <em>{{ k.delta }}</em> }</div>
        </a>
      }
    </div>

    <div class="grid dash3 mt">
      <section class="card">
        <h2><span>Cargo Movement <span class="muted">({{ store.dashRange().label }})</span></span></h2>
        <div class="legend">@for (s of chart().series; track s.k) { <span><i [style.background]="s.c"></i>{{ s.k }}</span> }</div>
        <div class="chart" role="img" [attr.aria-label]="'Cargo movement, ' + store.dashRange().label">
          <div class="yax">@for (t of axis().ticks; track t) { <span>{{ t }}</span> }</div>
          <div class="plot" (mouseleave)="hoverBar.set(null)">
            <div class="gl">@for (t of axis().ticks; track t) { <i></i> }</div>
            <div class="cols">
              @for (h of chart().hours; track $index; let i = $index) {
                <div class="col" [class.on]="hoverBar() === i" [class.off]="hoverBar() !== null && hoverBar() !== i" (mouseenter)="hoverBar.set(i)">
                  @for (s of chart().series; track s.k) { <i [style.height.%]="(s.v[i] / axis().top) * 100" [style.background]="s.c"></i> }
                </div>
              }
            </div>
            @if (barTip(); as t) {
              <div class="tip" [style.left.%]="t.left" [class.l]="t.edge === 'l'" [class.r]="t.edge === 'r'" role="status">
                <strong>{{ t.title }}</strong>
                @for (r of t.rows; track r.k) { <span><i [style.background]="r.c"></i>{{ r.k }}<b>{{ r.v }}</b></span> }
                @if (t.rows.length > 1) { <span class="sum">Total<b>{{ t.total }}</b></span> }
              </div>
            }
          </div>
        </div>
        <div class="xax">@for (h of chart().hours; track $index; let i = $index) { <span>{{ i % labelStep() === 0 ? h : '' }}</span> }</div>
      </section>

      <section class="card">
        <h2>Request Status</h2>
        <div class="donut">
          <div class="ring-svg" (mouseleave)="hoverSlice.set(null)">
            <svg viewBox="0 0 120 120" role="img" [attr.aria-label]="'Request status: ' + summary()">
              <circle class="track" cx="60" cy="60" [attr.r]="R" />
              @for (s of slices(); track s.k) {
                <circle cx="60" cy="60" [attr.r]="R" [attr.stroke]="s.c" [attr.stroke-width]="hoverSlice() === s.k ? 22 : 17"
                  [attr.stroke-dasharray]="s.len + ' ' + (C - s.len)" [attr.stroke-dashoffset]="-s.off" transform="rotate(-90 60 60)"
                  [class.dim]="hoverSlice() !== null && hoverSlice() !== s.k" (mouseenter)="hoverSlice.set(s.k)"><title>{{ s.k }}: {{ s.n }} ({{ s.pct }}%)</title></circle>
              }
            </svg>
            <div class="center">
              @if (hovered(); as h) {
                <span><strong [style.color]="h.c">{{ h.n }}</strong><small>{{ h.k }}</small><em>{{ h.pct }}% of {{ total() }}</em></span>
              } @else {
                <span><strong>{{ total() }}</strong><small>Total Requests</small></span>
              }
            </div>
          </div>
          <ul>
            @for (s of status(); track s.k) {
              <li [class.on]="hoverSlice() === s.k" (mouseenter)="hoverSlice.set(s.k)" (mouseleave)="hoverSlice.set(null)">
                <span><i [style.background]="s.c"></i>{{ s.k }}</span><b>{{ s.n }}</b>
              </li>
            }
          </ul>
        </div>
      </section>

      <section class="card">
        <h2>Recent Activities <a routerLink="/cha/audit">View All</a></h2>
        <ul class="act">
          @for (a of activity(); track $index) {
            <li><i class="t-{{ a.tone }}"><span class="material-icons">{{ a.icon }}</span></i><span>{{ a.text }}</span><small>{{ a.when }}</small></li>
          } @empty { <li><span>No activity in this period.</span></li> }
        </ul>
      </section>
    </div>
  `,
})
export class DashboardComponent {
  readonly store = inject(ChaStore);

  /** Demo only: the board's numbers for the default Last 24 Hours; other ranges scale them by length, with a steady per-range variation. */
  private readonly demo = computed(() => {
    const r = this.store.dashRange();
    const board = r.label === 'Last 24 Hours';
    const days = Math.max(1 / 24, (r.end - r.start) / DAY);
    const base = Math.floor(r.start / 3_600_000);
    // Seeded by range and figure, so the same range always shows the same numbers.
    const v = (n: number) => (board ? n : Math.max(0, Math.round(n * days ** 0.6 * (0.85 + 0.3 * seeded(base * 31 + n)))));
    return { board, v };
  });

  readonly kpis = computed(() => {
    if (!this.store.live()) {
      const { board, v } = this.demo();
      const d = (text: string) => (board ? text : '');
      return [
        { label: 'Total Containers', value: v(1428).toLocaleString('en-IN'), delta: d('↑ 12% vs last week'), icon: 'inventory_2', tone: 'info', link: '/cha/containers' },
        { label: 'Under Customs Hold', value: v(120), delta: d('↓ 5%'), bad: true, icon: 'front_hand', tone: 'error', link: '/cha/holds' },
        { label: 'Assessment Pending', value: v(86), delta: d('↑ 8%'), icon: 'pending_actions', tone: 'warning', link: '/cha/requests' },
        { label: 'Examination Scheduled', value: v(42), delta: d('↑ 24%'), icon: 'fact_check', tone: 'info', link: '/cha/appointments' },
        { label: 'Ready for Delivery', value: v(980).toLocaleString('en-IN'), delta: d('↑ 18%'), icon: 'local_shipping', tone: 'success', link: '/cha/containers' },
      ];
    }
    // Live: every figure is counted from real data in the selected range. No percentages: there is no history to compare against.
    const s = this.store.liveStats();
    const note = this.store.loading() ? 'Loading…' : '';
    return [
      { label: 'Total Containers', value: s.total, delta: note, icon: 'inventory_2', tone: 'info', link: '/cha/containers' },
      { label: 'Under Customs Hold', value: s.held, delta: note, bad: s.held > 0, icon: 'front_hand', tone: 'error', link: '/cha/holds' },
      { label: 'Pending Requests', value: this.store.rangeRequestCount('Pending'), delta: note, icon: 'pending_actions', tone: 'warning', link: '/cha/requests' },
      { label: 'Overstay (> 7 days)', value: s.overstay, delta: note, bad: s.overstay > 0, icon: 'schedule', tone: 'warning', link: '/cha/containers' },
      { label: 'Released / Gate Out', value: s.released, delta: note, icon: 'local_shipping', tone: 'success', link: '/cha/containers' },
    ];
  });

  readonly chart = computed<{ hours: string[]; series: { k: string; c: string; v: number[] }[] }>(() => {
    if (this.store.live()) return this.store.liveMovement();
    // Demo: hourly bars follow the hour-of-day pattern; daily bars use a day's total. Both vary a little per bar.
    const r = this.store.dashRange();
    const b = rangeBuckets(r);
    const seed = Math.floor(r.start / 3_600_000);
    const board = this.demo().board;
    return {
      hours: b.labels,
      series: DEMO_SERIES.map((s, si) => ({
        ...s,
        v: b.starts.map((t, i) => {
          const raw = b.hourly ? s.v[new Date(t).getHours()] : s.v.reduce((a, x) => a + x, 0) * (b.size / DAY);
          return board ? raw : Math.round(raw * (0.8 + 0.4 * seeded(seed + i * 7 + si)));
        }),
      })),
    };
  });

  /** Label every bar on short ranges, about six labels on long ones. */
  readonly labelStep = computed(() => Math.max(1, Math.ceil(this.chart().hours.length / 6)));

  /** Y axis: a round top value and evenly spaced ticks (highest first), sized to the tallest stacked bar. */
  readonly axis = computed(() => {
    const { hours, series } = this.chart();
    const tallest = Math.max(4, ...hours.map((_, i) => series.reduce((t, s) => t + s.v[i], 0)));
    const step = niceStep(tallest / 3);
    const top = step * Math.ceil(tallest / step);
    return { top, ticks: Array.from({ length: top / step + 1 }, (_, k) => top - k * step) };
  });

  /** Bar under the mouse, and its tooltip (kept inside the chart near the edges). */
  readonly hoverBar = signal<number | null>(null);
  readonly barTip = computed(() => {
    const i = this.hoverBar();
    if (i === null) return null;
    const { hours, series } = this.chart();
    const hourly = hours[i].includes(':');
    const title = hourly ? `${hours[i]} - ${hours[i + 1] ?? 'now'}` : hours[i];
    const rows = series.map((s) => ({ k: s.k, c: s.c, v: s.v[i] }));
    const pos = (i + 0.5) / hours.length;
    return { title, rows, total: rows.reduce((t, r) => t + r.v, 0), left: pos * 100, edge: pos < 0.18 ? 'l' : pos > 0.82 ? 'r' : '' };
  });

  readonly status = computed(() => {
    const { v } = this.demo();
    return Object.entries(STATUS_COLOURS).map(([k, c]) => ({ k, c, n: this.store.live() ? this.store.rangeRequestCount(k) : v(DEMO_STATUS[k]) }));
  });
  readonly total = computed(() => this.status().reduce((t, s) => t + s.n, 0));

  /** Donut drawn as SVG arcs so each status can be hovered. */
  readonly R = 48;
  readonly C = 2 * Math.PI * 48;
  readonly hoverSlice = signal<string | null>(null);
  private readonly pct = (n: number) => (this.total() ? Math.round((n / this.total()) * 1000) / 10 : 0);
  readonly slices = computed(() => {
    const parts = this.status().filter((s) => s.n);
    const gap = parts.length > 1 ? 1.2 : 0; // thin white gap between slices
    let off = 0;
    return parts.map((s) => {
      const full = (s.n / this.total()) * this.C;
      const slice = { ...s, len: Math.max(0.5, full - gap), off, pct: this.pct(s.n) };
      off += full;
      return slice;
    });
  });
  readonly hovered = computed(() => {
    const k = this.hoverSlice();
    const s = k ? this.status().find((x) => x.k === k) : undefined;
    return s ? { ...s, pct: this.pct(s.n) } : null;
  });
  readonly summary = computed(() => this.status().map((s) => `${s.k} ${s.n}`).join(', '));

  /** The user's own actions this session first, then the newest gate movements in the range (live) or the board's sample feed (demo). */
  readonly activity = computed(() => {
    const own = this.store.sessionLog().map((a) => ({ icon: actionIcon(a.action), tone: 'info', text: `${a.action} - ${a.details}`, when: a.at }));
    return [...own, ...(this.store.live() ? this.store.liveActivity() : DEMO_ACTIVITY)].slice(0, 5);
  });
}
