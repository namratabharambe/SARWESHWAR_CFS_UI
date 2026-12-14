import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap, tap } from 'rxjs';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { BackLinkComponent } from '../../dialogs/task-header';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { Container, SettingsStore, TaskStore, TPriority, apiError, typeName } from '../../task-store';
import { CascadeStep, LinkedTaskItem, LinkedTasksRequest, TaskApi, asList, pick, sizeFt } from '../../task-api';
import { Alt } from '../../task-models';
import { ContainerSearch, Found, isGatedOut } from '../../container-search';

interface Planned {
  seq: number;
  /** Parking AI step number, when the move comes from its cascading plan (its buffer slots can then be switched). */
  step?: number;
  options?: Alt[];
  containerNo: string;
  title: string;
  sub: string;
  priority: TPriority;
  source: string;
  dest: string;
}

const CHIP: Record<string, string> = { High: 'bg-red-200 text-red-800', Medium: 'bg-amber-200 text-amber-800', Low: 'bg-sky-200 text-sky-800' };

@Component({
  selector: 'app-cascading-planner',
  standalone: true,
  imports: [BackLinkComponent, FormsModule, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .panel { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; }
      :host-context(.dark) .panel { background: #0b1324; border-color: #1e293b; }
      .h { margin-bottom: 10px; font-size: 18px; font-weight: 800; color: #0f2851; }
      :host-context(.dark) .h { color: #fff; }
      .ctl { width: 100%; height: 40px; border: 1px solid #cbd5e1; border-radius: 8px 0 0 8px; padding: 0 12px; font-size: 14px; background-color: #fff; color: #0f172a; }
      :host-context(.dark) .ctl { background-color: #111a2e; border-color: #334155; color: #e2e8f0; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link to="/tasks" /></div>

      <div class="panel overflow-hidden">
        <h1 class="border-b border-slate-200 bg-slate-100 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/50 text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">{{ 'TASKS.CASCADING_TITLE' | translate }}</h1>

        <div class="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <!-- Target -->
          <section>
            <h2 class="h">{{ 'TASKS.TARGET_CONTAINER' | translate }}</h2>
            <div class="flex">
              <div class="relative flex-1">
                <input class="ctl !pr-9 uppercase" [ngModel]="query" (ngModelChange)="onType($event)" (keyup.enter)="lookup()" list="cascade-containers" [placeholder]="'COMMON.CONTAINER_NO' | translate" />
                <datalist id="cascade-containers">@for (c of all(); track c.no) {<option [value]="c.no">{{ c.sizeType }} · {{ c.location }}</option>}</datalist>
                <span class="material-icons pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">expand_more</span>
              </div>
              <button class="h-10 rounded-r-lg bg-blue-600 px-4 text-white" (click)="lookup()" [attr.aria-label]="'COMMON.SEARCH' | translate"><span class="material-icons text-lg">search</span></button>
            </div>
            @if (error()) {<p class="mt-1 text-xs font-semibold text-red-600">{{ error() }}</p>}
            @if (loading()) {<p class="mt-1 text-xs text-slate-500">{{ 'TASKS.LOADING_CASCADING_PLAN' | translate }}</p>}
            @if (target(); as c) {
              <div class="mt-3 flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/40">
                <div class="h-20 w-36 shrink-0 rounded-md shadow-inner"
                  style="background-image: repeating-linear-gradient(90deg, rgba(255,255,255,.35) 0 3px, transparent 3px 14px), linear-gradient(135deg,#cbd5e1,#64748b)"></div>
                <div>
                  <div class="text-lg font-bold text-slate-900 dark:text-white">{{ c.no }}</div>
                  <div class="text-slate-700 dark:text-slate-300">{{ c.sizeType }}</div>
                  <div class="text-slate-700 dark:text-slate-300">{{ 'COMMON.LOCATION' | translate }}: {{ c.location }}</div>
                </div>
              </div>
            }
          </section>

          <!-- Plan -->
          <section class="border-slate-200 lg:border-l lg:pl-6 dark:border-slate-800">
            <h2 class="h">{{ 'TASKS.CONTAINERS_ABOVE' | translate }} ({{ steps().length || blockers().length }} {{ 'TASKS.FOUND_LOWER' | translate }})</h2>
            <div class="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700">
              <table class="w-full text-left text-sm">
                <thead class="bg-slate-100 font-bold text-[#0f2851] dark:bg-slate-800 dark:text-slate-100">
                  <tr><th class="px-3 py-2">{{ 'TASKS.COL_SEQ' | translate }}</th><th class="px-3 py-2">{{ 'COMMON.CONTAINER_NO' | translate }}</th><th class="px-3 py-2">{{ 'COMMON.TYPE' | translate }}</th><th class="px-3 py-2">{{ 'COMMON.LOCATION' | translate }}</th>@if (steps().length) {<th class="px-3 py-2">{{ 'TASKS.AI_BUFFER_SLOT' | translate }}</th>}</tr>
                </thead>
                <tbody>
                  <!-- Parking AI's cascading plan: each container above the target and its buffer slot -->
                  @for (s of steps(); track s.step) {
                    <tr class="border-t border-slate-200 dark:border-slate-700"><td class="px-3 py-2">{{ s.step }}</td><td class="px-3 py-2 font-semibold">{{ s.containerNo }}</td><td class="px-3 py-2">{{ s.size ? s.size + ' ft' : '—' }}</td><td class="px-3 py-2">{{ s.from }}</td><td class="px-3 py-2 font-semibold text-blue-700 dark:text-blue-300">{{ buffer(s) }}</td></tr>
                  } @empty {
                    <!-- No AI plan: the YardOps record's containers above -->
                    @for (b of blockers(); track b.no; let i = $index) {
                      <tr class="border-t border-slate-200 dark:border-slate-700"><td class="px-3 py-2">{{ i + 1 }}</td><td class="px-3 py-2">{{ b.no }}</td><td class="px-3 py-2">{{ b.sizeType }}</td><td class="px-3 py-2">{{ b.location }}</td></tr>
                    } @empty {
                      <tr><td colspan="4" class="px-3 py-4 text-center text-slate-500">{{ target() ? ('TASKS.NO_CONTAINERS_ABOVE' | translate) : ('TASKS.SELECT_TARGET_CONTAINER' | translate) }}</td></tr>
                    }
                  }
                </tbody>
              </table>
            </div>

            <h2 class="h mt-5">{{ 'TASKS.PLANNED_LINKED_TASKS' | translate }} ({{ plan().length }})</h2>
            <ol>
              @for (p of plan(); track p.seq; let last = $last) {
                <li class="flex gap-3">
                  <div class="flex flex-col items-center">
                    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold text-white">{{ p.seq }}</span>
                    @if (!last) {<span class="w-0.5 flex-1 bg-emerald-500"></span>}
                  </div>
                  <div class="mb-3 flex flex-1 items-center justify-between rounded-lg border border-slate-200 px-4 py-2.5 dark:border-slate-700">
                    <div><div class="font-semibold text-slate-900 dark:text-white">{{ p.title }}</div><div class="text-sm text-slate-600 dark:text-slate-400">{{ p.sub }}</div>
                      @if (p.options?.length) {
                        <!-- Parking AI buffer slots for this blocker, best first; click one to use it instead -->
                        <div class="mt-1.5 flex flex-wrap gap-1.5" role="group" [attr.aria-label]="('TASKS.AI_BUFFER_SLOTS_FOR' | translate) + ' ' + p.containerNo">
                          @for (o of p.options; track o.slot) {
                            <button type="button" class="rounded-full border px-2.5 py-0.5 text-xs font-semibold" [title]="o.tags.join(' · ')" [attr.aria-pressed]="o.slot === p.dest"
                              [class]="o.slot === p.dest ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800'"
                              (click)="choose(p.step!, o.slot)">{{ o.slot }} · {{ o.score }}%</button>
                          }
                        </div>
                      }
                    </div>
                    <span class="rounded-full px-3 py-0.5 text-sm font-semibold" [class]="chip[p.priority]">{{ priorityKey(p.priority) | translate }}</span>
                  </div>
                </li>
              }
            </ol>

            <div class="mt-2 flex justify-end gap-3">
              <a routerLink="/tasks" class="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">{{ 'COMMON.CANCEL' | translate }}</a>
              <button class="rounded-lg bg-amber-400 px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50" [disabled]="!plan().length || creating()" (click)="create()">{{ 'TASKS.CREATE_LINKED_TASKS' | translate }}</button>
              @if (createError()) {<p class="basis-full text-right text-xs font-semibold text-red-600">{{ createError() }}</p>}
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
})
export class CascadingPlannerComponent {
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly router = inject(Router);
  private readonly settings = inject(SettingsStore);
  private readonly api = inject(TaskApi);
  private readonly search = inject(ContainerSearch);
  private readonly i18n = inject(LocalizationService);

  priorityKey(p: string): string {
    return p === 'High' ? 'TASKS.PRIORITY_HIGH' : p === 'Medium' ? 'TASKS.PRIORITY_MEDIUM' : 'TASKS.PRIORITY_LOW';
  }

  readonly all = signal<Found[]>([]);
  readonly chip = CHIP;
  query = '';
  readonly target = signal<Found | undefined>(undefined);
  readonly error = signal('');
  readonly createError = signal('');
  readonly loading = signal(false);
  readonly creating = signal(false);
  private readonly typed = new Subject<string>();
  /** The dig-out moves previewed by the server (POST /tasks/cascading/plan). */
  private readonly served = signal<Planned[]>([]);

  readonly blockers = computed<Container[]>(() => this.target()?.aboveDetail ?? []);
  /** Parking AI's cascading plan (container-move, mode CASCADING_PICK): the containers above and their buffer slots. */
  readonly steps = computed<CascadeStep[]>(() => this.target()?.cascade?.steps ?? []);
  /** Buffer slot picked per step (step number -> slot); the AI's recommended one until another is clicked. */
  private readonly picked = signal<Record<number, string>>({});
  buffer = (s: CascadeStep): string => this.picked()[s.step] ?? s.buffer;
  choose(step: number, slot: string): void {
    this.picked.update((m) => ({ ...m, [step]: slot }));
  }

  /** Task type and destination picked on Create Task ('' when the planner was opened on its own). */
  private readonly taskType: string;
  private readonly dest: string;
  /** The target's task: Source = container-move `source_location` (the answer's, else what was sent). */
  mainSource = (t: Found): string => t.cascade?.source || t.moveRequest?.source_location || t.location;
  /** Destination = container-move `target_location`; without one, the Create Task destination, AI slot, then the gate. */
  mainDest = (t: Found): string => t.cascade?.targetLocation || this.dest || t.suggested.slot || 'GATE';
  /** The target's task type as Create Task labels it: IMPORT (Drop), EXPORT (Pickup), REHANDLE, EMPTY; EXPORT by default. */
  mainType = (): string => typeName(this.taskType || 'Pickup').toUpperCase();

  constructor() {
    // Opened from the Create Task popup: /tasks/cascading?container=NO&type=Pickup looks that container up straight away,
    // with the task type picked there (sent to container-move as Export / Import / Rehandle / Empty).
    const qp = inject(ActivatedRoute).snapshot.queryParamMap;
    const no = qp.get('container');
    this.taskType = qp.get('type') ?? '';
    this.dest = (qp.get('dest') ?? '').trim().toUpperCase();
    if (no) { this.query = no.toUpperCase(); this.lookup(); }
    this.typed
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((q) => (q.length < 2 ? of([] as Found[]) : this.search.searchInYard(q))),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((hits) => this.all.set(hits));
  }

  /** The plan: the server's preview when it gave one, else one temp-slot move per blocker (dig-out order) and the final move. */
  readonly plan = computed<Planned[]>(() => {
    const t = this.target();
    if (!t) return [];
    // Parking AI's cascading plan first: one move per blocker to its buffer slot, then the target itself.
    const steps = this.steps();
    if (steps.length) {
      const moves = steps.map((s, i): Planned => ({
        seq: i + 1,
        step: s.step,
        options: s.options,
        containerNo: s.containerNo,
        title: `${this.i18n.translate('TASKS.MOVE_VERB')} ${s.containerNo} → ${this.buffer(s)}`,
        sub: `${this.i18n.translate('TASKS.FROM_PREFIX')} ${s.from}${s.size ? ` · ${s.size} ft` : ''} · ${this.i18n.translate('TASKS.AI_BUFFER_SLOT_LOWER')}`,
        priority: (i === 0 ? 'High' : 'Medium') as TPriority,
        source: s.from,
        dest: this.buffer(s),
      }));
      const at = this.mainSource(t);
      const dest = this.mainDest(t);
      return [
        ...moves,
        {
          seq: moves.length + 1,
          containerNo: t.no,
          title: dest ? `${this.i18n.translate('TASKS.MOVE_VERB')} ${t.no} → ${dest}` : `${this.i18n.translate('TASKS.PICK_VERB')} ${t.no} ${this.i18n.translate('TASKS.AT_LOWER')} ${at}`,
          sub: this.i18n.translate('TASKS.TARGET_CONTAINER_FREE_HINT'),
          priority: 'Medium',
          source: at,
          dest,
        },
      ];
    }
    if (this.served().length) return this.served();
    const TEMP_SLOT = this.settings.settings().tempArea;
    const temps = this.blockers().map((b, i) => ({
      seq: i + 1,
      containerNo: b.no,
      title: `${this.i18n.translate('TASKS.MOVE_VERB')} ${b.no} → ${TEMP_SLOT}`,
      sub: `${this.i18n.translate('TASKS.SUGGESTED_PREFIX')}: ${b.alternatives[0]?.slot ?? b.suggested.slot ?? TEMP_SLOT}`,
      priority: (i === 0 ? 'High' : 'Medium') as TPriority,
      source: b.location,
      dest: TEMP_SLOT,
    }));
    return [
      ...temps,
      { seq: temps.length + 1, containerNo: t.no, title: `${this.i18n.translate('TASKS.MOVE_VERB')} ${t.no} → ${this.mainDest(t)}`, sub: this.i18n.translate('TASKS.FINAL_DESTINATION'), priority: 'Medium', source: this.mainSource(t), dest: this.mainDest(t) },
    ];
  });

  onType(v: string): void {
    this.query = v.toUpperCase();
    this.typed.next(this.query.trim());
  }

  /** Looks the container up, then asks the server for the cascading plan. */
  lookup(): void {
    const q = this.query.trim().toUpperCase();
    if (!q) return;
    this.loading.set(true);
    this.error.set('');
    this.served.set([]);
    this.picked.set({});
    this.search
      .search(q)
      .pipe(
        switchMap((hits) => {
          const hit = hits.find((h) => h.no === q);
          if (hit && isGatedOut(hit)) throw new Error(`${this.i18n.translate('TASKS.CONTAINER_PREFIX')} ${q} ${this.i18n.translate('TASKS.GATED_OUT_SUFFIX')}`);
          return hit ? this.search.load(hit, this.taskType ? { taskType: this.taskType } : {}) : of(undefined);
        }),
        switchMap((c) =>
          c ? this.api.cascadingPlan(c.no, { tempArea: this.settings.settings().tempArea }).pipe(catchError(() => of(undefined)), tap((plan) => this.readPlan(plan, c))) .pipe(switchMap(() => of(c))) : of(undefined),
        ),
      )
      .subscribe({
        next: (c) => {
          this.loading.set(false);
          this.target.set(c);
          if (!c) this.error.set(`${this.i18n.translate('TASKS.CONTAINER_PREFIX')} ${q} ${this.i18n.translate('TASKS.NOT_FOUND_SUFFIX')}`);
        },
        error: (err) => {
          this.loading.set(false);
          this.target.set(undefined);
          this.error.set(err instanceof Error ? err.message : apiError(err, `${this.i18n.translate('TASKS.CONTAINER_PREFIX')} ${q} ${this.i18n.translate('TASKS.LOAD_FAILED_SUFFIX')}`));
        },
      });
  }

  /** Reads the previewed moves out of the plan response (any of the usual list names). */
  private readPlan(plan: any, target: Found): void {
    const moves = asList(pick(plan, 'moves', 'steps', 'tasks', 'plan') ?? plan);
    this.served.set(
      moves.map((m: any, i: number): Planned => {
        const no = String(pick(m, 'containerNo', 'containerNumber', 'container') ?? target.no);
        const dest = String(pick(m, 'destination', 'dest', 'to', 'toSlot') ?? '');
        return {
          seq: Number(pick(m, 'seq', 'sequence', 'step', 'order') ?? i + 1),
          containerNo: no,
          title: `${this.i18n.translate('TASKS.MOVE_VERB')} ${no} → ${dest}`,
          sub: String(pick(m, 'note', 'reason', 'description') ?? this.i18n.translate(no === target.no ? 'TASKS.FINAL_DESTINATION' : 'TASKS.DIG_OUT_MOVE')),
          priority: (String(pick(m, 'priority') ?? (i === 0 ? 'High' : 'Medium')).charAt(0).toUpperCase() + String(pick(m, 'priority') ?? (i === 0 ? 'High' : 'Medium')).slice(1).toLowerCase()) as TPriority,
          source: String(pick(m, 'source', 'from', 'fromSlot') ?? ''),
          dest,
        };
      }),
    );
  }

  /** Creates every dig-out task and the final task in one call (POST /tasks/cascading). */
  /**
   * Body of POST /tasks/linked from the plan on screen: one REHANDLE per container above (to the buffer slot picked,
   * in dig-out order), then the target's PICKUP (to its final slot when one is chosen, else to the GATE).
   */
  linkedBody(t: Found): LinkedTasksRequest {
    const sizeOf = (no: string) => sizeFt(this.steps().find((s) => s.containerNo === no)?.size ?? this.blockers().find((b) => b.no === no)?.sizeType);
    const plan = this.plan();
    const moves = plan.filter((p) => p.containerNo !== t.no);
    const main = plan.find((p) => p.containerNo === t.no);
    return {
      TargetContainerNo: t.no,
      Notes: 'Planned linked dig-out and pickup task chain',
      Tasks: [
        ...moves.map((p, i): LinkedTaskItem => ({
          Type: 'REHANDLE',
          Priority: p.priority.toUpperCase(),
          ContainerNo: p.containerNo,
          ...(sizeOf(p.containerNo) ? { ContainerSize: sizeOf(p.containerNo) } : {}),
          Source: p.source,
          Destination: p.dest,
          Notes: `Dig-out step ${i + 1}: Move blocking container`,
        })),
        {
          Type: this.mainType(),
          Priority: (main?.priority ?? 'Medium').toUpperCase(),
          ContainerNo: t.no,
          ...(sizeFt(t.sizeType) ? { ContainerSize: sizeFt(t.sizeType) } : {}),
          Source: main?.source || this.mainSource(t),
          Destination: main?.dest || this.mainDest(t),
          Notes: 'Main target pickup task',
        },
      ],
    };
  }

  create(): void {
    const t = this.target();
    if (!t) return;
    if (t.hold) return void this.notifier.show(`${this.i18n.translate('TASKS.CONTAINER_PREFIX')} ${t.no} ${this.i18n.translate('TASKS.IS_ON_HOLD')} (${t.hold}). ${this.i18n.translate('TASKS.REQUEST_APPROVAL_BEFORE_MOVING')}`, 'warning');
    const body = this.linkedBody(t);
    const missing = body.Tasks.find((x) => !x.ContainerNo || !x.Source || !x.Destination);
    if (missing) {
      const slotWord = this.i18n.translate(!missing.Source ? 'TASKS.SOURCE_LOWER' : 'TASKS.DESTINATION_LOWER');
      return void this.createError.set(`${this.i18n.translate('TASKS.MOVE_FOR_PREFIX')} ${missing.ContainerNo || this.i18n.translate('TASKS.A_CONTAINER')} ${this.i18n.translate('TASKS.HAS_NO_WORD')} ${slotWord} ${this.i18n.translate('TASKS.PICK_ONE_SLOT_SUFFIX')}`);
    }
    this.creating.set(true);
    this.createError.set('');
    // POST /tasks/linked: the dig-out moves and the target's task, created together as one chain.
    this.api.createLinked(body).subscribe({
      next: (tasks) => {
        this.creating.set(false);
        this.store.refresh();
        const ids = tasks.map((x) => x.id).filter(Boolean);
        this.notifier.show(`${ids.length || body.Tasks.length} ${this.i18n.translate('TASKS.LINKED_TASKS_CREATED')}${ids.length ? ` (${ids[0]} – ${ids[ids.length - 1]})` : ''}`);
        setTimeout(() => this.router.navigate(['/tasks/list']), 1200);
      },
      error: (err) => {
        this.creating.set(false);
        const msg = apiError(err, this.i18n.translate('TASKS.LINKED_TASKS_CREATE_ERROR'));
        this.createError.set(msg);
        this.notifier.show(msg, 'error');
      },
    });
  }
}
