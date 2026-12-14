import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'app/shared/pipes';
import { ModalComponent } from '../shared/modal.component';
import { StatusBadgeComponent } from '../shared/status-badge.component';
import { TenantLogoComponent } from '../tenants/tenant-logo.component';
import { LOCATION_TYPES, USER_POOL } from './sites.data';
import { DrawerTab, Site, SiteLocation, SiteStatus, SiteUser } from './sites.models';

export const SITE_TONE = { Active: 'success', Maintenance: 'warning', Inactive: 'error' } as const;

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sa-site-drawer',
  imports: [StatusBadgeComponent, ModalComponent, TenantLogoComponent, TranslatePipe],
  template: `
    <section class="dr" [attr.aria-label]="'SITES.SITE_DETAILS' | translate">
      <header>
        <span class="av av--{{ site().hue }}"><span class="material-icons-outlined">{{ site().icon }}</span></span>
        <h2>{{ site().name }}</h2>
        <app-sa-status-badge [label]="statusKey(site().status) | translate" [tone]="tone[site().status]" />
        <button type="button" class="x" (click)="closed.emit()" [attr.aria-label]="'SUPER_ADMIN.CLOSE_SITE_DETAILS' | translate"><span class="material-icons">close</span></button>
      </header>

      <div class="tabs" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.on]="tab() === t.id" (click)="tab.set(t.id)">{{ t.labelKey | translate }}</button>
        }
      </div>

      <div class="pane" role="tabpanel">
        @switch (tab()) {
          @case ('overview') {
            <div class="top">
              <div class="img" role="img" [attr.aria-label]="'SUPER_ADMIN.PORT_IMAGE_ARIA' | translate">
                <svg viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                  <rect width="200" height="120" fill="#dbe7f3" />
                  <g fill="#0d477e" opacity="0.8"><rect x="10" y="84" width="30" height="26" /><rect x="44" y="76" width="30" height="34" /><rect x="78" y="86" width="30" height="24" /><rect x="112" y="70" width="30" height="40" /><rect x="146" y="82" width="40" height="28" /></g>
                  <g stroke="#2a6aa6" stroke-width="3" fill="none"><path d="M40 84V22h60M40 22l-12 14M100 22v14M130 70V34h50" /></g>
                </svg>
                <small>{{ 'SUPER_ADMIN.IMAGE_PLACEHOLDER' | translate }}</small>
              </div>
              <dl>
                <dt>{{ 'SUPER_ADMIN.TENANT' | translate }}</dt><dd class="tn"><app-sa-tenant-logo [name]="site().tenant" [size]="22" />{{ site().tenant }}</dd>
                <dt>{{ 'SITES.SITE_CODE' | translate }}</dt><dd>{{ site().code }}</dd>
                <dt>{{ 'SITES.SITE_TYPE' | translate }}</dt><dd>{{ site().type }}</dd>
                <dt>{{ 'COMMON.LOCATION' | translate }}</dt><dd>{{ site().location }}</dd>
                <dt>{{ 'SITES.REGION' | translate }}</dt><dd>{{ site().region }}</dd>
                <dt>{{ 'COMMON.COUNTRY' | translate }}</dt><dd>{{ site().country }}</dd>
              </dl>
            </div>
            <div class="metrics">
              <div><span class="material-icons-outlined">domain</span><small>{{ 'SUPER_ADMIN.TOTAL_AREAS' | translate }}</small><strong>{{ site().metrics.areas }}</strong></div>
              <div><span class="material-icons-outlined">grid_view</span><small>{{ 'SUPER_ADMIN.YARD_BLOCKS' | translate }}</small><strong>{{ site().metrics.yardBlocks }}</strong></div>
              <div><span class="material-icons-outlined">sensor_door</span><small>{{ 'SITES.GATES' | translate }}</small><strong>{{ site().metrics.gates }}</strong></div>
              <div><span class="material-icons-outlined">precision_manufacturing</span><small>{{ 'TASKS.EQUIPMENT' | translate }}</small><strong>{{ site().metrics.equipment }}</strong></div>
            </div>
            <h3>{{ 'SITES.SITE_DETAILS' | translate }}</h3>
            <dl class="rows">
              <dt>{{ 'COMMON.ADDRESS' | translate }}</dt><dd>{{ site().address }}</dd>
              <dt>{{ 'SUPER_ADMIN.CONTACT_EMAIL' | translate }}</dt><dd>{{ site().contactEmail }}</dd>
              <dt>{{ 'SUPER_ADMIN.CONTACT_PHONE' | translate }}</dt><dd>{{ site().contactPhone }}</dd>
            </dl>
          }
          @case ('configuration') {
            <dl class="rows">
              <dt>{{ 'SITES.TIME_ZONE' | translate }}</dt><dd>{{ site().timeZone }}</dd>
              <dt>{{ 'SITES.OPERATING_HOURS' | translate }}</dt><dd>{{ site().operatingHours }}</dd>
              <dt>{{ 'SUPER_ADMIN.DATE_FORMAT' | translate }}</dt><dd>{{ site().config.dateFormat }}</dd>
              <dt>{{ 'SUPER_ADMIN.DEFAULT_CAPACITY' | translate }}</dt><dd>{{ site().config.defaultCapacity.toLocaleString() }}</dd>
              <dt>{{ 'SITES.GATE_OPERATION' | translate }}</dt>
              <dd><app-sa-status-badge [label]="(site().config.gateOperation ? 'COMMON.ENABLED' : 'COMMON.DISABLED') | translate" [tone]="site().config.gateOperation ? 'success' : 'neutral'" /></dd>
              <dt>{{ 'SUPER_ADMIN.NOTIFICATIONS' | translate }}</dt>
              <dd><app-sa-status-badge [label]="(site().config.notifications ? 'COMMON.ENABLED' : 'COMMON.DISABLED') | translate" [tone]="site().config.notifications ? 'success' : 'neutral'" /></dd>
            </dl>
            <p class="note">{{ 'SUPER_ADMIN.READONLY_CONFIG_NOTE' | translate }}</p>
          }
          @case ('locations') {
            <div class="bar"><h3>{{ 'SUPER_ADMIN.LOCATIONS_COUNT' | translate:{ count: site().locations.length } }}</h3><button type="button" class="btn btn--sm" (click)="openLoc()"><span class="material-icons">add</span>{{ 'SUPER_ADMIN.ADD_LOCATION' | translate }}</button></div>
            <div class="tw"><table>
              <thead><tr><th>{{ 'SUPER_ADMIN.LOCATION_NAME' | translate }}</th><th>{{ 'CLIENTS.CODE' | translate }}</th><th>{{ 'TASKS.TYPE' | translate }}</th><th>{{ 'COMMON.STATUS' | translate }}</th></tr></thead>
              <tbody>
                @for (l of site().locations; track l.id) {
                  <tr><td>{{ l.name }}</td><td>{{ l.code }}</td><td>{{ l.type }}</td>
                    <td><app-sa-status-badge [label]="(l.status === 'Active' ? 'COMMON.ACTIVE' : 'COMMON.INACTIVE') | translate" [tone]="l.status === 'Active' ? 'success' : 'neutral'" /></td></tr>
                } @empty { <tr><td colspan="4" class="empty">{{ 'SUPER_ADMIN.NO_LOCATIONS_YET' | translate }}</td></tr> }
              </tbody>
            </table></div>
          }
          @case ('users') {
            <div class="bar"><h3>{{ 'SUPER_ADMIN.ASSIGNED_USERS_COUNT' | translate:{ count: site().users.length } }}</h3><button type="button" class="btn btn--sm" (click)="assignOpen.set(true)"><span class="material-icons">person_add</span>{{ 'SUPER_ADMIN.ASSIGN_USER' | translate }}</button></div>
            <div class="tw"><table>
              <thead><tr><th>{{ 'COMMON.NAME' | translate }}</th><th>{{ 'COMMON.EMAIL' | translate }}</th><th>{{ 'USERS.ROLE' | translate }}</th><th>{{ 'COMMON.STATUS' | translate }}</th></tr></thead>
              <tbody>
                @for (u of site().users; track u.id) {
                  <tr><td>{{ u.name }}</td><td>{{ u.email }}</td><td>{{ u.role }}</td>
                    <td><app-sa-status-badge [label]="userStatusKey(u.status) | translate" [tone]="u.status === 'Active' ? 'success' : u.status === 'Invited' ? 'warning' : 'neutral'" /></td></tr>
                } @empty { <tr><td colspan="4" class="empty">{{ 'SUPER_ADMIN.NO_USERS_ASSIGNED' | translate }}</td></tr> }
              </tbody>
            </table></div>
          }
        }
      </div>

      <footer>
        <button type="button" class="btn" (click)="edit.emit()"><span class="material-icons">edit</span>{{ 'COMMON.EDIT' | translate }}</button>
        <button type="button" class="btn btn--primary" (click)="map.emit()"><span class="material-icons">place</span>{{ 'SUPER_ADMIN.VIEW_ON_MAP' | translate }}</button>
      </footer>
    </section>

    @if (locOpen()) {
      <app-sa-modal [title]="'SUPER_ADMIN.ADD_LOCATION' | translate" [subtitle]="'SUPER_ADMIN.ADD_LOC_TO' | translate:{ name: site().name }" [width]="460" (closed)="locOpen.set(false)">
        <form id="loc-form" class="lf" (submit)="$event.preventDefault(); saveLoc()" novalidate>
          <label for="lf-name">{{ 'SUPER_ADMIN.LOCATION_NAME' | translate }} <span aria-hidden="true">*</span></label>
          <input id="lf-name" [value]="locName()" (input)="locName.set($any($event.target).value)" [attr.aria-invalid]="locSubmitted() && !locName().trim()" />
          @if (locSubmitted() && !locName().trim()) { <small class="err" role="alert">{{ 'SUPER_ADMIN.LOC_NAME_REQUIRED' | translate }}</small> }
          <label for="lf-code">{{ 'SUPER_ADMIN.LOCATION_CODE' | translate }} <span aria-hidden="true">*</span></label>
          <input id="lf-code" [value]="locCode()" (input)="locCode.set($any($event.target).value)" [attr.aria-invalid]="locSubmitted() && !!locCodeError()" />
          @if (locSubmitted() && locCodeError()) { <small class="err" role="alert">{{ locCodeError() }}</small> }
          <label for="lf-type">{{ 'TASKS.TYPE' | translate }}</label>
          <select id="lf-type" (change)="locType.set($any($event.target).value)">
            @for (t of locationTypes; track t) { <option [value]="t" [selected]="t === locType()">{{ t }}</option> }
          </select>
        </form>
        <ng-container footer>
          <button type="button" class="btn" (click)="locOpen.set(false)">{{ 'COMMON.CANCEL' | translate }}</button>
          <button type="submit" form="loc-form" class="btn btn--primary">{{ 'SUPER_ADMIN.ADD_LOCATION' | translate }}</button>
        </ng-container>
      </app-sa-modal>
    }

    @if (assignOpen()) {
      <app-sa-modal [title]="'SUPER_ADMIN.ASSIGN_EXISTING_USER' | translate" [subtitle]="'SUPER_ADMIN.ASSIGN_USER_TO' | translate:{ name: site().name }" [width]="460" (closed)="assignOpen.set(false)">
        @if (available().length) {
          <ul class="pick">
            @for (u of available(); track u.id) {
              <li><div><strong>{{ u.name }}</strong><small>{{ u.email }} · {{ u.role }}</small></div>
                <button type="button" class="btn btn--sm" (click)="assign(u)">{{ 'TASKS.ASSIGN' | translate }}</button></li>
            }
          </ul>
        } @else { <p class="note">{{ 'SUPER_ADMIN.ALL_MOCK_USERS_ASSIGNED' | translate }}</p> }
        <ng-container footer><button type="button" class="btn" (click)="assignOpen.set(false)">{{ 'COMMON.CLOSE' | translate }}</button></ng-container>
      </app-sa-modal>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    .dr { display: flex; flex-direction: column; flex: 1; min-height: 0; background: var(--sa-card); }
    header { display: flex; align-items: center; gap: 10px; padding: 14px 16px 10px; }
    h2 { margin: 0; font-size: 16px; flex: 1; min-width: 0; }
    .x { background: none; border: 0; cursor: pointer; color: var(--sa-muted); border-radius: 6px; }
    .av { flex-shrink: 0; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; .material-icons-outlined { font-size: 19px; }
      &--blue { background: #e6f0fa; color: #0d477e; } &--teal { background: #dcf4f4; color: #0e8a8a; } &--amber { background: #fff0d1; color: #c27a00; }
      &--purple { background: #ece8fa; color: #5b44b5; } &--red { background: #fdeaea; color: #c43030; } &--green { background: #e3f6ee; color: #059669; } }
    .tabs { display: flex; gap: 4px; padding: 0 12px; border-bottom: 1px solid var(--sa-border); overflow-x: auto;
      button { background: none; border: 0; border-bottom: 2px solid transparent; padding: 9px 10px; font: inherit; font-size: 13px; color: var(--sa-muted); cursor: pointer; white-space: nowrap; margin-bottom: -1px;
        &.on { color: var(--sa-text); font-weight: 600; border-bottom-color: var(--sa-yellow); } } }
    .pane { flex: 1; overflow-y: auto; padding: 14px 16px; }
    .top { display: grid; grid-template-columns: 150px 1fr; gap: 14px; margin-bottom: 14px; }
    .img { position: relative; border-radius: 8px; overflow: hidden; min-height: 100px; svg { width: 100%; height: 100%; display: block; }
      small { position: absolute; bottom: 4px; left: 6px; font-size: 10px; color: #0d477e; } }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 0; font-size: 12.5px; }
    dt { color: var(--sa-muted); } dd { margin: 0; font-weight: 600; word-break: break-word; }
    .tn { display: flex; align-items: center; gap: 6px; }
    .rows { grid-template-columns: 130px 1fr; padding-top: 4px; }
    .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px;
      div { display: flex; flex-direction: column; gap: 2px; padding: 8px; border: 1px solid var(--sa-border); border-radius: 8px; .material-icons-outlined { font-size: 18px; color: var(--sa-blue); } }
      small { font-size: 10.5px; color: var(--sa-muted); } strong { font-size: 18px; } }
    h3 { margin: 0 0 8px; font-size: 13px; }
    .bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; h3 { margin: 0; } }
    .tw { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th { text-align: left; background: #f3f8fd; padding: 8px; font-size: 11.5px; white-space: nowrap; }
    td { padding: 8px; border-top: 1px solid var(--sa-border); }
    .empty, .note { color: var(--sa-muted); font-size: 12px; text-align: center; padding: 16px 0; }
    .note { text-align: left; padding: 10px 0 0; }
    footer { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 10px; padding: 12px 16px; border-top: 1px solid var(--sa-border); background: #f7fafd; }
    .btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 600; padding: 8px 14px; border-radius: 8px; border: 1px solid var(--sa-border); background: #fff; color: var(--sa-text); cursor: pointer; .material-icons { font-size: 17px; }
      &--primary { background: var(--sa-yellow); border-color: var(--sa-yellow); color: var(--sa-navy-dark); } &--sm { padding: 5px 10px; font-size: 12px; } }
    button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--sa-blue); outline-offset: 2px; }
    .lf { display: flex; flex-direction: column; gap: 6px; label { font-size: 12px; font-weight: 600; color: var(--sa-muted); margin-top: 6px; }
      input, select { font: inherit; font-size: 13px; padding: 9px 10px; border: 1px solid var(--sa-border); border-radius: 8px; }
      [aria-invalid='true'] { border-color: var(--sa-error); } .err { color: var(--sa-error); font-size: 12px; } }
    .pick { list-style: none; margin: 0; padding: 0; li { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--sa-border); }
      div { display: flex; flex-direction: column; min-width: 0; } small { color: var(--sa-muted); font-size: 11.5px; } }
    @media (max-width: 480px) { .top { grid-template-columns: 1fr; } .metrics { grid-template-columns: repeat(2, 1fr); } }
  `,
})
export class SiteDetailDrawerComponent {
  readonly site = input.required<Site>();
  readonly tab = model<DrawerTab>('overview');
  readonly closed = output<void>();
  readonly edit = output<void>();
  readonly map = output<void>();
  readonly locationAdded = output<Omit<SiteLocation, 'id'>>();
  readonly userAssigned = output<SiteUser>();

  private readonly i18n = inject(LocalizationService);
  readonly tone = SITE_TONE;
  readonly locationTypes = LOCATION_TYPES;
  readonly tabs: { id: DrawerTab; labelKey: string }[] = [
    { id: 'overview', labelKey: 'YARD_MAP.OVERVIEW' },
    { id: 'configuration', labelKey: 'SUPER_ADMIN.TAB_CONFIGURATION' },
    { id: 'locations', labelKey: 'SUPER_ADMIN.TAB_LOCATIONS' },
    { id: 'users', labelKey: 'NAV.USERS' },
  ];

  readonly locOpen = signal(false);
  readonly locName = signal('');
  readonly locCode = signal('');
  readonly locType = signal(LOCATION_TYPES[0]);
  readonly locSubmitted = signal(false);
  readonly assignOpen = signal(false);

  readonly locCodeError = computed(() => {
    const c = this.locCode().trim().toUpperCase();
    if (!c) return this.i18n.translate('SUPER_ADMIN.LOC_CODE_REQUIRED');
    return this.site().locations.some((l) => l.code === c) ? this.i18n.translate('SUPER_ADMIN.LOC_CODE_EXISTS') : '';
  });

  statusKey(s: SiteStatus): string {
    return (
      {
        Active: 'COMMON.ACTIVE',
        Maintenance: 'SUPER_ADMIN.STATUS_MAINTENANCE',
        Inactive: 'COMMON.INACTIVE',
      }[s] ?? 'COMMON.ACTIVE'
    );
  }

  userStatusKey(s: string): string {
    if (s === 'Active') return 'COMMON.ACTIVE';
    if (s === 'Invited') return 'SUPER_ADMIN.INVITED';
    return 'COMMON.INACTIVE';
  }
  readonly available = computed(() => USER_POOL.filter((u) => !this.site().users.some((x) => x.id === u.id)));

  openLoc(): void {
    this.locName.set(''); this.locCode.set(''); this.locType.set(LOCATION_TYPES[0]); this.locSubmitted.set(false);
    this.locOpen.set(true);
  }
  saveLoc(): void {
    this.locSubmitted.set(true);
    if (!this.locName().trim() || this.locCodeError()) return;
    this.locationAdded.emit({ name: this.locName().trim(), code: this.locCode().trim().toUpperCase(), type: this.locType(), status: 'Active' });
    this.locOpen.set(false);
  }
  assign(u: SiteUser): void {
    this.userAssigned.emit(u);
  }
}
