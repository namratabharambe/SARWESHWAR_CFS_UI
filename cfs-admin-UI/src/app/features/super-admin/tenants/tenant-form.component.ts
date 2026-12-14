import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { ModalComponent } from '../shared/modal.component';
import { PLANS } from './tenants.data';
import { Tenant, TenantDraft } from './tenants.models';

export type TenantFormMode = 'add' | 'edit';

interface Field {
  key: keyof TenantDraft;
  labelKey: string;
  type?: string;
  placeholderKey?: string;
  hintKey?: string;
  full?: boolean;
}

/** Add / Edit Tenant. Only Tenant Name, Contact Email and Initial Site Count are required. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-tenant-form',
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe],
  template: `
    <app-sa-modal [title]="(mode() === 'add' ? 'SUPER_ADMIN.ADD_TENANT' : 'SUPER_ADMIN.EDIT_TENANT') | translate" icon="apartment"
      [subtitle]="mode() === 'add' ? ('SUPER_ADMIN.ADD_TENANT_SUB' | translate) : tenant()?.name ?? ''" [width]="680" (closed)="closed.emit()">
      <form id="tenant-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="note"><span class="material-icons-outlined">info</span>{{ 'SUPER_ADMIN.TENANT_REQ_NOTE' | translate }}</p>

        @for (sec of sections; track sec.id; let i = $index) {
          <fieldset class="sec" [style.--i]="i">
            <legend><span class="material-icons-outlined">{{ sec.icon }}</span>{{ sec.titleKey | translate }}</legend>
            @if (sec.id === 'basic') {
              <div class="logo-row">
                <div class="logo-box">
                  @if (logo()) { <img [src]="logo()" [alt]="'SUPER_ADMIN.TENANT_LOGO_PREVIEW' | translate" /> } @else { <span class="material-icons-outlined">add_photo_alternate</span> }
                </div>
                <div class="logo-actions">
                  <div class="logo-btns">
                    <button type="button" class="btn btn--sm" (click)="file.click()"><span class="material-icons">upload</span>{{ (logo() ? 'SUPER_ADMIN.CHANGE_LOGO' : 'SUPER_ADMIN.UPLOAD_LOGO') | translate }}</button>
                    @if (logo()) { <button type="button" class="btn btn--sm" (click)="logo.set('')">{{ 'COMMON.REMOVE' | translate }}</button> }
                  </div>
                  <input #file type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" (change)="pickLogo($event)" [attr.aria-label]="'SUPER_ADMIN.TENANT_LOGO_FILE' | translate" />
                  @if (logoError()) { <small class="err" role="alert">{{ logoError() }}</small> }
                  @else { <small class="hint">{{ 'SUPER_ADMIN.LOGO_HINT' | translate }}</small> }
                </div>
              </div>
            }
            <div class="grid">
              @for (f of sec.fields; track f.key) {
                <div class="f" [class.f--full]="f.full">
                  <label [for]="'tf-' + f.key">{{ f.labelKey | translate }}</label>
                  @if (f.key === 'plan') {
                    <select id="tf-plan" formControlName="plan">
                      <option value="">{{ 'SUPER_ADMIN.SELECT_PLAN' | translate }}</option>
                      @for (p of plans; track p) { <option [value]="p">{{ p }}</option> }
                    </select>
                  } @else {
                    <input [id]="'tf-' + f.key" [type]="f.type ?? 'text'" [formControlName]="f.key" [placeholder]="f.placeholderKey ? (f.placeholderKey | translate) : ''"
                      [attr.aria-invalid]="invalid(f.key)" [attr.aria-required]="required.includes(f.key)" />
                  }
                  @if (invalid(f.key)) { <small class="err" role="alert">{{ message(f.key, f.labelKey) }}</small> }
                  @else if (f.hintKey) { <small class="hint">{{ f.hintKey | translate }}</small> }
                </div>
              }
            </div>
          </fieldset>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button type="submit" form="tenant-form" class="btn btn--primary"><span class="material-icons">check</span>{{ 'SUPER_ADMIN.SAVE_TENANT' | translate }}</button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .note { display: flex; gap: 8px; align-items: center; margin: 0 0 14px; padding: 9px 12px; background: #eef4fb; border: 1px solid #cfe0f2; border-radius: 8px; font-size: 12.5px; color: var(--sa-blue);
      .material-icons-outlined { font-size: 18px; } }
    .sec { border: 1px solid var(--sa-border); border-radius: 12px; margin: 0 0 14px; padding: 4px 14px 14px; animation: rise 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) both; animation-delay: calc(var(--i) * 80ms + 120ms); }
    legend { display: flex; align-items: center; gap: 6px; padding: 0 8px; font-size: 13px; font-weight: 700; color: var(--sa-navy);
      .material-icons-outlined { font-size: 18px; color: var(--sa-blue); } }
    .logo-row { display: flex; gap: 14px; align-items: center; margin: 8px 0 12px; }
    .logo-box { flex-shrink: 0; width: 72px; height: 72px; border-radius: 14px; border: 2px dashed var(--sa-border); background: #f7fafd; display: grid; place-items: center; overflow: hidden; color: var(--sa-muted);
      img { width: 100%; height: 100%; object-fit: contain; background: #fff; } .material-icons-outlined { font-size: 30px; } }
    .logo-actions { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .logo-btns { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn--sm { padding: 6px 12px; font-size: 12.5px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; margin-top: 6px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input, select { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; transition: border-color 0.15s, box-shadow 0.15s; }
    input:hover, select:hover { border-color: #b7c8db; }
    input:focus-visible, select:focus-visible { outline: none; border-color: var(--sa-blue); box-shadow: 0 0 0 3px rgba(13, 71, 126, 0.15); }
    input[aria-invalid='true'], select.ng-invalid.ng-touched { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 12px; } .hint { color: var(--sa-muted); font-size: 11.5px; }
    .btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 600; padding: 9px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; .material-icons { font-size: 18px; } }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .sec { animation: none; } }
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
  readonly logo = signal('');
  readonly logoError = signal('');
  readonly required: string[] = ['name', 'contactEmail', 'sites'];
  private readonly i18n = inject(LocalizationService);
  readonly sections: { id: string; titleKey: string; icon: string; fields: Field[] }[] = [
    {
      id: 'basic', titleKey: 'SUPER_ADMIN.BASIC_INFO', icon: 'business',
      fields: [
        { key: 'name', labelKey: 'SUPER_ADMIN.TENANT_NAME', full: true },
        { key: 'code', labelKey: 'SUPER_ADMIN.TENANT_CODE', placeholderKey: 'SUPER_ADMIN.TENANT_CODE_PH', hintKey: 'SUPER_ADMIN.CODE_AUTO_HINT' },
        { key: 'domain', labelKey: 'SUPER_ADMIN.DOMAIN', placeholderKey: 'SUPER_ADMIN.DOMAIN_PH' },
      ],
    },
    {
      id: 'contact', titleKey: 'SUPER_ADMIN.CONTACT', icon: 'contact_mail',
      fields: [
        { key: 'contactName', labelKey: 'SUPER_ADMIN.CONTACT_NAME' },
        { key: 'contactEmail', labelKey: 'SUPER_ADMIN.CONTACT_EMAIL', type: 'email' },
        { key: 'contactPhone', labelKey: 'SUPER_ADMIN.CONTACT_PHONE', type: 'tel', full: true },
      ],
    },
    {
      id: 'subscription', titleKey: 'SUPER_ADMIN.SUBSCRIPTION', icon: 'workspace_premium',
      fields: [
        { key: 'plan', labelKey: 'SUPER_ADMIN.SUBSCRIPTION_PLAN' },
        { key: 'sites', labelKey: 'SUPER_ADMIN.INITIAL_SITE_COUNT', type: 'number' },
        { key: 'subscriptionStart', labelKey: 'SUPER_ADMIN.SUBSCRIPTION_START', type: 'date' },
        { key: 'subscriptionEnd', labelKey: 'SUPER_ADMIN.SUBSCRIPTION_END', type: 'date' },
      ],
    },
  ];

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    name: ['', Validators.required],
    code: ['', (c: AbstractControl) => this.uniqueCode(c)],
    domain: ['', Validators.pattern(/^$|^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/i)],
    contactName: [''],
    contactEmail: ['', [Validators.required, Validators.email]],
    contactPhone: ['', Validators.pattern(/^$|^[+\d][\d\s-]{6,}$/)],
    plan: [''],
    subscriptionStart: [''],
    subscriptionEnd: [''],
    sites: [1, [Validators.required, Validators.min(0)]],
  });

  ngOnInit(): void {
    const t = this.tenant();
    if (t) {
      this.form.patchValue(t);
      this.logo.set(t.logo ?? '');
    }
  }

  /** Reads the chosen image; photos are shrunk to at most 256 px so the logo stays small. */
  pickLogo(e: Event): void {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) return this.logoError.set(this.i18n.translate('SUPER_ADMIN.LOGO_TYPE_ERR'));
    if (file.size > 2 * 1024 * 1024) return this.logoError.set(this.i18n.translate('SUPER_ADMIN.LOGO_SIZE_ERR'));
    this.logoError.set('');
    const reader = new FileReader();
    reader.onerror = () => this.logoError.set(this.i18n.translate('SUPER_ADMIN.LOGO_READ_ERR'));
    reader.onload = () => {
      const url = String(reader.result);
      if (file.type === 'image/svg+xml') return this.logo.set(url);
      const img = new Image();
      img.onerror = () => this.logoError.set(this.i18n.translate('SUPER_ADMIN.LOGO_READ_ERR'));
      img.onload = () => {
        const scale = Math.min(1, 256 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        this.logo.set(canvas.toDataURL('image/png'));
      };
      img.src = url;
    };
    reader.readAsDataURL(file);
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
    if (e['min']) return this.i18n.translate('SUPER_ADMIN.MUST_BE_ZERO_OR_MORE');
    if (e['duplicate']) return this.i18n.translate('SUPER_ADMIN.CODE_DUPLICATE');
    if (e['range']) return this.i18n.translate('SUPER_ADMIN.END_AFTER_START');
    return this.i18n.translate('SUPER_ADMIN.INVALID_VALUE');
  }

  submit(): void {
    const { subscriptionStart: s, subscriptionEnd: e } = this.form.controls;
    if (s.value && e.value && e.value < s.value) e.setErrors({ ...e.errors, range: true });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // The first problem can be off-screen in the scrolled dialog, so bring it into view.
      setTimeout(() => {
        const bad = document.querySelector<HTMLElement>('#tenant-form [aria-invalid="true"]');
        bad?.scrollIntoView({ block: 'center' });
        bad?.focus();
      });
      return;
    }
    const v = this.form.getRawValue();
    const domain = v.domain.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
    this.saved.emit({ ...v, domain, logo: this.logo(), code: v.code.trim().toUpperCase(), plan: v.plan as TenantDraft['plan'], sites: Number(v.sites) });
  }

  private uniqueCode(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value ?? '').trim().toUpperCase();
    return v && v !== this.tenant()?.code && this.existingCodes().includes(v) ? { duplicate: true } : null;
  }
}
