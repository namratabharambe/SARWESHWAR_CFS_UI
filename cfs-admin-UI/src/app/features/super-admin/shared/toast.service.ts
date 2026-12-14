import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: number;
  kind: 'success' | 'info' | 'error';
  message: string;
}

/** Tiny in-memory toast queue. Rendered by <app-sa-toasts> in the layout. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private seq = 0;

  show(message: string, kind: Toast['kind'] = 'success'): void {
    const id = ++this.seq;
    this.toasts.update((l) => [...l, { id, kind, message }]);
    setTimeout(() => this.dismiss(id), 5000);
  }
  dismiss(id: number): void {
    this.toasts.update((l) => l.filter((t) => t.id !== id));
  }
}
