import { typeName } from 'app/features/tasks/task-models';
import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { filter, map } from 'rxjs';
import { LocalizationService } from 'app/core/services/localization.service';
import { slotLabel } from 'app/features/yard-map/yard-map.service';
import { TaskApi } from 'app/features/tasks/task-api';
import { TaskRealtimeEvents } from 'app/features/tasks/task-realtime-events';
import { Task, TaskStore } from 'app/features/tasks/task-store';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OperatorStore, STARTABLE, hhmm, stamp } from '../operator.store';
import { OperatorPrefs } from '../operator-prefs';
import { YardMapComponent } from 'app/features/yard-map/yard-map.component';
import { MapFullscreenComponent } from 'app/shared/components/atoms/map-fullscreen/map-fullscreen.component';
import { RouteLayerComponent } from '../route-layer.component';
import { TierElevationComponent } from 'app/features/yard-map/components/tier-elevation.component';
import { TranslatePipe } from 'app/shared/pipes';

/** Operator steps and the status each sends: Started = Assigned, Pickup = In Progress, Drop = Completed. */
const STEP_KEYS = ['TASKS.START', 'OPERATOR.DROP'];

/** Screens 04-06: guided execution (route map, OCR + sensor pickup check, RTK drop sign-off). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'op-task-exec',
  imports: [YardMapComponent, RouteLayerComponent, RouterLink, TierElevationComponent, MapFullscreenComponent, TranslatePipe],
  template: `
    @if (task(); as t) {
      <div class="exec" [class.nomap]="!show('map')">
        <!-- Top strip: task id | container | Pickup -> Drop, and the Details / History / Stack Details panels -->
        <section class="op-card strip">
          <button type="button" class="op-back" (click)="back()" [attr.aria-label]="'COMMON.BACK' | translate" [title]="'COMMON.BACK' | translate"><span class="material-icons">arrow_back</span></button>
          <span class="tid">{{ t.id }}</span>
          @if (s.chainOf(t).length > 1) {<span class="op-chip blue" [title]="'OPERATOR.STEP_OF_CASCADING' | translate">{{ s.stepName(t) }}</span>}
          <span class="sep"></span>
          <div class="cbox">
            <b class="cid op-mono">{{ t.container }}</b>
            @if (row('d.idLine') || row('d.priority') || row('d.count')) {
              <small class="op-muted">
                @if (row('d.idLine')) {{{ typeName(t.type) }} &middot; {{ 'OPERATOR.DUE' | translate }} {{ time(t.due) }}}
                @if (row('d.priority')) { &middot; <span [class]="'pri ' + t.priority.toLowerCase()">{{ t.priority }}</span>}
                @if (row('d.count')) { &middot; {{ 'OPERATOR.TASK_N_OF_TOTAL' | translate:{ n: index() + 1, total: s.pending().length } }}}
              </small>
            }
          </div>
          <span class="sep"></span>
          <div class="route">
            <span class="material-icons pin pick">location_on</span><span class="op-label">{{ 'OPERATOR.PICKUP' | translate }}:</span><b>{{ slot(t.source, t.containerSize) }}</b>
            <span class="material-icons arrow">arrow_forward</span>
            <span class="material-icons pin drop">location_on</span><span class="op-label">{{ 'OPERATOR.DROP' | translate }}:</span><b>{{ slot(t.dest, t.containerSize) }}</b>
          </div>
          @if (panels().length) {
            <div class="pbtns">
              @for (x of panels(); track x[0]) {
                <button type="button" class="op-icon" [class.on]="panel() === x[0]" (click)="panel.set(panel() === x[0] ? '' : x[0])" [title]="x[2] | translate" [attr.aria-label]="x[2] | translate" [attr.aria-pressed]="panel() === x[0]"><span class="material-icons">{{ x[1] }}</span></button>
              }
            </div>
          }
        </section>

        <!-- Map with the route; Details / History / Stack Details open over its left side -->
        <section class="mapwrap">
          @if (show('map')) {
            <div class="mapbox" #box><app-yard-map #ym /><op-route-layer [yard]="ym" [source]="slot(t.source, t.containerSize)" [dest]="slot(t.dest, t.containerSize)" [stage]="stage()" /><app-map-fullscreen [target]="box" /></div>
          }
          @if (panel()) {
            <div class="op-card over">
              <div class="op-row op-between"><b>{{ panelTitle() | translate }}</b><button type="button" class="x" (click)="panel.set('')" [attr.aria-label]="'COMMON.CLOSE' | translate"><span class="material-icons">close</span></button></div>
              @switch (panel()) {
                @case ('details') {
                  <dl class="meta">
                    @if (row('d.equipment')) {<dt>{{ 'TASKS.EQUIPMENT' | translate }}</dt><dd>{{ t.equipment || '-' }}</dd>}
                    @if (row('d.operator')) {<dt>{{ 'TASKS.OPERATOR' | translate }}</dt><dd>{{ t.operator }}</dd>}
                    @if (row('d.site')) {<dt>{{ 'TASKS.SITE' | translate }}</dt><dd>{{ t.site || '-' }}</dd>}
                    @if (row('d.sla')) {<dt>{{ 'TASKS.SLA' | translate }}</dt><dd>{{ t.sla }}</dd>}
                    @if (row('d.status')) {<dt>{{ 'TASKS.STATUS' | translate }}</dt><dd>{{ t.status }}</dd>}
                    @if (t.notes && row('d.notes')) { <dt>{{ 'TASKS.NOTES' | translate }}</dt><dd>{{ t.notes }}</dd> }
                  </dl>
                }
                @case ('history') {
                  <ol class="hist">
                    @for (e of history(); track $index) {
                      <li><span class="dot"></span><div><b>{{ e.text }}</b><small class="op-muted">{{ stamp(e.at) }}{{ e.by ? ' - ' + e.by : '' }}</small></div></li>
                    }
                  </ol>
                }
                @case ('stack') {
                  <!-- Same as Task Details > Stack Details: the Yard Map's Level / Tier Elevation card for the container's slot -->
                  <app-tier-elevation [no]="t.container" [slot]="t.status === 'Completed' ? t.dest : t.source" />
                }
              }
            </div>
          }
        </section>

        <!-- Bottom: step progress and the step buttons -->
        <section class="op-card bottom">
          @if (show('progress')) {
            <!-- Line: half filled while In Progress, full and glowing (with step 2 done) once Completed -->
            <ol class="steps" [attr.aria-label]="'OPERATOR.PROGRESS' | translate" [class.half]="t.status !== 'Completed' && step() === 1" [class.full]="t.status === 'Completed'">
              @for (n of steps; track n; let i = $index) {
                @let done = t.status === 'Completed' || i < step();
                <li [class.done]="done" [class.cur]="!done && !waitFor() && (canWork() || t.status !== 'Completed') && i === step()"><b>@if (done) {<span class="material-icons">check</span>} @else {{{ i + 1 }}}</b><span>{{ n | translate }}</span></li>
              }
            </ol>
          }
          @if (canWork()) {
            <div class="acts" [class.one]="!show('cancel')">
              <button class="op-btn navy big" [disabled]="step() !== 1 || checking()" (click)="checkDrop()"><span class="material-icons">sync_alt</span>{{ (checking() ? 'OPERATOR.CHECKING' : 'OPERATOR.CONFIRM_DROP') | translate }}</button>
              @if (show('cancel')) {<button class="op-btn danger big" (click)="cancel()"><span class="material-icons">close</span>{{ 'TASKS.CANCEL_TASK' | translate }}</button>}
            </div>
            <!-- Server status (GET /tasks/{id}/status, every 7 s); Confirm Drop completes only once it is Completed -->
            @if (step() === 1) {
              <p class="srv" [class.ok]="serverStatus() === 'Completed'">
                <span class="material-icons">{{ serverStatus() === 'Completed' ? 'check_circle' : 'hourglass_top' }}</span>
                @if (serverStatus() === 'Completed') { {{ 'OPERATOR.DROP_REPORTED' | translate }} }
                @else { {{ 'OPERATOR.CHECKING_EVERY_7S' | translate:{ status: serverStatus() || i18n.translate('TASKS.STATUS_IN_PROGRESS') } }} }
              </p>
            }
          } @else {
            <div class="notice" [class.hold]="t.status === 'On Hold'">
              <span class="material-icons">{{ t.status === 'On Hold' ? 'block' : waitFor() ? 'lock' : t.status === 'Completed' ? 'task_alt' : 'info' }}</span>
              @if (waitFor(); as w) {
                <div><b>{{ 'OPERATOR.STEP_LOCKED' | translate:{ step: s.stepName(t) } }}</b><p class="op-muted">{{ 'OPERATOR.COMPLETE_PREV_STEP' | translate:{ prevStep: s.stepName(w), id: w.id, container: w.container, status: w.status } }}</p></div>
                <button class="op-btn" disabled [title]="'OPERATOR.UNLOCKS_WHEN_PREV_DONE' | translate"><span class="material-icons">lock</span>{{ 'TASKS.START' | translate }}</button>
              } @else {
                <div><b>{{ t.status === 'On Hold' ? ('OPERATOR.MOVE_BLOCKED' | translate) : ('OPERATOR.TASK_STATUS_TITLE' | translate:{ status: t.status }) }}</b><p class="op-muted">{{ (t.status === 'On Hold' ? 'OPERATOR.ON_HOLD_CANNOT_MOVE' : t.status === 'Completed' ? 'OPERATOR.THIS_STEP_DONE' : 'OPERATOR.NO_ACTIONS_AVAILABLE') | translate }}</p></div>
              }
              @if (t.status === 'On Hold') { <a class="op-btn danger" [routerLink]="['/stacker-operator/blocked', t.id]">{{ 'OPERATOR.VIEW_HOLD' | translate }}</a> }
            </div>
          }
        </section>
      </div>
    } @else { <p>{{ 'OPERATOR.TASK_NOT_FOUND' | translate }} <a routerLink="/stacker-operator/tasks">{{ 'OPERATOR.BACK_TO_TASKS' | translate }}</a></p> }
  `,
  styles: `
    /* Focus view like the tablet design: map edge to edge under the top bar (64px), task strip floating over it,
       steps + buttons docked at the bottom. Fixed, so the page padding and the operator header / bottom bar do not apply. */
    .exec { position: fixed; top: 64px; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; flex-direction: column; background: var(--inset); }
    .strip { position: absolute; top: 12px; left: 16px; right: 16px; z-index: 700; box-shadow: 0 6px 20px rgba(0, 0, 0, .18); }
    .exec.nomap .strip { position: static; margin: 12px 16px 0; }
    .strip { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; padding: 12px 18px; }
    .strip .op-back { width: 42px; height: 42px; }
    .tid { background: var(--blue); color: #fff; border-radius: 10px; padding: 8px 16px; font: 800 18px ui-monospace, Consolas, monospace; }
    .sep { width: 1px; align-self: stretch; background: var(--line); }
    .cbox { display: grid; gap: 2px; } .cid { font-size: 28px; font-weight: 900; color: var(--head); line-height: 1.1; }
    .pri.high, .pri.critical { color: var(--red); font-weight: 700; }
    .route { display: flex; align-items: center; gap: 6px; font-size: 16px; flex-wrap: wrap; } .route b { font-size: 24px; color: var(--head); margin-right: 6px; }
    .route .op-label { font-size: 16px; color: var(--text); font-weight: 600; } .pin { font-size: 30px; } .pin.pick { color: var(--blue); } .pin.drop { color: var(--red); }
    .route .arrow { color: var(--blue); font-size: 28px; margin: 0 10px; }
    .pbtns { margin-left: auto; display: flex; gap: 8px; } .pbtns .on { background: var(--blue); color: #fff; border-color: var(--blue); }
    .mapwrap { position: relative; flex: 1; min-height: 0; }
    .exec.nomap .mapwrap { padding: 12px 16px; overflow-y: auto; }
    .mapbox { position: absolute; inset: 0; }
    .mapbox app-map-fullscreen { top: 104px; right: 16px; } /* below the floating strip */
    .over { position: absolute; z-index: 600; top: 104px; left: 16px; bottom: 12px; width: min(380px, calc(100% - 32px)); overflow-y: auto; display: grid; align-content: start; gap: 10px; }
    .exec.nomap .over { position: static; width: auto; }
    .over .x { border: 0; background: transparent; color: var(--muted); cursor: pointer; }
    .meta { display: grid; grid-template-columns: auto 1fr; gap: 8px 14px; margin: 0; font-size: 14px; } .meta dt { color: var(--muted); } .meta dd { margin: 0; text-align: right; font-weight: 600; color: var(--head); }
    .bottom { display: grid; gap: 14px; padding: 14px 20px calc(14px + env(safe-area-inset-bottom)); border-radius: 18px 18px 0 0; border-bottom: 0; box-shadow: 0 -6px 20px rgba(0, 0, 0, .15); position: relative; z-index: 700; }
    .steps { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(2, 1fr); font-size: 16px; font-weight: 700; text-align: center; color: var(--muted); }
    .steps li { position: relative; display: grid; gap: 6px; justify-items: center; }
    .steps li:not(:last-child)::after { content: ''; position: absolute; top: 20px; left: calc(50% + 26px); width: calc(100% - 52px); height: 4px; border-radius: 2px; background: var(--line); }
    .steps li.done::after { background: var(--blue); }
    .steps.half li:first-child::after { background: linear-gradient(90deg, var(--blue) 50%, var(--line) 50%); }
    .steps.full li:first-child::after { background: var(--green); box-shadow: 0 0 10px 1px rgba(18, 161, 80, .55); }
    .steps.full .done b { background: var(--green); border-color: var(--green); box-shadow: 0 0 0 4px rgba(18, 161, 80, .2), 0 0 14px 2px rgba(18, 161, 80, .45); }
    .steps b { position: relative; z-index: 1; display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: var(--card); border: 3px solid var(--line); color: var(--muted); font-size: 18px; }
    .steps b .material-icons { font-size: 24px; }
    .steps .cur { color: var(--blue); } .steps .cur b { border-color: var(--blue); color: var(--blue); }
    .steps .done { color: var(--head); } .steps .done b { background: var(--blue); border-color: var(--blue); color: #fff; }
    .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .acts.one { grid-template-columns: 1fr; }
    .srv { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: rgba(217, 119, 6, .1); color: var(--orange); font-size: 14px; font-weight: 600; }
    .srv .material-icons { font-size: 20px; } .srv.ok { background: rgba(18, 161, 80, .12); color: var(--green); }
    .op-btn.big { min-height: 64px; font-size: 20px; border-radius: 12px; } .op-btn.big .material-icons { font-size: 28px; }
    .op-btn.navy { background: #2c5282; }
    .op-btn:disabled { opacity: .45; cursor: not-allowed; }
    .hist { list-style: none; margin: 0; padding: 0; display: grid; } .hist li { display: flex; gap: 12px; padding: 10px 0; position: relative; }
    .hist li:not(:last-child)::before { content: ''; position: absolute; left: 5px; top: 26px; bottom: -10px; width: 2px; background: var(--line); }
    .hist .dot { width: 12px; height: 12px; border-radius: 50%; background: var(--blue); margin-top: 4px; flex: none; } .hist b { display: block; color: var(--head); }
    .notice { display: flex; gap: 12px; align-items: center; } .notice .material-icons { font-size: 32px; color: var(--muted); } .notice.hold .material-icons { color: var(--red); } .notice div { flex: 1; }
    @media (max-width: 700px) { .acts { grid-template-columns: 1fr; } .cid { font-size: 22px; } .route b { font-size: 18px; } }
  `,
})
export class TaskExecComponent {
  readonly typeName = typeName;
  readonly slot = slotLabel;
  readonly s = inject(OperatorStore);
  readonly i18n = inject(LocalizationService);
  private readonly router = inject(Router);
  /** The task id in the URL; follows it when another step of a cascading chain is opened from the header. */
  private readonly id = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('id') ?? '')), { initialValue: '' });
  readonly task = computed(() => this.s.task(this.id()));
  readonly steps = STEP_KEYS;
  readonly stamp = stamp;
  private readonly route = inject(ActivatedRoute);
  private readonly prefs = inject(OperatorPrefs);
  /** Operator Settings > Task screen: sections and buttons switched on there. */
  show = (k: string) => this.prefs.shows('task', k);
  /** A row of the task card: shown when "Task card details" and that row's own switch are both on. */
  row = (k: string) => this.show('details') && this.show(k);
  /** At least one detail row is on (else there is no Details panel). */
  anyMeta = (t: Task) => ['d.equipment', 'd.operator', 'd.site', 'd.sla', 'd.status'].some((k) => this.row(k)) || (!!t.notes && this.row('d.notes'));
  /** Strip buttons that open a panel over the map: [key, icon, titleKey], those switched on in Settings. */
  readonly panels = computed(() => {
    const t = this.task();
    return ([['details', 'info', 'TASKS.TASK_DETAILS'], ['history', 'history', 'OPERATOR.PREF_HISTORY'], ['stack', 'view_in_ar', 'OPERATOR.PREF_STACK_DETAILS']] as const).filter((x) =>
      x[0] === 'details' ? !!t && this.anyMeta(t) : this.show(x[0] + 'Tab'),
    );
  });
  /** Open panel ('' = none, map only); ?tab=history|stack opens that one (links from the task list). */
  readonly panel = signal<'' | 'details' | 'history' | 'stack'>((['history', 'stack'] as const).find((x) => x === this.route.snapshot.queryParamMap.get('tab')) ?? '');
  readonly panelTitle = computed(() => this.panels().find((x) => x[0] === this.panel())?.[2] ?? '');
  /** Earlier step of the cascading task still to be completed: this step can be viewed, not worked on. */
  readonly waitFor = computed(() => {
    const t = this.task();
    // An earlier step of this cascading task, or a step of the operator's unfinished cascading task (finish that first).
    return t ? (this.s.waitingFor(t) ?? this.s.finishFirst(t)) : undefined;
  });
  readonly canWork = computed(() => STARTABLE.includes(this.task()?.status ?? 'Cancelled') && !this.waitFor());
  /** This task's own history: creation, then every status change. */
  readonly history = computed(() => {
    const t = this.task();
    if (!t) return [];
    const ev = [{ at: t.created, text: this.i18n.translate('OPERATOR.TASK_CREATED'), by: '' }, ...(t.log ?? []).map((e) => ({ at: e.at, text: e.from ? `${e.from} -> ${e.to}` : e.to, by: e.by ?? '' }))];
    return ev.sort((a, b) => b.at - a.at);
  });
  readonly time = hhmm;
  /**
   * Step to resume at, from the status: Assigned (Started) opens on Pickup, In Progress (Pickup done) on Drop. Follows the
   * status, so it is right also when the list loads after the page opens (e.g. straight after login).
   */
  readonly stage = linkedSignal({
    source: () => this.task()?.status ?? '',
    computation: (st) => ({ Assigned: 1, 'Arrived at Pickup': 1, 'In Progress': 2, 'Pickup Done': 2 } as Record<string, number>)[st] ?? 0,
  });
  readonly index = computed(() => Math.max(0, this.s.pending().findIndex((t) => t.id === this.task()?.id)));
  private readonly api = inject(TaskApi);
  private readonly store = inject(TaskStore);
  private readonly liveEvents = inject(TaskRealtimeEvents);
  readonly checking = signal(false);
  /** The task's status on the server (GET /tasks/{id}/status); '' until the first answer. */
  readonly serverStatus = signal<string>('');
  /** The "drop detected" popup was shown for this task (only once). */
  private asked = false;
  /** Task ID currently open in active work state (`canWork() && step() === 1`), so completion detection survives store refresh. */
  private workingTaskId = '';
  /** Task ID for which a SignalR-triggered `taskStatus` verification is currently in flight. */
  private checkingCompletionFor = '';

  constructor() {
    // Keep TaskStore fresh on live SignalR invalidations even if this screen is opened directly.
    this.store.watchLive().pipe(takeUntilDestroyed()).subscribe();
    // Direct SignalR completion event for the active task: verify authoritative status via REST and run autoDone once.
    this.liveEvents.invalidations$
      .pipe(
        filter((ev) => this.liveEvents.isCurrent(ev)),
        takeUntilDestroyed(),
      )
      .subscribe((ev) => {
        const t = this.task();
        if (!t || this.asked || this.checking() || ev.taskId !== t.id || ev.status?.toUpperCase() !== 'COMPLETED') return;
        if (this.workingTaskId !== t.id && !(this.canWork() && this.step() === 1)) return;
        if (!this.s.canOpen(t)) return;
        this.verifyAndAutoDone(t);
      });
    // The open panel was switched off in Settings: close it.
    effect(() => {
      const p = this.panel();
      if (p && !this.panels().some((x) => x[0] === p)) untracked(() => this.panel.set(''));
    });
    // Each task opened on this screen (first, or another step of the chain): fresh screen state, then open it.
    effect(() => {
      this.id();
      untracked(() => {
        this.serverStatus.set('');
        this.asked = false;
        this.workingTaskId = '';
        this.checkingCompletionFor = '';
        this.open();
        this.poll();
      });
    });
    // Authoritative store state transition: when the active task transitions to Completed after store refresh, trigger autoDone once.
    effect(() => {
      const t = this.task();
      if (!t || t.id !== this.id()) return;
      if (this.canWork() && this.step() === 1) {
        this.workingTaskId = t.id;
        return;
      }
      if (this.workingTaskId === t.id && t.status === 'Completed' && !this.asked && !this.checking() && this.s.canOpen(t)) {
        untracked(() => {
          this.asked = true;
          this.serverStatus.set('Completed');
          this.autoDone(t);
        });
      }
    });
  }

  /** Verifies server status once after a SignalR completion notification and completes the active task locally if Completed. */
  private verifyAndAutoDone(t: Task): void {
    if (this.checkingCompletionFor === t.id || this.asked) return;
    this.checkingCompletionFor = t.id;
    this.api.taskStatus(t.id).subscribe({
      next: (st) => {
        if (this.checkingCompletionFor === t.id) this.checkingCompletionFor = '';
        if (this.task()?.id !== t.id || this.asked) return;
        this.serverStatus.set(st);
        if (st === 'Completed') {
          this.asked = true;
          this.autoDone(t);
        }
      },
      error: () => {
        if (this.checkingCompletionFor === t.id) this.checkingCompletionFor = '';
      },
    });
  }

  /**
   * Asks the server for the task's status once, when the task is opened In Progress here (no repeats). Completed (the yard reported the drop): the task
   * is finished automatically (see autoDone).
   */
  private poll(): void {
    const t = this.task();
    if (!t || !this.canWork() || this.step() !== 1 || this.serverStatus() === 'Completed' || document.visibilityState !== 'visible') return;
    this.api.taskStatus(t.id).subscribe({
      next: (st) => {
        if (this.task()?.id !== t.id) return; // another task opened meanwhile
        this.serverStatus.set(st);
        if (st === 'Completed' && !this.asked) {
          this.asked = true;
          this.autoDone(t);
        }
      },
      error: () => undefined, // checked again when the task is opened again
    });
  }

  private open(): void {
    const t = this.task();
    const direct = this.route.snapshot.queryParamMap.has('tab');
    // Opened by link / URL: another operator's task is not shown.
    if (t && !this.s.canOpen(t)) { this.s.deny(t); void this.router.navigate(['/stacker-operator/tasks'], { queryParams: { tab: 'all' }, replaceUrl: true }); return; }
    if (t?.status === 'On Hold' && !direct) void this.router.navigate(['/stacker-operator/blocked', t.id], { replaceUrl: true });
    else if (t && STARTABLE.includes(t.status) && !direct && !this.s.waitingFor(t) && !this.s.finishFirst(t)) {
      // Opened with Start / Resume: In Progress under my name now (once), so only Confirm Drop is left. A locked step only opens to view.
      this.s.start(t);
      this.stage.set(2);
    }
  }

  /** Shown steps: 0 = Start (not started yet), 1 = Drop (In Progress). */
  readonly step = computed(() => (this.stage() >= 2 ? 1 : 0));



  /**
   * Status came back Completed: finished here without a question. A popup with no buttons says so and closes itself
   * after 5 s; then the next step of a cascading task opens, else the task list.
   */
  private autoDone(t: Task): void {
    const rest = this.s.stepsAfter(t); // before the list reloads without this step
    this.s.completedOnServer(t);
    const note = { icon: 'task_alt', tone: 'ok' as const, title: this.i18n.translate('OPERATOR.TASK_COMPLETED'), body: this.i18n.translate('OPERATOR.AUTO_DONE_BODY', { container: t.container, dest: t.dest, id: t.id }), actions: [] };
    this.s.confirm(note);
    setTimeout(() => {
      if (this.s.modal() === note) this.s.closeModal();
      if (this.task()?.id !== t.id) return; // the operator already moved on
      void this.router.navigate(rest.length ? ['/stacker-operator/task', rest[0].id] : ['/stacker-operator/tasks']);
    }, 5_000);
  }

  /**
   * Confirm Drop: asks GET /tasks/{id}/status once more. Completed: the task is finished. Anything else (In Progress): a
   * popup says it cannot be completed yet.
   */
  checkDrop(): void {
    const t = this.task();
    if (!t || this.checking()) return;
    this.checking.set(true);
    this.api.taskStatus(t.id).subscribe({
      next: (st) => {
        this.checking.set(false);
        this.serverStatus.set(st);
        if (st === 'Completed') return this.drop(true);
        this.s.confirm({ icon: 'hourglass_top', tone: 'warn', title: this.i18n.translate('OPERATOR.STATUS_IS_X', { status: st }), body: this.i18n.translate('OPERATOR.CANNOT_COMPLETE_YET', { id: t.id, status: st }), actions: [{ label: this.i18n.translate('COMMON.OK'), tone: 'primary' }] });
      },
      error: (e) => {
        this.checking.set(false);
        this.s.fail(e);
      },
    });
  }

  /** Finishes the task here. onServer: the server already has it Completed, so no complete call is sent. */
  drop(onServer = false): void {
    this.asked = true;
    const t = this.task()!;
    const rest = this.s.stepsAfter(t); // before complete(): the list still shows this step as open
    if (onServer) this.s.completedOnServer(t);
    else this.s.complete(t);
    // A step of a cascading task: the only way on is the next step of the same task, until the Main task is done.
    if (rest.length) {
      const n = rest[0];
      return this.s.confirm({
        icon: 'check_circle', tone: 'ok', title: this.i18n.translate('OPERATOR.STEP_COMPLETE', { step: this.s.stepName(t) }),
        body: this.i18n.translate(rest.length === 1 ? 'OPERATOR.STEP_COMPLETE_BODY_ONE' : 'OPERATOR.STEP_COMPLETE_BODY_OTHER', { container: t.container, dest: t.dest, nextStep: this.s.stepName(n), nextContainer: n.container, source: n.source, nextDest: n.dest, count: rest.length }),
        actions: [{ label: this.i18n.translate('OPERATOR.CONTINUE_STEP', { step: this.s.stepName(n) }), run: () => void this.router.navigate(['/stacker-operator/task', n.id]) }],
      });
    }
    const next = this.s.pending().find((x) => x.id !== t.id && STARTABLE.includes(x.status) && !this.s.chainOf(t).some((y) => y.id === x.id));
    this.s.confirm({ icon: 'check_circle', tone: 'ok', title: this.i18n.translate(this.s.chainOf(t).length > 1 ? 'OPERATOR.CASCADING_TASK_COMPLETE' : 'OPERATOR.TASK_COMPLETE'), body: this.i18n.translate('OPERATOR.MOVED_TO', { container: t.container, dest: t.dest }), actions: [...(next ? [{ label: this.i18n.translate('OPERATOR.NEXT_TASK'), run: () => void this.router.navigate(['/stacker-operator/task', next.id]) }] : []), { label: this.i18n.translate('OPERATOR.BACK_TO_TASKS_BTN'), tone: 'ghost' as const, run: () => void this.router.navigate(['/stacker-operator/tasks']) }] });
  }

  private readonly location = inject(Location);
  /** Previous screen when there is one in the app, else the task list. */
  back(): void {
    if ((history.state?.navigationId ?? 0) > 1) return this.location.back();
    void this.router.navigate(['/stacker-operator/tasks']);
  }

  cancel(): void {
    this.s.confirm({ icon: 'warning', tone: 'danger', title: this.i18n.translate('OPERATOR.CANCEL_TASK_CONFIRM_TITLE'), body: this.i18n.translate('OPERATOR.CANCEL_TASK_CONFIRM_BODY'), actions: [{ label: this.i18n.translate('OPERATOR.YES_CANCEL_TASK'), tone: 'danger', run: () => { this.s.release(this.task()!); void this.router.navigate(['/stacker-operator/tasks']); } }, { label: this.i18n.translate('OPERATOR.KEEP_WORKING'), tone: 'ghost' }] });
  }
}
