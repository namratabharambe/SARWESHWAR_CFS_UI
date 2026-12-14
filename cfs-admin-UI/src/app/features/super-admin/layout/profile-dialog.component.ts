import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { AuthService } from 'core/services/auth/auth.service';
import { AvatarComponent } from '../shared/avatar.component';
import { ModalComponent } from '../shared/modal.component';
import { ProfileService } from '../shared/profile.service';
import { ToastService } from '../shared/toast.service';

type View = 'view' | 'edit' | 'reset';

/** My Profile: view and edit personal details, and request a password-reset link. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-profile-dialog',
  imports: [ReactiveFormsModule, ModalComponent, AvatarComponent, TranslatePipe],
  template: `
    <app-sa-modal [title]="titleKeys[view()] | translate" icon="account_circle" [subtitle]="subtitleKeys[view()] | translate" [width]="520" (closed)="closed.emit()">
      @switch (view()) {
        @case ('view') {
          <div class="who">
            <app-sa-avatar [name]="profile().name" [size]="64" />
            <div><strong>{{ profile().name }}</strong><small>{{ 'SUPER_ADMIN.SUPER_ADMIN' | translate }}</small></div>
          </div>
          <dl>
            <dt>{{ 'COMMON.FULL_NAME' | translate }}</dt><dd>{{ profile().name }}</dd>
            <dt>{{ 'COMMON.EMAIL' | translate }}</dt><dd>{{ profile().email || '—' }}</dd>
            <dt>{{ 'COMMON.PHONE' | translate }}</dt><dd>{{ profile().phone || '—' }}</dd>
            <dt>{{ 'SUPER_ADMIN.DESIGNATION' | translate }}</dt><dd>{{ profile().designation || '—' }}</dd>
            <dt>{{ 'SUPER_ADMIN.SIGN_IN_NAME' | translate }}</dt><dd>{{ account.username() }}</dd>
          </dl>
        }
        @case ('edit') {
          <form id="profile-form" [formGroup]="form" (ngSubmit)="save()" novalidate class="grid">
            <div class="f">
              <label for="pr-first">{{ 'USERS.FIRST_NAME' | translate }}</label>
              <input id="pr-first" formControlName="firstName" [attr.aria-invalid]="invalid('firstName')" />
              @if (invalid('firstName')) { <small class="err" role="alert">{{ 'SUPER_ADMIN.FIRST_NAME_REQUIRED' | translate }}</small> }
            </div>
            <div class="f">
              <label for="pr-last">{{ 'USERS.LAST_NAME' | translate }}</label>
              <input id="pr-last" formControlName="lastName" />
            </div>
            <div class="f f--full">
              <label for="pr-email">{{ 'COMMON.EMAIL' | translate }}</label>
              <input id="pr-email" type="email" formControlName="email" [attr.aria-invalid]="invalid('email')" />
              @if (invalid('email')) { <small class="err" role="alert">{{ (form.controls.email.errors?.['required'] ? 'SUPER_ADMIN.EMAIL_REQUIRED' : 'SUPER_ADMIN.ENTER_VALID_EMAIL') | translate }}</small> }
            </div>
            <div class="f">
              <label for="pr-phone">{{ 'COMMON.PHONE' | translate }}</label>
              <input id="pr-phone" type="tel" formControlName="phone" [attr.aria-invalid]="invalid('phone')" />
              @if (invalid('phone')) { <small class="err" role="alert">{{ 'SUPER_ADMIN.ENTER_VALID_PHONE' | translate }}</small> }
            </div>
            <div class="f">
              <label for="pr-des">{{ 'SUPER_ADMIN.DESIGNATION' | translate }}</label>
              <input id="pr-des" formControlName="designation" />
            </div>
            <small class="hint f--full">{{ 'SUPER_ADMIN.PROFILE_LOCAL_HINT' | translate }}</small>
          </form>
        }
        @case ('reset') {
          @if (sent()) {
            <div class="done" role="status">
              <span class="material-icons">{{ account.isDemoAccount() ? 'info' : 'mark_email_read' }}</span>
              <p>{{ sentMessage() }}</p>
            </div>
          } @else {
            <p class="txt">{{ 'SUPER_ADMIN.RESET_LINK_INTRO' | translate }}</p>
            <p class="addr"><span class="material-icons-outlined">mail</span>{{ account.isDemoAccount() ? profile().email : account.accountId() }}</p>
            @if (account.isDemoAccount()) {
              <p class="note">{{ 'SUPER_ADMIN.DEMO_NO_MAILBOX' | translate }}</p>
            }
            @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
          }
        }
      }

      <div footer class="ft">
        @switch (view()) {
          @case ('view') {
            <button type="button" class="btn" (click)="view.set('reset')"><span class="material-icons">lock_reset</span>{{ 'AUTH.FORGOT_PASSWORD' | translate }}</button>
            <button type="button" class="btn btn--primary" (click)="startEdit()"><span class="material-icons">edit</span>{{ 'SUPER_ADMIN.EDIT_PROFILE' | translate }}</button>
          }
          @case ('edit') {
            <button type="button" class="btn" (click)="view.set('view')">{{ 'COMMON.CANCEL' | translate }}</button>
            <button type="submit" form="profile-form" class="btn btn--primary"><span class="material-icons">check</span>{{ 'COMMON.SAVE_CHANGES' | translate }}</button>
          }
          @case ('reset') {
            @if (sent()) {
              <button type="button" class="btn btn--primary" (click)="closed.emit()">{{ 'COMMON.DONE' | translate }}</button>
            } @else {
              <button type="button" class="btn" (click)="back()" [disabled]="busy()">{{ 'COMMON.BACK' | translate }}</button>
              <button type="button" class="btn btn--primary" (click)="sendLink()" [disabled]="busy()">{{ (busy() ? 'SUPER_ADMIN.SENDING' : 'SUPER_ADMIN.SEND_RESET_LINK') | translate }}</button>
            }
          }
        }
      </div>
    </app-sa-modal>
  `,
  styles: `
    .ft { display: contents; }
    .who { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; strong { display: block; font-size: 17px; } small { color: var(--sa-muted); font-size: 12.5px; } }
    dl { display: grid; grid-template-columns: 120px 1fr; gap: 10px 12px; margin: 0; font-size: 13px; padding-top: 12px; border-top: 1px solid var(--sa-border); }
    dt { color: var(--sa-muted); } dd { margin: 0; font-weight: 600; word-break: break-word; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; } .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; transition: border-color 0.15s, box-shadow 0.15s; }
    input:focus-visible { outline: none; border-color: var(--sa-blue); box-shadow: 0 0 0 3px rgba(13, 71, 126, 0.15); }
    [aria-invalid='true'] { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 12px; } .hint { color: var(--sa-muted); font-size: 11.5px; }
    .txt { margin: 0 0 10px; font-size: 13.5px; line-height: 1.5; }
    .addr { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; padding: 10px 12px; background: #f3f8fd; border: 1px solid var(--sa-border); border-radius: 8px; font-weight: 600; font-size: 13.5px; word-break: break-all; .material-icons-outlined { color: var(--sa-blue); } }
    .note { margin: 0; padding: 9px 12px; background: #fff8dc; border: 1px solid #f0dc8a; border-radius: 8px; font-size: 12.5px; line-height: 1.5; }
    .done { display: flex; gap: 12px; align-items: flex-start; padding: 12px; background: #eef7f2; border: 1px solid #c3e6d3; border-radius: 10px; .material-icons { color: var(--sa-success); font-size: 26px; } p { margin: 0; font-size: 13.5px; line-height: 1.5; } }
    .btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 600; padding: 9px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; .material-icons { font-size: 18px; } }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:disabled { opacity: 0.6; cursor: default; }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class ProfileDialogComponent implements OnDestroy {
  readonly closed = output<void>();

  readonly account = inject(ProfileService);
  private readonly cfs = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(LocalizationService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly profile = this.account.profile;
  readonly view = signal<View>('view');
  readonly busy = signal(false);
  readonly sent = signal(false);
  readonly error = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  readonly titleKeys: Record<View, string> = { view: 'SHELL.MY_PROFILE', edit: 'SUPER_ADMIN.EDIT_PROFILE', reset: 'AUTH.FORGOT_PASSWORD' };
  readonly subtitleKeys: Record<View, string> = {
    view: 'SUPER_ADMIN.PROFILE_SUB_VIEW',
    edit: 'SUPER_ADMIN.PROFILE_SUB_EDIT',
    reset: 'SUPER_ADMIN.PROFILE_SUB_RESET',
  };

  readonly sentMessage = computed(() =>
    this.i18n.translate(this.account.isDemoAccount() ? 'SUPER_ADMIN.DEMO_RESET_SENT' : 'SUPER_ADMIN.REAL_RESET_SENT'),
  );

  readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: [''],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', Validators.pattern(/^$|^[+\d][\d\s-]{6,}$/)],
    designation: [''],
  });

  startEdit(): void {
    this.form.reset(this.profile());
    this.view.set('edit');
  }

  invalid(key: 'firstName' | 'email' | 'phone'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || c.dirty);
  }

  save(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.account.update({ name: '', firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim(), phone: v.phone.trim(), designation: v.designation.trim() }).subscribe({
      next: () => {
        this.toast.show(this.i18n.translate('SUPER_ADMIN.PROFILE_UPDATED'));
        this.view.set('view');
      },
      error: () => this.toast.show(this.i18n.translate('SUPER_ADMIN.PROFILE_SAVE_FAILED')),
    });
  }

  back(): void {
    this.error.set('');
    this.view.set('view');
  }

  /** Real account: the portal's own forgot-password request. Demo account: nothing is sent. */
  sendLink(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    if (this.account.isDemoAccount()) {
      this.timer = setTimeout(() => this.finish(), 700);
      return;
    }
    this.cfs.forgotPassword(this.account.accountId()).subscribe({
      next: () => this.finish(),
      error: (err) => {
        // The backend may answer 200/204 as an "error" for an empty body; anything else is a real failure.
        if (err?.status === 200 || err?.status === 204) return this.finish();
        this.busy.set(false);
        this.error.set(err?.error?.message || err?.error?.detail || this.i18n.translate('SUPER_ADMIN.RESET_REQUEST_FAILED'));
      },
    });
  }

  private finish(): void {
    this.busy.set(false);
    this.sent.set(true);
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }
}
