import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CATALOG_DOMAINS, CATALOG_REPORTS } from '../reports-demo.data';
import { RpPageComponent } from '../ui/rp-page.component';

const TABS = ['All Reports', 'Operations', 'Containers', 'Equipment', 'Commercial', 'Compliance', 'Custom'] as const;

/** Screen 2: Report Catalog, the navigation hub for every report. */
@Component({
  selector: 'app-report-catalog',
  standalone: true,
  imports: [FormsModule, RouterLink, RpPageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page title="Report Catalog" module="Module 02 · Navigation Hub">
      <ng-container filters>
        <a class="rp-btn" routerLink="executive"><span class="material-icons-outlined">dashboard</span>Executive KPIs</a>
        <a class="rp-btn" routerLink="scheduled"><span class="material-icons-outlined">schedule_send</span>Scheduled</a>
        <a class="rp-btn primary" routerLink="builder"><span class="material-icons-outlined">add</span>Report Builder</a>
      </ng-container>

      <div class="rp-tabs" role="tablist">
        @for (t of tabs; track t) {
          <button type="button" role="tab" [class.on]="tab() === t" (click)="tab.set(t)">{{ t }}</button>
        }
      </div>

      <div class="flex flex-wrap gap-2">
        <input class="rp-input flex-1" style="min-width: 220px" type="search" placeholder="Search report…" [ngModel]="query()" (ngModelChange)="query.set($event)" aria-label="Search report" />
        <select class="rp-select" aria-label="Site"><option>All Sites</option></select>
      </div>

      <section class="rp-grid" style="--cols: 4">
        @for (d of domains(); track d.id) {
          <article class="rp-card" [class]="'rp-card tone-' + d.tone">
            <span class="rp-kpi-icon inline-flex h-10 w-10 items-center justify-center rounded-xl text-white" style="background: var(--tone-fg)">
              <span class="material-icons-outlined">{{ d.icon }}</span>
            </span>
            <h3 class="rp-card-title mt-2">{{ d.title }}</h3>
            <p class="mt-1 text-xs" style="color: var(--rp-muted); min-height: 32px">{{ d.blurb }}</p>
            <button type="button" class="rp-btn mt-3 w-full" (click)="open.set(open() === d.id ? '' : d.id)" [attr.aria-expanded]="open() === d.id">
              View Reports ({{ d.count }})
            </button>
            @if (open() === d.id || query()) {
              <ul class="mt-3 flex flex-col gap-1.5">
                @for (r of reportsOf(d.id); track r.name) {
                  <li>
                    @if (r.route) {
                      <a class="text-xs font-bold" style="color: var(--rp-accent)" [routerLink]="r.route">{{ r.name }}</a>
                    } @else {
                      <span class="text-xs" style="color: var(--rp-muted)">{{ r.name }} · coming soon</span>
                    }
                  </li>
                } @empty {
                  <li class="text-xs" style="color: var(--rp-muted)">No match</li>
                }
              </ul>
            }
          </article>
        } @empty {
          <p class="rp-span-2 text-sm" style="color: var(--rp-muted)">No report domain in this tab.</p>
        }
      </section>
    </rp-page>
  `,
})
export class CatalogComponent {
  public readonly tabs = TABS;
  public readonly tab = signal<(typeof TABS)[number]>('All Reports');
  public readonly query = signal('');
  public readonly open = signal('');

  /** Domains in the active tab; with a search term, only domains that have a matching report. */
  public readonly domains = computed(() => {
    const t = this.tab();
    return CATALOG_DOMAINS.filter((d) => (t === 'All Reports' || d.tab === t) && (!this.query() || this.reportsOf(d.id).length));
  });

  public reportsOf(domain: string) {
    const q = this.query().trim().toLowerCase();
    return CATALOG_REPORTS.filter((r) => r.domain === domain && (!q || r.name.toLowerCase().includes(q)));
  }
}
