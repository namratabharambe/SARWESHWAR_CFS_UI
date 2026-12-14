import { ChangeDetectionStrategy, Component, OnDestroy, input, output, signal } from '@angular/core';
import { TranslatePipe } from 'app/shared/pipes';
import { AvatarComponent } from '../shared/avatar.component';
import { ModalComponent } from '../shared/modal.component';
import { User } from './users.models';

/** Simulated password-reset request. Never generates, shows or stores a password, and sends no email. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-reset-password',
  imports: [AvatarComponent, ModalComponent, TranslatePipe],
  template: `
    <app-sa-modal [title]="'SUPER_ADMIN.RESET_PASSWORD' | translate" [subtitle]="'SUPER_ADMIN.RESET_PW_SUBTITLE' | translate" [width]="480" (closed)="closed.emit()">
      <div class="user">
        <app-sa-avatar [name]="user().name" [size]="42" />
        <div><strong>{{ user().name }}</strong><small>{{ user().email }}</small></div>
      </div>

      <p class="txt">{{ 'SUPER_ADMIN.RESET_PW_DESC' | translate }}</p>

      <div class="sec" role="note">
        <span class="material-icons-outlined">shield</span>
        <span [innerHTML]="'SUPER_ADMIN.RESET_PW_SECURITY_NOTE' | translate"></span>
      </div>

      <label class="ck">
        <input type="checkbox" [checked]="agreed()" [disabled]="busy()" (change)="agreed.set($any($event.target).checked)" />
        <span>{{ 'SUPER_ADMIN.RESET_PW_CONFIRM_CHECK' | translate:{ name: user().name } }}</span>
      </label>

      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()" [disabled]="busy()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button type="button" class="btn btn--primary" (click)="confirm()" [disabled]="!agreed() || busy()">
          @if (busy()) { <span class="spin" aria-hidden="true"></span>{{ 'COMMON.PROCESSING' | translate }} } @else { {{ 'SUPER_ADMIN.CONFIRM_RESET' | translate }} }
        </button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .user { display: flex; align-items: center; gap: 12px; padding: 10px 12px; background: #f3f8fd; border: 1px solid var(--sa-border); border-radius: 10px; margin-bottom: 14px;
      div { display: flex; flex-direction: column; } small { color: var(--sa-muted); font-size: 12px; } }
    .txt { margin: 0 0 12px; font-size: 13px; line-height: 1.5; }
    .sec { display: flex; gap: 10px; padding: 10px 12px; margin-bottom: 14px; background: #fff8dc; border: 1px solid #f0dc8a; border-radius: 8px; font-size: 12.5px; line-height: 1.5; .material-icons-outlined { font-size: 20px; color: #8a6a00; } }
    .ck { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; cursor: pointer; input { width: 16px; height: 16px; margin-top: 2px; accent-color: var(--sa-blue); } }
    .btn { display: inline-flex; align-items: center; gap: 8px; font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:disabled { opacity: 0.55; cursor: default; }
    .btn:focus-visible, input:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    .spin { width: 14px; height: 14px; border: 2px solid rgba(4, 29, 60, 0.3); border-top-color: var(--sa-navy-dark); border-radius: 50%; animation: s 0.7s linear infinite; }
    @keyframes s { to { transform: rotate(360deg); } }
  `,
})
export class ResetPasswordDialogComponent implements OnDestroy {
  readonly user = input.required<User>();
  readonly confirmed = output<void>();
  readonly closed = output<void>();

  readonly agreed = signal(false);
  readonly busy = signal(false);
  private timer?: ReturnType<typeof setTimeout>;

  confirm(): void {
    if (!this.agreed() || this.busy()) return;
    this.busy.set(true);
    this.timer = setTimeout(() => this.confirmed.emit(), 800);
  }
  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }
}
