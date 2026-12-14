import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';
import { ToastService } from './toast.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-toasts',
  imports: [TranslatePipe],
  template: `
    <div class="host" aria-live="polite">
      @for (t of svc.toasts(); track t.id) {
        <div class="t t--{{ t.kind }}" role="status">
          <span class="material-icons">{{ t.kind === 'success' ? 'check_circle' : t.kind === 'error' ? 'error' : 'info' }}</span>
          <p>{{ t.message }}</p>
          <button type="button" (click)="svc.dismiss(t.id)" [attr.aria-label]="'SUPER_ADMIN.DISMISS_NOTIF' | translate"><span class="material-icons">close</span></button>
        </div>
      }
    </div>
  `,
  styles: `
    .host { position: fixed; right: 16px; bottom: 60px; z-index: 200; display: flex; flex-direction: column; gap: 8px; width: min(380px, calc(100vw - 32px)); }
    .t { display: flex; gap: 10px; align-items: flex-start; padding: 12px; background: #fff; border: 1px solid var(--sa-border); border-left: 4px solid var(--sa-success); border-radius: 10px; box-shadow: 0 8px 24px rgba(6, 39, 70, 0.2); font-size: 13px; }
    .t--error { border-left-color: var(--sa-error); } .t--info { border-left-color: var(--sa-blue); }
    .t > .material-icons { font-size: 20px; color: var(--sa-success); } .t--error > .material-icons { color: var(--sa-error); } .t--info > .material-icons { color: var(--sa-blue); }
    p { margin: 0; flex: 1; line-height: 1.4; }
    button { background: none; border: 0; cursor: pointer; color: var(--sa-muted); padding: 0; border-radius: 4px; .material-icons { font-size: 18px; } &:focus-visible { outline: 2px solid var(--sa-blue); } }
  `,
})
export class ToastHostComponent {
  readonly svc = inject(ToastService);
}
