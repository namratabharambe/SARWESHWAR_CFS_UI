import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { apiError } from 'app/features/tasks/task-store';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { GateEventService } from 'shared/services/gate-event.service';
import { GateEventCaptureRequest } from 'shared/types/gate-event/gate-event.interface';
import { TaskNotifier } from 'app/features/tasks/task-notifier';
import { TaskApi } from 'app/features/tasks/task-api';

type Direction = 'IN' | 'OUT';
/** Only fields the Gate Events list shows (Date / Time, Direction, Truck No., Container No., Size, Damage), plus the driver. */
interface Form {
  containerNo: string; size: string; damaged: boolean; time: string; truck: string; driver: string;
  // Optional extras (none is required)
  gateType: string; type: string; importType: string; igm: string; item: string;
  hazardous: boolean; onHold: boolean; buffer: boolean;
  area: string; column: string; row: string; height: string; machine: string; trailer: string; seal: string; notes: string;
}

const CONTAINER_NO = /^[A-Z]{4}\d{7}$/;
const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
const blank = (): Form => ({
  containerNo: '', size: '20', damaged: false, time: localNow(), truck: '', driver: '',
  gateType: '', type: '', importType: '', igm: '', item: '', hazardous: false, onHold: false, buffer: false,
  area: '', column: '', row: '', height: '', machine: '', trailer: '', seal: '', notes: '',
});

/** Manual container gate-in / gate-out: records a movement the gate missed. Posts to the gate capture endpoint. */
@Component({
  selector: 'app-manual-entry',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .inp { height: 40px; width: 100%; border: 1px solid #d6e0eb; border-radius: 8px; background: #fff; padding: 0 12px; font-size: 13px; color: #041d3c; outline: none; }
      .inp:focus { border-color: #0069bc; box-shadow: 0 0 0 3px rgba(0, 105, 188, 0.15); }
      .inp.bad { border-color: #e5484d; }
      .inp::placeholder { color: #9fb4c8; }
      .lbl { display: block; margin-bottom: 6px; font-size: 12px; font-weight: 700; color: #3d5670; }
      .req { color: #e5484d; }
      .opt { height: 36px; min-width: 44px; padding: 0 14px; border: 1px solid #d6e0eb; border-radius: 8px; background: #fff; font-size: 12px; font-weight: 700; color: #3d5670; cursor: pointer; }
      .opt:hover { border-color: #0069bc; }
      .opt.on { background: #e5f0fc; border-color: #0069bc; color: #0069bc; }
      .step { font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #0069bc; }
      .err { margin-top: 4px; font-size: 11.5px; color: #e5484d; }
    `,
  ],
  template: `
    <div class="flex flex-col gap-5">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex items-start gap-3">
          <button type="button" (click)="cancel()" title="Back to Gate Events" aria-label="Back to Gate Events"
            class="mt-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200">
            <span class="material-icons text-xl">arrow_back</span>
          </button>
          <div>
          <p class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand">Gate operations</p>
          <h1 class="text-[28px] font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">Manual container gate-{{ dir() === 'IN' ? 'in' : 'out' }}</h1>
          <p class="text-sm text-slate-500">Manually record a container {{ dir() === 'IN' ? 'arrival' : 'departure' }} the gate missed.</p>
          </div>
        </div>
        <div class="flex gap-2">
          <button type="button" class="h-9 cursor-pointer rounded-lg border px-4 text-sm font-bold" [class]="dir() === 'IN' ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'" (click)="setDir('IN')">Gate-in</button>
          <button type="button" class="h-9 cursor-pointer rounded-lg border px-4 text-sm font-bold" [class]="dir() === 'OUT' ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'" (click)="setDir('OUT')">Gate-out</button>
        </div>
      </header>

      <div class="grid items-start gap-5 lg:grid-cols-[250px_1fr]">
        <aside class="rounded-xl border border-[#d6e0eb] bg-white p-4 shadow-xs">
          <div class="flex items-center gap-3">
            <span class="flex h-10 w-10 items-center justify-center rounded-lg bg-[#e5f0fc] text-brand"><span class="material-icons">local_shipping</span></span>
            <div><div class="text-sm font-extrabold text-[#0f2851]">{{ dir() === 'IN' ? 'Arrival' : 'Departure' }} summary</div><div class="text-[11px] text-slate-400">Single container entry</div></div>
          </div>
          <div class="mt-4 flex items-center gap-3 rounded-lg border border-brand/40 bg-[#f1f7fe] p-3">
            <span class="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-white">01</span>
            <div class="min-w-0"><div class="truncate text-sm font-bold text-[#0f2851]">{{ f.containerNo || 'Container' }}</div><div class="text-[11px] text-slate-500">{{ f.size }} ft{{ f.type ? ' · ' + f.type : '' }}{{ f.damaged ? ' · Damaged' : '' }}</div></div>
          </div>
          <dl class="mt-4 space-y-2 border-t border-slate-100 pt-3 text-[11px]">
            <div class="flex justify-between gap-2"><dt class="text-slate-400">Truck</dt><dd class="truncate font-bold text-slate-700">{{ f.truck || 'Not provided' }}</dd></div>
            <div class="flex justify-between gap-2"><dt class="text-slate-400">Trailer</dt><dd class="truncate font-bold text-slate-700">{{ f.trailer || 'Not provided' }}</dd></div>
            <div class="flex justify-between gap-2"><dt class="text-slate-400">Driver</dt><dd class="truncate font-bold text-slate-700">{{ f.driver || 'Not provided' }}</dd></div>
          </dl>
        </aside>

        <form class="overflow-hidden rounded-xl border border-[#d6e0eb] bg-white shadow-xs" (ngSubmit)="save()" novalidate>
          <section class="p-6">
            <div class="flex items-start justify-between"><div><div class="step">Step 1</div><h2 class="text-lg font-extrabold text-[#0f2851]">Container details</h2></div><span class="text-[11px] text-slate-400"><i class="req">●</i> Required fields</span></div>
            <div class="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div><label class="lbl" for="cn">Container no. <span class="req">*</span></label>
                <input id="cn" name="containerNo" class="inp uppercase" [class.bad]="errors().containerNo" [(ngModel)]="f.containerNo" placeholder="ABCD1234567" maxlength="11" autocomplete="off" />
                @if (errors().containerNo) {<p class="err">{{ errors().containerNo }}</p>}</div>
              <div><span class="lbl">Size <span class="req">*</span></span>
                <div class="flex gap-2">@for (s of sizes; track s) {<button type="button" class="opt" [class.on]="f.size === s" (click)="f.size = s">{{ s }} ft</button>}</div></div>
              <div><span class="lbl">Damaged <span class="req">*</span></span>
                <div class="flex gap-2"><button type="button" class="opt" [class.on]="!f.damaged" (click)="f.damaged = false">No</button><button type="button" class="opt" [class.on]="f.damaged" (click)="f.damaged = true">Yes</button></div></div>
              <div><label class="lbl" for="gt">{{ dir() === 'IN' ? 'Gate-in' : 'Gate-out' }} type</label>
                <select id="gt" name="gateType" class="inp" [(ngModel)]="f.gateType"><option value="">Select type</option>@for (o of gateTypes(); track o) {<option [value]="o">{{ o }}</option>}</select></div>
              <div><label class="lbl" for="ct">Container type</label>
                <select id="ct" name="type" class="inp" [(ngModel)]="f.type"><option value="">Select container type</option>@for (o of types; track o) {<option [value]="o">{{ o }}</option>}</select></div>
              <div><label class="lbl" for="it">Import type</label>
                <select id="it" name="importType" class="inp" [(ngModel)]="f.importType"><option value="">Select import type</option><option>FCL</option><option>LCL</option></select></div>
              <div><label class="lbl" for="igm">IGM number</label><input id="igm" name="igm" class="inp" [(ngModel)]="f.igm" placeholder="Enter IGM number, if available" /></div>
              <div><label class="lbl" for="itm">Item number</label><input id="itm" name="item" class="inp" [(ngModel)]="f.item" placeholder="Enter item number, if available" /></div>
              <div class="flex flex-wrap gap-6">
                <div><span class="lbl">Hazardous</span><div class="flex gap-2"><button type="button" class="opt" [class.on]="!f.hazardous" (click)="f.hazardous = false">No</button><button type="button" class="opt" [class.on]="f.hazardous" (click)="f.hazardous = true">Yes</button></div></div>
                <div><span class="lbl">On hold</span><div class="flex gap-2"><button type="button" class="opt" [class.on]="!f.onHold" (click)="f.onHold = false">No</button><button type="button" class="opt" [class.on]="f.onHold" (click)="f.onHold = true">Yes</button></div></div>
                <div><span class="lbl">Buffer</span><div class="flex gap-2"><button type="button" class="opt" [class.on]="!f.buffer" (click)="f.buffer = false">No</button><button type="button" class="opt" [class.on]="f.buffer" (click)="f.buffer = true">Yes</button></div></div>
              </div>
            </div>
          </section>

          <section class="border-t border-slate-100 p-6">
            <div class="step">Step 2</div><h2 class="text-lg font-extrabold text-[#0f2851]">Current yard location</h2>
            <p class="mt-1 text-[11px] text-slate-400">If known, enter where the container is physically located now. Leave all location fields blank when it is not known.</p>
            <div class="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div><label class="lbl" for="tm">Date / time <span class="req">*</span></label>
                <input id="tm" name="time" type="datetime-local" class="inp" [class.bad]="errors().time" [(ngModel)]="f.time" [max]="maxTime" />
                @if (errors().time) {<p class="err">{{ errors().time }}</p>}</div>
            </div>
            <div class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div><label class="lbl" for="ar">Area</label><input id="ar" name="area" class="inp uppercase" [(ngModel)]="f.area" placeholder="Area" /></div>
              <div><label class="lbl" for="co">Column</label><input id="co" name="column" class="inp" [(ngModel)]="f.column" placeholder="Column" /></div>
              <div><label class="lbl" for="ro">Row</label><input id="ro" name="row" class="inp" [(ngModel)]="f.row" placeholder="Row" /></div>
              <div><label class="lbl" for="he">Height</label><input id="he" name="height" class="inp" [(ngModel)]="f.height" placeholder="Height" /></div>
            </div>
            <div class="mt-4 sm:w-1/2 sm:pr-3"><label class="lbl" for="mc">Machine</label>
              <select id="mc" name="machine" class="inp" [(ngModel)]="f.machine"><option value="">Select machine</option>@for (m of machines; track m) {<option [value]="m">{{ m }}</option>}</select></div>
          </section>

          <section class="border-t border-slate-100 p-6">
            <div class="flex items-start justify-between"><div><div class="step">Step 3</div><h2 class="text-lg font-extrabold text-[#0f2851]">Truck &amp; trailer details</h2></div></div>
            <div class="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <div><label class="lbl" for="tr">Truck no. <span class="req">*</span></label><input id="tr" name="truck" class="inp uppercase" [class.bad]="errors().truck" [(ngModel)]="f.truck" placeholder="Enter truck number" />
                @if (errors().truck) {<p class="err">{{ errors().truck }}</p>}</div>
              <div><label class="lbl" for="dr">Driver name</label><input id="dr" name="driver" class="inp" [(ngModel)]="f.driver" placeholder="Enter driver name" /></div>
              <div><label class="lbl" for="tl">Trailer number</label><input id="tl" name="trailer" class="inp uppercase" [(ngModel)]="f.trailer" placeholder="Enter trailer number" /></div>
              <div><label class="lbl" for="sl">Seal no.</label><input id="sl" name="seal" class="inp uppercase" [(ngModel)]="f.seal" placeholder="Enter seal number, if available" /></div>
              <div class="sm:col-span-2"><label class="lbl" for="nt">Notes</label><textarea id="nt" name="notes" class="inp h-20 py-2" [(ngModel)]="f.notes" placeholder="Optional notes"></textarea></div>
            </div>
          </section>

          <footer class="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 p-4">
            <button type="button" class="h-10 cursor-pointer rounded-lg border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-50" (click)="cancel()">Cancel</button>
            <button type="submit" class="h-10 cursor-pointer rounded-lg bg-brand px-5 text-sm font-bold text-white hover:bg-brand-dark disabled:opacity-60" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save gate-' + (dir() === 'IN' ? 'in' : 'out') }}</button>
          </footer>
        </form>
      </div>
    </div>
  `,
})
export class ManualEntryComponent {
  private readonly router = inject(Router);
  private readonly gate = inject(GateEventService);
  private readonly toast = inject(TaskNotifier);

  private readonly taskApi = inject(TaskApi);

  readonly sizes = ['20', '40', '45'];
  // Dropdown lists: loaded from the API, these fixed lists stay when a call fails or returns nothing.
  private readonly typeList = signal(['DC', 'HC', 'RF', 'OT', 'FR', 'TK', 'PL', 'VT', 'IN', 'BK']);
  private readonly machineList = signal(['RS-01', 'RS-05', 'RS-07', 'RTG-01', 'RTG-02', 'RTG-03', 'FLT-01', 'FLT-02']);
  private readonly movementList = signal<{ code: string; direction?: string }[]>(
    ['DROP IMPORT', 'DROP EXPORT', 'DROP EMPTY', 'PICKUP IMPORT', 'PICKUP EXPORT', 'PICKUP EMPTY'].map((code) => ({ code })),
  );
  get types(): string[] { return this.typeList(); }
  get machines(): string[] { return this.machineList(); }
  /** Gate-in types for IN, gate-out types for OUT: by the API's `direction`, else DROP = in and PICKUP = out. */
  readonly gateTypes = computed(() => {
    const want = this.dir();
    const dirOf = (m: { code: string; direction?: string }) => m.direction ?? (/^PICK|OUT/i.test(m.code) ? 'OUT' : /^DROP|IN/i.test(m.code) ? 'IN' : '');
    const list = this.movementList().filter((m) => !dirOf(m) || dirOf(m) === want).map((m) => m.code);
    return list.length ? list : this.movementList().map((m) => m.code);
  });
  readonly dir = signal<Direction>('IN');

  constructor() {
    this.gate.getReferenceList('movement-types').subscribe({ next: (l) => { if (l.length) this.movementList.set(l); }, error: () => undefined });
    this.gate.getReferenceList('container-types').subscribe({ next: (l) => { if (l.length) this.typeList.set(l.map((x) => x.code)); }, error: () => undefined });
    // Machine: the equipment master on the yard-ops API.
    this.taskApi.equipment().subscribe({ next: (l) => { const codes = l.map((e) => e.code).filter(Boolean); if (codes.length) this.machineList.set(codes); }, error: () => undefined });
  }
  readonly saving = signal(false);
  readonly errors = signal<Partial<Record<'containerNo' | 'time' | 'truck', string>>>({});
  f: Form = blank();
  get maxTime(): string { return localNow(); }

  /** The type list differs for gate-in and gate-out, so a chosen type is cleared on switch. */
  setDir(d: Direction): void {
    this.dir.set(d);
    this.f.gateType = '';
  }
  /** Optional extras: only the filled ones are sent. */
  private extras(): Record<string, unknown> {
    const f = this.f;
    const all: Record<string, unknown> = {
      gateType: f.gateType, containerType: f.type, importType: f.importType, igmNumber: f.igm.trim(), itemNumber: f.item.trim(),
      hazardous: f.hazardous || '', onHold: f.onHold || '', buffer: f.buffer || '', machine: f.machine, trailerNumber: f.trailer.trim().toUpperCase(),
      sealNo: f.seal.trim().toUpperCase(), notes: f.notes.trim(),
    };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== ''));
  }
  cancel(): void { void this.router.navigate(['/gate-events']); }

  save(): void {
    const f = this.f;
    const no = f.containerNo.trim().toUpperCase();
    const e: ReturnType<typeof this.errors> = {};
    if (!CONTAINER_NO.test(no)) e.containerNo = 'Use 4 letters and 7 digits, e.g. ABCD1234567.';
    if (!f.time) e.time = 'Enter the date and time.';
    else if (new Date(f.time).getTime() > Date.now()) e.time = 'Time cannot be in the future.';
    if (!f.truck.trim()) e.truck = 'Truck number is required.'; // the gate API refuses an event without one (400)
    this.errors.set(e);
    if (Object.keys(e).length) return void this.toast.show('Please fix the highlighted fields.', 'error');

    // POST /gate/events body: the one container goes in both `Containers` and `container`, as the API schema has both.
    const container = {
      ContainerNumber: no, ContainerNumberConfidence: 1, Size: `${f.size}FT`, Images: [], damageFlag: f.damaged,
      location: [f.area, f.column, f.row, f.height].map((x) => x.trim().toUpperCase()).filter(Boolean).join('-') || null,
      ...this.extras(),
    };
    const req: GateEventCaptureRequest = {
      VisitId: `MAN-${Date.now()}`,
      EventType: this.dir(),
      DeviceId: 'MANUAL',
      CapturedAt: new Date(f.time).toISOString(),
      Containers: [container],
      container,
      Truck: { TruckNumber: f.truck.trim().toUpperCase() || null },
      Driver: { DriverName: f.driver.trim() || null },
    };
    this.saving.set(true);
    this.gate.captureGateEvent(req).subscribe({
      next: () => {
        this.toast.show(`Manual gate-${this.dir() === 'IN' ? 'in' : 'out'} recorded for ${no}.`);
        void this.router.navigate(['/gate-events']);
      },
      error: (err) => {
        this.saving.set(false);
        // The gate puts the reason in `detail` (e.g. "Truck number is required."); apiError keeps plain reasons, hides codes / system text.
        const why = apiError(err, '') || 'Please check the entered information.';
        this.toast.show(`The gate entry could not be saved. ${why}`, 'error');
      },
    });
  }
}
