import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from 'app/shared/pipes';
import { map } from 'rxjs';
import { slugLabel } from '../layout/nav.data';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-placeholder',
  imports: [RouterLink, TranslatePipe],
  template: `
    <section class="ph">
      <span class="material-icons-outlined">construction</span>
      <h1>{{ title() }}</h1>
      <p>{{ 'SUPER_ADMIN.PLACEHOLDER_DESC' | translate }}</p>
      <a routerLink="/super-admin/dashboard">{{ 'SUPER_ADMIN.BACK_TO_DASHBOARD' | translate }}</a>
    </section>
  `,
  styles: `
    .ph { margin: 40px auto; max-width: 420px; text-align: center; padding: 32px; background: var(--sa-card); border: 1px solid var(--sa-border); border-radius: var(--sa-radius); }
    .material-icons-outlined { font-size: 40px; color: var(--sa-muted); }
    h1 { margin: 8px 0; font-size: 20px; }
    p { margin: 0 0 16px; font-size: 13px; color: var(--sa-muted); }
    a { display: inline-block; padding: 8px 16px; border-radius: 8px; background: var(--sa-yellow); color: var(--sa-navy-dark); font-weight: 600; font-size: 13px; text-decoration: none; }
    a:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
  `,
})
export class PlaceholderComponent {
  private readonly slug = toSignal(inject(ActivatedRoute).paramMap.pipe(map((p) => p.get('page') ?? '')), { initialValue: '' });
  readonly title = computed(() => slugLabel(this.slug()));
}
