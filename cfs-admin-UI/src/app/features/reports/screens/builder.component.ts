import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { BUILDER_COLUMNS, sampleRows } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/rp/rp-page.component';

const STEPS = ['Select Report Type', 'Configure Filters', 'Columns & Grouping', 'Schedule & Delivery'] as const;
const DAYS = ['M', 'T', 'W', 'Th', 'F', 'Sa', 'Su'];

/**
 * Screens 3-6: Advanced Report Builder wizard (4 steps). UI only: Preview and Generate Report use sample rows, and
 * schedules are not saved anywhere until a report API exists.
 */
@Component({
  selector: 'app-report-builder',
  standalone: true,
  imports: [FormsModule, NgTemplateOutlet, RpPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Advanced Report Builder" [heading]="true" backLink="/reports" [exportable]="cols().length > 0" (exported)="generate()">
      <ol class="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Report builder steps">
        @for (s of steps; track s; let i = $index) {
          <li>
            <button type="button" class="flex items-center gap-2 text-xs font-bold" [style.color]="step() === i + 1 ? 'var(--rp-accent)' : 'var(--rp-muted)'" (click)="step.set(i + 1)" [attr.aria-current]="step() === i + 1 ? 'step' : null">
              <span class="flex h-6 w-6 items-center justify-center rounded-full text-[11px] text-white" [style.background]="step() > i + 1 ? '#16aa69' : step() === i + 1 ? '#1d78d8' : '#9aa5b5'">
                @if (step() > i + 1) {
                  ✓
                } @else {
                  <span>{{ i + 1 }}</span>
                }
              </span>{{ s }}
            </button>
          </li>
        }
      </ol>

      <section class="rp-grid" style="--cols: 3">
        @switch (step()) {
          @case (1) {
            <div class="rp-card flex flex-col gap-3">
              <label class="flex flex-col gap-1 text-xs font-bold">Report Type
                <select class="rp-select" [ngModel]="type()" (ngModelChange)="type.set($event)">
                  <option>Container Movement Report</option><option>Gate Throughput Report</option><option>Equipment Utilization Report</option><option>Dwell Time Report</option>
                </select>
              </label>
              <label class="flex flex-col gap-1 text-xs font-bold">Date Range
                <select class="rp-select" [ngModel]="range()" (ngModelChange)="range.set($event)">
                  <option>Today</option><option>Last 7 Days</option><option>Last 30 Days</option><option>This Month</option>
                </select>
              </label>
              <div class="text-xs font-bold">Filters
                <div class="mt-1 grid grid-cols-2 gap-2">
                  <select class="rp-select" aria-label="Yard"><option>Gate/Access</option><option>Block A</option><option>Block B</option></select>
                  <select class="rp-select" aria-label="Zone"><option>Zone</option></select>
                  <select class="rp-select" aria-label="Status"><option>Status</option><option>Active</option><option>Held</option></select>
                </div>
              </div>
              <fieldset class="text-xs font-bold">Move Type
                <div class="mt-1 grid grid-cols-2 gap-1 font-medium">
                  @for (m of moveTypes; track m) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="flag('move-' + m)" (change)="toggleFlag('move-' + m)" />{{ m }}</label>}
                </div>
              </fieldset>
              <fieldset class="text-xs font-bold">Operator/Carrier Type
                <div class="mt-1 flex gap-4 font-medium">
                  @for (m of ['All', 'Carrier']; track m) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="flag('op-' + m)" (change)="toggleFlag('op-' + m)" />{{ m }}</label>}
                </div>
              </fieldset>
              <button type="button" class="rp-btn primary self-start" (click)="step.set(2)"><span class="material-icons-outlined">add</span>Add Filter</button>
            </div>

            <div class="rp-card flex flex-col gap-3">
              <label class="flex flex-col gap-1 text-xs font-bold">Group By
                <select class="rp-select" [ngModel]="groupBy()" (ngModelChange)="groupBy.set($event)"><option>Container Type</option><option>Yard Block</option><option>Carrier</option><option>Status</option></select>
              </label>
              <fieldset class="text-xs font-bold">Columns
                <div class="mt-1 flex flex-col gap-1.5 font-medium">
                  @for (c of containerCols; track c) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="cols().includes(c)" (change)="toggleCol(c)" />{{ c }}</label>}
                </div>
              </fieldset>
              <button type="button" class="rp-btn" (click)="step.set(3)">+ Add / Reorder</button>
            </div>

            <div class="rp-card flex flex-col gap-3">
              <label class="flex items-center justify-between text-xs font-bold">Schedule Delivery
                <input type="checkbox" role="switch" [checked]="scheduleOn()" (change)="scheduleOn.set(!scheduleOn())" />
              </label>
              <select class="rp-select" aria-label="Frequency" [disabled]="!scheduleOn()" [ngModel]="frequency()" (ngModelChange)="frequency.set($event)"><option>Daily</option><option>Weekly</option><option>Monthly</option><option>Hourly</option><option>Custom</option></select>
              <ng-container [ngTemplateOutlet]="recipientsBlock" />
              <fieldset class="text-xs font-bold">Export Format
                <div class="mt-1 flex flex-wrap gap-4 font-medium">
                  @for (f of formats; track f.id) {<label class="flex items-center gap-2"><input type="radio" name="fmt1" [checked]="format() === f.id" (change)="format.set(f.id)" />{{ f.label }}</label>}
                </div>
              </fieldset>
            </div>
          }

          @case (2) {
            <div class="rp-span-3 flex flex-wrap gap-2">
              <input class="rp-input flex-1" style="min-width: 200px" type="search" placeholder="Search filters…" aria-label="Search filters" />
              <span class="self-center text-xs font-bold">Quick Filters:</span>
              <select class="rp-select" aria-label="Yard status"><option>Yard Status - Active</option><option>Yard Status - All</option></select>
              <select class="rp-select" aria-label="Yard status 2"><option>Yard Status</option></select>
              <select class="rp-select" aria-label="Status"><option>Status</option></select>
            </div>
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Location & Area Filters</h3>
              <fieldset class="text-xs font-bold">Yard Blocks
                <div class="mt-1 grid grid-cols-2 gap-1 font-medium">
                  @for (b of ['All', 'Block A', 'Block B', 'Block C']; track b) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="flag('blk-' + b)" (change)="toggleFlag('blk-' + b)" />{{ b }}</label>}
                </div>
              </fieldset>
              <label class="flex flex-col gap-1 text-xs font-bold">Zone/Lane<select class="rp-select"><option>Zone/Lane</option><option>Zone 1</option><option>Zone 2</option></select></label>
              <div class="text-xs font-bold">Yard Row
                <div class="mt-1 flex items-center gap-2"><input class="rp-input w-full" placeholder="Range" aria-label="Row from" />–<input class="rp-input w-full" placeholder="Range" aria-label="Row to" /></div>
              </div>
            </div>
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Time & Date Range Filters</h3>
              <div class="text-xs font-bold">Activity Period
                <div class="mt-1 flex items-center gap-2"><input class="rp-input w-full" type="date" aria-label="From" />to<input class="rp-input w-full" type="date" aria-label="To" /></div>
              </div>
              <label class="flex flex-col gap-1 text-xs font-bold">Gate-in Time<input class="rp-input" type="time" value="18:00" /></label>
              <div class="text-xs font-bold">Time Elapsed
                <div class="mt-1 flex items-center gap-2"><input class="rp-input w-20" type="number" min="0" value="1" aria-label="Hours" />hours<input class="rp-input w-20" type="number" min="0" aria-label="Days" />days</div>
              </div>
            </div>
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Vehicle & Carrier Filters</h3>
              <label class="flex flex-col gap-1 text-xs font-bold">Carrier ID<input class="rp-input" placeholder="Search filters…" /><input class="rp-input" placeholder="Trucker Name" aria-label="Trucker name" /></label>
              <fieldset class="text-xs font-bold">Vehicle Type
                <div class="mt-1 grid grid-cols-2 gap-1 font-medium">@for (v of ['Trailer', 'Flatbed', 'Chassis']; track v) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="flag('veh-' + v)" (change)="toggleFlag('veh-' + v)" />{{ v }}</label>}</div>
              </fieldset>
              <fieldset class="text-xs font-bold">Status & Priority Filters
                <div class="mt-1 grid grid-cols-2 gap-1 font-medium">@for (v of ['Active', 'In-transit', 'Held', 'Empty']; track v) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="flag('st-' + v)" (change)="toggleFlag('st-' + v)" />{{ v }}</label>}</div>
              </fieldset>
              <fieldset class="text-xs font-bold">Alert Status
                <div class="mt-1 grid grid-cols-2 gap-1 font-medium">@for (v of ['Critical', 'Warning', 'Low']; track v) {<label class="flex items-center gap-2"><input type="checkbox" [checked]="flag('al-' + v)" (change)="toggleFlag('al-' + v)" />{{ v }}</label>}</div>
              </fieldset>
            </div>
            <div class="rp-span-3"><button type="button" class="rp-btn primary" (click)="say('Custom filter rule added.')"><span class="material-icons-outlined">add</span>Add New Custom Filter Rule</button></div>
          }

          @case (3) {
            <div class="rp-card flex flex-col gap-2">
              <h3 class="rp-card-title">Available Columns</h3>
              <input class="rp-input" type="search" placeholder="Search fields…" aria-label="Search fields" [ngModel]="fieldQuery()" (ngModelChange)="fieldQuery.set($event)" />
              @for (g of groups(); track g.group) {
                <h4 class="mt-1 text-xs font-extrabold">{{ g.group }}</h4>
                @for (c of g.items; track c) {
                  <div class="flex items-center justify-between text-xs">
                    <label class="flex items-center gap-2"><input type="checkbox" [checked]="cols().includes(c)" (change)="toggleCol(c)" />{{ c }}</label>
                    <button type="button" class="rp-btn primary !h-6 !px-2 !text-[10px]" [disabled]="cols().includes(c)" (click)="toggleCol(c)">+ Add</button>
                  </div>
                }
              }
            </div>
            <div class="rp-card flex flex-col gap-2">
              <h3 class="rp-card-title">Selected Columns & Order</h3>
              @for (c of cols(); track c; let i = $index) {
                <div class="flex cursor-grab items-center gap-2 rounded-lg border px-2 py-2 text-xs font-bold" style="border-color: var(--rp-line); background: var(--rp-head)" draggable="true" (dragstart)="drag.set(i)" (dragover)="$event.preventDefault()" (drop)="dropOn(i)">
                  <span class="material-icons-outlined text-base" style="color: var(--rp-muted)" aria-hidden="true">drag_indicator</span>
                  <span class="flex-1">{{ c }}</span>
                  <button type="button" class="rp-icon-btn !h-6 !w-6" [attr.aria-label]="'Remove ' + c" (click)="toggleCol(c)"><span class="material-icons-outlined">close</span></button>
                </div>
              } @empty {
                <p class="text-xs" style="color: var(--rp-muted)">Add at least one column.</p>
              }
            </div>
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Grouping & Sorting</h3>
              <label class="flex flex-col gap-1 text-xs font-bold">Group By<select class="rp-select" [ngModel]="groupBy()" (ngModelChange)="groupBy.set($event)"><option>Type</option><option>Container Type</option><option>Yard Block</option><option>Status</option></select></label>
              <label class="flex flex-col gap-1 text-xs font-bold">Sub-Group By<select class="rp-select"><option>None</option><option>Status</option><option>Shift</option></select></label>
              <div class="text-xs font-bold">Aggregation
                <div class="mt-1 grid grid-cols-2 items-center gap-2 font-medium">
                  Fuel Level<select class="rp-select"><option>Average</option><option>Sum</option><option>Min</option><option>Max</option></select>
                  Total Hours<select class="rp-select"><option>Sum</option><option>Average</option><option>Min</option><option>Max</option></select>
                </div>
              </div>
              <label class="flex flex-col gap-1 text-xs font-bold">Sort By<select class="rp-select"><option>Status</option><option>Type</option><option>Efficiency (%)</option></select></label>
              <div class="grid grid-cols-2 gap-1">
                <button type="button" class="rp-btn" [class.primary]="asc()" (click)="asc.set(true)">Ascending</button>
                <button type="button" class="rp-btn" [class.primary]="!asc()" (click)="asc.set(false)">Descending</button>
              </div>
            </div>
          }

          @case (4) {
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Schedule Settings</h3>
              <label class="flex items-center justify-between text-xs font-bold">Schedule Active<input type="checkbox" role="switch" [checked]="scheduleOn()" (change)="scheduleOn.set(!scheduleOn())" /></label>
              <label class="flex flex-col gap-1 text-xs font-bold">Frequency
                <select class="rp-select" [ngModel]="frequency()" (ngModelChange)="frequency.set($event)"><option>Daily</option><option>Weekly</option><option>Monthly</option><option>Hourly</option><option>Custom</option></select>
              </label>
              <div class="text-xs font-bold">Send At
                <div class="mt-1 flex gap-2"><input class="rp-input" type="time" value="06:00" aria-label="Send time" /><select class="rp-select" aria-label="Time zone"><option>(EST)</option><option>(IST)</option><option>(UTC)</option></select></div>
              </div>
              <div class="text-xs font-bold">Days of the Week
                <div class="mt-1 flex flex-wrap gap-1.5">
                  @for (d of days; track d) {
                    <button type="button" class="h-8 w-8 rounded-md text-[11px] font-bold" [style.background]="dayOn().has(d) ? '#1d78d8' : 'var(--rp-head)'" [style.color]="dayOn().has(d) ? '#fff' : 'var(--rp-muted)'" [attr.aria-pressed]="dayOn().has(d)" (click)="toggleDay(d)">{{ d }}</button>
                  }
                </div>
              </div>
            </div>
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Recipients & Distribution</h3>
              <label class="flex flex-col gap-1 text-xs font-bold">Delivery Method<select class="rp-select"><option>Email</option><option>SFTP</option></select></label>
              <ng-container [ngTemplateOutlet]="recipientsBlock" />
              <label class="flex flex-col gap-1 text-xs font-bold">Email Subject<input class="rp-input" [ngModel]="subject()" (ngModelChange)="subject.set($event)" /></label>
              <label class="flex flex-col gap-1 text-xs font-bold">Email Body<textarea class="rp-input" rows="5" [ngModel]="body()" (ngModelChange)="body.set($event)"></textarea></label>
            </div>
            <div class="rp-card flex flex-col gap-3">
              <h3 class="rp-card-title">Format & Advanced Settings</h3>
              <fieldset class="text-xs font-bold">File Format
                <div class="mt-1 grid grid-cols-2 gap-1 font-medium">@for (f of formats; track f.id) {<label class="flex items-center gap-2"><input type="radio" name="fmt4" [checked]="format() === f.id" (change)="format.set(f.id)" />{{ f.label }}</label>}</div>
              </fieldset>
              <label class="flex flex-col gap-1 text-xs font-bold">Data Range<select class="rp-select"><option>Current Day</option><option>Previous Day</option><option>Last 7 Days</option></select></label>
              <label class="flex items-center gap-2 text-xs font-medium"><input type="checkbox" checked />Include Report Summary</label>
              <label class="flex items-center gap-2 text-xs font-medium"><input type="checkbox" />Compress File (ZIP)</label>
            </div>
          }
        }
      </section>

      @if (previewOn()) {
        <section class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">Preview · {{ type() }}</h3><span class="rp-demo">Sample rows</span></div>
          <div class="rp-table-wrap">
            <table class="rp-table">
              <thead><tr>@for (c of cols(); track c) {<th>{{ c }}</th>}</tr></thead>
              <tbody>@for (r of rows(); track $index) {<tr>@for (v of r; track $index) {<td>{{ v }}</td>}</tr>}</tbody>
            </table>
          </div>
        </section>
      }

      <footer class="flex flex-wrap items-center justify-end gap-2">
        @if (step() === 1 || step() === 4) {
          <button type="button" class="rp-btn" (click)="previewOn.set(!previewOn())" [disabled]="!cols().length">Preview{{ step() === 4 ? ' Report' : '' }}</button>
        }
        @if (step() > 1) {<button type="button" class="rp-btn" (click)="step.set(step() - 1)">Back</button>}
        @switch (step()) {
          @case (1) {<button type="button" class="rp-btn accent" [disabled]="!cols().length" (click)="generate()">Generate Report</button><button type="button" class="rp-btn primary" (click)="step.set(2)">Next: Configure Filters</button>}
          @case (2) {<button type="button" class="rp-btn primary" (click)="step.set(3)">Next: Columns & Grouping</button>}
          @case (3) {<button type="button" class="rp-btn primary" (click)="step.set(4)">Next: Schedule & Delivery</button>}
          @case (4) {<button type="button" class="rp-btn" (click)="say('Draft saved.')">Save as Draft</button><button type="button" class="rp-btn accent" (click)="saveSchedule()">Generate & Save Schedule</button>}
        }
      </footer>

      @if (toast()) {
        <div class="rp-toast" role="status"><span class="material-icons-outlined">check_circle</span>{{ toast() }}</div>
      }
    </rp-page>

    <ng-template #recipientsBlock>
      <div class="flex flex-col gap-2 text-xs font-bold">To
        <div class="flex flex-wrap gap-1.5">
          @for (r of recipients(); track r) {
            <span class="rp-pill blue flex items-center gap-1">{{ r }}<button type="button" [attr.aria-label]="'Remove ' + r" (click)="removeRecipient(r)">×</button></span>
          }
        </div>
        <div class="flex gap-2">
          <input class="rp-input flex-1" type="email" placeholder="Add recipient email…" aria-label="Recipient email" [ngModel]="newRecipient()" (ngModelChange)="newRecipient.set($event)" (keydown.enter)="addRecipient()" />
          <button type="button" class="rp-btn" (click)="addRecipient()">+ Add</button>
        </div>
      </div>
    </ng-template>
  `,
})
export class BuilderComponent {
  private readonly router = inject(Router);

  public readonly steps = STEPS;
  public readonly days = DAYS;
  public readonly moveTypes = ['All', 'Yard Move', 'Gate Move', 'Rehandle', 'Cascading'];
  public readonly formats = [
    { id: 'xlsx', label: 'Excel (.xlsx)' },
    { id: 'csv', label: 'CSV' },
    { id: 'pdf', label: 'PDF' },
  ];
  public readonly containerCols = BUILDER_COLUMNS[0].items;

  public readonly step = signal(1);
  public readonly type = signal('Container Movement Report');
  public readonly range = signal('Last 30 Days');
  public readonly groupBy = signal('Container Type');
  public readonly asc = signal(true);
  public readonly format = signal('xlsx');
  public readonly scheduleOn = signal(true);
  public readonly frequency = signal('Daily');
  public readonly dayOn = signal<Set<string>>(new Set(['M', 'T', 'W', 'Th', 'F']));
  public readonly recipients = signal(['operations@globallogistics.com', 'reports@customer.com']);
  public readonly newRecipient = signal('');
  public readonly subject = signal('Daily Equipment Uptime & Maintenance');
  public readonly body = signal('Hi Team,\nPlease find attached the daily equipment uptime and maintenance report for your review.\n\nBest regards,\nProsper SmartYard System');
  public readonly cols = signal<string[]>(['Container No.', 'In-Gate Yard Status', 'Equipment ID', 'Type', 'Status', 'Efficiency (%)', 'Fuel Level (L)', 'Operator Name']);
  public readonly fieldQuery = signal('');
  public readonly previewOn = signal(false);
  public readonly toast = signal('');
  public readonly drag = signal(-1);

  private readonly flags = signal<Record<string, boolean>>({ 'move-All': true, 'op-All': true, 'blk-All': true, 'veh-Trailer': true, 'st-Active': true });

  public readonly groups = computed(() => {
    const q = this.fieldQuery().trim().toLowerCase();
    return BUILDER_COLUMNS.map((g) => ({ group: g.group, items: g.items.filter((c) => c.toLowerCase().includes(q)) })).filter((g) => g.items.length);
  });
  public readonly rows = computed(() => sampleRows(this.cols()));

  public flag(key: string): boolean {
    return !!this.flags()[key];
  }
  public toggleFlag(key: string): void {
    this.flags.update((f) => ({ ...f, [key]: !f[key] }));
  }
  public toggleCol(c: string): void {
    this.cols.update((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));
  }
  public toggleDay(d: string): void {
    this.dayOn.update((s) => {
      const n = new Set(s);
      if (!n.delete(d)) n.add(d);
      return n;
    });
  }
  public dropOn(to: number): void {
    const from = this.drag();
    if (from < 0 || from === to) return;
    this.cols.update((l) => {
      const n = [...l];
      n.splice(to, 0, n.splice(from, 1)[0]);
      return n;
    });
    this.drag.set(-1);
  }
  public addRecipient(): void {
    const v = this.newRecipient().trim();
    if (!/^\S+@\S+\.\S+$/.test(v)) return this.say('Enter a valid email address.');
    this.recipients.update((l) => (l.includes(v) ? l : [...l, v]));
    this.newRecipient.set('');
  }
  public removeRecipient(r: string): void {
    this.recipients.update((l) => l.filter((x) => x !== r));
  }

  /** Downloads the sample rows as CSV. ponytail: client-side sample only; real xlsx/pdf generation needs a report API. */
  public generate(): void {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [this.cols(), ...this.rows()].map((r) => r.map(esc).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `${this.type().toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    this.say(this.format() === 'csv' ? 'Report generated.' : 'Sample report downloaded as CSV (xlsx/pdf needs the report service).');
  }
  public saveSchedule(): void {
    this.say('Schedule saved (demo).');
    setTimeout(() => void this.router.navigate(['/reports/scheduled']), 600);
  }
  public say(msg: string): void {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 2500);
  }
}
