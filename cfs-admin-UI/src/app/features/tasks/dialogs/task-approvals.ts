import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { AuditEntry, TaskApi, enumKey, pick } from '../task-api';
import { TaskNotifier } from '../task-notifier';
import { TaskStore, apiError } from '../task-store';

type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
interface Approval {
  id: string;
  taskId: string;
  container: string;
  destination: string;
  reason: string;
  requestedBy: string;
  status: string;
  at: number;
}

const when = (ms: number) => (ms ? new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—');
const text = (x: any) => (x == null ? '' : typeof x === 'object' ? String(pick(x, 'name', 'userName', 'code', 'id') ?? '') : String(x));

/** Hold-movement approvals: the approver's queue (GET /approvals) with Approve and Reject. */
@Component({
  selector: 'app-task-approvals',
  standalone: true,
  imports: [ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal title="Approvals" subtitle="Requests to move containers that are on hold" icon="✅" size="lg" (closed)="closed.emit()">
      <div class="mb-3 flex gap-2 text-sm font-semibold">
        @for (s of statuses; track s) {
          <button type="button" class="cursor-pointer rounded-full border px-3 py-1" (click)="load(s)"
            [class]="status() === s ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200'">{{ s.charAt(0) + s.slice(1).toLowerCase() }}</button>
        }
      </div>
      @if (loading()) {<p class="py-6 text-center text-sm text-slate-500">Loading approvals…</p>}
      @if (error()) {<p class="py-4 text-center text-sm text-rose-600" role="alert">{{ error() }}</p>}
      @for (a of items(); track a.id) {
        <section class="mb-3 rounded-xl border border-slate-200 p-3 text-[13px] dark:border-slate-700">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <b>{{ a.container }}@if (a.taskId) { · {{ a.taskId }} }</b>
            <span class="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">{{ a.status }}</span>
          </div>
          <div class="mt-1 text-slate-600 dark:text-slate-300">{{ a.reason || 'No reason given' }}</div>
          <div class="mt-1 text-xs text-slate-500">{{ a.requestedBy || 'Unknown' }} · {{ when(a.at) }}@if (a.destination) { · to {{ a.destination }} }</div>
          @if (isPending(a)) {
            <div class="mt-2 flex justify-end gap-2">
              <button type="button" class="cursor-pointer rounded-lg border border-red-300 px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50" [disabled]="busy()" (click)="reject(a)">Reject</button>
              <button type="button" class="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50" [disabled]="busy()" (click)="approve(a)">Approve</button>
            </div>
          }
        </section>
      } @empty {
        @if (!loading() && !error()) {<p class="py-6 text-center text-sm text-slate-500">No {{ status().toLowerCase() }} approvals.</p>}
      }
    </app-modal>
  `,
})
export class TaskApprovalsComponent {
  private readonly api = inject(TaskApi);
  private readonly store = inject(TaskStore);
  private readonly notifier = inject(TaskNotifier);
  readonly closed = output<void>();
  readonly statuses: ApprovalStatus[] = ['PENDING', 'APPROVED', 'REJECTED'];
  readonly status = signal<ApprovalStatus>('PENDING');
  readonly items = signal<Approval[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly when = when;

  constructor() {
    this.load('PENDING');
  }

  isPending(a: Approval): boolean {
    return enumKey(a.status) === 'PENDING';
  }

  load(s: ApprovalStatus): void {
    this.status.set(s);
    this.loading.set(true);
    this.error.set('');
    this.api.approvals(s).subscribe({
      next: (list) => {
        this.items.set(
          list.map((a) => ({
            id: String(pick(a, 'id', 'approvalId')),
            taskId: text(pick(a, 'taskId', 'task')),
            container: text(pick(a, 'containerNo', 'containerNumber', 'container')),
            destination: text(pick(a, 'destination', 'dest', 'toSlot')),
            reason: text(pick(a, 'reason', 'notes', 'comment')),
            requestedBy: text(pick(a, 'requestedBy', 'createdBy', 'requester', 'user')),
            status: text(pick(a, 'status')) || s,
            at: Date.parse(String(pick(a, 'createdAt', 'requestedAt', 'at') ?? '')) || 0,
          })),
        );
        this.loading.set(false);
      },
      error: (err) => {
        this.items.set([]);
        this.loading.set(false);
        this.error.set(apiError(err, 'The approvals could not be loaded.'));
      },
    });
  }

  approve(a: Approval): void {
    this.act(this.api.approve(a.id), `Approved: ${a.container} can now be scheduled`, 'success');
  }
  reject(a: Approval): void {
    this.act(this.api.reject(a.id), `Rejected: the task for ${a.container} was cancelled`, 'warning');
  }
  private act(call: ReturnType<TaskApi['approve']>, ok: string, kind: 'success' | 'warning'): void {
    this.busy.set(true);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        this.notifier.show(ok, kind);
        this.store.refresh();
        this.load(this.status());
      },
      error: (err) => {
        this.busy.set(false);
        this.notifier.show(apiError(err, 'The approval could not be updated.'), 'error');
      },
    });
  }
}

/** System-wide audit log (GET /admin/audit) with a date range. */
@Component({
  selector: 'app-task-audit',
  standalone: true,
  imports: [ModalComponent, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal title="Audit Log" subtitle="Who changed what, across the system" icon="📋" size="xl" (closed)="closed.emit()">
      <div class="mb-3 flex flex-wrap items-end gap-3 text-sm">
        <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500">From<input type="date" class="h-9 rounded-lg border border-slate-300 px-2 text-sm dark:border-slate-600 dark:bg-[#111a2e] dark:text-white" [(ngModel)]="from" /></label>
        <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500">To<input type="date" class="h-9 rounded-lg border border-slate-300 px-2 text-sm dark:border-slate-600 dark:bg-[#111a2e] dark:text-white" [(ngModel)]="to" /></label>
        <button type="button" class="h-9 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700" (click)="load()">Apply</button>
      </div>
      @if (loading()) {<p class="py-6 text-center text-sm text-slate-500">Loading audit log…</p>}
      @if (error()) {<p class="py-4 text-center text-sm text-rose-600" role="alert">{{ error() }}</p>}
      @for (a of items(); track $index) {
        <div class="flex flex-wrap items-center gap-x-3 border-b border-slate-200 py-2 text-[13px] last:border-0 dark:border-slate-700">
          <span class="w-40 shrink-0 text-slate-500">{{ when(a.at) }}</span><b>{{ a.action }}</b><span class="text-slate-500">{{ a.by }}</span><span class="flex-1">{{ a.detail }}</span>
        </div>
      } @empty {
        @if (!loading() && !error()) {<p class="py-6 text-center text-sm text-slate-500">No audit entries for this period.</p>}
      }
      <div class="mt-3 flex items-center justify-between text-sm">
        <button type="button" class="cursor-pointer rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-600" [disabled]="page() <= 1 || loading()" (click)="go(page() - 1)">Previous</button>
        <span class="text-slate-500">Page {{ page() }}</span>
        <button type="button" class="cursor-pointer rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40 dark:border-slate-600" [disabled]="items().length < size || loading()" (click)="go(page() + 1)">Next</button>
      </div>
    </app-modal>
  `,
})
export class TaskAuditComponent {
  private readonly api = inject(TaskApi);
  readonly closed = output<void>();
  readonly items = signal<AuditEntry[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly page = signal(1);
  readonly size = 25;
  from = '';
  to = '';
  readonly when = when;

  constructor() {
    this.load();
  }

  go(p: number): void {
    this.page.set(p);
    this.fetch();
  }
  load(): void {
    this.page.set(1);
    this.fetch();
  }
  private fetch(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.adminAudit({ from: this.from || undefined, to: this.to || undefined, page: this.page(), pageSize: this.size }).subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.items.set([]);
        this.loading.set(false);
        this.error.set(apiError(err, 'The audit log could not be loaded.'));
      },
    });
  }
}
