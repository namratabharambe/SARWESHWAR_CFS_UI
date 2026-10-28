import { Component, OnInit, inject, input, output } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ModalComponent } from '../shared/modal.component';
import { PLANS } from './tenants.data';
import { Tenant, TenantDraft } from './tenants.models';

export type TenantFormMode = 'add' | 'edit' | 'view';

@Component({
  selector: 'app-sa-tenant-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-sa-modal [title]="titles[mode()]" [subtitle]="subtitle()" [width]="640" (closed)="closed.emit()">
      <form id="tenant-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid">
        @for (f of fields; track f.key) {
          <div class="f" [class.f--full]="f.full">
            <label [for]="'tf-' + f.key">{{ f.label }}@if (f.required && mode() !== 'view') {<span aria-hidden="true"> *</span>}</label>
            @if (f.key === 'plan') {
              <select [id]="'tf-plan'" formControlName="plan">
                <option value="" disabled>Select plan</option>
                @for (p of plans; track p) { <option [value]="p">{{ p }}</option> }
              </select>
            } @else {
              <input [id]="'tf-' + f.key" [type]="f.type ?? 'text'" [formControlName]="f.key" [placeholder]="f.placeholder ?? ''"
                [attr.aria-invalid]="invalid(f.key)" />
            }
            @if (invalid(f.key)) { <small class="err" role="alert">{{ message(f.key, f.label) }}</small> }
          </div>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">{{ mode() === 'view' ? 'Close' : 'Cancel' }}</button>
        @if (mode() !== 'view') {
          <button type="submit" form="tenant-form" class="btn btn--primary">Save Tenant</button>
        }
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input, select { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; }
    input:disabled, select:disabled { background: #f3f8fd; color: var(--sa-text); opacity: 1; }
    input:focus-visible, select:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 0; }
    input[aria-invalid='true'], select.ng-invalid.ng-touched { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 12px; }
    .btn { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class TenantFormComponent implements OnInit {
  readonly mode = input.required<TenantFormMode>();
  readonly tenant = input<Tenant | null>(null);
  readonly existingCodes = input<string[]>([]);
  readonly saved = output<TenantDraft>();
  readonly closed = output<void>();

  readonly plans = PLANS;
  readonly titles: Record<TenantFormMode, string> = { add: 'Add Tenant', edit: 'Edit Tenant', view: 'Tenant Details' };
  readonly fields: { key: keyof TenantDraft; label: string; required: boolean; type?: string; placeholder?: string; full?: boolean }[] = [
    { key: 'name', label: 'Tenant Name', required: true, full: true },
    { key: 'code', label: 'Tenant Code', required: true, placeholder: 'e.g. GLB001' },
    { key: 'domain', label: 'Domain', required: true, placeholder: 'e.g. example.com' },
    { key: 'contactName', label: 'Contact Name', required: true },
    { key: 'contactEmail', label: 'Contact Email', required: true, type: 'email' },
    { key: 'contactPhone', label: 'Contact Phone', required: true, type: 'tel' },
    { key: 'plan', label: 'Subscription Plan', required: true },
    { key: 'subscriptionStart', label: 'Subscription Start Date', required: true, type: 'date' },
    { key: 'subscriptionEnd', label: 'Subscription End Date', required: true, type: 'date' },
    { key: 'sites', label: 'Initial Site Count', required: true, type: 'number' },
  ];

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    name: ['', Validators.required],
    code: ['', [Validators.required, (c: AbstractControl) => this.uniqueCode(c)]],
    domain: ['', [Validators.required, Validators.pattern(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i)]],
    contactName: ['', Validators.required],
    contactEmail: ['', [Validators.required, Validators.email]],
    contactPhone: ['', [Validators.required, Validators.pattern(/^[+\d][\d\s-]{6,}$/)]],
    plan: ['', Validators.required],
    subscriptionStart: ['', Validators.required],
    subscriptionEnd: ['', Validators.required],
    sites: [1, [Validators.required, Validators.min(0)]],
  });

  subtitle = () => (this.mode() === 'add' ? 'Create a tenant in the local prototype data.' : this.tenant()?.name ?? '');

  ngOnInit(): void {
    const t = this.tenant();
    if (t) this.form.patchValue(t);
    if (this.mode() === 'view') this.form.disable();
  }

  invalid(key: string): boolean {
    const c = this.form.get(key);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  message(key: string, label: string): string {
    const e = this.form.get(key)?.errors ?? {};
    if (e['required']) return `${label} is required.`;
    if (e['email']) return 'Enter a valid email address.';
    if (e['pattern']) return `Enter a valid ${label.toLowerCase()}.`;
    if (e['min']) return 'Must be 0 or more.';
    if (e['duplicate']) return 'This tenant code is already in use.';
    if (e['range']) return 'End date must be after the start date.';
    return 'Invalid value.';
  }

  submit(): void {
    const { subscriptionStart: s, subscriptionEnd: e } = this.form.controls;
    if (s.value && e.value && e.value < s.value) e.setErrors({ ...e.errors, range: true });
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.saved.emit({ ...v, code: v.code.trim().toUpperCase(), plan: v.plan as TenantDraft['plan'], sites: Number(v.sites) });
  }

  private uniqueCode(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value ?? '').trim().toUpperCase();
    return v && v !== this.tenant()?.code && this.existingCodes().includes(v) ? { duplicate: true } : null;
  }
}
