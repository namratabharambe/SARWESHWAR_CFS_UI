import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe } from 'app/shared/pipes';
import { ModalComponent } from '../shared/modal.component';
import { EXPIRIES, ROLES, ROLE_SCOPE, TENANT_NAMES, TENANT_SITES } from './users.data';
import { User, UserDraft, UserRole } from './users.models';

/** Invite (no user, mode='invite'), Direct Create (no user, mode='create'), or Edit (user given) dialog. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-user-form',
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe],
  template: `
    <app-sa-modal
      [title]="(user() ? 'USERS.EDIT_USER' : mode() === 'create' ? 'SUPER_ADMIN.CREATE_USER' : 'USERS.INVITE_USER') | translate"
      [subtitle]="user() ? user()!.email : ((mode() === 'create' ? 'SUPER_ADMIN.CREATE_USER_SUB' : 'SUPER_ADMIN.INVITE_USER_SUB') | translate)"
      [width]="620"
      (closed)="closed.emit()">

      @if (!user()) {
        <div class="mode-tabs" role="tablist">
          <button type="button" class="mode-tab" [class.is-active]="mode() === 'invite'" (click)="setMode('invite')" role="tab" [attr.aria-selected]="mode() === 'invite'">
            <span class="material-icons-outlined">mail</span>
            <span>{{ 'SUPER_ADMIN.INVITE_VIA_EMAIL' | translate }}</span>
          </button>
          <button type="button" class="mode-tab" [class.is-active]="mode() === 'create'" (click)="setMode('create')" role="tab" [attr.aria-selected]="mode() === 'create'">
            <span class="material-icons-outlined">person_add</span>
            <span>{{ 'SUPER_ADMIN.CREATE_DIRECTLY_PASSWORD' | translate }}</span>
          </button>
        </div>

        @if (mode() === 'invite') {
          <div class="notice notice--invite">
            <span class="material-icons-outlined">forward_to_inbox</span>
            <span>{{ 'SUPER_ADMIN.INVITE_NOTICE' | translate }}</span>
          </div>
        } @else {
          <div class="notice notice--create">
            <span class="material-icons-outlined">how_to_reg</span>
            <span>{{ 'SUPER_ADMIN.CREATE_DIRECT_NOTICE' | translate }}</span>
          </div>
        }
      }

      <form id="user-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid">
        <div class="f">
          <label for="uf-first">{{ 'USERS.FIRST_NAME' | translate }} <span aria-hidden="true">*</span></label>
          <input id="uf-first" formControlName="firstName" [attr.aria-invalid]="invalid('firstName')" />
          @if (invalid('firstName')) { <small class="err" role="alert">{{ 'SUPER_ADMIN.FIRST_NAME_REQUIRED' | translate }}</small> }
        </div>
        <div class="f">
          <label for="uf-last">{{ 'USERS.LAST_NAME' | translate }}</label>
          <input id="uf-last" formControlName="lastName" />
        </div>
        <div class="f f--full">
          <label for="uf-username">{{ 'USERS.USERNAME' | translate }} <span aria-hidden="true">*</span></label>
          <input id="uf-username" formControlName="username" autocomplete="off" [attr.aria-invalid]="invalid('username')" />
          @if (invalid('username')) { <small class="err" role="alert">{{ (form.controls.username.errors?.['required'] ? 'SUPER_ADMIN.USERNAME_REQUIRED' : 'SUPER_ADMIN.USERNAME_PATTERN_ERR') | translate }}</small> }
          @else if (!user()) { <small class="hint">{{ 'SUPER_ADMIN.USERNAME_SIGNIN_HINT' | translate }}</small> }
        </div>
        <div class="f f--full">
          <label for="uf-email">{{ 'AUTH.EMAIL_ADDRESS' | translate }} <span aria-hidden="true">*</span></label>
          <input id="uf-email" type="email" formControlName="email" [attr.aria-invalid]="invalid('email') || duplicate()" />
          @if (invalid('email')) { <small class="err" role="alert">{{ (form.controls.email.errors?.['required'] ? 'SUPER_ADMIN.EMAIL_ADDR_REQUIRED' : 'SUPER_ADMIN.ENTER_VALID_EMAIL') | translate }}</small> }
          @else if (duplicate()) { <small class="err" role="alert">{{ 'SUPER_ADMIN.EMAIL_EXISTS' | translate }}</small> }
        </div>

        @if (!user() && mode() === 'create') {
          <div class="f">
            <label for="uf-password">{{ 'AUTH.PASSWORD' | translate }} <span aria-hidden="true">*</span></label>
            <div class="input-wrap">
              <input id="uf-password" [type]="showPassword() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" [attr.aria-invalid]="invalidPassword()" />
              <button type="button" class="eye-btn" (click)="showPassword.set(!showPassword())" [attr.aria-label]="(showPassword() ? 'SUPER_ADMIN.HIDE_PASSWORD' : 'SUPER_ADMIN.SHOW_PASSWORD') | translate" tabindex="-1">
                <span class="material-icons-outlined">{{ showPassword() ? 'visibility_off' : 'visibility' }}</span>
              </button>
            </div>
            @if (invalidPassword()) {
              <small class="err" role="alert">{{ (form.controls.password.errors?.['required'] ? 'SUPER_ADMIN.PASSWORD_REQUIRED' : 'SUPER_ADMIN.PASSWORD_MIN') | translate }}</small>
            } @else {
              <small class="hint">{{ 'SUPER_ADMIN.PASSWORD_HINT' | translate }}</small>
            }
          </div>
          <div class="f">
            <label for="uf-cpassword">{{ 'SUPER_ADMIN.CONFIRM_PASSWORD' | translate }} <span aria-hidden="true">*</span></label>
            <div class="input-wrap">
              <input id="uf-cpassword" [type]="showConfirmPassword() ? 'text' : 'password'" formControlName="confirmPassword" autocomplete="new-password" [attr.aria-invalid]="invalidConfirmPassword()" />
              <button type="button" class="eye-btn" (click)="showConfirmPassword.set(!showConfirmPassword())" [attr.aria-label]="(showConfirmPassword() ? 'SUPER_ADMIN.HIDE_CONFIRM_PASSWORD' : 'SUPER_ADMIN.SHOW_CONFIRM_PASSWORD') | translate" tabindex="-1">
                <span class="material-icons-outlined">{{ showConfirmPassword() ? 'visibility_off' : 'visibility' }}</span>
              </button>
            </div>
            @if (invalidConfirmPassword()) {
              <small class="err" role="alert">{{ (form.controls.confirmPassword.errors?.['required'] ? 'SUPER_ADMIN.CONFIRM_PASSWORD_REQ' : 'SUPER_ADMIN.PASSWORDS_MISMATCH') | translate }}</small>
            }
          </div>
        }

        <div class="f">
          <label for="uf-role">{{ 'USERS.ROLE' | translate }} <span aria-hidden="true">*</span></label>
          <select id="uf-role" formControlName="role">
            <option value="" disabled>{{ 'USERS.SELECT_ROLE' | translate }}</option>
            @for (r of roles; track r) { <option [value]="r">{{ r }}</option> }
          </select>
          @if (invalid('role')) { <small class="err" role="alert">{{ 'SUPER_ADMIN.ROLE_REQUIRED' | translate }}</small> }
          @else if (roleChanged()) { <small class="hint" data-role-changed>{{ 'SUPER_ADMIN.ROLE_CHANGES_FROM_TO' | translate:{ from: user()?.role, to: newRole() } }}</small> }
          @else if (lockedSystemAdmin()) { <small class="hint">{{ 'SUPER_ADMIN.SYSTEM_ADMIN_LOCKED_HINT' | translate }}</small> }
        </div>
        <div class="f">
          <label for="uf-phone">{{ 'SUPER_ADMIN.PHONE_OPTIONAL' | translate }}</label>
          <input id="uf-phone" type="tel" formControlName="phone" [attr.aria-invalid]="invalid('phone')" />
          @if (invalid('phone')) { <small class="err" role="alert">{{ 'SUPER_ADMIN.ENTER_VALID_PHONE' | translate }}</small> }
        </div>
        <div class="f">
          <label for="uf-tenant">{{ 'SUPER_ADMIN.TENANT' | translate }} @if (scope().tenant) {<span aria-hidden="true">*</span>}</label>
          <select id="uf-tenant" formControlName="tenant">
            <option value="">{{ (scope().tenant ? 'SUPER_ADMIN.SELECT_TENANT' : 'SUPER_ADMIN.NOT_APPLICABLE') | translate }}</option>
            @for (t of tenants; track t) { <option [value]="t">{{ t }}</option> }
          </select>
          @if (form.controls.tenant.touched && scope().tenant && !form.value.tenant) { <small class="err" role="alert">{{ 'SUPER_ADMIN.TENANT_REQ_FOR_ROLE' | translate }}</small> }
        </div>
        <div class="f">
          <label for="uf-site">{{ 'SUPER_ADMIN.ASSIGNED_SITE' | translate }} @if (scope().site) {<span aria-hidden="true">*</span>}</label>
          <select id="uf-site" formControlName="site">
            <option value="">{{ (scope().site ? 'SUPER_ADMIN.SELECT_SITE' : 'SUPER_ADMIN.NOT_APPLICABLE') | translate }}</option>
            @for (s of siteOptions(); track s) { <option [value]="s">{{ s }}</option> }
          </select>
          @if (form.controls.site.touched && scope().site && !form.value.site) { <small class="err" role="alert">{{ 'SUPER_ADMIN.SITE_REQ_FOR_ROLE' | translate }}</small> }
        </div>
        @if (!user() && !live() && mode() === 'invite') {
          <div class="f">
            <label for="uf-exp">{{ 'SUPER_ADMIN.INVITATION_EXPIRY' | translate }}</label>
            <select id="uf-exp" formControlName="invitationExpiry">
              @for (e of expiries; track e) { <option [value]="e">{{ e }}</option> }
            </select>
          </div>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button type="submit" form="user-form" class="btn btn--primary" [disabled]="!canSubmit() || busy()">
          {{ (busy() ? 'SUPER_ADMIN.SAVING' : user() ? 'COMMON.SAVE_CHANGES' : mode() === 'create' ? 'SUPER_ADMIN.CREATE_USER' : 'SUPER_ADMIN.SEND_INVITATION') | translate }}
        </button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .mode-tabs { display: flex; background: #eef3f9; padding: 4px; border-radius: 9px; gap: 6px; margin-bottom: 14px; border: 1px solid var(--sa-border); }
    .mode-tab { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 8px 12px; font: inherit; font-size: 13px; font-weight: 600; border: none; background: transparent; color: var(--sa-muted); border-radius: 7px; cursor: pointer; transition: all 0.15s ease; }
    .mode-tab .material-icons-outlined { font-size: 18px; }
    .mode-tab:hover:not(.is-active) { background: rgba(255, 255, 255, 0.6); color: var(--sa-text); }
    .mode-tab.is-active { background: #fff; color: var(--sa-navy-dark, #0b2239); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08); }
    .notice { display: flex; gap: 8px; align-items: center; padding: 8px 12px; border-radius: 8px; font-size: 12px; margin-bottom: 14px; line-height: 1.4; }
    .notice--invite { background: #eff6ff; color: #1e40af; border: 1px solid #bfdbfe; }
    .notice--create { background: #f0fdf4; color: #166534; border: 1px solid #bbf7d0; }
    .notice .material-icons-outlined { font-size: 18px; flex-shrink: 0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input, select { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; }
    select:disabled { background: #f3f8fd; color: var(--sa-muted); }
    input:focus-visible, select:focus-visible { outline: 2px solid var(--sa-blue); }
    [aria-invalid='true'] { border-color: var(--sa-error); }
    .input-wrap { position: relative; display: flex; align-items: center; }
    .input-wrap input { width: 100%; padding-right: 36px; }
    .input-wrap .eye-btn { position: absolute; right: 4px; background: transparent; border: none; padding: 6px; display: inline-flex; align-items: center; justify-content: center; color: var(--sa-muted); cursor: pointer; border-radius: 6px; }
    .input-wrap .eye-btn:hover { color: var(--sa-text); }
    .input-wrap .eye-btn .material-icons-outlined { font-size: 18px; }
    .err { color: var(--sa-error); font-size: 12px; }
    .hint { color: var(--sa-muted); font-size: 11.5px; }
    .btn { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:disabled { opacity: 0.6; cursor: default; }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class UserFormComponent implements OnInit, OnDestroy {
  readonly user = input<User | null>(null);
  readonly initialMode = input<'invite' | 'create'>('invite');
  readonly existingEmails = input<string[]>([]);
  readonly saved = output<UserDraft>();
  readonly closed = output<void>();

  readonly roleOptions = input<string[]>(ROLES);
  readonly tenantOptions = input<string[]>(TENANT_NAMES);
  readonly siteMap = input<Record<string, string[]>>(TENANT_SITES);
  /** Real sign-in: the invitation is emailed by the API. On edit the role and site can be changed; the tenant stays. */
  readonly live = input(false);
  /** Role choices; on edit System Admin is not offered (that is the System Admin switch), unless the user is one. */
  get roles() {
    const all = this.roleOptions();
    if (!this.user() || !this.live()) return all;
    const sys = (r: string) => /^(systemadmin|super admin)$/i.test(r);
    return all.filter((r) => !sys(r) || r === this.user()!.role);
  }
  /** Editing a System Admin: the role stays as it is here. */
  readonly lockedSystemAdmin = computed(() => !!this.user() && this.live() && /^(systemadmin|super admin)$/i.test(this.user()!.role ?? ''));
  /** The role picked differs from the user's current one. */
  readonly roleChanged = computed(() => !!this.user() && !!this.v().role && this.v().role !== this.user()!.role);
  /** The role picked in the form (for the "Role changes from … to …" note). */
  readonly newRole = computed(() => this.v().role ?? '');
  get tenants() { return this.tenantOptions(); }
  readonly expiries = EXPIRIES;
  readonly submitted = signal(false);
  readonly busy = signal(false);
  readonly mode = signal<'invite' | 'create'>('invite');
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);
  private timer?: ReturnType<typeof setTimeout>;

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: [''],
    username: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9._@-]{3,}$/)]],
    email: ['', [Validators.required, Validators.email]],
    password: [''],
    confirmPassword: [''],
    phone: ['', Validators.pattern(/^$|^[+\d][\d\s-]{6,}$/)],
    role: ['', Validators.required],
    tenant: [''],
    site: [{ value: '', disabled: true }],
    invitationExpiry: [EXPIRIES[2]],
  });

  private readonly v = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  readonly scope = computed(() => {
    const r = (this.v().role as UserRole) || 'Viewer';
    if (r === 'Super Admin' || (r as string) === 'SystemAdmin') return { tenant: false, site: false };
    if (r === 'Tenant Admin' || (r as string) === 'TenantAdmin') return { tenant: true, site: false };
    return ROLE_SCOPE[r] ?? { tenant: true, site: true };
  });
  readonly siteOptions = computed(() => this.siteMap()[this.v().tenant ?? ''] ?? []);
  readonly duplicate = computed(() => {
    const e = (this.v().email ?? '').trim().toLowerCase();
    return !!e && e !== this.user()?.email.toLowerCase() && this.existingEmails().includes(e);
  });

  readonly passwordMismatch = computed(() => {
    if (!!this.user() || this.mode() !== 'create') return false;
    const p = this.v().password ?? '';
    const cp = this.v().confirmPassword ?? '';
    return !!cp && p !== cp;
  });

  /** Valid + scope-complete + not a duplicate. Drives the submit button. */
  readonly canSubmit = computed(() => {
    const v = this.v();
    // Edit: name, phone, role and site (the tenant stays); a site-level role needs a site.
    if (this.user() && this.live()) return !!v.firstName?.trim() && this.form.valid && !!this.form.getRawValue().role && (!this.scope().site || !this.form.controls.tenant.value || !!v.site);
    const sc = this.scope();
    const isCreate = !this.user() && this.mode() === 'create';
    if (isCreate) {
      if (this.passwordMismatch()) return false;
      if (!v.password || v.password.length < 6) return false;
    }
    return !!v.firstName?.trim() && !!v.role && this.form.valid && !this.duplicate() && (!sc.tenant || !!v.tenant) && (!sc.site || !!v.site);
  });

  setMode(m: 'invite' | 'create'): void {
    this.mode.set(m);
    const pass = this.form.controls.password;
    const cpass = this.form.controls.confirmPassword;
    if (m === 'create') {
      pass.setValidators([Validators.required, Validators.minLength(6)]);
      cpass.setValidators([Validators.required]);
    } else {
      pass.clearValidators();
      cpass.clearValidators();
      pass.setValue('');
      cpass.setValue('');
    }
    pass.updateValueAndValidity();
    cpass.updateValueAndValidity();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  ngOnInit(): void {
    const u = this.user();
    if (u) {
      const [first, ...rest] = u.name.split(/\s+/);
      this.form.patchValue({ username: u.username ?? '', firstName: u.firstName ?? first, lastName: u.lastName ?? rest.join(' '), email: u.email, phone: u.phone, role: u.role, tenant: u.tenant === 'Platform' ? '' : u.tenant, site: u.sites.length === 1 && u.sites[0] !== 'All Sites' ? u.sites[0] : '' });
      this.form.controls.email.disable();
      this.form.controls.username.disable(); // the sign-in name is fixed once assigned
      // Edit: role and site can be changed (saved through the user's client / site roles); the tenant stays, and a
      // System Admin keeps its role (the System Admin switch changes that).
      if (this.live()) {
        this.form.controls.tenant.disable({ emitEvent: false });
        if (this.lockedSystemAdmin()) [this.form.controls.role, this.form.controls.site].forEach((c) => c.disable({ emitEvent: false }));
      }
    } else {
      this.setMode(this.initialMode());
    }
    // New user: suggest the part of the email before the @ until a username is typed.
    if (!u) this.form.controls.email.valueChanges.subscribe((e) => {
      const f = this.form.controls.username;
      if (f.pristine) f.setValue((e ?? '').split('@')[0].trim(), { emitEvent: false });
    });
    // Site select is only usable once a tenant is chosen; changing tenant clears a site that no longer belongs to it.
    this.form.controls.tenant.valueChanges.subscribe((t) => {
      const site = this.form.controls.site;
      t && this.scope().site ? site.enable({ emitEvent: false }) : site.disable({ emitEvent: false });
      if (!(this.siteMap()[t] ?? []).includes(site.value)) site.setValue('', { emitEvent: false });
    });
    this.form.controls.role.valueChanges.subscribe(() => {
      const f = this.form.controls;
      if (!this.scope().tenant) f.tenant.setValue('');
      f.tenant.value && this.scope().site ? f.site.enable({ emitEvent: false }) : f.site.disable({ emitEvent: false });
      if (!this.scope().site) f.site.setValue('', { emitEvent: false });
    });
    if (this.form.controls.tenant.value && this.scope().site && !this.lockedSystemAdmin()) this.form.controls.site.enable({ emitEvent: false });
  }

  invalid(key: 'firstName' | 'username' | 'email' | 'phone' | 'role'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || this.submitted());
  }

  invalidPassword(): boolean {
    if (this.mode() !== 'create' || !!this.user()) return false;
    const c = this.form.controls.password;
    return c.invalid && (c.touched || this.submitted());
  }

  invalidConfirmPassword(): boolean {
    if (this.mode() !== 'create' || !!this.user()) return false;
    const c = this.form.controls.confirmPassword;
    return (c.invalid || this.passwordMismatch()) && (c.touched || this.submitted());
  }

  submit(): void {
    this.submitted.set(true);
    const v = this.form.getRawValue();
    if (this.busy() || !this.canSubmit()) return this.form.markAllAsTouched();
    const draft: UserDraft = {
      ...v,
      name: `${v.firstName.trim()} ${v.lastName.trim()}`.trim(),
      email: v.email.trim(),
      role: v.role as UserRole,
      mode: this.user() ? undefined : this.mode(),
      password: this.mode() === 'create' ? v.password.trim() : undefined,
    };
    if (this.user() || this.live()) return this.saved.emit(draft);
    // Invitations or demo creations are simulated: show a short processing state, no network call.
    this.busy.set(true);
    this.timer = setTimeout(() => this.saved.emit(draft), 700);
  }
}
