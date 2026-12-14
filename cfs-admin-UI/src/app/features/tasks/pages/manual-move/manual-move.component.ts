import { typeName } from 'app/features/tasks/task-models';
import { EquipmentStore } from 'app/features/yard-map/components/equipment-master/equipment.store';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { BackLinkComponent } from '../../dialogs/task-header';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NEW_ENTRY, PRIORITIES, TaskRef, TaskStore, TPriority, TType, TYPES, apiError } from '../../task-store';
import { TaskApi } from '../../task-api';
import { ComboComponent } from '../../dialogs/task-combo';
import { NewEquipmentComponent } from '../../dialogs/task-new-equipment';
import { ContainerSearch, Found } from '../../container-search';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

@Component({
  selector: 'app-manual-move',
  standalone: true,
  imports: [BackLinkComponent, FormsModule, RouterLink, ComboComponent, NewEquipmentComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host { display: block; }
      .lbl { display: block; margin-bottom: 4px; font-size: 14px; color: #1e293b; }
      .ctl { width: 100%; height: 42px; border: 1px solid #94a3b8; border-radius: 8px; background-color: #fff; padding: 0 12px; font-size: 15px; color: #0f172a; }
      textarea.ctl { height: 84px; padding-top: 8px; resize: none; }
      .card { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; box-shadow: 0 10px 30px rgba(15, 40, 81, 0.1); }
      :host-context(.dark) .lbl { color: #e2e8f0; }
      :host-context(.dark) .ctl { background-color: #111a2e; border-color: #475569; color: #e2e8f0; }
      :host-context(.dark) .card { background: #0b1324; border-color: #1e293b; }
    `,
  ],
  template: `
    <div class="task-page flex flex-col gap-3">
      <div><app-back-link to="/tasks" /></div>

      <div class="card mx-auto w-full max-w-2xl overflow-hidden">
        <div class="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/50">
          <h1 class="text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">{{ 'TASKS.MANUAL_MOVE_TITLE' | translate }}</h1>
          <a routerLink="/tasks" class="material-icons text-slate-500 hover:text-slate-900" [attr.aria-label]="'COMMON.CLOSE' | translate">close</a>
        </div>
        <div class="flex border-b border-slate-200 px-3 text-base font-semibold dark:border-slate-800">
          @for (t of tabs; track t[0]) {
            <button class="px-5 py-3" [class]="tab() === t[0] ? 'border-b-2 border-blue-700 text-blue-700' : 'text-slate-500'" (click)="tab.set(t[0])">{{ t[1] | translate }}</button>
          }
        </div>

        <div class="space-y-4 p-5">
          @if (tab() === 'Manual Move') {
            <div>
              <label class="lbl">{{ 'TABLE.CONTAINER_NO' | translate }}</label>
              <div class="relative">
                <input class="ctl pr-10 uppercase" [ngModel]="containerNo()" (ngModelChange)="onContainer($event)" list="manual-containers" placeholder="e.g. MSKU4567890" />
                <datalist id="manual-containers">@for (c of all(); track c.no) {<option [value]="c.no">{{ c.sizeType }} · {{ c.location }}</option>}</datalist>
                <span class="material-icons pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">expand_more</span>
              </div>
              @if (containerNo() && looked() && !c()) {<p class="mt-1 text-xs font-semibold text-red-600">{{ 'TASKS.MANUAL_NOT_FOUND' | translate }}</p>}
            </div>

            @if (c()?.hold; as hold) {
              <div class="rounded-lg border border-red-300 bg-red-100 p-3 text-red-800">
                <div class="flex items-center gap-2 font-bold"><span class="material-icons text-xl text-red-600">warning</span> {{ 'TASKS.HOLD_DETECTED' | translate }}</div>
                <div class="mt-1">{{ 'TASKS.HOLD_DETECTED_BODY' | translate:{ hold: hold } }}</div>
              </div>
            }

            <div class="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
              <div>
                <label class="lbl">{{ 'YARD.CURRENT_LOCATION' | translate }}</label>
                <div class="ctl flex items-center gap-2 bg-slate-50 !bg-opacity-60"><span class="h-3 w-3 rounded-full bg-slate-500"></span>{{ c()?.location ?? '—' }}</div>
              </div>
              <span class="material-icons mb-2 text-slate-600">arrow_right_alt</span>
              <div>
                <label class="lbl">{{ 'TASKS.DESTINATION' | translate }}</label>
                <select class="ctl" [(ngModel)]="dest">@for (s of slots(); track s) {<option>{{ s }}</option>}</select>
              </div>
            </div>

            @if (c()?.hold) {
              <div>
                <label class="lbl">{{ 'TASKS.APPROVAL_WORKFLOW' | translate }}</label>
                <select class="ctl" [(ngModel)]="workflow"><option value="Request Approval">{{ 'YARD.REQUEST_APPROVAL' | translate }}</option></select>
              </div>
            }

            <div>
              <label class="lbl">{{ 'TASKS.REASON_FOR_MOVE' | translate }} <span class="text-slate-500">({{ 'COMMON.REQUIRED' | translate }})</span></label>
              <div class="relative">
                <textarea class="ctl" maxlength="200" [(ngModel)]="reason" [placeholder]="'TASKS.REASON_MOVE_PLACEHOLDER' | translate"></textarea>
                <span class="absolute bottom-1.5 right-3 text-xs text-slate-500">{{ reason.length }}/200</span>
              </div>
            </div>
          } @else {
            <div class="grid grid-cols-2 gap-4">
              <div><label class="lbl">{{ 'TASKS.TASK_TYPE' | translate }}</label><select class="ctl" [(ngModel)]="type">@for (o of types; track o) {<option [value]="o">{{ typeName(o) }}</option>}</select></div>
              <div><label class="lbl">{{ 'COMMON.PRIORITY' | translate }}</label><select class="ctl" [(ngModel)]="priority">@for (o of priorities; track o) {<option [value]="o">{{ priorityKey(o) | translate }}</option>}</select></div>
              <div class="col-span-2"><label class="lbl">{{ 'TABLE.EQUIPMENT' | translate }}</label><app-combo [value]="equipmentSel" (valueChange)="onEquipment($event)" [options]="equipmentOptions()" [placeholder]="'TASKS.TYPE_OR_SELECT_EQUIPMENT' | translate" [createLabel]="'TASKS.CREATE_NEW_EQUIPMENT_EL' | translate" (create)="newEquipment()" inputClass="h-[42px] w-full rounded-lg border border-slate-400 bg-white px-3 text-[15px] text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200" /></div>
            </div>
          }

          @if (error()) {<p class="text-sm font-semibold text-red-600">{{ error() }}</p>}

          <div class="flex justify-end gap-3 pt-1">
            <a routerLink="/tasks" class="flex h-11 items-center rounded-lg border border-slate-300 px-6 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">{{ 'COMMON.CANCEL' | translate }}</a>
            <button class="h-11 rounded-lg bg-amber-400 px-6 font-bold text-slate-900 hover:bg-amber-300" [disabled]="busy()" (click)="submit()">{{ (busy() ? 'COMMON.SAVING' : c()?.hold ? 'TASKS.SUBMIT_FOR_APPROVAL' : 'TASKS.CREATE_TASK') | translate }}</button>
          </div>
        </div>
      </div>
    </div>
    @if (newEq()) {<app-new-equipment (closed)="newEq.set(false)" (created)="onEquipment($event)" />}
  `,
})
export class ManualMoveComponent {
  readonly typeName = typeName;
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);

  readonly tabs: [string, string][] = [['Manual Move', 'TASKS.MANUAL_MOVE'], ['Advanced Options', 'TASKS.ADVANCED_OPTIONS']];
  readonly tab = signal('Manual Move');

  priorityKey(p: string): string {
    switch (p) {
      case 'High': return 'COMMON.HIGH';
      case 'Medium': return 'COMMON.MEDIUM';
      case 'Low': return 'COMMON.LOW';
      default: return p;
    }
  }
  private readonly ref = inject(TaskRef);
  private readonly api = inject(TaskApi);
  private readonly search = inject(ContainerSearch);
  readonly all = signal<Found[]>([]);
  readonly slots = this.ref.slots;
  readonly looked = signal(false);
  readonly busy = signal(false);
  readonly types = TYPES;
  readonly priorities = PRIORITIES;
  private readonly registered = inject(EquipmentStore);
  readonly equipmentList = this.registered.registered; // everything registered in Admin > Equipment

  readonly containerNo = signal('');
  readonly c = signal<Found | undefined>(undefined);
  private readonly typed = new Subject<string>();
  dest = '';
  workflow = 'Request Approval';
  reason = '';
  type: TType = 'Rehandle';
  priority: TPriority = 'Medium';
  equipmentSel = '';
  readonly error = signal('');

  constructor() {
    // Type-ahead over the containers API; a complete match loads the container (location, hold, AI destination).
    this.typed
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        tap(() => this.looked.set(false)),
        switchMap((q) => (q.length < 2 ? of([] as Found[]) : this.search.searchInYard(q))),
        switchMap((hits) => {
          this.all.set(hits);
          const exact = hits.find((h) => h.no === this.containerNo());
          return exact ? this.search.load(exact) : of(undefined);
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((f) => {
        this.c.set(f);
        this.looked.set(true);
        if (f && !this.dest) this.dest = f.suggested?.slot ?? '';
      });
    const initial = inject(ActivatedRoute).snapshot.queryParamMap.get('container');
    if (initial) this.onContainer(initial);
  }

  onContainer(v: string): void {
    const no = v.trim().toUpperCase();
    this.containerNo.set(no);
    this.typed.next(no);
  }

  readonly equipmentOptions = computed(() => this.equipmentList().map((o) => ({ value: o.id, hint: o.type })));
  onEquipment(v: string): void {
    this.equipmentSel = v.trim();
  }
  readonly newEq = signal(false);
  newEquipment(): void {
    this.newEq.set(true); // a small form here; the new equipment is selected after it is created
  }

  private fail(msg: string): void {
    this.error.set(msg);
    this.notifier.show(msg, 'error');
  }

  submit(): void {
    const c = this.c();
    if (!c) return void this.fail(this.i18n.translate('TASKS.ERR_ENTER_VALID_CONTAINER'));
    if (!this.dest) return void this.fail(this.i18n.translate('TASKS.ERR_SELECT_DEST'));
    if (!this.reason.trim()) return void this.fail(this.i18n.translate('TASKS.ERR_MOVE_REASON_REQUIRED'));
    if (c.location === this.dest) return void this.fail(this.i18n.translate('TASKS.ERR_DEST_DIFF_LOCATION'));
    if (!this.equipmentSel) return void this.fail(this.i18n.translate('TASKS.ERR_SELECT_EQUIPMENT'));
    const held = !!c.hold;
    const reason = this.reason.trim();
    this.busy.set(true);
    this.store
      .add({
        type: this.type, priority: this.priority, status: held ? 'On Hold' : 'Unassigned', container: c.no, containerSize: c.sizeType, containerIso: c.isoCode, source: c.location, dest: this.dest,
        equipment: this.equipmentSel, equipmentId: this.ref.equipmentId(this.equipmentSel), due: Date.now() + 4 * 3_600_000,
        notes: held ? `Approval requested (${c.hold} hold): ${reason}` : reason,
      })
      .pipe(
        // A held container needs an approval request for the task (POST /approvals).
        switchMap((created) => {
          const t = created.find((x) => x.container === c.no) ?? created[0];
          return held ? this.api.requestApproval({ taskId: t?.id, containerNo: c.no, destination: this.dest, reason }).pipe(map(() => t)) : of(t);
        }),
      )
      .subscribe({
        next: (t) => {
          this.busy.set(false);
          this.error.set('');
          this.notifier.show(
            this.i18n.translate(held ? 'TASKS.APPROVAL_SUBMITTED' : 'TASKS.TASK_CREATED_ID', { id: t?.id ?? '' })
          );
          setTimeout(() => this.router.navigate(t ? ['/tasks', t.id] : ['/tasks/list']), 1000);
        },
        error: (err) => {
          this.busy.set(false);
          this.fail(apiError(err, this.i18n.translate('TASKS.MOVE_SAVE_FAILED')));
        },
      });
  }
}
