import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from 'core/services/auth/auth.service';
import { MyProfileService } from 'core/services/my-profile.service';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { LocalizationService } from 'core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';

type View = 'view' | 'edit' | 'reset';

/** My Profile: view and edit basic details, and request a password-reset link (same flow as the Administration portal). */
@Component({
  selector: 'app-profile-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [title]="titleKey[view()] | translate" [subtitle]="subtitleKey[view()] | translate" icon="👤" size="md" (closed)="closed.emit()">
      @switch (view()) {
        @case ('view') {
          <div class="mb-4 flex items-center gap-3">
            <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-lg font-black text-white">{{ auth.userInitials() }}</div>
            <div>
              <div class="text-base font-extrabold text-slate-900 dark:text-white">{{ my.fullName() || auth.userName() }}</div>
              <div class="text-xs font-semibold text-blue-600 dark:text-blue-400">{{ auth.userRoleDisplay() }}</div>
            </div>
          </div>
          <dl class="grid grid-cols-[120px_1fr] gap-x-3 gap-y-2.5 border-t border-slate-200 pt-3 text-[13px] dark:border-slate-700">
            <dt class="text-slate-500">{{ 'PROFILE.USERNAME' | translate }}</dt><dd class="font-semibold break-words">{{ username() }}</dd>
            <dt class="text-slate-500">{{ 'PROFILE.FULL_NAME' | translate }}</dt><dd class="font-semibold">{{ my.fullName() || auth.userName() }}</dd>
            <dt class="text-slate-500">{{ 'PROFILE.EMAIL' | translate }}</dt><dd class="font-semibold break-words">{{ my.record()?.email || '—' }}</dd>
            <dt class="text-slate-500">{{ 'PROFILE.PHONE' | translate }}</dt><dd class="font-semibold">{{ my.record()?.mobileNumber || '—' }}</dd>
            <dt class="text-slate-500">{{ 'PROFILE.ROLE' | translate }}</dt><dd class="font-semibold">{{ auth.userRoleDisplay() }}</dd>
          </dl>
        }
        @case ('edit') {
          <form id="profile-form" [formGroup]="form" (ngSubmit)="save()" novalidate class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500 sm:col-span-2">{{ 'PROFILE.USERNAME' | translate }}
              <input [value]="username()" disabled class="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-2 text-[13px] text-slate-500 dark:border-slate-700 dark:bg-slate-800" />
            </label>
            <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500">{{ 'USERS.FIELD_FIRST_NAME' | translate }}
              <input formControlName="firstName" [class]="cls('firstName')" />
              @if (invalid('firstName')) {<small class="text-rose-600" role="alert">{{ 'PROFILE.FIRST_NAME_REQUIRED' | translate }}</small>}
            </label>
            <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500">{{ 'USERS.FIELD_LAST_NAME' | translate }}
              <input formControlName="lastName" [class]="cls('lastName')" />
            </label>
            <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500 sm:col-span-2">{{ 'PROFILE.EMAIL' | translate }}
              <input type="email" formControlName="email" [class]="cls('email')" />
              @if (invalid('email')) {<small class="text-rose-600" role="alert">{{ 'VALIDATION.INVALID_EMAIL' | translate }}</small>}
            </label>
            <label class="flex flex-col gap-1 text-xs font-semibold text-slate-500 sm:col-span-2">{{ 'PROFILE.PHONE' | translate }}
              <input type="tel" formControlName="phone" [class]="cls('phone')" />
              @if (invalid('phone')) {<small class="text-rose-600" role="alert">{{ 'PROFILE.INVALID_PHONE' | translate }}</small>}
            </label>
            @if (error()) {<small class="text-rose-600 sm:col-span-2" role="alert">{{ error() }}</small>}
            <small class="text-[11.5px] text-slate-500 sm:col-span-2">{{ 'PROFILE.SYNC_NOTE' | translate }}</small>
          </form>
        }
        @case ('reset') {
          @if (sent()) {
            <div class="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13.5px] text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200" role="status">
              <span class="material-icons">mark_email_read</span>
              <p class="m-0">{{ 'PROFILE.RESET_SENT' | translate }}</p>
            </div>
          } @else {
            <p class="mb-2.5 text-[13.5px]">{{ 'PROFILE.RESET_PROMPT' | translate }}</p>
            <p class="mb-3 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13.5px] font-semibold break-all dark:border-slate-700 dark:bg-slate-800">
              <span class="material-icons-outlined text-blue-600">mail</span>{{ accountId() }}
            </p>
            @if (error()) {<p class="text-xs text-rose-600" role="alert">{{ error() }}</p>}
          }
        }
      }

      <div class="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
        @switch (view()) {
          @case ('view') {
            <button type="button" class="btn" (click)="view.set('reset')"><span class="material-icons">lock_reset</span>{{ 'AUTH.FORGOT_PASSWORD' | translate }}</button>
            <button type="button" class="btn btn-primary" (click)="startEdit()"><span class="material-icons">edit</span>{{ 'PROFILE.EDIT_PROFILE' | translate }}</button>
          }
          @case ('edit') {
            <button type="button" class="btn" (click)="view.set('view')">{{ 'COMMON.CANCEL' | translate }}</button>
            <button type="submit" form="profile-form" class="btn btn-primary" [disabled]="busy()"><span class="material-icons">check</span>{{ busy() ? ('PROFILE.SAVING' | translate) : ('PROFILE.SAVE_CHANGES' | translate) }}</button>
          }
          @case ('reset') {
            @if (sent()) {
              <button type="button" class="btn btn-primary" (click)="closed.emit()">{{ 'COMMON.DONE' | translate }}</button>
            } @else {
              <button type="button" class="btn" (click)="back()" [disabled]="busy()">{{ 'COMMON.BACK' | translate }}</button>
              <button type="button" class="btn btn-primary" (click)="sendLink()" [disabled]="busy()">{{ busy() ? ('PROFILE.SENDING' | translate) : ('PROFILE.SEND_RESET_LINK' | translate) }}</button>
            }
          }
        }
      </div>
    </app-modal>
  `,
  styles: `
    .btn { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; cursor: pointer; }
    .btn .material-icons { font-size: 18px; }
    .btn-primary { background: #fbbf24; border-color: #fbbf24; color: #0f172a; }
    .btn:disabled { opacity: 0.6; cursor: default; }
  `,
})
export class ProfileDialogComponent implements OnDestroy {
  readonly closed = output<void>();
  readonly auth = inject(AuthService);
  readonly my = inject(MyProfileService);
  private readonly i18n = inject(LocalizationService);
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly view = signal<View>('view');

  constructor() {
    this.my.load();
  }
  readonly busy = signal(false);
  readonly sent = signal(false);
  readonly error = signal('');
  private timer?: ReturnType<typeof setTimeout>;

  readonly titleKey: Record<View, string> = { view: 'PROFILE.TITLE', edit: 'PROFILE.EDIT_PROFILE', reset: 'PROFILE.FORGOT_PASSWORD_TITLE' };
  readonly subtitleKey: Record<View, string> = {
    view: 'PROFILE.SUBTITLE_VIEW',
    edit: 'PROFILE.SUBTITLE_EDIT',
    reset: 'PROFILE.SUBTITLE_RESET',
  };

  private readonly claims = computed(() => this.auth.userClaims() ?? {});
  /** Sign-in name (read-only). */
  readonly username = computed(() => String(this.claims()['unique_name'] ?? this.claims()['preferred_username'] ?? this.claims()['email'] ?? this.claims()['sub'] ?? this.auth.userName()));
  /** What the reset request is sent for: the account's email, falling back to the sign-in name. */
  readonly accountId = computed(() => String(this.my.record()?.email || this.claims()['email'] || this.username()));
  readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: [''],
    email: ['', Validators.email],
    phone: ['', Validators.pattern(/^$|^[+\d][\d\s-]{6,}$/)],
  });

  cls(key: 'firstName' | 'lastName' | 'email' | 'phone'): string {
    return 'rounded-lg border px-2.5 py-2 text-[13px] font-normal text-slate-900 dark:bg-[#0b1324] dark:text-slate-100 ' + (this.invalid(key as 'firstName') ? 'border-rose-500' : 'border-slate-300 dark:border-slate-600');
  }
  invalid(key: 'firstName' | 'email' | 'phone'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || c.dirty);
  }

  startEdit(): void {
    const r = this.my.record();
    this.form.reset({ firstName: r?.firstName ?? '', lastName: r?.lastName ?? '', email: r?.email ?? '', phone: r?.mobileNumber ?? '' });
    this.error.set('');
    this.view.set('edit');
  }

  save(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.error.set('');
    this.my.save({ firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim(), mobileNumber: v.phone.trim() || null }).subscribe({
      next: () => {
        this.busy.set(false);
        this.view.set('view');
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.message || err?.error?.detail || this.i18n.translate('PROFILE.SAVE_FAILED'));
      },
    });
  }

  back(): void {
    this.error.set('');
    this.view.set('view');
  }

  /** The portal's own forgot-password request. */
  sendLink(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.auth.forgotPassword(this.accountId()).subscribe({
      next: () => this.finish(),
      error: (err) => {
        // The backend may answer 200/204 as an "error" for an empty body; anything else is a real failure.
        if (err?.status === 200 || err?.status === 204) return this.finish();
        this.busy.set(false);
        this.error.set(err?.error?.message || err?.error?.detail || this.i18n.translate('PROFILE.RESET_FAILED'));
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
