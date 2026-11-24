import { Component, DestroyRef, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { CameraScanComponent } from '../camera-scan.component';
import { TaskApi } from 'app/features/tasks/task-api';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OperatorStore, STARTABLE, hhmm, stamp } from '../operator.store';
import { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { MapFullscreenComponent } from 'app/shared/components/map-fullscreen/map-fullscreen.component';
import { RouteLayerComponent } from '../route-layer.component';
import { StackViewComponent } from 'app/features/tasks/dialogs/task-stack';

const STEPS = ['Go to Pickup', 'Pick Container', 'Move to Destination', 'Drop Container'];

/** Screens 04-06: guided execution (route map, OCR + sensor pickup check, RTK drop sign-off). */
@Component({
  selector: 'op-task-exec',
  imports: [CameraScanComponent, YardMapComponent, RouteLayerComponent, RouterLink, StackViewComponent, MapFullscreenComponent],
  template: `
    @if (task(); as t) {
      <div class="exec">
        <!-- Left: task information and the current step -->
        <section class="info">
          <div class="op-card">
            <div class="op-row op-between">
              <span class="op-chip">Task {{ index() + 1 }} of {{ s.pending().length }}</span>
              <span class="op-chip" [class]="'op-chip ' + t.priority.toLowerCase()">{{ t.priority }} Priority</span>
            </div>
            <h2 class="cid op-mono">{{ t.container }}</h2>
            <p class="op-muted">{{ t.id }} &middot; {{ t.type }} &middot; Due {{ time(t.due) }}</p>
            <div class="op-grid c2 co">
              <div class="pt"><span class="op-label">Pickup</span><b>{{ slot(t.source, t.containerSize) }}</b></div>
              <div class="pt"><span class="op-label">Destination</span><b>{{ slot(t.dest, t.containerSize) }}</b></div>
            </div>
            <dl class="meta">
              <dt>Equipment</dt><dd>{{ t.equipment || '-' }}</dd>
              <dt>Operator</dt><dd>{{ t.operator }}</dd>
              <dt>Site</dt><dd>{{ t.site || '-' }}</dd>
              <dt>SLA</dt><dd>{{ t.sla }}</dd>
              <dt>Status</dt><dd>{{ t.status }}</dd>
              @if (t.notes) { <dt>Notes</dt><dd>{{ t.notes }}</dd> }
            </dl>
          </div>

          <div class="tabs3" role="tablist">
            @for (x of tabs; track x[0]) {
              <button type="button" role="tab" [attr.aria-selected]="tab() === x[0]" [class.on]="tab() === x[0]" (click)="tab.set(x[0])"><span class="material-icons">{{ x[1] }}</span>{{ x[2] }}</button>
            }
          </div>

          @if (tab() === 'scan') {
            <div class="op-card tcard">
              <table class="gtable">
                <thead><tr><th>Time</th><th>Action</th><th>Type</th><th>Status</th></tr></thead>
                <tbody>
                  @for (r of scans(); track $index) {
                    <tr><td>{{ r.time }}</td><td><span [class]="'pill ' + (r.action === 'Pick Up' ? 'blue' : r.action === 'Drop' ? 'green' : 'amber')">{{ r.action }}</span></td><td>{{ r.type }}</td><td><span [class]="'pill ' + (r.ok ? 'green' : 'red')">{{ r.ok ? 'Verified' : 'Failed' }}</span></td></tr>
                  } @empty { <tr><td colspan="4" class="empty">No scans for this task yet.</td></tr> }
                </tbody>
              </table>
            </div>
          } @else if (tab() === 'history') {
            <ol class="op-card hist">
              @for (e of history(); track $index) {
                <li><span class="dot"></span><div><b>{{ e.text }}</b><small class="op-muted">{{ stamp(e.at) }}{{ e.by ? ' - ' + e.by : '' }}</small></div></li>
              }
            </ol>
          } @else if (tab() === 'stack') {
            <div class="op-card tcard"><app-stack-view [no]="task()?.container ?? ''" [dest]="task()?.dest ?? ''" [planner]="false" /></div>
          } @else if (!canWork()) {
            <div class="op-card notice" [class.hold]="t.status === 'On Hold'">
              <span class="material-icons">{{ t.status === 'On Hold' ? 'block' : 'info' }}</span>
              <div><b>{{ t.status === 'On Hold' ? 'Move blocked' : 'Task ' + t.status }}</b><p class="op-muted">{{ t.status === 'On Hold' ? 'This container is on hold and cannot be moved.' : 'No actions are available for this task.' }}</p></div>
              @if (t.status === 'On Hold') { <a class="op-btn danger" [routerLink]="['/stacker-operator/blocked', t.id]">View hold</a> }
            </div>
          } @else {
          <ol class="op-card steps" aria-label="Progress">
            @for (n of steps; track n; let i = $index) {
              <li [class.done]="i < stage()" [class.cur]="i === stage()"><b>{{ i < stage() ? '✓' : i + 1 }}</b><span>{{ n }}</span></li>
            }
          </ol>

          <div class="op-card">
            @switch (stage()) {
              @case (1) {
                <span class="op-label">Pick container: OCR &amp; sensor check</span>
                <p class="op-row op-between ocr"><span>Container read</span><b class="op-mono">{{ verified() ? t.container : '--' }}</b></p>
                <p class="op-row op-between"><span>OCR confidence</span><b>{{ verified() ? '95%' : '--' }}</b></p>
                <ul class="checks">
                  @for (c of checks(); track c[0]) { <li [class.ok]="verified()"><span class="material-icons">{{ verified() ? 'check_circle' : 'radio_button_unchecked' }}</span><span>{{ c[0] }}</span><b>{{ c[1] }}</b></li> }
                </ul>
                @if (scanBlocked()) { <p class="op-muted">Scan blocked: no yard event for {{ t.container }}.</p> }
                <div class="op-grid c2">
                  <button class="op-btn ghost" [disabled]="checking() || verified() || scanBlocked()" (click)="openCamera()"><span class="material-icons">photo_camera</span> {{ checking() ? 'Checking...' : 'Scan Container' }}</button>
                  <button class="op-btn green" [disabled]="!verified()" (click)="confirmPickup()">Confirm Pickup{{ verified() ? ' (' + left() + 's)' : '' }}</button>
                </div>
              }
              @case (3) {
                <span class="op-label">Drop: RTK destination match</span>
                <p class="op-row op-between ocr"><span>Expected</span><b>{{ slot(t.dest, t.containerSize) }}</b></p>
                <p class="op-row op-between"><span>Current (RTK)</span><b>{{ slot(t.dest, t.containerSize) }}</b></p>
                <p class="op-row op-between"><span>Accuracy</span><b>&plusmn;{{ gps() }} m</b></p>
                <ul class="checks">
                  @for (c of dropChecks; track c[0]) { <li class="ok"><span class="material-icons">check_circle</span><span>{{ c[0] }}</span><b>{{ c[1] }}</b></li> }
                </ul>
                <div class="op-grid c2">
                  <button class="op-btn ghost" (click)="recheck()">Re-check RTK</button>
                  <button class="op-btn green" [disabled]="gps() > 0.4" (click)="drop()">Confirm Drop</button>
                </div>
              }
              @default {
                <span class="op-label">{{ steps[stage()] }}</span>
                <div class="guide">
                  <span>Follow route to {{ stage() === 0 ? 'pickup' : 'destination' }} location<br /><b>{{ stage() === 0 ? '120 m ahead' : '80 m ahead' }}</b></span>
                </div>
                @if (stage() === 2 && dropBlocked()) { <p class="op-muted">Drop blocked: no yard event for {{ t.container }}.</p> }
                <button class="op-btn green block" [disabled]="stage() === 2 && (checking() || dropBlocked())" (click)="arrived()">{{ stage() === 0 ? 'Arrived at Pickup' : checking() ? 'Checking...' : 'Confirm Drop' }}</button>
              }
            }
          </div>
          <button class="op-btn ghost block" (click)="cancel()">Cancel Task</button>
          }
        </section>

        <!-- Right: yard map follows the current step -->
        <section class="op-card mapcol">
          <div class="op-row op-between"><span class="op-label">Yard map &middot; {{ steps[stage()] }}</span><span class="op-chip blue">Pickup {{ slot(t.source, t.containerSize) }} &rarr; Drop {{ slot(t.dest, t.containerSize) }}</span></div>
          <div class="mapbox" #box><app-yard-map #ym /><op-route-layer [yard]="ym" [source]="slot(t.source, t.containerSize)" [dest]="slot(t.dest, t.containerSize)" [stage]="stage()" /><app-map-fullscreen [target]="box" /></div>
        </section>
      </div>

      @if (camera()) {
        <op-camera-scan [container]="task()?.container ?? ''" [iso]="task()?.type ?? ''" (use)="useReading()" (close)="camera.set(false)" />
      }
    } @else { <p>Task not found. <a routerLink="/stacker-operator/tasks">Back to tasks</a></p> }
  `,
  styles: `
    .exec { display: grid; gap: 16px; grid-template-columns: 1fr; align-items: start; }
    @media (min-width: 1024px) { .exec { grid-template-columns: minmax(340px, 440px) 1fr; } .mapcol { position: sticky; top: 80px; } .mapbox { height: calc(100vh - 220px); min-height: 640px; } }
    .info { display: grid; gap: 12px; } .meta { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 12px 0 0; font-size: 13px; } .meta dt { color: var(--muted); } .meta dd { margin: 0; text-align: right; font-weight: 600; color: var(--head); }
    .cid { font-size: 26px; font-weight: 800; color: var(--head); margin: 12px 0 2px; }
    .co { margin-top: 12px; } .pt { display: grid; gap: 2px; background: var(--inset); border-radius: 10px; padding: 10px; } .pt b { font-size: 16px; color: var(--head); }
    .steps { list-style: none; margin: 0; display: grid; grid-template-columns: repeat(4, 1fr); font-size: 11px; text-align: center; color: var(--muted); }
    .steps li { position: relative; display: grid; gap: 6px; justify-items: center; }
    .steps li:not(:last-child)::after { content: ''; position: absolute; top: 15px; left: calc(50% + 20px); width: calc(100% - 40px); height: 3px; border-radius: 2px; background: var(--line); }
    .steps li.done::after { background: var(--blue); }
    .steps b { position: relative; z-index: 1; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--card); border: 2px solid var(--line); color: var(--muted); font-size: 14px; }
    .steps .cur { color: var(--blue); font-weight: 700; } .steps .cur b { border-color: var(--blue); color: var(--blue); box-shadow: 0 0 0 4px color-mix(in srgb, var(--blue) 20%, transparent); }
    .steps .done { color: var(--head); } .steps .done b { background: var(--blue); border-color: var(--blue); color: #fff; }
    .mapbox { position: relative; border-radius: 12px; overflow: hidden; }
    .mapcol { display: grid; gap: 10px; } .mapbox { height: 520px; }
    .guide { margin: 10px 0 12px; background: var(--blue); color: #fff; border-radius: 12px; padding: 14px 16px; font-size: 16px; } .guide b { font-size: 26px; }
    .ocr { margin-top: 8px; }
    .tabs3 { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; background: var(--card); }
    .tabs3 button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; border: 0; background: transparent; color: var(--muted); font: 700 13px Inter, sans-serif; cursor: pointer; }
    .tabs3 button.on { background: var(--blue); color: #fff; } .tabs3 .material-icons { font-size: 18px; }
    .tcard { padding: 0; overflow-x: auto; }
    .gtable { width: 100%; border-collapse: collapse; text-align: center; font-size: 12px; }
    .gtable th { background: var(--inset); color: var(--head); font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; padding: 12px; border-bottom: 1px solid var(--line); }
    .gtable td { padding: 11px 12px; border-top: 1px solid var(--line); } .gtable .empty { padding: 28px; color: var(--muted); }
    .pill { display: inline-flex; border: 1px solid; border-radius: 6px; padding: 2px 10px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .pill.blue { color: #1d4ed8; background: #eff6ff; border-color: #bfdbfe; } .pill.green { color: #047857; background: #ecfdf5; border-color: #a7f3d0; }
    .pill.amber { color: #b45309; background: #fffbeb; border-color: #fde68a; } .pill.red { color: #be123c; background: #fff1f2; border-color: #fecdd3; }
    .hist { list-style: none; margin: 0; display: grid; } .hist li { display: flex; gap: 12px; padding: 10px 0; position: relative; }
    .hist li:not(:last-child)::before { content: ''; position: absolute; left: 5px; top: 26px; bottom: -10px; width: 2px; background: var(--line); }
    .hist .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--blue); margin-top: 4px; flex: none; } .hist b { display: block; color: var(--head); }
    .notice { display: flex; gap: 12px; align-items: center; } .notice .material-icons { font-size: 32px; color: var(--muted); } .notice.hold { border-color: var(--red); } .notice.hold .material-icons { color: var(--red); } .notice div { flex: 1; }
    .checks { list-style: none; padding: 0; margin: 10px 0 14px; display: grid; gap: 8px; } .checks li { display: flex; align-items: center; gap: 8px; color: var(--muted); } .checks li b { margin-left: auto; color: var(--text); } .checks li.ok .material-icons { color: var(--green); }
  `,
})
export class TaskExecComponent {
  readonly slot = slotLabel;
  readonly s = inject(OperatorStore);
  private readonly router = inject(Router);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';
  readonly task = computed(() => this.s.task(this.id));
  readonly steps = STEPS;
  readonly stamp = stamp;
  private readonly route = inject(ActivatedRoute);
  readonly tabs = [['task', 'play_circle', 'Task'], ['scan', 'qr_code_scanner', 'Scans'], ['history', 'history', 'History'], ['stack', 'view_in_ar', 'Stack Details']] as const;
  readonly tab = signal<'task' | 'scan' | 'history' | 'stack'>((['scan', 'history', 'stack'] as const).find((x) => x === this.route.snapshot.queryParamMap.get('tab')) ?? 'task');
  readonly canWork = computed(() => STARTABLE.includes(this.task()?.status ?? 'Cancelled'));
  /** Scans of this task's container. */
  readonly scans = computed(() => this.s.scans().filter((r) => r.container === this.task()?.container));
  /** This task's own history: creation, then every status change. */
  readonly history = computed(() => {
    const t = this.task();
    if (!t) return [];
    const ev = [{ at: t.created, text: 'Task created', by: '' }, ...(t.log ?? []).map((e) => ({ at: e.at, text: e.from ? `${e.from} -> ${e.to}` : e.to, by: e.by ?? '' }))];
    return ev.sort((a, b) => b.at - a.at);
  });
  readonly time = hhmm;
  /**
   * Step to resume at: a task already Arrived at Pickup opens on the scan, Pickup Done on the move. Follows the status, so
   * it is right also when the list loads after the page opens (e.g. straight after login).
   */
  readonly stage = linkedSignal({ source: () => this.task()?.status ?? '', computation: (st) => ({ 'Arrived at Pickup': 1, 'Pickup Done': 2 } as Record<string, number>)[st] ?? 0 });
  readonly verified = signal(false);
  readonly gps = signal(0.4);
  readonly index = computed(() => Math.max(0, this.s.pending().findIndex((t) => t.id === this.task()?.id)));
  readonly checks = computed(() => [['RTK GPS', this.task()?.source ?? ''], ['Height Sensor', '8.6 m'], ['Inclinometer', '0.2° Level'], ['Door', 'Closed'], ['Hazard', 'None']]);
  readonly dropChecks = [['Container ID Match', '95%'], ['Correct Destination', '100%'], ['Position Accuracy', '±0.4 m'], ['Height & Level', 'OK'], ['No Obstructions', 'Clear']];
  private readonly api = inject(TaskApi);
  readonly checking = signal(false);
  /** Set when the operator answers No to "continue without a yard event": Scan Container stays disabled. */
  readonly scanBlocked = signal(false);
  /** Seconds left to press Confirm Pickup; at 0 the pickup is confirmed automatically. */
  readonly left = signal(30);
  private timer?: ReturnType<typeof setInterval>;

  // ---- camera screen (Scan Container): op-camera-scan
  readonly camera = signal(false);
  private lowGpsShown = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
    const t = this.task();
    const direct = this.route.snapshot.queryParamMap.has('tab');
    // Opened by link / URL: another operator's task is not shown.
    if (t && !this.s.canOpen(t)) { this.s.deny(t); void this.router.navigate(['/stacker-operator/tasks'], { queryParams: { tab: 'all' }, replaceUrl: true }); return; }
    if (t?.status === 'On Hold' && !direct) void this.router.navigate(['/stacker-operator/blocked', t.id], { replaceUrl: true });
    else if (t && STARTABLE.includes(t.status) && !direct) this.s.start(t);
  }

  /** Go to Pickup / Move to Destination done. Reaching the pickup sets the task to Arrived at Pickup. */
  arrived(): void {
    if (this.stage() === 2) return this.checkDrop();
    this.s.step(this.task()!, 'Arrived at Pickup');
    this.stage.set(1);
  }

  /** Set when the operator answers No at the destination: Confirm Drop stays disabled. */
  readonly dropBlocked = signal(false);
  /**
   * Confirm Drop (Drop Container): checks GET /yard-events for the container. There: the task is completed.
   * Not there: Yes completes it anyway, No blocks the button.
   */
  private checkDrop(): void {
    const t = this.task();
    if (!t || this.checking()) return;
    this.checking.set(true);
    this.api.hasYardEvent(t.container).subscribe({
      next: (found) => {
        this.checking.set(false);
        if (found) return this.drop();
        this.askWithoutEvent(t.container, 'Drop the container at the destination and try again.', () => this.drop(), () => this.dropBlocked.set(true));
      },
      error: (e) => {
        this.checking.set(false);
        this.s.fail(e);
      },
    });
  }
  /** Container scanned and confirmed: the task becomes Pickup Done. */
  confirmPickup(): void {
    clearInterval(this.timer);
    this.s.step(this.task()!, 'Pickup Done');
    this.stage.set(2);
  }

  /** No yard event for the container: Yes goes on to the next step (Pickup Done), No blocks Scan Container. */
  private askWithoutEvent(container: string, hint: string, yes: () => void, no: () => void): void {
    this.s.confirm({
      icon: 'report', tone: 'warn', title: 'No yard event found',
      body: `No yard event for ${container} yet. ${hint} Do you still want to continue?`,
      actions: [
        { label: 'Yes', tone: 'primary', run: yes },
        { label: 'No', tone: 'ghost', run: no },
      ],
    });
  }

  /** Scan Container: opens the camera screen. */
  openCamera(): void {
    this.camera.set(true);
  }
  useReading(): void {
    this.camera.set(false);
    this.check();
  }

  /**
   * After the camera read: checks GET /yard-events for this container. Not there: nothing changes. There: Confirm Pickup is
   * enabled for 30 s; pressed in time or not, the task becomes Pickup Done (automatically when the 30 s run out).
   */
  check(): void {
    const t = this.task();
    if (!t || this.checking()) return;
    this.checking.set(true);
    this.api.hasYardEvent(t.container).subscribe({
      next: (found) => {
        this.checking.set(false);
        if (!found) return this.askWithoutEvent(t.container, 'Scan again when the container is on the spreader.', () => this.stage() === 1 && this.confirmPickup(), () => this.scanBlocked.set(true));
        this.verified.set(true);
        this.left.set(30);
        clearInterval(this.timer);
        this.timer = setInterval(() => {
          this.left.update((n) => n - 1);
          if (this.left() <= 0 && this.stage() === 1) this.confirmPickup();
        }, 1000);
      },
      error: (e) => {
        this.checking.set(false);
        this.s.fail(e);
      },
    });
  }

  recheck(): void {
    if (this.lowGpsShown) return void this.gps.set(0.4);
    this.lowGpsShown = true;
    this.gps.set(2.8);
    this.s.confirm({ icon: 'gps_not_fixed', tone: 'warn', title: 'Low GPS Confidence', body: 'RTK accuracy is ±2.8 m, outside the ±0.4 m tolerance. Hold position until the fix improves.', actions: [{ label: 'Wait for Fix', run: () => this.gps.set(0.4) }] });
  }

  drop(): void {
    const t = this.task()!;
    this.s.complete(t);
    const next = this.s.pending().find((x) => x.id !== t.id && STARTABLE.includes(x.status));
    this.s.confirm({ icon: 'check_circle', tone: 'ok', title: 'Task Complete', body: `${t.container} moved to ${t.dest}.`, actions: [...(next ? [{ label: 'Next Task', run: () => void this.router.navigate(['/stacker-operator/task', next.id]) }] : []), { label: 'Back to Tasks', tone: 'ghost' as const, run: () => void this.router.navigate(['/stacker-operator/tasks']) }] });
  }

  cancel(): void {
    this.s.confirm({ icon: 'warning', tone: 'danger', title: 'Cancel Task?', body: 'The task returns to the queue and this progress is lost.', actions: [{ label: 'Yes, Cancel Task', tone: 'danger', run: () => { this.s.release(this.task()!); void this.router.navigate(['/stacker-operator/tasks']); } }, { label: 'Keep Working', tone: 'ghost' }] });
  }
}
