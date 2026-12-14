import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { BackButtonComponent } from 'shared/components/atoms/back-button/back-button.component';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from 'core/services/auth/auth.service';
import { AdminRepository } from 'core/services/admin.repository';
import { Site } from 'shared/types/admin/admin.interface';
import { RouterLink } from '@angular/router';
import { StatusBadgeComponent } from 'shared/components/atoms/status-badge/status-badge.component';
import { ModalComponent } from 'shared/components/molecules/modal/modal.component';
import { FormFieldComponent, SelectOption } from 'shared/components/molecules/form-field/form-field.component';
import { DropdownComponent } from 'shared/components/molecules/dropdown/dropdown.component';
import { PaginationComponent } from 'shared/components/molecules/pagination/pagination.component';
import { FocusInvalidFieldDirective, HighlightTextDirective } from 'shared/directives';
import { TranslatePipe } from 'shared/pipes';
import { LocalizationService } from 'core/services/localization.service';

@Component({
  selector: 'app-sites',
  standalone: true,
  imports: [
    BackButtonComponent,
    ReactiveFormsModule,
    RouterLink,
    StatusBadgeComponent,
    ModalComponent,
    FormFieldComponent,
    DropdownComponent,
    PaginationComponent,
    FocusInvalidFieldDirective,
    HighlightTextDirective,
    TranslatePipe,
  ],
  templateUrl: './sites.component.html',
  styleUrls: ['./sites.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SitesComponent {
  public readonly repo = inject(AdminRepository);
  public readonly auth = inject(AuthService);
  private readonly i18n = inject(LocalizationService);

  public readonly searchQuery = signal<string>('');
  public readonly statusFilter = signal<'ALL' | 'Active' | 'Inactive'>('ALL');
  public readonly statusFilterOptions = computed(() => [
    { value: 'ALL', label: this.i18n.translate('COMMON.ALL_STATUSES') },
    { value: 'Active', label: this.i18n.translate('COMMON.ACTIVE') },
    { value: 'Inactive', label: this.i18n.translate('COMMON.INACTIVE') },
  ]);
  public readonly editingSite = signal<Site | null | undefined>(undefined);
  public readonly isSaving = signal<boolean>(false);
  public readonly saveError = signal<string>('');

  public readonly breadcrumbs = [
    { label: 'Home', url: '/dashboard' },
    { label: 'Admin', url: '/admin' },
    { label: 'Sites' },
  ];

  constructor() {
    this.repo.loadClients();
    this.repo.loadSites();
  }

  public readonly form = new FormGroup({
    clientId: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
  });

  public readonly clientOptions = computed<SelectOption[]>(() =>
    this.repo.clients().map((c) => ({
      label: c.clientName ?? c.name,
      value: c.id,
    })),
  );

  public readonly filteredSites = computed(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();

    return this.repo.sites().filter((site) => {
      const siteName = (site.name ?? '').toLowerCase();
      const siteCode = (site.code ?? '').toLowerCase();
      const clientName = (this.getClientName(site.clientId) ?? '').toLowerCase();
      const matchesQuery = !query || siteName.includes(query) || siteCode.includes(query) || clientName.includes(query);

      const siteStatus = site.status ?? (site.active === false ? 'Inactive' : 'Active');
      const matchesStatus = status === 'ALL' || siteStatus.toLowerCase() === status.toLowerCase();

      return matchesQuery && matchesStatus;
    });
  });

  // Pagination
  public readonly currentPage = signal<number>(1);
  public readonly pageSize = signal<number>(10);

  public readonly paginatedSites = computed(() => {
    const list = this.filteredSites();
    const start = (this.currentPage() - 1) * this.pageSize();
    return list.slice(start, start + this.pageSize());
  });

  public setPage(page: number): void {
    this.currentPage.set(page);
  }

  public setPageSize(size: number): void {
    this.pageSize.set(size);
    this.currentPage.set(1);
  }

  public getClientName(clientId: string): string {
    const client = this.repo.clients().find((c) => c.id === clientId);
    return client ? (client.clientName ?? client.name) : '—';
  }

  public getInitials(name: string): string {
    if (!name) return 'ST';
    const words = name.trim().split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  public openModal(site?: Site): void {
    if (this.repo.clients().length === 0) {
      this.repo.loadClients();
    }
    this.saveError.set('');
    this.editingSite.set(site ?? null);
    const defaultClientId =
      this.auth.selectedClientId() ||
      this.auth.getActiveClientId() ||
      (this.repo.clients().length > 0 ? this.repo.clients()[0].id : '');

    this.form.reset({
      clientId: site?.clientId ?? defaultClientId,
      name: site?.name ?? '',
      code: site?.code ?? '',
    });
  }

  public closeModal(): void {
    this.editingSite.set(undefined);
    this.saveError.set('');
    this.form.reset();
  }

  public refresh(): void {
    this.repo.loadSites();
  }

  public saveSite(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const { clientId, name, code } = this.form.getRawValue();
    const targetClientId = (clientId || this.auth.selectedClientId() || this.auth.getActiveClientId()).trim();

    if (!targetClientId) {
      this.saveError.set(this.i18n.translate('SITES.SELECT_CLIENT_ERROR'));
      return;
    }

    const current = this.editingSite();
    this.isSaving.set(true);
    this.saveError.set('');

    this.repo
      .saveSite({
        id: current?.id,
        clientId: targetClientId,
        name: name.trim(),
        code: code.trim().toUpperCase(),
      })
      .subscribe({
        next: () => {
          this.isSaving.set(false);
          this.closeModal();
          this.repo.loadSites(targetClientId);
        },
        error: (err) => {
          this.isSaving.set(false);
          const msg = this.repo.extractErrorMessage(
            err,
            this.i18n.translate('SITES.SAVE_FAILED'),
          );
          this.saveError.set(msg);
        },
      });
  }

  public deleteSite(site: Site): void {
    const siteName = site.name ?? this.i18n.translate('SITES.THIS_SITE');
    if (confirm(this.i18n.translate('SITES.CONFIRM_DEACTIVATE', { name: siteName }))) {
      this.repo.patchSiteActive(site.id, false).subscribe({
        next: () => this.repo.loadSites(),
      });
    }
  }
}
