import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { ModalComponent } from '../shared/modal.component';
import { CFS_SIDEBAR_GROUPS, PermGroup, PermMap, Role } from './roles.models';

export interface RoleDraft {
  name: string;
  description: string;
  perms?: PermMap;
}

/**
 * Create Role / Edit Role Form with an Expandable Dropdown + Checkboxes selector
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-role-form',
  imports: [ReactiveFormsModule, ModalComponent, TranslatePipe],
  template: `
    <app-sa-modal
      [title]="(role() ? 'SUPER_ADMIN.EDIT_ROLE' : 'SUPER_ADMIN.CREATE_ROLE') | translate"
      [subtitle]="role() ? role()!.name : ('SUPER_ADMIN.ROLE_FORM_SUB' | translate)"
      [width]="640"
      (closed)="closed.emit()">
      <form id="role-form" [formGroup]="form" (ngSubmit)="submit()" novalidate class="f">
        
        <!-- Role Name Field -->
        <div class="field">
          <label for="rf-name">{{ 'ROLES.ROLE_NAME' | translate }} <span class="req" aria-hidden="true">*</span></label>
          <input
            id="rf-name"
            formControlName="name"
            [placeholder]="'SUPER_ADMIN.ROLE_NAME_PH' | translate"
            [attr.aria-invalid]="invalid('name')" />
          @if (invalid('name')) {
            <small class="err" role="alert">
              {{ (form.controls.name.errors?.['required'] ? 'SUPER_ADMIN.ROLE_NAME_REQUIRED' : 'SUPER_ADMIN.ROLE_NAME_EXISTS') | translate }}
            </small>
          }
        </div>

        <!-- Description Field -->
        <div class="field">
          <label for="rf-desc">{{ 'COMMON.DESCRIPTION' | translate }} <span class="req" aria-hidden="true">*</span></label>
          <textarea
            id="rf-desc"
            rows="2"
            formControlName="description"
            [placeholder]="'SUPER_ADMIN.ROLE_DESC_PH' | translate"
            [attr.aria-invalid]="invalid('description')"></textarea>
          @if (invalid('description')) {
            <small class="err" role="alert">{{ 'SUPER_ADMIN.DESC_REQUIRED' | translate }}</small>
          }
        </div>

        <!-- Role Type (Read-only) -->
        <div class="field">
          <label for="rf-type">{{ 'SUPER_ADMIN.ROLE_TYPE' | translate }}</label>
          <input id="rf-type" [value]="'SUPER_ADMIN.ROLE_TYPE_CUSTOM' | translate" disabled class="input-disabled" />
          <small class="hint">{{ 'SUPER_ADMIN.ROLE_TYPE_HINT' | translate }}</small>
        </div>

        <!-- PERMISSIONS DROPDOWN WITH CHECKBOXES -->
        <div class="field perm-section">
          <div class="perm-label-row">
            <label>{{ 'ROLES.PERMISSIONS' | translate }} <span class="req" aria-hidden="true">*</span></label>
            <span class="selected-badge" [class.selected-badge--active]="enabledCount() > 0">
              {{ 'SUPER_ADMIN.N_SELECTED' | translate:{ count: enabledCount() } }}
            </span>
          </div>

          <!-- Dropdown Trigger Button -->
          <button
            type="button"
            class="dropdown-trigger"
            [class.open]="dropdownOpen()"
            (click)="dropdownOpen.set(!dropdownOpen())"
            aria-haspopup="listbox"
            [attr.aria-expanded]="dropdownOpen()">
            <span class="trigger-text">
              @if (enabledCount() === 0) {
                <span class="placeholder">{{ 'SUPER_ADMIN.CLICK_SELECT_PERMS' | translate }}</span>
              } @else {
                <span class="val-text" [title]="selectedNames().join(', ')">
                  <span class="material-icons check-bullet">check_circle</span>
                  <span class="names-text">{{ selectedDisplayText() }}</span>
                </span>
              }
            </span>
            <span class="material-icons dropdown-arrow">{{ dropdownOpen() ? 'expand_less' : 'expand_more' }}</span>
          </button>

          <!-- Dropdown Expandable Panel -->
          @if (dropdownOpen()) {
            <div class="dropdown-panel">
              <div class="panel-header">
                <div class="panel-actions ml-auto">
                  <button type="button" class="btn-link" (click)="selectAll()">{{ 'SUPER_ADMIN.SELECT_ALL' | translate }}</button>
                  <span class="sep">|</span>
                  <button type="button" class="btn-link" (click)="clearAll()">{{ 'SUPER_ADMIN.CLEAR_ALL' | translate }}</button>
                </div>
              </div>

              <!-- Module-wise Checkboxes List -->
              <div class="panel-body">
                @for (g of groupsList(); track g.id) {
                  <div class="mod-card">
                    <div class="mod-card-head">
                      <div class="mod-info">
                        @if (g.icon) {
                          <span class="material-icons-outlined mod-ic">{{ g.icon }}</span>
                        }
                        <strong class="mod-name">{{ g.name }}</strong>
                        <span class="mod-counter">({{ groupEnabledCount(g) }}/{{ g.perms.length }})</span>
                      </div>
                      <label class="mod-all-toggle">
                        <input
                          type="checkbox"
                          [checked]="isGroupAllSelected(g)"
                          [indeterminate]="isGroupSomeSelected(g)"
                          (change)="toggleGroup(g, $any($event.target).checked)" />
                        <span>{{ 'COMMON.ALL' | translate }}</span>
                      </label>
                    </div>

                    <!-- Child Pages with clear spacing -->
                    <div class="mod-card-items">
                      @for (p of g.perms; track p.id) {
                        <label class="perm-option" [class.perm-option--checked]="isPermOn(p.id)">
                          <input
                            type="checkbox"
                            [checked]="isPermOn(p.id)"
                            (change)="togglePerm(p.id, $any($event.target).checked)" />
                          <span class="perm-name">{{ p.label }}</span>
                        </label>
                      }
                    </div>
                  </div>
                }
              </div>

              <div class="panel-footer">
                <span class="footer-hint">{{ 'SUPER_ADMIN.CLICK_DONE_HINT' | translate }}</span>
                <button type="button" class="btn-done" (click)="dropdownOpen.set(false)">{{ 'COMMON.DONE' | translate }}</button>
              </div>
            </div>
          }
        </div>

      </form>

      <ng-container footer>
        <button type="button" class="btn" (click)="closed.emit()">{{ 'COMMON.CANCEL' | translate }}</button>
        <button type="submit" form="role-form" class="btn btn--primary">
          {{ (role() ? 'SUPER_ADMIN.UPDATE_ROLE' : 'SUPER_ADMIN.CREATE_ROLE') | translate }}
        </button>
      </ng-container>
    </app-sa-modal>
  `,
  styles: `
    .f { display: flex; flex-direction: column; gap: 12px; }
    .field { display: flex; flex-direction: column; gap: 4px; }
    label { font-size: 12px; font-weight: 600; color: var(--sa-muted); }
    .req { color: var(--sa-error); }
    .hint { color: var(--sa-muted); font-size: 11px; margin-top: 2px; }
    input, textarea {
      font: inherit; font-size: 13px; padding: 8px 10px;
      border: 1px solid var(--sa-border); border-radius: 8px;
      color: var(--sa-text); background: #fff; resize: vertical;
      box-sizing: border-box;
    }
    input:focus-visible, textarea:focus-visible { outline: 2px solid var(--sa-blue); }
    .input-disabled { background: #f3f8fd; color: var(--sa-muted); cursor: not-allowed; }
    [aria-invalid='true'] { border-color: var(--sa-error); }
    .err { color: var(--sa-error); font-size: 11.5px; }

    /* Dropdown wrapper & trigger */
    .perm-section { display: flex; flex-direction: column; gap: 6px; }
    .perm-label-row { display: flex; align-items: center; justify-content: space-between; }
    .selected-badge {
      font-size: 11px; font-weight: 600; padding: 1px 8px; border-radius: 999px;
      background: #f1f5f9; color: var(--sa-muted);
      &--active { background: #e0f2fe; color: var(--sa-blue); font-weight: 700; }
    }
    .dropdown-trigger {
      display: flex; align-items: center; justify-content: space-between;
      width: 100%; padding: 10px 14px; font: inherit; font-size: 13px;
      border: 1px solid var(--sa-border); border-radius: 8px;
      background: #fff; color: var(--sa-text); cursor: pointer; text-align: left;
      transition: all 0.15s ease;
      &:hover { border-color: #cbd5e1; background: #fafcff; }
      &.open { border-color: var(--sa-blue); outline: 2px solid rgba(2, 132, 199, 0.2); }
      .placeholder { color: #94a3b8; }
      .val-text {
        display: flex; align-items: center; gap: 6px; color: var(--sa-text);
        overflow: hidden; max-width: 500px;
        .check-bullet { font-size: 16px; color: #10b981; flex-shrink: 0; }
        .names-text {
          font-weight: 600; color: #1e293b; overflow: hidden;
          text-overflow: ellipsis; white-space: nowrap;
        }
      }
      .dropdown-arrow { font-size: 20px; color: var(--sa-muted); flex-shrink: 0; }
    }

    /* Expandable dropdown panel */
    .dropdown-panel {
      border: 1px solid var(--sa-border); border-radius: 10px; background: #ffffff;
      box-shadow: 0 4px 12px rgba(6, 39, 70, 0.08); overflow: hidden;
      display: flex; flex-direction: column; margin-top: 4px;
    }
    .panel-header {
      display: flex; align-items: center; justify-content: flex-end;
      padding: 8px 12px; background: #f8fafc; border-bottom: 1px solid var(--sa-border);
      .panel-actions { display: flex; align-items: center; gap: 8px; }
      .ml-auto { margin-left: auto; }
      .btn-link {
        background: none; border: 0; padding: 0; font: inherit; font-size: 11px; font-weight: 600;
        color: var(--sa-blue); cursor: pointer; text-decoration: underline;
        &:hover { color: #0369a1; }
      }
      .sep { color: #cbd5e1; font-size: 11px; }
    }
    .panel-body {
      max-height: 250px; overflow-y: auto; padding: 10px;
      display: flex; flex-direction: column; gap: 10px;
      scrollbar-width: thin; scrollbar-color: #cbd5e1 #f1f5f9;
    }

    /* Module Card */
    .mod-card {
      flex-shrink: 0;
      border: 1px solid #e2e8f0; border-radius: 8px; background: #ffffff;
      overflow: hidden; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
    }
    .mod-card-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 10px; background: #f1f6fc; border-bottom: 1px solid #e2e8f0;
      .mod-info {
        display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--sa-text);
        .mod-ic { font-size: 16px; color: var(--sa-blue); }
        .mod-name { font-weight: 700; }
        .mod-counter { font-size: 11px; color: var(--sa-muted); font-weight: 600; }
      }
      .mod-all-toggle {
        display: flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; color: var(--sa-muted); cursor: pointer;
        input { accent-color: var(--sa-blue); width: 14px; height: 14px; cursor: pointer; }
      }
    }

    /* Two-column child items with clear height and spacing */
    .mod-card-items {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px 12px; padding: 8px 10px;
    }
    .perm-option {
      display: flex; align-items: center; gap: 7px; padding: 5px 8px; border-radius: 6px;
      border: 1px solid transparent; cursor: pointer; transition: all 0.12s ease;
      &:hover { background: #f1f5f9; border-color: #e2e8f0; }
      &--checked { background: #ecfdf5; border-color: #a7f3d0; }
      input { accent-color: var(--sa-blue); width: 15px; height: 15px; flex-shrink: 0; cursor: pointer; }
      .perm-name { font-size: 12px; font-weight: 500; color: #334155; line-height: 1.35; }
    }

    .panel-footer {
      display: flex; align-items: center; justify-content: space-between;
      padding: 7px 12px; background: #f8fafc; border-top: 1px solid var(--sa-border);
      .footer-hint { font-size: 11px; color: var(--sa-muted); }
      .btn-done {
        padding: 5px 16px; font: inherit; font-size: 12px; font-weight: 700;
        border-radius: 6px; border: 0; background: var(--sa-yellow); color: var(--sa-navy-dark); cursor: pointer;
        &:hover { filter: brightness(0.97); }
      }
    }

    .btn {
      font: inherit; font-size: 13px; font-weight: 600;
      padding: 8px 16px; border-radius: 8px;
      border: 1px solid var(--sa-border);
      background: #fff; color: var(--sa-text);
      cursor: pointer;
    }
    .btn--primary {
      background: var(--sa-yellow);
      border-color: var(--sa-yellow);
      color: var(--sa-navy-dark);
      font-weight: 700;
    }
    .btn:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
  `,
})
export class RoleFormComponent implements OnInit {
  readonly role = input<Role | null>(null);
  readonly roles = input<Role[]>([]);
  readonly groups = input<PermGroup[]>([]);
  readonly saved = output<RoleDraft>();
  readonly closed = output<void>();

  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly i18n = inject(LocalizationService);
  readonly form = this.fb.group({
    name: ['', [Validators.required, (c: AbstractControl) => this.unique(c)]],
    description: ['', Validators.required],
  });

  /** Dropdown toggle state: starts open so user can immediately see options, or can be toggled */
  readonly dropdownOpen = signal<boolean>(true);
  readonly selectedPerms = signal<PermMap>({});

  /** Groups of permissions: default to CFS_SIDEBAR_GROUPS */
  readonly groupsList = computed<PermGroup[]>(() => {
    const passed = this.groups();
    return passed && passed.length > 0 ? passed : CFS_SIDEBAR_GROUPS;
  });

  readonly enabledCount = computed(() => {
    return Object.values(this.selectedPerms()).filter(Boolean).length;
  });

  /** List of names of selected permissions */
  readonly selectedNames = computed<string[]>(() => {
    const perms = this.selectedPerms();
    const names: string[] = [];
    for (const g of this.groupsList()) {
      for (const p of g.perms) {
        if (perms[p.id]) {
          names.push(p.label);
        }
      }
    }
    return names;
  });

  /** User-friendly display text for the selected permissions */
  readonly selectedDisplayText = computed<string>(() => {
    const names = this.selectedNames();
    if (names.length === 0) return this.i18n.translate('SUPER_ADMIN.CLICK_SELECT_PERMS');
    if (names.length <= 3) return names.join(', ');
    return this.i18n.translate('SUPER_ADMIN.PERMS_MORE', { first: names.slice(0, 3).join(', '), count: names.length - 3 });
  });

  ngOnInit(): void {
    const r = this.role();
    if (r) {
      this.form.patchValue({ name: r.name, description: r.description });
      const perms: PermMap = {};
      for (const g of this.groupsList()) {
        for (const p of g.perms) {
          if (r.perms?.[p.id]) {
            perms[p.id] = true;
          }
        }
      }
      this.selectedPerms.set(perms);
    }
  }

  isPermOn(id: string): boolean {
    return !!this.selectedPerms()[id];
  }

  togglePerm(id: string, on: boolean): void {
    this.selectedPerms.update((m) => ({ ...m, [id]: on }));
  }

  groupEnabledCount(g: PermGroup): number {
    return g.perms.filter((p) => this.isPermOn(p.id)).length;
  }

  isGroupAllSelected(g: PermGroup): boolean {
    return g.perms.length > 0 && g.perms.every((p) => this.isPermOn(p.id));
  }

  isGroupSomeSelected(g: PermGroup): boolean {
    const count = this.groupEnabledCount(g);
    return count > 0 && count < g.perms.length;
  }

  toggleGroup(g: PermGroup, on: boolean): void {
    this.selectedPerms.update((m) => {
      const next = { ...m };
      g.perms.forEach((p) => (next[p.id] = on));
      return next;
    });
  }

  selectAll(): void {
    const next: PermMap = {};
    for (const g of this.groupsList()) {
      for (const p of g.perms) {
        next[p.id] = true;
      }
    }
    this.selectedPerms.set(next);
  }

  clearAll(): void {
    this.selectedPerms.set({});
  }

  invalid(key: 'name' | 'description'): boolean {
    const c = this.form.controls[key];
    return c.invalid && (c.touched || c.dirty);
  }

  submit(): void {
    if (this.form.invalid) return this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    this.saved.emit({
      name: v.name.trim(),
      description: v.description.trim(),
      perms: this.selectedPerms(),
    });
  }

  private unique(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value ?? '').trim().toLowerCase();
    return v && this.roles().some((r) => r.id !== this.role()?.id && r.name.toLowerCase() === v)
      ? { duplicate: true }
      : null;
  }
}