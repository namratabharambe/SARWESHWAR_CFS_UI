import { EquipmentStore } from '../../../yard-map/Components/equipment-master/equipment.store';
import { TaskNotifier, ToastKind } from '../../task-notifier';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BackLinkComponent } from '../../dialogs/task-header';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CONTAINERS, NEW_ENTRY, PRIORITIES, SLOTS, TaskStore, TPriority, TType, TYPES } from '../../task-store';

@Component({
  selector: 'app-manual-move',
  standalone: true,
  imports: [BackLinkComponent, FormsModule, RouterLink],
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
          <h1 class="text-2xl font-black leading-tight tracking-tight text-[#0f2851] dark:text-white">Manual Move Creation with Hold Validation</h1>
          <a routerLink="/tasks" class="material-icons text-slate-500 hover:text-slate-900" aria-label="Close">close</a>
        </div>
        <div class="flex border-b border-slate-200 px-3 text-base font-semibold dark:border-slate-800">
          @for (t of tabs; track t) {
            <button class="px-5 py-3" [class]="tab() === t ? 'border-b-2 border-blue-700 text-blue-700' : 'text-slate-500'" (click)="tab.set(t)">{{ t }}</button>
          }
        </div>

        <div class="space-y-4 p-5">
          @if (tab() === 'Manual Move') {
            <div>
              <label class="lbl">Container No.</label>
              <div class="relative">
                <input class="ctl pr-10 uppercase" [ngModel]="containerNo()" (ngModelChange)="containerNo.set($event.trim().toUpperCase())" list="manual-containers" placeholder="e.g. MSKU4567890" />
                <datalist id="manual-containers">@for (c of all; track c.no) {<option [value]="c.no">{{ c.sizeType }} · {{ c.location }}</option>}</datalist>
                <span class="material-icons pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">expand_more</span>
              </div>
              @if (containerNo() && !c()) {<p class="mt-1 text-xs font-semibold text-red-600">Container not found.</p>}
            </div>

            @if (c()?.hold; as hold) {
              <div class="rounded-lg border border-red-300 bg-red-100 p-3 text-red-800">
                <div class="flex items-center gap-2 font-bold"><span class="material-icons text-xl text-red-600">warning</span> Hold Detected</div>
                <div class="mt-1">Container is on HOLD ({{ hold }}). Cannot be moved without approval.</div>
              </div>
            }

            <div class="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
              <div>
                <label class="lbl">Current Location</label>
                <div class="ctl flex items-center gap-2 bg-slate-50 !bg-opacity-60"><span class="h-3 w-3 rounded-full bg-slate-500"></span>{{ c()?.location ?? '—' }}</div>
              </div>
              <span class="material-icons mb-2 text-slate-600">arrow_right_alt</span>
              <div>
                <label class="lbl">Destination</label>
                <select class="ctl" [(ngModel)]="dest">@for (s of slots; track s) {<option>{{ s }}</option>}</select>
              </div>
            </div>

            @if (c()?.hold) {
              <div>
                <label class="lbl">Approval Workflow</label>
                <select class="ctl" [(ngModel)]="workflow"><option>Request Approval</option></select>
              </div>
            }

            <div>
              <label class="lbl">Reason for Move <span class="text-slate-500">(Required)</span></label>
              <div class="relative">
                <textarea class="ctl" maxlength="200" [(ngModel)]="reason" placeholder="e.g. Move required for vessel loading sequence"></textarea>
                <span class="absolute bottom-1.5 right-3 text-xs text-slate-500">{{ reason.length }}/200</span>
              </div>
            </div>
          } @else {
            <div class="grid grid-cols-2 gap-4">
              <div><label class="lbl">Task Type</label><select class="ctl" [(ngModel)]="type">@for (o of types; track o) {<option>{{ o }}</option>}</select></div>
              <div><label class="lbl">Priority</label><select class="ctl" [(ngModel)]="priority">@for (o of priorities; track o) {<option>{{ o }}</option>}</select></div>
              <div class="col-span-2"><label class="lbl">Equipment</label><select class="ctl" [ngModel]="equipmentSel" (ngModelChange)="onEquipment($event)">@for (o of equipmentList(); track o.id) {<option [value]="o.id">{{ o.id }} · {{ o.type }}</option>}<option value="__new__">＋ Create new equipment…</option></select></div>
            </div>
          }

          @if (error()) {<p class="text-sm font-semibold text-red-600">{{ error() }}</p>}

          <div class="flex justify-end gap-3 pt-1">
            <a routerLink="/tasks" class="flex h-11 items-center rounded-lg border border-slate-300 px-6 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</a>
            <button class="h-11 rounded-lg bg-amber-400 px-6 font-bold text-slate-900 hover:bg-amber-300" (click)="submit()">{{ c()?.hold ? 'Submit for Approval' : 'Create Task' }}</button>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ManualMoveComponent {
  private readonly notifier = inject(TaskNotifier);
  private readonly store = inject(TaskStore);
  private readonly router = inject(Router);

  readonly tabs = ['Manual Move', 'Advanced Options'];
  readonly tab = signal('Manual Move');
  readonly all = CONTAINERS;
  readonly slots = SLOTS;
  readonly types = TYPES;
  readonly priorities = PRIORITIES;
  private readonly registered = inject(EquipmentStore);
  readonly equipmentList = this.registered.registered; // everything registered in Admin > Equipment

  // Pre-filled as in Fig 7.1 unless a container is passed in (?container=).
  readonly containerNo = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('container') ?? 'MSKU4567890');
  readonly c = computed(() => CONTAINERS.find((x) => x.no === this.containerNo()));
  dest = 'B-04-01';
  workflow = 'Request Approval';
  reason = 'Move required for vessel loading sequence';
  type: TType = 'Rehandle';
  priority: TPriority = 'Medium';
  equipmentSel = this.registered.registered()[0]?.id ?? '';
  readonly error = signal('');

  onEquipment(v: string): void {
    if (v === NEW_ENTRY) return void this.router.navigate(['/admin/equipment'], { queryParams: { add: 1 } }); // register it in Admin > Equipment
    this.equipmentSel = v;
  }

  private fail(msg: string): void {
    this.error.set(msg);
    this.notifier.show(msg, 'error');
  }

  submit(): void {
    const c = this.c();
    if (!c) return void this.fail('Enter a valid container number.');
    if (!this.reason.trim()) return void this.fail('A reason for the move is required.');
    if (c.location === this.dest) return void this.fail('Destination must differ from the current location.');
    const now = Date.now();
    const held = !!c.hold;
    const t = this.store.add({
      type: this.type, priority: this.priority, status: held ? 'On Hold' : 'Unassigned', container: c.no, source: c.location, dest: this.dest,
      equipment: this.equipmentSel, operator: 'Unassigned', due: now + 4 * 3_600_000, sla: 'On Track', created: now, site: 'Main Yard',
      notes: held ? `Approval requested (${c.hold} hold): ${this.reason.trim()}` : this.reason.trim(),
    });
    this.error.set('');
    this.notifier.show(held ? `Approval request submitted (${t.id})` : `Task created: ${t.id}`);
    setTimeout(() => this.router.navigate(['/tasks', t.id]), 1000);
  }
}
