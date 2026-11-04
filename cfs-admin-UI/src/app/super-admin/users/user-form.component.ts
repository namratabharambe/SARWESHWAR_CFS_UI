import { Component, OnDestroy, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { startWith } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { ModalComponent } from '../shared/modal.component';
import { EXPIRIES, ROLES, ROLE_SCOPE, TENANT_NAMES, TENANT_SITES } from './users.data';
import { User, UserDraft, UserRole } from './users.models';

/** Invite (no user) or Edit (user given) dialog. */
@Component({
  selector: 'app-sa-user-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-sa-modal [title]="user() ? 'Edit User' : 'Invite User'"
      [subtitle]="user() ? user()!.email : 'Invite a user to access Prosper SmartYard 2.0.'" [width]="620" (closed)="closed.emit()">
      <form id="user-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid">
        <div class="f">
          <label for="uf-first">First Name <span aria-hidden="true">*</span></label>
          <input id="uf-first" formControlName="firstName" [attr.aria-invalid]="invalid('firstName')" />
          @if (invalid('firstName')) { <small class="err" role="alert">First name is required.</small> }
        </div>
        <div class="f">
          <label for="uf-last">Last Name</label>
          <input id="uf-last" formControlName="lastName" />
        </div>
        <div class="f f--full">
          <label for="uf-username">Username <span aria-hidden="true">*</span></label>
          <input id="uf-username" formControlName="username" autocomplete="off" [attr.aria-invalid]="invalid('username')" />
          @if (invalid('username')) { <small class="err" role="alert">{{ form.controls.username.errors?.['required'] ? 'Username is required.' : 'Use at least 3 letters, numbers, dots, dashes or @ (no spaces).' }}</small> }
          @else if (!user()) { <small class="hint">The user signs in with this name.</small> }
        </div>
        <div class="f f--full">
          <label for="uf-email">Email Address <span aria-hidden="true">*</span></label>
          <input id="uf-email" type="email" formControlName="email" [attr.aria-invalid]="invalid('email') || duplicate()" />
          @if (invalid('email')) { <small class="err" role="alert">{{ form.controls.email.errors?.['required'] ? 'Email address is required.' : 'Enter a valid email address.' }}</small> }
          @else if (duplicate()) { <small class="err" role="alert">A user with this email already exists.</small> }
        </div>
        <div class="f">
          <label for="uf-role">Role <span aria-hidden="true">*</span></label>
          <select id="uf-role" formControlName="role">
            <option value="" disabled>Select role</option>
            @for (r of roles; track r) { <option [value]="r">{{ r }}</option> }
          </select>
          @if (invalid('role')) { <small class="err" role="alert">Role is required.</small> }
        </div>
        <div class="f">
          <label for="uf-phone">Phone Number (optional)</label>
          <input id="uf-phone" type="tel" formControlName="phone" [attr.aria-invalid]="invalid('phone')" />
          @if (invalid('phone')) { <small class="err" role="alert">Enter a valid phone number.</small> }
        </div>
        <div class="f">
          <label for="uf-tenant">Tenant @if (scope().tenant) {<span aria-hidden="true">*</span>}</label>
          <select id="uf-tenant" formControlName="tenant">
            <option value="">{{ scope().tenant ? 'Select tenant' : 'Not applicable' }}</option>
            @for (t of tenants; track t) { <option [value]="t">{{ t }}</option> }
          </select>
          @if (form.controls.tenant.touched && scope().tenant && !form.value.tenant) { <small class="err" role="alert">Tenant is required for this role.</small> }
        </div>
        <div class="f">
          <label for="uf-site">Assigned Site @if (scope().site) {<span aria-hidden="true">*</span>}</label>
          <select id="uf-site" formControlName="site">
            <option value="">{{ scope().site ? 'Select site' : 'Not applicable' }}</option>
            @for (s of siteOptions(); track s) { <option [value]="s">{{ s }}</option> }
          </select>
          @if (form.controls.site.touched && scope().site && !form.value.site) { <small class="err" role="alert">Site is required for this role.</small> }
        </div>
        @if (!user() && !live()) {
          <div class="f">
            <label for="uf-exp">Invitation Expiry</label>
            <select id="uf-exp" formControlName="invitationExpiry">
              @for (e of expiries; track e) { <option [value]="e">{{ e }}</option> }
            </select>
          </div>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
        <button type="submit" form="user-form" class="btn btn--primary" [disabled]="!canSubmit() || busy()">{{ busy() ? 'Sending…' : user() ? 'Save Changes' : 'Send Invitation' }}</button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input, select { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; }
    select:disabled { background: #f3f8fd; color: var(--sa-muted); }
    input:focus-visible, select:focus-visible { outline: 2px solid var(--sa-blue); }
    [aria-invalid='true'] { border-color: var(--sa-error); }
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
  readonly existingEmails = input<string[]>([]);
  readonly saved = output<UserDraft>();
  readonly closed = output<void>();

  readonly roleOptions = input<string[]>(ROLES);
  readonly tenantOptions = input<string[]>(TENANT_NAMES);
  readonly siteMap = input<Record<string, string[]>>(TENANT_SITES);
  /** Real sign-in: the invitation is emailed by the API and role/scope are fixed on edit. */
  readonly live = input(false);
  get roles() { return this.roleOptions(); }
  get tenants() { return this.tenantOptions(); }
  readonly expiries = EXPIRIES;
  readonly submitted = signal(false);
  readonly busy = signal(false);
  private timer?: ReturnType<typeof setTimeout>;

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    firstName: ['', Validators.required],
    lastName: [''],
    username: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9._@-]{3,}$/)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', Validators.pattern(/^$|^[+\d][\d\s-]{6,}$/)],
    role: ['', Validators.required],
    tenant: [''],
    site: [{ value: '', disabled: true }],
    invitationExpiry: [EXPIRIES[2]],
  });

  private readonly v = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), { initialValue: this.form.getRawValue() });
  readonly scope = computed(() => ROLE_SCOPE[(this.v().role as UserRole) || 'Viewer'] ?? { tenant: true, site: true });
  readonly siteOptions = computed(() => this.siteMap()[this.v().tenant ?? ''] ?? []);
  readonly duplicate = computed(() => {
    const e = (this.v().email ?? '').trim().toLowerCase();
    return !!e && e !== this.user()?.email.toLowerCase() && this.existingEmails().includes(e);
  });

  /** Valid + scope-complete + not a duplicate. Drives the submit button. */
  readonly canSubmit = computed(() => {
    const v = this.v();
    if (this.user() && this.live()) return !!v.firstName?.trim() && this.form.valid; // role and scope are read-only here
    const sc = this.scope();
    return !!v.firstName?.trim() && !!v.role && this.form.valid && !this.duplicate() && (!sc.tenant || !!v.tenant) && (!sc.site || !!v.site);
  });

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
      // The existing API edits name and phone only; role and scope are set when the user is created.
      if (this.live()) [this.form.controls.role, this.form.controls.tenant, this.form.controls.site].forEach((c) => c.disable({ emitEvent: false }));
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
    if (this.form.controls.tenant.value && this.scope().site) this.form.controls.site.enable({ emitEvent: false });
  }

  invalid(key: 'firstName' | 'username' | 'email' | 'phone' | 'role'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || this.submitted());
  }

  submit(): void {
    this.submitted.set(true);
    const v = this.form.getRawValue();
    const s = this.scope();
    if (this.busy() || !this.canSubmit()) return this.form.markAllAsTouched();
    const draft = { ...v, name: `${v.firstName.trim()} ${v.lastName.trim()}`.trim(), email: v.email.trim(), role: v.role as UserRole };
    if (this.user() || this.live()) return this.saved.emit(draft);
    // Invitations are simulated: show a short processing state, no network call.
    this.busy.set(true);
    this.timer = setTimeout(() => this.saved.emit(draft), 700);
  }
}
