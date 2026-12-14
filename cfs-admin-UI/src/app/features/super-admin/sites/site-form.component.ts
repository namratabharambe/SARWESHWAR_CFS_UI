import { ChangeDetectionStrategy, Component, OnInit, inject, input, output } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { ModalComponent } from '../shared/modal.component';
import { TenantStore } from '../tenants/tenant-store.service';
import { COUNTRIES, REGIONS, SITE_TYPES, STATUSES, TIME_ZONES } from './sites.data';
import { Site, SiteDraft } from './sites.models';

interface Field {
  key: keyof SiteDraft;
  labelKey: string;
  kind?: 'text' | 'select' | 'textarea';
  options?: string[];
  type?: string;
  full?: boolean;
  placeholderKey?: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-site-form',
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe],
  template: `
    <app-sa-modal [title]="(site() ? 'SITES.EDIT_SITE' : 'SUPER_ADMIN.ADD_SITE') | translate" [subtitle]="site()?.name ?? ('SUPER_ADMIN.SITE_FORM_SUB' | translate)" [width]="680" (closed)="closed.emit()">
      <form id="site-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid">
        @for (f of fields; track f.key) {
          <div class="f" [class.f--full]="f.full">
            <label [for]="'sf-' + f.key">{{ f.labelKey | translate }}<span aria-hidden="true"> *</span></label>
            @switch (f.kind) {
              @case ('select') {
                <select [id]="'sf-' + f.key" [formControlName]="f.key">
                  <option value="" disabled>{{ 'SUPER_ADMIN.SELECT_FIELD' | translate:{ field: (f.labelKey | translate).toLowerCase() } }}</option>
                  @for (o of f.options; track o) { <option [value]="o">{{ o }}</option> }
                </select>
              }
              @case ('textarea') {
                <textarea [id]="'sf-' + f.key" rows="2" [formControlName]="f.key" [attr.aria-invalid]="invalid(f.key)"></textarea>
              }
              @default {
                <input [id]="'sf-' + f.key" [type]="f.type ?? 'text'" [formControlName]="f.key" [placeholder]="f.placeholderKey ? (f.placeholderKey | translate) : ''" [attr.aria-invalid]="invalid(f.key)" />
              }
            }
            @if (invalid(f.key)) { <small class="err" role="alert">{{ message(f.key, f.labelKey) }}</small> }
          </div>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button type="submit" form="site-form" class="btn btn--primary">{{ 'SUPER_ADMIN.SAVE_SITE' | translate }}</button>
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
  private readonly i18n = inject(LocalizationService);
  fields: Field[] = [
    { key: 'tenant', labelKey: 'SUPER_ADMIN.TENANT', kind: 'select', options: this.tenantStore.tenants().map((t) => t.name), full: true },
    { key: 'name', labelKey: 'SITES.SITE_NAME' },
    { key: 'code', labelKey: 'SITES.SITE_CODE', placeholderKey: 'SUPER_ADMIN.SITE_CODE_PH' },
    { key: 'type', labelKey: 'SITES.SITE_TYPE', kind: 'select', options: SITE_TYPES },
    { key: 'status', labelKey: 'COMMON.STATUS', kind: 'select', options: STATUSES },
    { key: 'address', labelKey: 'COMMON.ADDRESS', kind: 'textarea', full: true },
    { key: 'city', labelKey: 'COMMON.CITY' },
    { key: 'state', labelKey: 'COMMON.STATE' },
    { key: 'region', labelKey: 'SITES.REGION', kind: 'select', options: REGIONS },
    { key: 'country', labelKey: 'COMMON.COUNTRY', kind: 'select', options: COUNTRIES },
    { key: 'contactEmail', labelKey: 'SUPER_ADMIN.CONTACT_EMAIL', type: 'email' },
    { key: 'contactPhone', labelKey: 'SUPER_ADMIN.CONTACT_PHONE', type: 'tel' },
    { key: 'timeZone', labelKey: 'SITES.TIME_ZONE', kind: 'select', options: TIME_ZONES },
    { key: 'operatingHours', labelKey: 'SITES.OPERATING_HOURS', placeholderKey: 'SUPER_ADMIN.OPERATING_HOURS_PH' },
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
  }

  invalid(key: string): boolean {
    const c = this.form.get(key);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  message(key: string, labelKey: string): string {
    const label = this.i18n.translate(labelKey);
    const e = this.form.get(key)?.errors ?? {};
    if (e['required']) return this.i18n.translate('SUPER_ADMIN.FIELD_REQUIRED', { field: label });
    if (e['email']) return this.i18n.translate('SUPER_ADMIN.ENTER_VALID_EMAIL');
    if (e['pattern']) return this.i18n.translate('SUPER_ADMIN.ENTER_VALID_FIELD', { field: label.toLowerCase() });
    if (e['duplicate']) return this.i18n.translate('SUPER_ADMIN.SITE_CODE_DUPLICATE');
    return this.i18n.translate('SUPER_ADMIN.INVALID_VALUE');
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
