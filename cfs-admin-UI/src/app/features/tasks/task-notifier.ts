import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';

export type ToastKind = 'success' | 'info' | 'warning' | 'error';

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

/** App-wide confirmation messages for task actions (created, cancelled, assigned, failed...). Survives page changes. */
@Injectable({ providedIn: 'root' })
export class TaskNotifier {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  show(message: string, kind: ToastKind = 'success'): void {
    const id = ++this.seq;
    this.toasts.update((l) => [...l.slice(-3), { id, kind, message }]);
    setTimeout(() => this.dismiss(id), kind === 'error' ? 7000 : 4500);
  }
  /** A live (SignalR) notification; returns its id so it can be dismissed when the client / site changes. */
  showRealtime(message: string): number {
    this.show(message, 'success');
    return this.seq;
  }
  dismiss(id: number): void {
    this.toasts.update((l) => l.filter((t) => t.id !== id));
  }
}

const STYLE: Record<ToastKind, { icon: string; box: string; fg: string }> = {
  success: { icon: 'check_circle', box: 'border-emerald-500 bg-emerald-50', fg: 'text-emerald-600' },
  info: { icon: 'info', box: 'border-sky-400 bg-sky-50', fg: 'text-sky-600' },
  warning: { icon: 'warning', box: 'border-amber-400 bg-amber-50', fg: 'text-amber-600' },
  error: { icon: 'error', box: 'border-red-400 bg-red-50', fg: 'text-red-600' },
};
const TITLE: Record<ToastKind, string> = { success: 'Done', info: 'Info', warning: 'Notice', error: 'Could not complete' };

/** Rendered once in the app shell. */
@Component({
  selector: 'app-task-toasts',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none fixed right-4 top-16 z-[2000] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2" aria-live="polite">
      @for (t of notifier.toasts(); track t.id) {
        <div class="pointer-events-auto flex items-start gap-3 rounded-lg border-l-4 px-4 py-3 text-slate-900 shadow-lg" [class]="style[t.kind].box" role="status">
          <span class="material-icons text-2xl" [class]="style[t.kind].fg">{{ style[t.kind].icon }}</span>
          <div class="min-w-0 flex-1"><div class="text-sm font-bold">{{ title[t.kind] }}</div><div class="text-sm">{{ t.message }}</div></div>
          <button type="button" class="cursor-pointer text-slate-500 hover:text-slate-800" (click)="notifier.dismiss(t.id)" aria-label="Dismiss"><span class="material-icons text-lg">close</span></button>
        </div>
      }
    </div>
  `,
})
export class TaskToastsComponent {
  readonly notifier = inject(TaskNotifier);
  readonly style = STYLE;
  readonly title = TITLE;
}
