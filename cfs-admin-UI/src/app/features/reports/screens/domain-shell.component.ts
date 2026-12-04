import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { builtCount, CATALOG_DOMAINS } from '../reports-demo.data';

/** One report domain: back arrow, domain name and a tab per report. The active report renders in the outlet below. */
@Component({
  selector: 'app-report-domain',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../../../shared/components/rp/rp-page.component.scss',
  template: `
    <div class="rp-page rp-shell rp-domain">
      <div class="flex items-center gap-2">
        <a class="rp-icon-btn" routerLink="/reports" aria-label="Back to all reports" title="Back to all reports"><span class="material-icons-outlined">arrow_back</span></a>
        <h1 class="rp-title">{{ domain.title }}</h1>
      </div>
      <nav class="rp-tabs" aria-label="Reports in this domain">
        @for (r of domain.reports; track r.key) {
          @if (r.built) {
            <a [routerLink]="r.key" routerLinkActive="on">{{ r.tab }}</a>
          } @else {
            <button type="button" disabled title="Coming soon">{{ r.tab }} <small>· soon</small></button>
          }
        }
      </nav>
      @if (!available) {
        <div class="rp-card text-sm" style="color: var(--rp-muted)">Reports in this domain are coming soon.</div>
      }
      <router-outlet />
    </div>
  `,
})
export class DomainShellComponent {
  public readonly domain = CATALOG_DOMAINS.find((d) => d.id === inject(ActivatedRoute).snapshot.data['domain']) ?? CATALOG_DOMAINS[0];
  public readonly available = builtCount(this.domain) > 0;
}
