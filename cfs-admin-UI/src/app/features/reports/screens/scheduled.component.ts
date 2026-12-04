import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { CATALOG_DOMAINS, ScheduledReport } from '../reports-demo.data';
import { savedReports } from '../custom-report';
import { downloadCsv } from 'shared/components/rp/rp-export';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';

type Freq = ScheduledReport['frequency'];
type Draft = Omit<ScheduledReport, 'id' | 'lastRun' | 'nextRun' | 'active'>;

const STORE = 'rp.schedules';
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Every built report of the catalog, by domain: what "Inbuilt" can schedule. */
const INBUILT = CATALOG_DOMAINS.map((d) => ({ domain: d.title, reports: d.reports.filter((r) => r.built).map((r) => ({ key: `${d.id}/${r.key}`, name: r.tab })) })).filter((g) => g.reports.length);

const fmt = (d: Date): string =>
  `${String(d.getDate()).padStart(2, '0')} ${d.toLocaleString('en-GB', { month: 'short' })} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The next time a schedule runs after `from`. */
export function nextRun(s: Pick<ScheduledReport, 'frequency' | 'time' | 'day'>, from = new Date()): Date {
  const [h, m] = s.time.split(':').map(Number);
  const d = new Date(from);
  d.setSeconds(0, 0);
  if (s.frequency === 'Hourly') {
    d.setMinutes(m);
    if (d <= from) d.setHours(d.getHours() + 1);
    return d;
  }
  d.setHours(h, m);
  if (s.frequency === 'Daily') {
    if (d <= from) d.setDate(d.getDate() + 1);
  } else if (s.frequency === 'Weekly') {
    d.setDate(d.getDate() + ((s.day - d.getDay() + 7) % 7));
    if (d <= from) d.setDate(d.getDate() + 7);
  } else {
    d.setDate(s.day);
    if (d <= from) d.setMonth(d.getMonth() + 1, s.day);
  }
  return d;
}

/**
 * Screen 7: Scheduled Reports Management. "Schedule Report" opens a two-step dialog: 1) Inbuilt (a catalog report) or
 * Custom (a Report Builder report), 2) which report, how often, when, format and recipients.
 * ponytail: schedules are kept in this browser (localStorage) until a schedule API exists; nothing is e-mailed yet.
 */
@Component({
  selector: 'app-report-scheduled',
  standalone: true,
  imports: [FormsModule, RouterLink, RpPageComponent, PaginationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .sd-back { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; background: rgba(15, 23, 42, 0.45); }
    .sd { width: min(640px, 100%); max-height: calc(100dvh - 32px); overflow: auto; border-radius: 16px; background: var(--rp-surface, #fff); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.3); }
    .sd-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 16px 20px; border-bottom: 1px solid var(--rp-line, #e2e8f0); }
    .sd-head h3 { font-size: 17px; font-weight: 800; }
    .sd-head small { display: block; color: var(--rp-muted, #64748b); font-size: 12px; font-weight: 600; }
    .sd-body { display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; }
    .sd-foot { display: flex; justify-content: space-between; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--rp-line, #e2e8f0); }
    .sd-kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .sd-kind { display: flex; flex-direction: column; gap: 6px; padding: 16px; border: 2px solid var(--rp-line, #e2e8f0); border-radius: 14px; text-align: left; cursor: pointer; background: none; }
    .sd-kind:hover { border-color: var(--rp-accent, #1d78d8); }
    .sd-kind .material-icons-outlined { font-size: 30px; color: var(--rp-accent, #1d78d8); }
    .sd-kind b { font-size: 15px; }
    .sd-kind small { color: var(--rp-muted, #64748b); font-size: 12px; }
    .sd label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 700; color: var(--rp-muted, #64748b); }
    .sd .row { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
    .sd .rp-input, .sd .rp-select { width: 100%; }
    .sd .err { color: #e04848; font-size: 12px; font-weight: 600; }
    .sd-x { border: 0; background: none; cursor: pointer; color: var(--rp-muted, #64748b); }
  `,
  template: `
    <rp-page title="Scheduled Reports" [heading]="true" backLink="/reports" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <input class="rp-input" style="width: 220px" type="search" placeholder="Search scheduled reports…" [ngModel]="query()" (ngModelChange)="query.set($event); page.set(1)" aria-label="Search scheduled reports" />
        <select class="rp-select" aria-label="Status filter" [ngModel]="status()" (ngModelChange)="status.set($event); page.set(1)">
          <option value="all">Filter: All</option><option value="active">Active</option><option value="paused">Paused</option>
        </select>
        <button type="button" class="rp-btn primary" (click)="open()"><span class="material-icons-outlined">add</span>Schedule Report</button>
      </ng-container>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">{{ rows().length }} scheduled dispatches</h3></div>
        <div class="rp-table-wrap">
          <table class="rp-table">
            <thead><tr><th>Report Name</th><th>Type</th><th>Frequency</th><th>Format</th><th>Recipients</th><th>Last Run</th><th>Next Run</th><th>Status</th><th class="ctr">Actions</th></tr></thead>
            <tbody>
              @for (s of paged(); track s.id) {
                <tr>
                  <td class="font-bold">{{ s.name }}</td><td>{{ s.kind }}</td><td>{{ when(s) }}</td><td>{{ s.format }}</td><td>{{ s.recipients }}</td><td>{{ s.lastRun }}</td><td>{{ s.active ? s.nextRun : '—' }}</td>
                  <td>
                    <button type="button" [class]="'rp-pill cursor-pointer ' + (s.active ? 'green' : 'gray')" (click)="toggle(s)" [title]="s.active ? 'Pause schedule' : 'Resume schedule'">● {{ s.active ? 'Active' : 'Paused' }}</button>
                  </td>
                  <td class="ctr">
                    <button type="button" class="rp-icon-btn" title="Edit" (click)="open(s)"><span class="material-icons-outlined">edit</span></button>
                    <button type="button" class="rp-icon-btn danger" title="Delete" (click)="remove(s)"><span class="material-icons-outlined">delete</span></button>
                    <button type="button" class="rp-icon-btn" title="Run now" (click)="run(s)"><span class="material-icons-outlined">play_arrow</span></button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="9" class="ctr">{{ all().length ? 'No scheduled reports match.' : 'No scheduled reports yet. Use Schedule Report to add one.' }}</td></tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [totalItems]="rows().length" [currentPage]="page()" [pageSize]="size()" itemLabel="schedules" (pageChange)="page.set($event)" (pageSizeChange)="size.set($event); page.set(1)" />
      </section>

      @if (draft(); as d) {
        <div class="sd-back" (click)="close()">
          <div class="sd" role="dialog" aria-modal="true" aria-labelledby="sd-title" (click)="$event.stopPropagation()">
            <div class="sd-head">
              <h3 id="sd-title">{{ editId() ? 'Edit schedule' : 'Schedule a report' }}<small>Step {{ step() }} of 2 · {{ step() === 1 ? 'Choose the report type' : 'Choose the report and when to send it' }}</small></h3>
              <button type="button" class="sd-x" (click)="close()" aria-label="Close"><span class="material-icons-outlined">close</span></button>
            </div>

            @if (step() === 1) {
              <div class="sd-body">
                <div class="sd-kinds">
                  <button type="button" class="sd-kind" (click)="pickKind('Inbuilt')">
                    <span class="material-icons-outlined">assessment</span><b>Inbuilt report</b><small>A ready report from the Report Catalog, e.g. Dwell Time & Aging.</small>
                  </button>
                  <button type="button" class="sd-kind" (click)="pickKind('Custom')">
                    <span class="material-icons-outlined">dashboard_customize</span><b>Custom report</b><small>A report you built and saved in the Report Builder.</small>
                  </button>
                </div>
              </div>
            } @else {
              <div class="sd-body">
                <label>{{ d.kind }} report
                  @if (d.kind === 'Inbuilt') {
                    <select class="rp-select" [ngModel]="d.report" (ngModelChange)="pickReport($event)">
                      <option value="" disabled>Select a report…</option>
                      @for (g of inbuilt; track g.domain) {
                        <optgroup [label]="g.domain">@for (r of g.reports; track r.key) {<option [value]="r.key">{{ r.name }}</option>}</optgroup>
                      }
                    </select>
                  } @else if (custom().length) {
                    <select class="rp-select" [ngModel]="d.report" (ngModelChange)="pickReport($event)">
                      <option value="" disabled>Select a report…</option>
                      @for (r of custom(); track r.id) {<option [value]="r.id">{{ r.name }}</option>}
                    </select>
                  } @else {
                    <span class="err">No saved custom reports yet. <a routerLink="/reports/builder">Build one in the Report Builder</a>, then schedule it here.</span>
                  }
                </label>
                <label>Schedule name<input class="rp-input" [ngModel]="d.name" (ngModelChange)="set({ name: $event })" placeholder="e.g. Daily Dwell Report" /></label>
                <div class="row">
                  <label>Frequency
                    <select class="rp-select" [ngModel]="d.frequency" (ngModelChange)="set({ frequency: $event, day: 1 })">
                      @for (f of freqs; track f) {<option [value]="f">{{ f }}</option>}
                    </select>
                  </label>
                  @if (d.frequency === 'Weekly') {
                    <label>Day<select class="rp-select" [ngModel]="d.day" (ngModelChange)="set({ day: +$event })">@for (w of weekdays; track $index) {<option [value]="$index">{{ w }}</option>}</select></label>
                  }
                  @if (d.frequency === 'Monthly') {
                    <label>Day of month<select class="rp-select" [ngModel]="d.day" (ngModelChange)="set({ day: +$event })">@for (n of monthDays; track n) {<option [value]="n">{{ n }}</option>}</select></label>
                  }
                  <label>{{ d.frequency === 'Hourly' ? 'At minute' : 'Time' }}<input class="rp-input" type="time" [ngModel]="d.time" (ngModelChange)="set({ time: $event || '08:00' })" /></label>
                  <label>Format<select class="rp-select" [ngModel]="d.format" (ngModelChange)="set({ format: $event })">@for (f of formats; track f) {<option [value]="f">{{ f }}</option>}</select></label>
                </div>
                <label>Recipients (e-mails, comma separated)<input class="rp-input" [ngModel]="d.recipients" (ngModelChange)="set({ recipients: $event })" placeholder="ops@company.com, manager@company.com" /></label>
                @if (problem(); as p) {<span class="err">{{ p }}</span>} @else {<small class="rp-axis">First run: {{ firstRun() }}</small>}
              </div>
            }

            <div class="sd-foot">
              <button type="button" class="rp-btn" (click)="step() === 1 || editId() ? close() : step.set(1)">{{ step() === 1 || editId() ? 'Cancel' : 'Back' }}</button>
              @if (step() === 2) {<button type="button" class="rp-btn primary" [disabled]="!!problem()" (click)="save()">{{ editId() ? 'Save changes' : 'Schedule' }}</button>}
            </div>
          </div>
        </div>
      }

      @if (toast()) {
        <div class="rp-toast" role="status"><span class="material-icons-outlined">check_circle</span>{{ toast() }}</div>
      }
    </rp-page>
  `,
})
export class ScheduledComponent {
  readonly inbuilt = INBUILT;
  readonly freqs: Freq[] = ['Hourly', 'Daily', 'Weekly', 'Monthly'];
  readonly formats: ScheduledReport['format'][] = ['PDF', 'Excel', 'CSV'];
  readonly weekdays = WEEKDAYS;
  readonly monthDays = Array.from({ length: 28 }, (_, i) => i + 1);

  public readonly all = signal<ScheduledReport[]>(this.load());
  public readonly query = signal('');
  public readonly status = signal<'all' | 'active' | 'paused'>('all');
  public readonly page = signal(1);
  public readonly size = signal(10);
  public readonly toast = signal('');

  /** The dialog: the schedule being added or edited (null = closed), its step and the edited row's id. */
  public readonly draft = signal<Draft | null>(null);
  public readonly step = signal<1 | 2>(1);
  public readonly editId = signal<number | null>(null);
  public readonly custom = signal(savedReports.list());

  constructor() {
    effect(() => {
      try { localStorage.setItem(STORE, JSON.stringify(this.all())); } catch { /* storage blocked: kept for this visit */ }
    });
  }

  private load(): ScheduledReport[] {
    try { return JSON.parse(localStorage.getItem(STORE) ?? '[]'); } catch { return []; }
  }

  public readonly rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    const st = this.status();
    return this.all().filter((s) => (!q || s.name.toLowerCase().includes(q) || s.recipients.toLowerCase().includes(q)) && (st === 'all' || (st === 'active') === s.active));
  });
  public readonly paged = computed(() => this.rows().slice((this.page() - 1) * this.size(), this.page() * this.size()));

  /** "Weekly, Monday 08:00" etc. */
  public when(s: Pick<ScheduledReport, 'frequency' | 'time' | 'day'>): string {
    if (s.frequency === 'Hourly') return `Hourly at :${s.time.slice(3)}`;
    if (s.frequency === 'Weekly') return `Weekly, ${WEEKDAYS[s.day]} ${s.time}`;
    if (s.frequency === 'Monthly') return `Monthly, day ${s.day} ${s.time}`;
    return `Daily ${s.time}`;
  }

  public open(s?: ScheduledReport): void {
    this.custom.set(savedReports.list());
    this.editId.set(s?.id ?? null);
    this.step.set(s ? 2 : 1);
    this.draft.set(
      s
        ? { name: s.name, kind: s.kind, report: s.report, frequency: s.frequency, time: s.time, day: s.day, format: s.format, recipients: s.recipients }
        : { name: '', kind: 'Inbuilt', report: '', frequency: 'Daily', time: '08:00', day: 1, format: 'PDF', recipients: '' },
    );
  }
  public close(): void {
    this.draft.set(null);
  }
  public set(patch: Partial<Draft>): void {
    this.draft.update((d) => (d ? { ...d, ...patch } : d));
  }
  public pickKind(kind: Draft['kind']): void {
    this.set({ kind, report: '', name: '' });
    this.step.set(2);
  }
  /** Picking a report fills the name (until the user typed their own). */
  public pickReport(report: string): void {
    const d = this.draft();
    if (!d) return;
    const names = [...INBUILT.flatMap((g) => g.reports.map((r) => [r.key, r.name])), ...this.custom().map((r) => [r.id, r.name])];
    const nameOf = (k: string) => names.find(([key]) => key === k)?.[1] ?? '';
    this.set({ report, name: !d.name || d.name === nameOf(d.report) ? nameOf(report) : d.name });
  }

  /** What stops the schedule from being saved, or '' when it can be. */
  public readonly problem = computed(() => {
    const d = this.draft();
    if (!d) return '';
    if (!d.report) return 'Select a report.';
    if (!d.name.trim()) return 'Give the schedule a name.';
    const mails = d.recipients.split(/[,;]/).map((m) => m.trim()).filter(Boolean);
    if (!mails.length) return 'Add at least one recipient e-mail.';
    const bad = mails.find((m) => !EMAIL.test(m));
    return bad ? `"${bad}" is not an e-mail address.` : '';
  });
  public readonly firstRun = computed(() => {
    const d = this.draft();
    return d ? fmt(nextRun(d)) : '';
  });

  public save(): void {
    const d = this.draft();
    if (!d || this.problem()) return;
    const recipients = d.recipients.split(/[,;]/).map((m) => m.trim()).filter(Boolean).join(', ');
    const row = { ...d, name: d.name.trim(), recipients, nextRun: fmt(nextRun(d)) };
    const id = this.editId();
    if (id) this.all.update((l) => l.map((x) => (x.id === id ? { ...x, ...row } : x)));
    else this.all.update((l) => [{ ...row, id: Date.now(), lastRun: '—', active: true }, ...l]);
    this.say(id ? `Saved "${row.name}".` : `Scheduled "${row.name}". First run ${row.nextRun}.`);
    this.close();
  }

  public toggle(s: ScheduledReport): void {
    this.all.update((l) => l.map((x) => (x.id === s.id ? { ...x, active: !x.active, nextRun: fmt(nextRun(x)) } : x)));
  }
  public remove(s: ScheduledReport): void {
    this.all.update((l) => l.filter((x) => x.id !== s.id));
    this.say(`Deleted "${s.name}".`);
  }
  public run(s: ScheduledReport): void {
    this.all.update((l) => l.map((x) => (x.id === s.id ? { ...x, lastRun: fmt(new Date()) } : x)));
    this.say(`"${s.name}" run now. Sending by e-mail needs the schedule API.`);
  }

  /** Exports every schedule that matches the current search and status filter, not just the visible page. */
  public export(): void {
    downloadCsv('scheduled-reports', 'Scheduled Reports', 'All', [
      {
        title: 'Scheduled Reports',
        head: ['Report Name', 'Type', 'Frequency', 'Format', 'Recipients', 'Last Run', 'Next Run', 'Status'],
        rows: this.rows().map((s) => [s.name, s.kind, this.when(s), s.format, s.recipients, s.lastRun, s.nextRun, s.active ? 'Active' : 'Paused']),
      },
    ]);
  }

  private say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 2500);
  }
}
