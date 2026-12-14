import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from 'shared/pipes';
import { builtCount, CATALOG_DOMAINS } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';

const TABS = ['All Reports', 'Operations', 'Containers', 'Equipment', 'Compliance', 'Custom'] as const;

/** Screen 2: Report Catalog, the navigation hub. Each card opens its domain page with one tab per report. */
@Component({
  selector: 'app-report-catalog',
  standalone: true,
  imports: [FormsModule, RouterLink, RpPageComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'REPORTS.ALL_REPORTS' | translate" [heading]="true">
      <ng-container filters>
        <button type="button" class="rp-round" [class.on]="searching()" (click)="toggleSearch()" [attr.aria-expanded]="searching()" [attr.aria-label]="'REPORTS.SEARCH_REPORTS' | translate" [title]="'REPORTS.SEARCH_REPORTS' | translate">
          <span class="material-icons-outlined">{{ searching() ? 'close' : 'search' }}</span>
        </button>
        <a class="rp-btn" routerLink="/reports/scheduled"><span class="material-icons-outlined">schedule_send</span>{{ 'REPORTS.SCHEDULED' | translate }}</a>
        <a class="rp-btn primary" routerLink="/reports/builder"><span class="material-icons-outlined">add</span>{{ 'REPORTS.CUSTOM_REPORT' | translate }}</a>
      </ng-container>

      <div class="rp-tabs" role="tablist">
        @for (t of tabs; track t) {
          <button type="button" role="tab" [class.on]="tab() === t" (click)="tab.set(t)">{{ tabKey(t) | translate }}</button>
        }
      </div>

      @if (searching()) {
        <input class="rp-input" type="search" [placeholder]="'REPORTS.SEARCH_REPORT_PLACEHOLDER' | translate" autofocus [ngModel]="query()" (ngModelChange)="query.set($event)" [attr.aria-label]="'REPORTS.SEARCH_REPORT_ARIA' | translate" />
      }

      <section class="rp-grid" style="--cols: 4">
        @for (d of domains(); track d.id) {
          <article [class]="'rp-card tone-' + d.tone">
            <span class="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white" style="background: var(--tone-fg)">
              <span class="material-icons-outlined">{{ d.icon }}</span>
            </span>
            <h3 class="rp-card-title mt-2">{{ domainTitleKey(d.id) | translate }}</h3>
            <p class="mt-1 text-xs" style="color: var(--rp-muted); min-height: 32px">{{ domainBlurbKey(d.id) | translate }}</p>
            <a class="rp-btn mt-3 w-full" [routerLink]="['/reports', d.id]">{{ 'REPORTS.VIEW_REPORTS' | translate }} ({{ count(d) }})</a>
          </article>
        } @empty {
          <p class="rp-span-2 text-sm" style="color: var(--rp-muted)">{{ 'REPORTS.NO_REPORT_MATCHES' | translate }}</p>
        }
      </section>
    </rp-page>
  `,
})
export class CatalogComponent {
  public readonly tabs = TABS;
  public readonly tab = signal<(typeof TABS)[number]>('All Reports');
  public readonly query = signal('');
  public readonly searching = signal(false);

  public tabKey(t: string): string {
    return `REPORTS.CAT_${t.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  }

  public domainTitleKey(id: string): string {
    return `REPORTS.DOM_${id.toUpperCase()}_TITLE`;
  }

  public domainBlurbKey(id: string): string {
    return `REPORTS.DOM_${id.toUpperCase()}_BLURB`;
  }

  /** The round search button reveals the search bar; closing it clears the search. */
  public toggleSearch(): void {
    this.searching.update((v) => !v);
    if (!this.searching()) this.query.set('');
  }
  public readonly count = builtCount;

  /** Domains in the active tab; with a search term, only domains whose name or a report name matches. */
  public readonly domains = computed(() => {
    const t = this.tab();
    const q = this.query().trim().toLowerCase();
    return CATALOG_DOMAINS.filter((d) => (t === 'All Reports' || d.tab === t) && (!q || d.title.toLowerCase().includes(q) || d.reports.some((r) => r.tab.toLowerCase().includes(q))));
  });
}
