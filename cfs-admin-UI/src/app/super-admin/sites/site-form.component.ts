import { Component, OnInit, inject, input, output } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ModalComponent } from '../shared/modal.component';
import { TenantStore } from '../tenants/tenant-store.service';
import { COUNTRIES, REGIONS, SITE_TYPES, STATUSES, TIME_ZONES } from './sites.data';
import { Site, SiteDraft } from './sites.models';

interface Field {
  key: keyof SiteDraft;
  label: string;
  kind?: 'text' | 'select' | 'textarea';
  options?: string[];
  type?: string;
  full?: boolean;
  placeholder?: string;
}

@Component({
  selector: 'app-sa-site-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-sa-modal [title]="site() ? 'Edit Site' : 'Add Site'" [subtitle]="site()?.name ?? 'Create a site in the local prototype data.'" [width]="680" (closed)="closed.emit()">
      <form id="site-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid">
        @for (f of fields; track f.key) {
          <div class="f" [class.f--full]="f.full">
            <label [for]="'sf-' + f.key">{{ f.label }}<span aria-hidden="true"> *</span></label>
            @switch (f.kind) {
              @case ('select') {
                <select [id]="'sf-' + f.key" [formControlName]="f.key">
                  <option value="" disabled>Select {{ f.label.toLowerCase() }}</option>
                  @for (o of f.options; track o) { <option [value]="o">{{ o }}</option> }
                </select>
              }
              @case ('textarea') {
                <textarea [id]="'sf-' + f.key" rows="2" [formControlName]="f.key" [attr.aria-invalid]="invalid(f.key)"></textarea>
              }
              @default {
                <input [id]="'sf-' + f.key" [type]="f.type ?? 'text'" [formControlName]="f.key" [placeholder]="f.placeholder ?? ''" [attr.aria-invalid]="invalid(f.key)" />
              }
            }
            @if (invalid(f.key)) { <small class="err" role="alert">{{ message(f.key, f.label) }}</small> }
          </div>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
        <button type="submit" form="site-form" class="btn btn--primary">Save Site</button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input, select, textarea { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; resize: vertical; }
    input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--sa-blue); }
    [aria-invalid='true'], select.ng-invalid.ng-touched { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 12px; }
    .btn { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class SiteFormComponent implements OnInit {
  readonly site = input<Site | null>(null);
  readonly existingCodes = input<string[]>([]);
  readonly saved = output<SiteDraft>();
  readonly closed = output<void>();

  private readonly tenantStore = inject(TenantStore);
  fields: Field[] = [
    { key: 'tenant', label: 'Tenant', kind: 'select', options: this.tenantStore.tenants().map((t) => t.name), full: true },
    { key: 'name', label: 'Site Name' },
    { key: 'code', label: 'Site Code', placeholder: 'e.g. NST001' },
    { key: 'type', label: 'Site Type', kind: 'select', options: SITE_TYPES },
    { key: 'status', label: 'Status', kind: 'select', options: STATUSES },
    { key: 'address', label: 'Address', kind: 'textarea', full: true },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State' },
    { key: 'region', label: 'Region', kind: 'select', options: REGIONS },
    { key: 'country', label: 'Country', kind: 'select', options: COUNTRIES },
    { key: 'contactEmail', label: 'Contact Email', type: 'email' },
    { key: 'contactPhone', label: 'Contact Phone', type: 'tel' },
    { key: 'timeZone', label: 'Time Zone', kind: 'select', options: TIME_ZONES },
    { key: 'operatingHours', label: 'Operating Hours', placeholder: 'e.g. 24 x 7 or 06:00 – 22:00' },
  ];

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    tenant: ['', Validators.required],
    name: ['', Validators.required],
    code: ['', [Validators.required, (c: AbstractControl) => this.uniqueCode(c)]],
    type: ['', Validators.required],
    status: ['Active', Validators.required],
    address: ['', Validators.required],
    city: ['', Validators.required],
    state: ['', Validators.required],
    region: ['', Validators.required],
    country: ['India', Validators.required],
    contactEmail: ['', [Validators.required, Validators.email]],
    contactPhone: ['', [Validators.required, Validators.pattern(/^[+\d][\d\s-]{6,}$/)]],
    timeZone: [TIME_ZONES[0], Validators.required],
    operatingHours: ['', Validators.required],
  });

  ngOnInit(): void {
    const s = this.site();
    if (s) this.form.patchValue(s);
    if (this.tenantStore.live) {
      // The API stores tenant, name and code only: show and require just those.
      const stored = ['tenant', 'name', 'code'];
      this.fields = this.fields.filter((f) => stored.includes(f.key));
      for (const [k, c] of Object.entries(this.form.controls)) if (!stored.includes(k)) c.clearValidators();
      this.form.updateValueAndValidity();
    }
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
    if (e['duplicate']) return 'This site code is already in use.';
    return 'Invalid value.';
  }

  submit(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.saved.emit({ ...v, code: v.code.trim().toUpperCase() } as SiteDraft);
  }

  private uniqueCode(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value ?? '').trim().toUpperCase();
    return v && v !== this.site()?.code && this.existingCodes().includes(v) ? { duplicate: true } : null;
  }
}
