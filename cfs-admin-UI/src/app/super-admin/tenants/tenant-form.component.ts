import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ModalComponent } from '../shared/modal.component';
import { PLANS } from './tenants.data';
import { Tenant, TenantDraft } from './tenants.models';

export type TenantFormMode = 'add' | 'edit';

interface Field {
  key: keyof TenantDraft;
  label: string;
  type?: string;
  placeholder?: string;
  hint?: string;
  full?: boolean;
}

/** Add / Edit Tenant. Only Tenant Name, Contact Email and Initial Site Count are required. */
@Component({
  selector: 'app-sa-tenant-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-sa-modal [title]="mode() === 'add' ? 'Add Tenant' : 'Edit Tenant'" icon="apartment"
      [subtitle]="mode() === 'add' ? 'Register a new tenant on the platform.' : tenant()?.name ?? ''" [width]="680" (closed)="closed.emit()">
      <form id="tenant-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <p class="note"><span class="material-icons-outlined">info</span>Only tenant name, contact email and initial site count are required. Everything else can be filled in later.</p>

        @for (sec of sections; track sec.title; let i = $index) {
          <fieldset class="sec" [style.--i]="i">
            <legend><span class="material-icons-outlined">{{ sec.icon }}</span>{{ sec.title }}</legend>
            @if (sec.title === 'Basic Information') {
              <div class="logo-row">
                <div class="logo-box">
                  @if (logo()) { <img [src]="logo()" alt="Tenant logo preview" /> } @else { <span class="material-icons-outlined">add_photo_alternate</span> }
                </div>
                <div class="logo-actions">
                  <div class="logo-btns">
                    <button type="button" class="btn btn--sm" (click)="file.click()"><span class="material-icons">upload</span>{{ logo() ? 'Change logo' : 'Upload logo' }}</button>
                    @if (logo()) { <button type="button" class="btn btn--sm" (click)="logo.set('')">Remove</button> }
                  </div>
                  <input #file type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" (change)="pickLogo($event)" aria-label="Tenant logo file" />
                  @if (logoError()) { <small class="err" role="alert">{{ logoError() }}</small> }
                  @else { <small class="hint">Optional. PNG, JPG, WebP or SVG up to 2 MB. It is shown wherever this tenant appears.</small> }
                </div>
              </div>
            }
            <div class="grid">
              @for (f of sec.fields; track f.key) {
                <div class="f" [class.f--full]="f.full">
                  <label [for]="'tf-' + f.key">{{ f.label }}</label>
                  @if (f.key === 'plan') {
                    <select id="tf-plan" formControlName="plan">
                      <option value="">Select plan</option>
                      @for (p of plans; track p) { <option [value]="p">{{ p }}</option> }
                    </select>
                  } @else {
                    <input [id]="'tf-' + f.key" [type]="f.type ?? 'text'" [formControlName]="f.key" [placeholder]="f.placeholder ?? ''"
                      [attr.aria-invalid]="invalid(f.key)" [attr.aria-required]="required.includes(f.key)" />
                  }
                  @if (invalid(f.key)) { <small class="err" role="alert">{{ message(f.key, f.label) }}</small> }
                  @else if (f.hint) { <small class="hint">{{ f.hint }}</small> }
                </div>
              }
            </div>
          </fieldset>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
        <button type="submit" form="tenant-form" class="btn btn--primary"><span class="material-icons">check</span>Save Tenant</button>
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
  readonly sections: { title: string; icon: string; fields: Field[] }[] = [
    {
      title: 'Basic Information', icon: 'business',
      fields: [
        { key: 'name', label: 'Tenant Name', full: true },
        { key: 'code', label: 'Tenant Code', placeholder: 'e.g. GLB001', hint: 'Generated automatically if left blank.' },
        { key: 'domain', label: 'Domain', placeholder: 'e.g. example.com' },
      ],
    },
    {
      title: 'Contact', icon: 'contact_mail',
      fields: [
        { key: 'contactName', label: 'Contact Name' },
        { key: 'contactEmail', label: 'Contact Email', type: 'email' },
        { key: 'contactPhone', label: 'Contact Phone', type: 'tel', full: true },
      ],
    },
    {
      title: 'Subscription', icon: 'workspace_premium',
      fields: [
        { key: 'plan', label: 'Subscription Plan' },
        { key: 'sites', label: 'Initial Site Count', type: 'number' },
        { key: 'subscriptionStart', label: 'Subscription Start Date', type: 'date' },
        { key: 'subscriptionEnd', label: 'Subscription End Date', type: 'date' },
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
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(file.type)) return this.logoError.set('Choose a PNG, JPG, WebP or SVG image.');
    if (file.size > 2 * 1024 * 1024) return this.logoError.set('The image must be 2 MB or smaller.');
    this.logoError.set('');
    const reader = new FileReader();
    reader.onerror = () => this.logoError.set('That image could not be read.');
    reader.onload = () => {
      const url = String(reader.result);
      if (file.type === 'image/svg+xml') return this.logo.set(url);
      const img = new Image();
      img.onerror = () => this.logoError.set('That image could not be read.');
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
