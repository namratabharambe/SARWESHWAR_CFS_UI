import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { AdminRepository } from 'core/services/admin.repository';
import { AuthService } from 'core/services/auth/auth.service';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'app/core/services/localization.service';

const FIELD = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-[#111a2e] dark:text-slate-200';
const ROLE = 'Operator';

/**
 * "Create new operator" from a task screen: creates a real user with the Operator role at the current site (the same
 * call as Users › Add User), so the operator also appears in Users and can sign in to the operator app.
 */
@Component({
  selector: 'app-new-operator',
  standalone: true,
  imports: [ModalComponent, FormsModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [title]="'TASKS.CREATE_NEW_OPERATOR' | translate" icon="👷" size="sm" (closed)="closed.emit()">
      <div class="space-y-3 text-sm">
        <div class="grid grid-cols-2 gap-3">
          <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'USERS.FIRST_NAME' | translate }} *</span>
            <input [class]="field" [(ngModel)]="firstName" maxlength="50" [attr.aria-label]="'USERS.FIRST_NAME' | translate" /></label>
          <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'USERS.LAST_NAME' | translate }} *</span>
            <input [class]="field" [(ngModel)]="lastName" maxlength="50" [attr.aria-label]="'USERS.LAST_NAME' | translate" /></label>
        </div>
        <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'COMMON.EMAIL' | translate }} *</span>
          <input [class]="field" type="email" [(ngModel)]="email" placeholder="name@company.com" [attr.aria-label]="'COMMON.EMAIL' | translate" /></label>
        <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'USERS.MOBILE' | translate }}</span>
          <input [class]="field" type="tel" [(ngModel)]="mobile" maxlength="15" [attr.aria-label]="'USERS.MOBILE' | translate" /></label>
        <div class="grid grid-cols-2 gap-3">
          <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'USERS.USERNAME' | translate }}</span>
            <input [class]="field" [(ngModel)]="userName" [placeholder]="'TASKS.EMAIL_IF_EMPTY' | translate" autocomplete="off" [attr.aria-label]="'USERS.USERNAME' | translate" /></label>
          <label class="block"><span class="mb-1 block font-semibold text-slate-700 dark:text-slate-300">{{ 'AUTH.PASSWORD' | translate }} *</span>
            <input [class]="field" type="password" [(ngModel)]="password" autocomplete="new-password" [attr.aria-label]="'AUTH.PASSWORD' | translate" /></label>
        </div>
        <p class="text-xs text-slate-500">{{ 'TASKS.OPERATOR_ROLE_NOTE' | translate:{ role: role } }}</p>
        @if (error()) {<p class="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700">{{ error() }}</p>}
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" class="h-10 cursor-pointer rounded-lg border border-slate-300 px-4 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
          <button type="button" class="h-10 cursor-pointer rounded-lg bg-amber-400 px-4 font-bold text-slate-900 hover:bg-amber-300 disabled:opacity-50" [disabled]="saving()" (click)="save()">{{ (saving() ? 'COMMON.SAVING' : 'COMMON.CREATE') | translate }}</button>
        </div>
      </div>
    </app-modal>
  `,
})
export class NewOperatorComponent {
  private readonly repo = inject(AdminRepository);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(LocalizationService);
  readonly field = FIELD;
  readonly role = ROLE;
  firstName = '';
  lastName = '';
  email = '';
  mobile = '';
  userName = '';
  password = '';
  readonly saving = signal(false);
  readonly error = signal('');
  readonly closed = output<void>();
  /** The operator just created: the name the screens show and the user id the API takes. */
  readonly created = output<{ id: string; name: string }>();

  save(): void {
    const first = this.firstName.trim();
    const last = this.lastName.trim();
    const email = this.email.trim();
    if (first.length < 2 || last.length < 2) return void this.error.set(this.i18n.translate('TASKS.ERR_FIRST_LAST_NAME'));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return void this.error.set(this.i18n.translate('TASKS.ERR_VALID_EMAIL'));
    if (this.mobile.trim() && !/^\+?\d{7,15}$/.test(this.mobile.trim())) return void this.error.set(this.i18n.translate('TASKS.ERR_MOBILE_DIGITS'));
    if (this.password.length < 6) return void this.error.set(this.i18n.translate('TASKS.ERR_PASSWORD_MIN'));
    const siteId = this.auth.selectedSiteId();
    this.saving.set(true);
    this.error.set('');
    this.repo
      .saveUser({
        userName: this.userName.trim() || email,
        password: this.password,
        firstName: first,
        lastName: last,
        email,
        mobileNumber: this.mobile.trim(),
        clientId: this.auth.selectedClientId() || undefined,
        siteId: siteId || undefined,
        siteIds: siteId ? [siteId] : [],
        role: ROLE,
        roles: [ROLE],
        siteRoles: siteId ? [{ siteId, role: ROLE }] : undefined,
      })
      .subscribe({
        next: (u) => {
          this.saving.set(false);
          this.created.emit({ id: u.id || u.userId || '', name: `${first} ${last}` });
          this.closed.emit();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(this.repo.extractErrorMessage(err, this.i18n.translate('TASKS.OPERATOR_CREATE_FAILED')));
        },
      });
  }
}
