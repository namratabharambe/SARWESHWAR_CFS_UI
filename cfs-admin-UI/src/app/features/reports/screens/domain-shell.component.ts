import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from 'shared/pipes';
import { builtCount, CATALOG_DOMAINS } from '../reports-demo.data';

/** One report domain: back arrow, domain name and a tab per report. The active report renders in the outlet below. */
@Component({
  selector: 'app-report-domain',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, TranslatePipe],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../../shared/components/organisms/rp/rp-page.component.scss',
  template: `
    <div class="rp-page rp-shell rp-domain">
      <div class="flex items-center gap-2">
        <a class="rp-icon-btn" routerLink="/reports" [attr.aria-label]="'REPORTS.BACK_TO_ALL' | translate" [title]="'REPORTS.BACK_TO_ALL' | translate"><span class="material-icons-outlined">arrow_back</span></a>
        <h1 class="rp-title">{{ domainKey(domain.id) | translate }}</h1>
      </div>
      <nav class="rp-tabs" [attr.aria-label]="'REPORTS.DOMAIN_REPORTS_ARIA' | translate">
        @for (r of domain.reports; track r.key) {
          @if (r.built) {
            <a [routerLink]="r.key" routerLinkActive="on">{{ tabKey(r.key) | translate }}</a>
          } @else {
            <button type="button" disabled [title]="'REPORTS.COMING_SOON' | translate">{{ tabKey(r.key) | translate }} <small>· {{ 'REPORTS.SOON_LOWER' | translate }}</small></button>
          }
        }
      </nav>
      @if (!available) {
        <div class="rp-card text-sm" style="color: var(--rp-muted)">{{ 'REPORTS.DOMAIN_COMING_SOON' | translate }}</div>
      }
      <router-outlet />
    </div>
  `,
})
export class DomainShellComponent {
  public readonly domain = CATALOG_DOMAINS.find((d) => d.id === inject(ActivatedRoute).snapshot.data['domain']) ?? CATALOG_DOMAINS[0];
  public readonly available = builtCount(this.domain) > 0;

  public domainKey(id: string): string {
    return `REPORTS.DOM_${id.toUpperCase()}_TITLE`;
  }

  public tabKey(key: string): string {
    return `REPORTS.TAB_${key.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  }
}
