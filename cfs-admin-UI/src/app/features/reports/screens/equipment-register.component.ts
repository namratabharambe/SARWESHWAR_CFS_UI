import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LocalizationService } from 'app/core/services/localization.service';
import { TranslatePipe } from 'shared/pipes';
import { EquipmentStore } from '../../yard-map/components/equipment-master/equipment.store';
import { DeviceHealth, EquipmentRecord, EquipmentStatus } from '../../yard-map/components/equipment-master/equipment-master.models';
import { C, pillFor } from '../reports-demo.data';
import { RpPageComponent } from 'shared/components/organisms/rp/rp-page.component';
import { RP_UI, RpSlice } from 'shared/components/organisms/rp/rp-widgets';
import { downloadCsv, sliceSection } from 'shared/components/organisms/rp/rp-export';

const STATUSES: EquipmentStatus[] = ['Active', 'In Service', 'Maintenance', 'Offline'];
const PALETTE = [C.navy, C.green, C.amber, C.violet, C.orange, C.blue, C.red, C.gray];
const STATUS_COLOR: Record<EquipmentStatus, string> = { Active: C.green, 'In Service': C.blue, Maintenance: C.amber, Offline: C.red };
const HEALTHS: DeviceHealth[] = ['Good', 'Warning', 'Critical', 'Unknown'];
const HEALTH_COLOR: Record<DeviceHealth, string> = { Good: C.green, Warning: C.amber, Critical: C.red, Unknown: C.gray };
const HEALTH_PILL: Record<DeviceHealth, string> = { Good: 'green', Warning: 'amber', Critical: 'red', Unknown: 'gray' };

const count = <K extends string>(rows: EquipmentRecord[], key: (r: EquipmentRecord) => K): Map<K, number> => {
  const m = new Map<K, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  return m;
};

/** Equipment & Assets: the registered equipment from the Yard Map's Equipment Master (GET /equipment), live data. */
@Component({
  selector: 'app-report-equipment-register',
  standalone: true,
  imports: [RpPageComponent, ...RP_UI, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <rp-page [title]="'REPORTS.TAB_EQUIPMENT_REGISTER' | translate" [exportable]="true" (exported)="export()">
      <ng-container filters>
        <input class="rp-input" type="search" [placeholder]="'REPORTS.SEARCH_EQUIPMENT' | translate" [attr.aria-label]="'REPORTS.SEARCH_EQUIPMENT' | translate" data-eq-search [value]="search()" (input)="search.set($any($event.target).value)" />
        <select class="rp-select" [attr.aria-label]="'REPORTS.EQUIPMENT_TYPE' | translate" data-eq-type [value]="type()" (change)="type.set($any($event.target).value)">
          <option value="">{{ 'ALERTS.OPT_ALL_TYPES' | translate }}</option>
          @for (t of types(); track t) { <option [value]="t">{{ t }}</option> }
        </select>
        <select class="rp-select" [attr.aria-label]="'COMMON.STATUS' | translate" data-eq-status [value]="status()" (change)="status.set($any($event.target).value)">
          <option value="">{{ 'ALERTS.OPT_ALL_STATUSES' | translate }}</option>
          @for (s of statuses; track s) { <option [value]="s">{{ eqStatusKey(s) | translate }}</option> }
        </select>
        <select class="rp-select" [attr.aria-label]="'REPORTS.DEVICE_HEALTH' | translate" data-eq-health-filter [value]="health()" (change)="health.set($any($event.target).value)">
          <option value="">{{ 'REPORTS.ALL_DEVICE_HEALTH' | translate }}</option>
          @for (h of healths; track h) { <option [value]="h">{{ healthKey(h) | translate }}</option> }
        </select>
      </ng-container>

      <section class="rp-grid" style="--cols: 3">
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.EQUIPMENT_BY_TYPE' | translate }}</h3></div>
          <rp-donut [slices]="byType()" [center]="rows().length" [caption]="'TASKS.EQUIPMENT' | translate" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.EQUIPMENT_BY_STATUS' | translate }}</h3></div>
          <rp-donut [slices]="byStatus()" [center]="rows().length" [caption]="'TASKS.EQUIPMENT' | translate" />
        </div>
        <div class="rp-card">
          <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.DEVICE_HEALTH' | translate }}</h3></div>
          <rp-donut [slices]="byHealth()" [center]="rows().length" [caption]="'REPORTS.DEVICES_WORD' | translate" />
        </div>
      </section>

      <section class="rp-card">
        <div class="rp-card-head"><h3 class="rp-card-title">{{ 'REPORTS.EQUIPMENT_LIST' | translate }}</h3><span class="text-xs" style="color: var(--rp-muted)">{{ rows().length }} {{ 'COMMON.OF' | translate }} {{ all().length }}</span></div>
        <div class="rp-table-wrap">
          <table class="rp-table" data-eq-table>
            <thead><tr><th>{{ 'REPORTS.EQUIPMENT_ID' | translate }}</th><th>{{ 'COMMON.TYPE' | translate }}</th><th>{{ 'REPORTS.MAKE_MODEL' | translate }}</th><th>{{ 'COMMON.STATUS' | translate }}</th><th>{{ 'REPORTS.DEVICE_HEALTH' | translate }}</th><th>{{ 'REPORTS.CURRENT_LOCATION' | translate }}</th><th>{{ 'REPORTS.ASSIGNED_OPERATOR' | translate }}</th><th>{{ 'REPORTS.SERIAL_NO' | translate }}</th><th class="num">{{ 'REPORTS.BATTERY' | translate }}</th><th>{{ 'REPORTS.LAST_UPDATE' | translate }}</th></tr></thead>
            <tbody>
              @if (store.loading() && !all().length) {
                <tr><td colspan="10" style="color: var(--rp-muted)">{{ 'REPORTS.LOADING_EQUIPMENT' | translate }}</td></tr>
              } @else if (store.error() && !all().length) {
                <tr><td colspan="10" style="color: #d93025" data-eq-error>{{ store.error() }}</td></tr>
              } @else {
                @for (r of rows(); track r.id) {
                  <tr data-eq-row>
                    <td class="font-bold">{{ r.equipmentId }}</td><td>{{ r.type }}</td><td>{{ r.makeModel || '—' }}</td>
                    <td><span [class]="'rp-pill ' + pill(r.status)">{{ eqStatusKey(r.status) | translate }}</span></td>
                    <td data-eq-health><span [class]="'rp-pill ' + healthPill(r.health)" [title]="r.healthNote || ''">{{ healthKey(r.health) | translate }}</span>@if (r.healthNote) {<div class="text-[10px]" style="color: var(--rp-muted)">{{ r.healthNote }}</div>}</td>
                    <td>{{ r.currentLocation || '—' }}</td><td>{{ r.assignedOperator || '—' }}</td><td>{{ r.serialNumber || '—' }}</td>
                    <td class="num">{{ r.batteryLevel != null ? r.batteryLevel + '%' : '—' }}</td><td>{{ r.lastUpdate || '—' }}</td>
                  </tr>
                } @empty {
                  <tr><td colspan="10" style="color: var(--rp-muted)" data-eq-empty>{{ 'REPORTS.NO_EQUIPMENT_FOUND' | translate }}</td></tr>
                }
              }
            </tbody>
          </table>
        </div>
      </section>
    </rp-page>
  `,
})
export class EquipmentRegisterComponent {
  public readonly store = inject(EquipmentStore);
  private readonly i18n = inject(LocalizationService);
  public readonly statuses = STATUSES;
  public readonly healths = HEALTHS;
  public readonly healthPill = (h?: DeviceHealth): string => HEALTH_PILL[h ?? 'Unknown'];
  public readonly pill = (s: EquipmentStatus): string => (s === 'Maintenance' ? 'amber' : s === 'Offline' ? 'red' : s === 'In Service' ? 'blue' : pillFor(s));

  public eqStatusKey(s: string): string {
    return s === 'In Service' ? 'EQUIPMENT.STATUS_IN_SERVICE' : `COMMON.${s.toUpperCase()}`;
  }

  public healthKey(h?: DeviceHealth): string {
    return `REPORTS.HEALTH_${(h ?? 'Unknown').toUpperCase()}`;
  }

  public readonly search = signal('');
  public readonly type = signal('');
  public readonly status = signal('');
  public readonly health = signal('');

  /** Every registered piece of equipment; reading it starts the store's one full load. */
  public readonly all = computed(() => this.store.equipmentList());
  public readonly types = computed(() => [...new Set(this.all().map((r) => r.type))].sort());

  public readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    const t = this.type();
    const s = this.status();
    const h = this.health();
    return this.all()
      .filter((r) => (!t || r.type === t) && (!s || r.status === s) && (!h || (r.health ?? 'Unknown') === h))
      .filter((r) => !q || [r.equipmentId, r.type, r.makeModel, r.currentLocation, r.assignedOperator, r.serialNumber].some((v) => v?.toLowerCase().includes(q)))
      .sort((a, b) => a.equipmentId.localeCompare(b.equipmentId, undefined, { numeric: true }));
  });

  public readonly byType = computed<RpSlice[]>(() =>
    [...count(this.rows(), (r) => r.type)].sort((a, b) => b[1] - a[1]).map(([label, value], i) => ({ label, value, color: PALETTE[i % PALETTE.length] })),
  );
  public readonly byStatus = computed<RpSlice[]>(() => {
    const m = count(this.rows(), (r) => r.status);
    return STATUSES.filter((s) => m.get(s)).map((s) => ({ label: s, value: m.get(s)!, color: STATUS_COLOR[s] }));
  });

  public readonly byHealth = computed<RpSlice[]>(() => {
    const m = count(this.rows(), (r) => r.health ?? 'Unknown');
    return HEALTHS.filter((h) => m.get(h)).map((h) => ({ label: h, value: m.get(h)!, color: HEALTH_COLOR[h] }));
  });

  public export(): void {
    downloadCsv('equipment-register', 'Equipment Register', new Date().toLocaleDateString('en-GB'), [
      sliceSection('Equipment by Type', this.byType()),
      sliceSection('Equipment by Status', this.byStatus()),
      sliceSection('Device Health', this.byHealth()),
      {
        title: 'Equipment List',
        head: ['Equipment ID', 'Type', 'Make/Model', 'Status', 'Device Health', 'Health Note', 'Current Location', 'Assigned Operator', 'Serial No.', 'Battery %', 'Last Update'],
        rows: this.rows().map((r) => [r.equipmentId, r.type, r.makeModel, r.status, r.health ?? 'Unknown', r.healthNote ?? '', r.currentLocation, r.assignedOperator ?? '', r.serialNumber ?? '', r.batteryLevel ?? '', r.lastUpdate]),
      },
    ]);
  }
}
