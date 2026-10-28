import { Component, OnInit, inject, input, output } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ModalComponent } from '../shared/modal.component';
import { Role } from './roles.models';

export interface RoleDraft {
  name: string;
  description: string;
  /** id of the role to copy permissions from, '' for none (create only) */
  copyFrom: string;
}

/** Create Role (no role given) or Edit Role details (role given). */
@Component({
  selector: 'app-sa-role-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-sa-modal [title]="role() ? 'Edit Role' : 'Create Role'" [subtitle]="role() ? role()!.name : 'Add a custom role, then configure its permissions.'" [width]="520" (closed)="closed.emit()">
      <form id="role-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="f">
        <label for="rf-name">Role Name <span aria-hidden="true">*</span></label>
        <input id="rf-name" formControlName="name" [attr.aria-invalid]="invalid('name')" />
        @if (invalid('name')) { <small class="err" role="alert">{{ form.controls.name.errors?.['required'] ? 'Role name is required.' : 'A role with this name already exists.' }}</small> }

        <label for="rf-desc">Description <span aria-hidden="true">*</span></label>
        <textarea id="rf-desc" rows="3" formControlName="description" [attr.aria-invalid]="invalid('description')"></textarea>
        @if (invalid('description')) { <small class="err" role="alert">Description is required.</small> }

        @if (!role()) {
          <label for="rf-type">Role Type</label>
          <select id="rf-type" disabled><option>Custom</option></select>
          <small class="hint">New roles are always Custom. System roles are protected.</small>

          <label for="rf-copy">Copy permissions from</label>
          <select id="rf-copy" formControlName="copyFrom">
            <option value="">None (start with no permissions)</option>
            @for (r of roles(); track r.id) { <option [value]="r.id">{{ r.name }}</option> }
          </select>
        }
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
        <button type="submit" form="role-form" class="btn btn--primary">{{ role() ? 'Save Changes' : 'Create Role' }}</button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .f { display: flex; flex-direction: column; gap: 6px; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); margin-top: 6px; }
    input, select, textarea { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; resize: vertical; }
    select:disabled { background: #f3f8fd; color: var(--sa-muted); }
    input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--sa-blue); }
    [aria-invalid='true'] { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 12px; } .hint { color: var(--sa-muted); font-size: 12px; }
    .btn { font: inherit; font-size: 13px; font-weight: 600; padding: 8px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
  `,
})
export class RoleFormComponent implements OnInit {
  readonly role = input<Role | null>(null);
  readonly roles = input<Role[]>([]);
  readonly saved = output<RoleDraft>();
  readonly closed = output<void>();

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    name: ['', [Validators.required, (c: AbstractControl) => this.unique(c)]],
    description: ['', Validators.required],
    copyFrom: [''],
  });

  ngOnInit(): void {
    const r = this.role();
    if (r) this.form.patchValue({ name: r.name, description: r.description });
  }

  invalid(key: 'name' | 'description'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || c.dirty);
  }

  submit(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.saved.emit({ ...v, name: v.name.trim(), description: v.description.trim() });
  }

  private unique(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value ?? '').trim().toLowerCase();
    return v && this.roles().some((r) => r.id !== this.role()?.id && r.name.toLowerCase() === v) ? { duplicate: true } : null;
  }
}
