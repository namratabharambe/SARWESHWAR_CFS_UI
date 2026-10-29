import { Component, OnInit, inject, input, output } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ModalComponent } from '../shared/modal.component';
import { BILLING_CYCLES, BillingCycle, Plan, PlanDraft, PlanStatus } from './plans.models';

/** Create / Edit Subscription Plan. Only the plan name and price are required. */
@Component({
  selector: 'app-sa-plan-form',
  imports: [ReactiveFormsModule, ModalComponent],
  template: `
    <app-sa-modal [title]="plan() ? 'Edit Plan' : 'Create Plan'" icon="workspace_premium"
      [subtitle]="plan() ? plan()!.name : 'Define what a tenant gets on this plan.'" [width]="640" (closed)="closed.emit()">
      <form id="plan-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="grid">
        <div class="f f--full">
          <label for="pf-name">Plan Name</label>
          <input id="pf-name" formControlName="name" placeholder="e.g. Enterprise" [attr.aria-invalid]="invalid('name')" />
          @if (invalid('name')) { <small class="err" role="alert">Plan name is required.</small> }
        </div>
        <div class="f">
          <label for="pf-price">Price</label>
          <input id="pf-price" type="number" min="0" step="any" formControlName="price" placeholder="e.g. 4999" [attr.aria-invalid]="invalid('price')" />
          @if (invalid('price')) { <small class="err" role="alert">{{ form.controls.price.errors?.['required'] ? 'Price is required.' : 'Price must be 0 or more.' }}</small> }
        </div>
        <div class="f">
          <label for="pf-billing">Billing Cycle</label>
          <select id="pf-billing" formControlName="billing">
            @for (b of cycles; track b) { <option [value]="b">{{ b }}</option> }
          </select>
        </div>
        <div class="f f--full">
          <label for="pf-desc">Description</label>
          <textarea id="pf-desc" rows="2" formControlName="description" placeholder="A short line shown on the plan card"></textarea>
        </div>
        <div class="f">
          <label for="pf-sites">Max Sites</label>
          <input id="pf-sites" type="number" min="0" formControlName="maxSites" placeholder="Blank = unlimited" [attr.aria-invalid]="invalid('maxSites')" />
          @if (invalid('maxSites')) { <small class="err" role="alert">Must be 0 or more.</small> }
        </div>
        <div class="f">
          <label for="pf-users">Max Users</label>
          <input id="pf-users" type="number" min="0" formControlName="maxUsers" placeholder="Blank = unlimited" [attr.aria-invalid]="invalid('maxUsers')" />
          @if (invalid('maxUsers')) { <small class="err" role="alert">Must be 0 or more.</small> }
        </div>
        <div class="f f--full">
          <label for="pf-feat">Features</label>
          <textarea id="pf-feat" rows="4" formControlName="features" placeholder="One feature per line"></textarea>
          <small class="hint">Each line becomes a tick on the card.</small>
        </div>
        <div class="f">
          <label for="pf-status">Status</label>
          <select id="pf-status" formControlName="status">
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
      </form>
      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">Cancel</button>
        <button type="submit" form="plan-form" class="btn btn--primary"><span class="material-icons">check</span>{{ plan() ? 'Save Plan' : 'Create Plan' }}</button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; }
    .f { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .f--full { grid-column: 1 / -1; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    input, select, textarea { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; color: var(--sa-text); background: #fff; resize: vertical; transition: border-color 0.15s, box-shadow 0.15s; }
    input:hover, select:hover, textarea:hover { border-color: #b7c8db; }
    input:focus-visible, select:focus-visible, textarea:focus-visible { outline: none; border-color: var(--sa-blue); box-shadow: 0 0 0 3px rgba(13, 71, 126, 0.15); }
    [aria-invalid='true'] { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 12px; } .hint { color: var(--sa-muted); font-size: 11.5px; }
    .btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 600; padding: 9px 16px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; .material-icons { font-size: 18px; } }
    .btn--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    @media (max-width: 600px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class PlanFormComponent implements OnInit {
  readonly plan = input<Plan | null>(null);
  readonly saved = output<PlanDraft>();
  readonly closed = output<void>();

  readonly cycles = BILLING_CYCLES;

  private readonly fb = inject(FormBuilder).nonNullable;
  readonly form = this.fb.group({
    name: ['', Validators.required],
    price: [null as number | null, [Validators.required, Validators.min(0)]],
    billing: ['Monthly' as BillingCycle],
    description: [''],
    maxSites: [null as number | null, Validators.min(0)],
    maxUsers: [null as number | null, Validators.min(0)],
    features: [''],
    status: ['Active' as PlanStatus],
  });

  ngOnInit(): void {
    const p = this.plan();
    if (p) this.form.patchValue({ ...p, features: p.features.join('\n') });
  }

  invalid(key: 'name' | 'price' | 'maxSites' | 'maxUsers'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || c.dirty);
  }

  submit(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.saved.emit({
      name: v.name.trim(),
      description: v.description.trim(),
      price: Number(v.price),
      billing: v.billing,
      maxSites: v.maxSites === null || (v.maxSites as unknown) === '' ? null : Number(v.maxSites),
      maxUsers: v.maxUsers === null || (v.maxUsers as unknown) === '' ? null : Number(v.maxUsers),
      features: v.features.split('\n').map((f) => f.trim()).filter(Boolean),
      status: v.status,
    });
  }
}
