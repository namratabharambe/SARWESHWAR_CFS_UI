import { NewOperatorComponent } from './task-new-operator';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { ComboComponent } from './task-combo';
import { FormsModule } from '@angular/forms';
import { NEW_ENTRY, TaskRef } from '../task-store';
import { TranslatePipe } from 'shared/pipes';

/** Shared card chrome for the Screen 11 dialogs. Callers wrap it in an overlay when used as a real modal. */
const CARD =
  'block w-full max-w-md overflow-hidden rounded-xl border border-slate-300 bg-white shadow-xl dark:border-slate-700 dark:bg-[#111a2e] dark:text-slate-100';
const HEAD = 'flex items-center justify-between border-b border-slate-300 px-5 py-3 text-xl font-extrabold text-[#0f2851] dark:border-slate-700 dark:text-white';
const FOOT = 'flex items-center justify-end gap-3 border-t border-slate-300 px-5 py-3 dark:border-slate-700';
const GHOST = 'px-3 py-2 text-slate-700 hover:underline dark:text-slate-300';
const PRIMARY = 'rounded-md bg-amber-400 px-5 py-2 font-semibold text-slate-900 hover:bg-amber-300';

/** Reassign Task (count omitted) and Bulk Assign Tasks (count = tasks selected). */
@Component({
  selector: 'app-assign-dialog',
  standalone: true,
  imports: [FormsModule, ComboComponent, NewOperatorComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="${CARD}" role="dialog" [attr.aria-label]="(count() ? 'TASKS.BULK_ASSIGN_TASKS' : 'TASKS.REASSIGN_TASK') | translate">
      <div class="${HEAD}">{{ (count() ? 'TASKS.BULK_ASSIGN_TASKS' : 'TASKS.REASSIGN_TASK') | translate }}
        <button class="material-icons text-slate-600" (click)="closed.emit()" [attr.aria-label]="'COMMON.CLOSE' | translate">close</button></div>
      <div class="px-5 py-4">
        <div class="mb-1 flex justify-between text-slate-800 dark:text-slate-200">
          <label>{{ (count() ? 'TASKS.ASSIGN_TO_OPERATOR' : 'TASKS.SELECT_OPERATOR') | translate }}</label>
          @if (count()) {<span>{{ 'TASKS.COUNT_TASKS_SELECTED' | translate:{ count: count() } }}</span>}
        </div>
        <app-combo [value]="operator" (valueChange)="onOperator($event)" [options]="operatorOptions()" [placeholder]="'TASKS.TYPE_OR_SELECT_OPERATOR' | translate" [createLabel]="'TASKS.CREATE_NEW_OPERATOR_EL' | translate" (create)="newOperator()" inputClass="h-11 w-full rounded-lg border border-slate-400 bg-white px-3 text-base text-slate-900 dark:border-slate-600 dark:bg-[#0b1324] dark:text-slate-200" />
      </div>
      <div class="${FOOT}">
        <button class="${GHOST}" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button class="${PRIMARY}" (click)="confirmed.emit(operator)" [disabled]="!operator">{{ (count() ? 'TASKS.ASSIGN' : 'TASKS.REASSIGN') | translate }}</button>
      </div>
    </div>
    @if (creatingOperator()) {<app-new-operator (closed)="creatingOperator.set(false)" (created)="operatorCreated($event)" />}
  `,
})
export class AssignDialogComponent {
  readonly count = input(0);
  readonly initial = input('');
  readonly confirmed = output<string>();
  readonly closed = output<void>();
  private readonly ref = inject(TaskRef);
  readonly operators = this.ref.operators;
  operator = '';
  readonly operatorOptions = computed(() => this.operators().map((o) => ({ value: o })));
  onOperator(v: string): void {
    this.operator = v.trim();
  }
  /** "Create new operator" opens the Create New Operator popup and selects the new operator. */
  readonly creatingOperator = signal(false);
  newOperator(): void {
    this.creatingOperator.set(true);
  }
  operatorCreated(op: { id: string; name: string }): void {
    this.ref.addOperator(op.name, op.id);
    this.onOperator(op.name);
  }
  ngOnInit(): void {
    this.operator = this.initial() && this.operators().includes(this.initial()) ? this.initial() : '';
  }
}

@Component({
  selector: 'app-cancel-dialog',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="${CARD}" role="alertdialog" [attr.aria-label]="'TASKS.CANCEL_TASK_TITLE' | translate">
      <div class="${HEAD} !bg-red-100 dark:!bg-red-950/40">
        <span class="flex items-center gap-2"><span class="material-icons text-red-600">error</span>{{ 'TASKS.CANCEL_TASK_TITLE' | translate }}</span>
        <button class="material-icons text-slate-600" (click)="closed.emit()" [attr.aria-label]="'COMMON.CLOSE' | translate">close</button></div>
      <div class="px-5 py-5 text-lg text-slate-800 dark:text-slate-200">
        {{ count() > 1 ? ('TASKS.CONFIRM_CANCEL_MANY' | translate:{ count: count() }) : ('TASKS.CONFIRM_CANCEL_ONE' | translate) }}<br />{{ 'COMMON.CANNOT_UNDO' | translate }}
      </div>
      <div class="${FOOT}">
        <button class="${GHOST}" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button class="rounded-md bg-red-600 px-5 py-2 font-semibold text-white hover:bg-red-700" (click)="confirmed.emit()">{{ 'TASKS.YES_CANCEL' | translate }}</button>
      </div>
    </div>
  `,
})
export class CancelDialogComponent {
  readonly count = input(1);
  readonly confirmed = output<void>();
  readonly closed = output<void>();
}

@Component({
  selector: 'app-hold-dialog',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="${CARD}" role="alertdialog" [attr.aria-label]="'TASKS.HOLD_BLOCKED_WARNING' | translate">
      <div class="${HEAD}">
        <span class="flex items-center gap-2"><span class="material-icons text-orange-500">warning</span>{{ 'TASKS.HOLD_BLOCKED_WARNING' | translate }}</span>
        <button class="material-icons text-slate-600" (click)="closed.emit()" [attr.aria-label]="'COMMON.CLOSE' | translate">close</button></div>
      <div class="px-5 py-4">
        <div class="rounded-lg border border-red-300 bg-red-100 p-3 text-red-800">
          <div class="flex items-center gap-2 font-bold"><span class="material-icons text-red-600">warning</span>{{ 'TASKS.CONTAINER_ON_HOLD_HDR' | translate }}</div>
          {{ 'TASKS.CONTAINER_HOLD_MSG' | translate:{ container: container(), hold: hold() } }}
        </div>
        <div class="mt-4 flex justify-end gap-3">
          <button class="rounded-md border border-slate-500 px-4 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800" (click)="details.emit()">{{ 'COMMON.VIEW_DETAILS' | translate }}</button>
          <button class="rounded-md border border-slate-500 px-4 py-2 font-medium hover:bg-slate-50 dark:hover:bg-slate-800" (click)="approval.emit()">{{ 'YARD.REQUEST_APPROVAL' | translate }}</button>
        </div>
      </div>
    </div>
  `,
})
export class HoldDialogComponent {
  readonly container = input('MSKU4567890');
  readonly hold = input('Customs');
  readonly details = output<void>();
  readonly approval = output<void>();
  readonly closed = output<void>();
}

@Component({
  selector: 'app-optimize-dialog',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="${CARD}" role="dialog" [attr.aria-label]="'TASKS.OPTIMIZE_AGAIN' | translate">
      <div class="${HEAD}">{{ 'TASKS.OPTIMIZE_AGAIN' | translate }}<button class="material-icons text-slate-600" (click)="closed.emit()" [attr.aria-label]="'COMMON.CLOSE' | translate">close</button></div>
      <div class="px-5 py-5 text-center text-lg text-slate-800 dark:text-slate-200">
        <span class="material-icons text-4xl text-slate-700 dark:text-slate-300">sync</span>
        <p class="mt-2">{{ 'TASKS.RERUN_OPT_CONFIRM' | translate }}<br />{{ 'TASKS.MAY_UPDATE_DEST' | translate }}</p>
      </div>
      <div class="${FOOT}">
        <button class="${GHOST}" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button class="${PRIMARY}" (click)="confirmed.emit()">{{ 'TASKS.OPTIMIZE' | translate }}</button>
      </div>
    </div>
  `,
})
export class OptimizeDialogComponent {
  readonly confirmed = output<void>();
  readonly closed = output<void>();
}

export type ToastKind = 'success' | 'info';
export interface ToastMsg {
  kind: ToastKind;
  title: string;
  text: string;
}

/** Stack of confirmation toasts (Task created / Task assigned / Optimization completed). */
@Component({
  selector: 'app-toast-stack',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-3" aria-live="polite">
      @for (t of toasts(); track $index) {
        <div class="flex items-start gap-3 rounded-lg border-2 px-4 py-3 shadow-md"
          [class]="t.kind === 'success' ? 'border-emerald-500 bg-emerald-50 text-slate-900' : 'border-sky-400 bg-sky-50 text-slate-900'">
          <span class="material-icons text-2xl" [class]="t.kind === 'success' ? 'text-emerald-600' : 'text-sky-600'">{{ t.kind === 'success' ? 'check_circle' : 'info' }}</span>
          <div><div class="font-bold">{{ t.title }}</div><div>{{ t.text }}</div></div>
        </div>
      }
    </div>
  `,
})
export class ToastStackComponent {
  readonly toasts = input<ToastMsg[]>([]);
}
