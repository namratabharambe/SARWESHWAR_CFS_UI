import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BackButtonComponent } from 'shared/components/atoms/back-button/back-button.component';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminRepository } from 'core/services/admin.repository';
import { Role } from 'shared/types/admin/admin.interface';
import { RouterLink } from '@angular/router';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { FormFieldComponent, SelectOption } from 'shared/components/molecules/form-field/form-field.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { FocusInvalidFieldDirective } from 'shared/directives';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'core/services/localization.service';

@Component({
  selector: 'app-roles',
  standalone: true,
  imports: [
    BackButtonComponent,
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    ModalComponent,
    FormFieldComponent,
    PaginationComponent,
    FocusInvalidFieldDirective,
    TranslatePipe,
  ],
  templateUrl: './roles.component.html',
  styleUrls: ['./roles.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RolesComponent {
  public readonly repo = inject(AdminRepository);
  private readonly i18n = inject(LocalizationService);
  public readonly editing = signal<Role | null | undefined>(undefined);

  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);

  public readonly paginatedRoles = computed(() => {
    const list = this.repo.roles();
    const start = (this.currentPage() - 1) * this.pageSize();
    return list.slice(start, start + this.pageSize());
  });

  public readonly breadcrumbs = [
    { label: 'Home', url: '/dashboard' },
    { label: 'Admin', url: '/admin' },
    { label: 'Roles' },
  ];

  public readonly levelOptions = computed<SelectOption[]>(() => [
    { label: this.i18n.translate('NAV.CLIENT'), value: 'Client' },
    { label: this.i18n.translate('NAV.SITE'), value: 'Site' },
  ]);

  public readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: Validators.required }),
    description: new FormControl('', { nonNullable: true, validators: Validators.required }),
    level: new FormControl<'Client' | 'Site'>('Site', { nonNullable: true }),
  });

  public setPage(page: number): void {
    this.currentPage.set(page);
  }

  public setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
  }

  public open(x?: Role): void {
    this.editing.set(x ?? null);
    this.form.reset(x ?? { name: '', description: '', level: 'Site' });
  }

  public setScope(level: 'Client' | 'Site'): void {
    this.form.controls.level.setValue(level);
  }

  public save(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.repo.saveRole({
      id: this.editing()?.id ?? crypto.randomUUID(),
      ...this.form.getRawValue(),
    });
    this.editing.set(undefined);
  }
}
