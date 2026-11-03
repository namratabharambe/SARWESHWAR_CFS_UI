import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { PageHeaderComponent } from '../../dialogs/task-header';
import { Router } from '@angular/router';
import {
  AssignDialogComponent, CancelDialogComponent, HoldDialogComponent, OptimizeDialogComponent, ToastMsg, ToastStackComponent,
} from '../../dialogs/task-dialogs';

/** Screen 11: every dialog from Fig 11.1, live and wired to the same actions the other screens use. */
@Component({
  selector: 'app-dialogs-gallery',
  standalone: true,
  imports: [PageHeaderComponent, AssignDialogComponent, CancelDialogComponent, HoldDialogComponent, OptimizeDialogComponent, ToastStackComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="task-page flex flex-col gap-4">
      <app-page-header title="Small Modals &amp; Popups" />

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
        <button class="self-center rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="gone.set([])">Restore closed dialogs</button>
      }
    </div>
  `,
})
export class DialogsGalleryComponent {
  readonly router = inject(Router);
  readonly gone = signal<string[]>([]);
  // Starts with the three sample toasts from the figure; each dialog action pushes a new one on top.
  readonly toasts = signal<ToastMsg[]>([
    { kind: 'success', title: 'Task created successfully', text: 'Task TSK-001248 has been created.' },
    { kind: 'info', title: 'Task assigned', text: 'Task has been assigned to Amit Yadav.' },
    { kind: 'success', title: 'Optimization completed', text: 'Found a better location (B-04-01).' },
  ]);

  close(k: string): void {
    this.gone.update((g) => [...g, k]);
  }
  private push(t: ToastMsg): void {
    this.toasts.update((l) => [t, ...l].slice(0, 5));
  }
  assigned(op: string): void {
    this.push({ kind: 'info', title: 'Task assigned', text: `Task has been assigned to ${op}.` });
  }
  bulk(op: string): void {
    this.push({ kind: 'info', title: 'Tasks assigned', text: `3 tasks have been assigned to ${op}.` });
  }
  cancelled(): void {
    this.push({ kind: 'success', title: 'Task cancelled', text: 'The task has been cancelled.' });
  }
  optimized(): void {
    this.push({ kind: 'success', title: 'Optimization completed', text: 'Found a better location (B-04-01).' });
  }
}
