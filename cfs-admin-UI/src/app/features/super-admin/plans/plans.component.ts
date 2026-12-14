import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { ConfirmDialogComponent } from '../shared/confirm-dialog.component';
import { PageHeaderComponent } from '../shared/page-header.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { PlanFormComponent } from './plan-form.component';
import { Plan, PlanDraft } from './plans.models';

const KEY = 'sa_plans';

const load = (): Plan[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};

/** Subscription Plans: starts empty. Plans created here are kept in this browser only (local prototype data). */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-plans',
  imports: [PageHeaderComponent, StatusBadgeComponent, PlanFormComponent, ConfirmDialogComponent, TranslatePipe],
  templateUrl: './plans.component.html',
  styleUrl: './plans.component.scss',
})
export class PlansComponent {
  private readonly i18n = inject(LocalizationService);
  readonly plans = signal<Plan[]>(load());
  readonly form = signal<{ plan: Plan | null } | null>(null);
  readonly deleting = signal<Plan | null>(null);

  save(d: PlanDraft): void {
    const editing = this.form()?.plan;
    this.plans.update((l) => (editing ? l.map((p) => (p.id === editing.id ? { ...p, ...d } : p)) : [...l, { ...d, id: `p${Date.now()}` }]));
    this.persist();
    this.form.set(null);
  }

  confirmDelete(): void {
    const p = this.deleting();
    if (p) this.plans.update((l) => l.filter((x) => x.id !== p.id));
    this.persist();
    this.deleting.set(null);
  }

  per(b: Plan['billing']): string {
    return b === 'Monthly' ? 'SUPER_ADMIN.PER_MONTH' : b === 'Quarterly' ? 'SUPER_ADMIN.PER_QUARTER' : 'SUPER_ADMIN.PER_YEAR_UNIT';
  }

  limit(n: number | null, noun: 'sites' | 'users'): string {
    if (n === null) {
      return this.i18n.translate(noun === 'sites' ? 'SUPER_ADMIN.UNLIMITED_SITES' : 'SUPER_ADMIN.UNLIMITED_USERS');
    }
    return this.i18n.translate(noun === 'sites' ? 'SUPER_ADMIN.UP_TO_SITES' : 'SUPER_ADMIN.UP_TO_USERS', { count: n.toLocaleString('en-US') });
  }

  private persist(): void {
    try { localStorage.setItem(KEY, JSON.stringify(this.plans())); } catch { /* storage unavailable: plans last until reload */ }
  }
}
