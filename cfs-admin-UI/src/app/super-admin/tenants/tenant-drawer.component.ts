import { DatePipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { TenantLogoComponent } from './tenant-logo.component';
import { SITES } from '../sites/sites.data';
import { Tenant, TenantStatus } from './tenants.models';

const TONE: Record<TenantStatus, 'success' | 'warning' | 'error' | 'neutral'> = { Active: 'success', Pending: 'warning', Suspended: 'error', Inactive: 'neutral' };

/** Everything we know about one tenant. Header and footer stay put; the body scrolls. */
@Component({
  selector: 'app-sa-tenant-drawer',
  imports: [DatePipe, StatusBadgeComponent, TenantLogoComponent],
  template: `
    <section class="dr" aria-label="Tenant details">
      <header>
        <app-sa-tenant-logo [name]="tenant().name" [size]="44" />
        <div class="ti"><h2>{{ tenant().name }}</h2><small>{{ tenant().code }}</small></div>
        <app-sa-status-badge [label]="tenant().status" [tone]="tone[tenant().status]" />
        <button type="button" class="x" (click)="closed.emit()" aria-label="Close tenant details"><span class="material-icons">close</span></button>
      </header>

      <div class="body">
        <div class="stats">
          <div><span class="material-icons-outlined">location_on</span><strong>{{ tenant().sites }}</strong><small>Sites</small></div>
          <div><span class="material-icons-outlined">group</span><strong>{{ tenant().users }}</strong><small>Users</small></div>
          <div><span class="material-icons-outlined">workspace_premium</span><strong>{{ tenant().plan || '—' }}</strong><small>Plan</small></div>
        </div>

        <h3>Organisation</h3>
        <dl>
          <dt>Tenant Name</dt><dd>{{ tenant().name }}</dd>
          <dt>Tenant Code</dt><dd>{{ tenant().code }}</dd>
          <dt>Domain</dt><dd>{{ tenant().domain || '—' }}</dd>
          <dt>Status</dt><dd>{{ tenant().status }}</dd>
        </dl>

        <h3>Contact</h3>
        <dl>
          <dt>Contact Name</dt><dd>{{ tenant().contactName || '—' }}</dd>
          <dt>Contact Email</dt><dd>{{ tenant().contactEmail }}</dd>
          <dt>Contact Phone</dt><dd>{{ tenant().contactPhone || '—' }}</dd>
        </dl>

        <h3>Subscription</h3>
        <dl>
          <dt>Plan</dt><dd>{{ tenant().plan || '—' }}</dd>
          <dt>Start Date</dt><dd>{{ tenant().subscriptionStart ? (tenant().subscriptionStart | date: 'dd MMM yyyy') : '—' }}</dd>
          <dt>End Date</dt><dd>{{ tenant().subscriptionEnd ? (tenant().subscriptionEnd | date: 'dd MMM yyyy') : '—' }}</dd>
        </dl>

        <h3>Sites owned</h3>
        @if (siteList().length) {
          <ul class="sites">
            @for (s of siteList(); track s.code) {
              <li><span class="material-icons-outlined">location_on</span><div><strong>{{ s.name }}</strong><small>{{ s.code }} · {{ s.location }}</small></div></li>
            }
          </ul>
        } @else {
          <p class="none">No sites are linked to this tenant yet.</p>
        }
      </div>

      <footer>
        <button type="button" class="btn" (click)="edit.emit()"><span class="material-icons">edit</span>Edit Tenant</button>
        <button type="button" class="btn" (click)="manageSites.emit()"><span class="material-icons">location_on</span>Manage Sites</button>
        <button type="button" class="btn" [class.btn--danger]="tenant().status === 'Active'" (click)="toggle.emit()">
          @if (tenant().status === 'Active') { <span class="material-icons">block</span>Suspend } @else { <span class="material-icons">check_circle</span>Activate }
        </button>
      </footer>
    </section>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    .dr { display: flex; flex-direction: column; flex: 1; min-height: 0; background: var(--sa-card); }
    header { display: flex; align-items: center; gap: 12px; padding: 16px; background: var(--sa-navy); color: #fff; border-bottom: 3px solid var(--sa-yellow); }
    .ti { flex: 1; min-width: 0; h2 { margin: 0; font-size: 16px; color: #fff !important; } small { color: #b9c8dc; font-size: 12px; } }
    .x { background: none; border: 0; cursor: pointer; color: #c9d6e6; border-radius: 6px; &:hover { color: #fff; } &:focus-visible { outline: 2px solid var(--sa-yellow); } }
    .av { flex-shrink: 0; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; .material-icons-outlined { font-size: 22px; }
      &--blue { background: #e6f0fa; color: #0d477e; } &--teal { background: #dcf4f4; color: #0e8a8a; } &--amber { background: #fff0d1; color: #c27a00; }
      &--purple { background: #ece8fa; color: #5b44b5; } &--red { background: #fdeaea; color: #c43030; } &--green { background: #e3f6ee; color: #059669; } }
    .body { flex: 1; min-height: 0; overflow-y: auto; padding: 16px; }
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 8px;
      div { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; border: 1px solid var(--sa-border); border-radius: 10px; .material-icons-outlined { font-size: 20px; color: var(--sa-blue); } }
      strong { font-size: 18px; } small { font-size: 11px; color: var(--sa-muted); } }
    h3 { margin: 16px 0 8px; font-size: 13px; color: var(--sa-navy); padding-bottom: 6px; border-bottom: 1px solid var(--sa-border); }
    dl { display: grid; grid-template-columns: 120px 1fr; gap: 8px 12px; margin: 0; font-size: 13px; }
    dt { color: var(--sa-muted); } dd { margin: 0; font-weight: 600; word-break: break-word; }
    .sites { list-style: none; margin: 0; padding: 0; li { display: flex; gap: 10px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--sa-border); .material-icons-outlined { color: var(--sa-blue); } div { display: flex; flex-direction: column; } small { color: var(--sa-muted); font-size: 12px; } } }
    .none { margin: 0; font-size: 13px; color: var(--sa-muted); }
    footer { display: flex; gap: 8px; flex-wrap: wrap; padding: 12px 16px; border-top: 1px solid var(--sa-border); background: #f7fafd; }
    .btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 600; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; .material-icons { font-size: 17px; }
      &--danger { color: var(--sa-error); border-color: #f5b5b5; } &:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; } }
  `,
})
export class TenantDrawerComponent {
  readonly tenant = input.required<Tenant>();
  readonly closed = output<void>();
  readonly edit = output<void>();
  readonly manageSites = output<void>();
  readonly toggle = output<void>();

  readonly tone = TONE;
  readonly siteList = computed(() => SITES.filter((s) => s.tenant === this.tenant().name));
}
