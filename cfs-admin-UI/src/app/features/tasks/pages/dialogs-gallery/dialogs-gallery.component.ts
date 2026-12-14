import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PageHeaderComponent } from '../../dialogs/task-header';
import { Router } from '@angular/router';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import {
  AssignDialogComponent, CancelDialogComponent, HoldDialogComponent, OptimizeDialogComponent, ToastMsg, ToastStackComponent,
} from '../../dialogs/task-dialogs';

/** Screen 11: every dialog from Fig 11.1, live and wired to the same actions the other screens use. */
@Component({
  selector: 'app-dialogs-gallery',
  standalone: true,
  imports: [PageHeaderComponent, AssignDialogComponent, CancelDialogComponent, HoldDialogComponent, OptimizeDialogComponent, ToastStackComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="task-page flex flex-col gap-4">
      <app-page-header [title]="'TASKS.DIALOGS_GALLERY_TITLE' | translate" />

      <div class="grid grid-cols-1 justify-items-center gap-5 md:grid-cols-2 xl:grid-cols-3">
        @if (!gone().includes('assign')) {<app-assign-dialog (confirmed)="assigned($event)" (closed)="close('assign')" />}
        @if (!gone().includes('bulk')) {<app-assign-dialog [count]="3" (confirmed)="bulk($event)" (closed)="close('bulk')" />}
        @if (!gone().includes('cancel')) {<app-cancel-dialog (confirmed)="cancelled()" (closed)="close('cancel')" />}
        @if (!gone().includes('hold')) {<app-hold-dialog (details)="router.navigate(['/tasks', 'TSK-001247'])" (approval)="router.navigate(['/tasks/manual'], { queryParams: { container: 'MSKU4567890' } })" (closed)="close('hold')" />}
        @if (!gone().includes('opt')) {<app-optimize-dialog (confirmed)="optimized()" (closed)="close('opt')" />}
        <div class="w-full max-w-md rounded-xl border border-slate-300 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/40">
          <app-toast-stack [toasts]="toasts()" />
        </div>
      </div>
      @if (gone().length) {
        <button class="self-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="gone.set([])">{{ 'TASKS.RESTORE_DIALOGS' | translate }}</button>
      }
    </div>
  `,
})
export class DialogsGalleryComponent {
  readonly router = inject(Router);
  private readonly i18n = inject(LocalizationService);
  readonly gone = signal<string[]>([]);
  // Starts with the three sample toasts from the figure; each dialog action pushes a new one on top.
  readonly toasts = signal<ToastMsg[]>([
    { kind: 'success', title: this.i18n.translate('TASKS.TOAST_CREATED_TITLE'), text: `${this.i18n.translate('TASKS.TASK_PREFIX')} TSK-001248 ${this.i18n.translate('TASKS.HAS_BEEN_CREATED')}` },
    { kind: 'info', title: this.i18n.translate('TASKS.TOAST_ASSIGNED_TITLE'), text: `${this.i18n.translate('TASKS.ASSIGNED_TO_PREFIX')} Amit Yadav.` },
    { kind: 'success', title: this.i18n.translate('TASKS.OPT_COMPLETED'), text: `${this.i18n.translate('TASKS.FOUND_BETTER_LOC')} (B-04-01).` },
  ]);

  close(k: string): void {
    this.gone.update((g) => [...g, k]);
  }
  private push(t: ToastMsg): void {
    this.toasts.update((l) => [t, ...l].slice(0, 5));
  }
  assigned(op: string): void {
    this.push({ kind: 'info', title: this.i18n.translate('TASKS.TOAST_ASSIGNED_TITLE'), text: `${this.i18n.translate('TASKS.ASSIGNED_TO_PREFIX')} ${op}.` });
  }
  bulk(op: string): void {
    this.push({ kind: 'info', title: this.i18n.translate('TASKS.TOAST_TASKS_ASSIGNED_TITLE'), text: `3 ${this.i18n.translate('TASKS.TASKS_ASSIGNED_TO_PREFIX')} ${op}.` });
  }
  cancelled(): void {
    this.push({ kind: 'success', title: this.i18n.translate('TASKS.TOAST_CANCELLED_TITLE'), text: this.i18n.translate('TASKS.TOAST_CANCELLED_TEXT') });
  }
  optimized(): void {
    this.push({ kind: 'success', title: this.i18n.translate('TASKS.OPT_COMPLETED'), text: `${this.i18n.translate('TASKS.FOUND_BETTER_LOC')} (B-04-01).` });
  }
}
