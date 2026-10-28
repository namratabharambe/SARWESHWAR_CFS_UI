import { Component, OnDestroy, input, output, signal } from '@angular/core';
import { AvatarComponent } from '../shared/avatar.component';
import { ModalComponent } from '../shared/modal.component';
import { User } from './users.models';

/** Simulated password-reset request. Never generates, shows or stores a password, and sends no email. */
@Component({
  selector: 'app-sa-reset-password',
  imports: [AvatarComponent, ModalComponent],
  template: `
    <app-sa-modal title="Reset Password" subtitle="Request a password reset for the selected user." [width]="480" (closed)="closed.emit()">
      <div class="user">
        <app-sa-avatar [name]="user().name" [size]="42" />
        <div><strong>{{ user().name }}</strong><small>{{ user().email }}</small></div>
      </div>

      <p class="txt">A password reset can be requested for this account. The user would then be asked to choose a new password the next time they sign in.</p>

      <div class="sec" role="note">
        <span class="material-icons-outlined">shield</span>
        <span><strong>Security notice:</strong> the new password will not be displayed or generated in this interface. This prototype only simulates the request, so no email is sent.</span>
      </div>

      <label class="ck">
        <input type="checkbox" [checked]="agreed()" [disabled]="busy()" (change)="agreed.set($any($event.target).checked)" />
        <span>I confirm that I want to request a password reset for {{ user().name }}.</span>
      </label>

      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()" [disabled]="busy()">Cancel</button>
        <button type="button" class="btn btn--primary" (click)="confirm()" [disabled]="!agreed() || busy()">
          @if (busy()) { <span class="spin" aria-hidden="true"></span>Processing… } @else { Confirm Reset }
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
