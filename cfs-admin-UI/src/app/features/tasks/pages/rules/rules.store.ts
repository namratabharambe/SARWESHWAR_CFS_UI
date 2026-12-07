import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { ApiUrlService } from 'core/services/api.url.service';
import { asList, pick } from '../../task-api';
import { apiError } from '../../task-store';

export type RuleCategory = 'Container Types' | 'Movement Categories' | 'Special Handling';
/** Critical / Urgent, High, Medium, Low: the list comes from GET /rules/options. */
export type RulePriority = string;

export interface Rule {
  id: string;
  name: string;
  category: RuleCategory;
  description: string;
  icon: string; // material icon
  tone: 'blue' | 'aqua' | 'orange' | 'purple' | 'green' | 'red' | 'amber';
  /** A container can match several attributes at once (e.g. 40 FT + High Cube + Reefer + Import), so every dimension is a list. */
  containerTypes: string[];
  sizes: string[];
  movements: string[];
  handling: string[];
  areas: string[];
  /** Ground slots picked on the block map, per block: { A: ['A-12-C-1', ...] }; one id = one square. */
  grids?: Record<string, string[]>;
  slots: number;
  priority: RulePriority;
  active: boolean;
  created: string; // ISO date
  updated: string;
}

export const YARD_AREAS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
// The three Rule Category lists (as given by the business; these are always the choices in the rule form).
export const CONTAINER_TYPES = ['Import', 'Export', 'Bond', 'Domestic', 'Empty', 'Buffer', 'Transhipment', 'Auction', 'Hazardous', 'Reefer'];
export const CONTAINER_SIZES = ['20 FT', '40 FT', '45 FT'];
export const MOVEMENTS = [
  'Loaded In', 'Loaded Out', 'Empty In', 'Empty Out', 'CFS Movement', 'Party Movement', 'Port Movement', 'Factory Stuffing',
  'Dock Stuffing', 'Factory Destuffing', 'CFS Destuffing', 'Rail Movement', 'Internal Shifting',
];
export const HANDLING = [
  'Reefer Plug-In & Monitoring', 'Pre-Trip Inspection (PTI)', 'Over-Dimensional Cargo (ODC)', 'Heavy Lift (> 25 MT)',
  'Lashing, Choking & Securing', 'Tarpaulin Covering & Lashing', 'Fumigation & De-Fumigation', 'Seal Cutting / Resealing',
  'Weighment & VGM Certification', 'Joint Customs/Insurance Survey', 'Container Washing & Cleaning', 'Scrap Radiation Scanning',
];
export const CATEGORIES: RuleCategory[] = ['Container Types', 'Movement Categories', 'Special Handling'];
export const PRIORITIES: RulePriority[] = ['Critical', 'High', 'Medium', 'Low'];

type Seed = [name: string, desc: string, icon: string, tone: Rule['tone'], slots: number, areas: string, prio: RulePriority, extra?: Partial<Rule>];

function build(category: RuleCategory, seeds: Seed[], startDay: number): Rule[] {
  return seeds.map(([name, description, icon, tone, slots, areas, priority, extra], i) => {
    const day = Math.max(1, startDay - i);
    const iso = `2026-08-${String(day).padStart(2, '0')}`;
    return {
      id: `${category.slice(0, 2).toUpperCase()}-${String(i + 1).padStart(2, '0')}`,
      name, category, description, icon, tone, slots, priority,
      areas: areas.split(','), containerTypes: [], sizes: [], movements: [], handling: [],
      active: i % 7 !== 6, created: iso, updated: `2026-09-${String(day).padStart(2, '0')}`,
      ...extra,
    };
  });
}

const SEED: Rule[] = [
  ...build('Container Types', [
    ['Standard Dry Container', 'General purpose containers', 'inventory_2', 'red', 120, 'A,B,C', 'Medium', { containerTypes: ['Standard Dry'], sizes: ['20 FT', '40 FT'] }],
    ['High Cube Container', 'Extra-height 9\'6" boxes', 'height', 'blue', 90, 'A,B', 'Medium', { containerTypes: ['High Cube'], sizes: ['40 FT', '45 FT'] }],
    ['Reefer Container', 'Temperature controlled', 'ac_unit', 'aqua', 80, 'A,B', 'High', { containerTypes: ['Reefer'], sizes: ['20 FT', '40 FT'], handling: ['Temperature-Controlled'] }],
    ['Tank Container', 'Liquid & gas', 'opacity', 'orange', 60, 'B,C', 'High', { containerTypes: ['Tank'], sizes: ['20 FT'] }],
    ['Open Top Container', 'Top open containers', 'crop_free', 'aqua', 50, 'C,D', 'Medium', { containerTypes: ['Open Top'], sizes: ['20 FT', '40 FT'] }],
    ['Flat Rack Container', 'Oversized cargo', 'view_agenda', 'amber', 30, 'B,C', 'Medium', { containerTypes: ['Flat Rack'], sizes: ['20 FT', '40 FT'] }],
    ['Platform Container', 'Heavy equipment', 'layers', 'aqua', 28, 'A,B', 'Low', { containerTypes: ['Platform'], sizes: ['40 FT'] }],
    ['Ventilated Container', 'Ventilated cargo', 'air', 'green', 24, 'C,D', 'Low', { containerTypes: ['Ventilated'], sizes: ['20 FT'] }],
    ['Insulated Container', 'Insulated, unpowered', 'thermostat', 'blue', 20, 'A,E', 'Medium', { containerTypes: ['Insulated'], sizes: ['20 FT', '40 FT'] }],
    ['Bulk Container', 'Dry bulk cargo', 'grain', 'amber', 18, 'D,E', 'Low', { containerTypes: ['Bulk'], sizes: ['20 FT'] }],
  ], 26),
  ...build('Movement Categories', [
    ['Import Loaded', 'Loaded import containers', 'call_received', 'purple', 100, 'A,B,C', 'High', { movements: ['Import Loaded'], sizes: ['20 FT', '40 FT'] }],
    ['Export Loaded', 'Loaded export containers', 'call_made', 'green', 100, 'A,B', 'High', { movements: ['Export Loaded'], sizes: ['20 FT', '40 FT'] }],
    ['Import Empty', 'Empty import containers', 'inbox', 'blue', 70, 'D,E', 'Low', { movements: ['Import Empty'] }],
    ['Export Empty', 'Empty export containers', 'unarchive', 'aqua', 70, 'D,E', 'Low', { movements: ['Export Empty'] }],
    ['Transshipment', 'Transfer between vessels', 'sync_alt', 'purple', 45, 'B,C', 'Medium', { movements: ['Transshipment'] }],
    ['Domestic Container', 'Domestic movements', 'home_work', 'green', 40, 'C,D', 'Low', { movements: ['Domestic'] }],
    ['DPD Container', 'Direct port delivery', 'local_shipping', 'orange', 35, 'A', 'High', { movements: ['DPD', 'Import Loaded'] }],
  ], 22),
  ...build('Special Handling', [
    ['Hazardous / DG Container', 'Dangerous goods', 'warning', 'purple', 50, 'A,D', 'Critical', { handling: ['Hazardous / DG'] }],
    ['Customs Hold', 'Held pending clearance', 'security', 'red', 40, 'C', 'High', { handling: ['Customs Hold'], movements: ['Import Loaded'] }],
    ['Customs Examination', 'Awaiting inspection', 'fact_check', 'amber', 36, 'C,E', 'High', { handling: ['Customs Examination'], movements: ['Import Loaded'] }],
    ['Damaged Container', 'Damaged units for survey', 'build', 'red', 20, 'E', 'Medium', { handling: ['Damaged'] }],
    ['ODC Container', 'Over-dimensional cargo', 'open_in_full', 'orange', 16, 'B,E', 'Medium', { handling: ['ODC'], containerTypes: ['Flat Rack', 'Open Top'] }],
    ['Temperature-Controlled Container', 'Reefer plug-in slots', 'whatshot', 'aqua', 60, 'A,B', 'Critical', { handling: ['Temperature-Controlled'], containerTypes: ['Reefer'], sizes: ['40 FT'] }],
  ], 18),
];

export interface RuleOptions { containerTypes: string[]; sizes: string[]; movements: string[]; handling: string[]; priorities: string[] }
const DEFAULT_OPTIONS: RuleOptions = { containerTypes: CONTAINER_TYPES, sizes: CONTAINER_SIZES, movements: MOVEMENTS, handling: HANDLING, priorities: PRIORITIES };

const TONES: Rule['tone'][] = ['blue', 'aqua', 'orange', 'purple', 'green', 'red', 'amber'];
/** Icon names the API documents (snowflake, flame, box) -> the Material icon the card draws. */
const ICONS: Record<string, string> = { snowflake: 'ac_unit', flame: 'whatshot', box: 'inventory_2' };
const CATEGORY_ICON: Record<string, string> = { 'Container Types': 'inventory_2', 'Movement Categories': 'sync_alt', 'Special Handling': 'warning' };
const names = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? String(pick(x, 'name', 'label', 'value', 'code') ?? '') : String(x ?? ''))).filter(Boolean) : []);

/** A rule as the API returns it -> the screen's Rule. The PDF gives request fields only, so alternates are read too. */
/** "Reefer, High Cube" (the backend's single-string fields) -> ['Reefer', 'High Cube']. */
const csv = (v: unknown): string[] => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const either = (a: string[], b: string[]) => (a.length ? a : b);

export function mapRule(x: any): Rule {
  const category = String(pick(x, 'category') ?? 'Container Types') as RuleCategory;
  const icon = String(pick(x, 'icon') ?? '');
  const tone = String(pick(x, 'tone') ?? '') as Rule['tone'];
  const slots = pick(x, 'slots', 'grids');
  const grids = slots && typeof slots === 'object' && !Array.isArray(slots) ? Object.fromEntries(Object.entries(slots).map(([b, v]) => [b.toUpperCase(), names(v).map((n) => n.toUpperCase())])) : {};
  return {
    id: String(pick(x, 'id', 'ruleId') ?? ''),
    name: String(pick(x, 'name') ?? ''),
    category,
    description: String(pick(x, 'description') ?? ''),
    icon: ICONS[icon] ?? (/^[a-z0-9_]+$/.test(icon) && icon.includes('_') ? icon : CATEGORY_ICON[category] ?? 'rule'),
    tone: TONES.includes(tone) ? tone : 'blue',
    containerTypes: either(names(pick(x, 'containerTypes')), csv(pick(x, 'container_type', 'containerType'))),
    sizes: names(pick(x, 'containerSizes', 'sizes')),
    movements: either(names(pick(x, 'movementCategories', 'movements')), csv(pick(x, 'movement_category', 'movementCategory'))),
    handling: either(names(pick(x, 'specialHandling', 'handling')), csv(pick(x, 'special_handling'))),
    areas: names(pick(x, 'blocks', 'areas')).map((b) => b.toUpperCase()),
    grids,
    slots: Number(pick(x, 'groundSlots', 'slotCount') ?? Object.values(grids).reduce((n, v) => n + v.length, 0)),
    priority: String(pick(x, 'priority') ?? 'Medium'),
    active: pick(x, 'active', 'isActive') !== false && String(pick(x, 'status') ?? '').toLowerCase() !== 'inactive',
    created: String(pick(x, 'createdAt', 'created') ?? ''),
    updated: String(pick(x, 'updatedAt', 'updated', 'createdAt') ?? ''),
  };
}

/** A selected slot as a parking location, e.g. F-1-A (survey names carry a tier: F-1-A-1 -> F-1-A). */
export const parkingLocation = (slot: string): string => slot.trim().toUpperCase().replace(/^([A-Z0-9]+-\d+-[A-Z])-\d+$/, '$1');
/** Parking locations of one block's selected slots, without repeats, in yard order (F-1-A, F-3-A ... F-1-B). */
export const parkingLocations = (slots: string[] = []): string[] =>
  [...new Set(slots.map(parkingLocation))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

/** The request body of POST /rules and PUT /rules/{id} (field names as in the YardOps API document). */
export function ruleBody(r: Omit<Rule, 'id' | 'created' | 'updated'>): Record<string, unknown> {
  return {
    name: r.name, category: r.category, description: r.description || null,
    containerTypes: r.containerTypes, containerSizes: r.sizes, movementCategories: r.movements, specialHandling: r.handling,
    // Backend fields (Optional[str]): only the selected category's field has a value; several picks are comma separated.
    container_type: (r.category === 'Container Types' && r.containerTypes.join(', ')) || null,
    movement_category: (r.category === 'Movement Categories' && r.movements.join(', ')) || null,
    special_handling: (r.category === 'Special Handling' && r.handling.join(', ')) || null,
    blocks: r.areas, slots: r.grids ?? {}, groundSlots: r.slots,
    // Parking locations of the selected slots (F-1-A), per block and as one list.
    parkingLocationsByBlock: Object.fromEntries(Object.entries(r.grids ?? {}).map(([b, v]) => [b, parkingLocations(v)])),
    parkingLocations: Object.values(r.grids ?? {}).flatMap((v) => parkingLocations(v)), priority: r.priority, active: r.active, icon: r.icon, tone: r.tone,
  };
}

/**
 * Rules, loaded from and saved to the YardOps API (/rules, /rules/options, /rules/slot-allocations, /yard/blocks).
 * When the list cannot be loaded the screen shows the sample rules with a "Sample data" tag instead of an empty page.
 */
@Injectable({ providedIn: 'root' })
export class RulesStore {
  private readonly http = inject(HttpClient);
  private readonly base = inject(ApiUrlService).yardOpsApiUrl;
  private readonly url = (p: string) => `${this.base}${p}`;

  readonly rules = signal<Rule[]>([]);
  readonly loading = signal(false);
  /** True when the API could not be read and the sample rules are on screen. */
  readonly demo = signal(false);
  readonly error = signal('');
  readonly options = signal<RuleOptions>(DEFAULT_OPTIONS);
  readonly blocks = signal<string[]>(YARD_AREAS);
  /** Slot name -> the rule it is already allotted to (GET /rules/slot-allocations). */
  readonly allotted = signal<Record<string, { ruleId: string; ruleName: string }>>({});

  /** GET /rules: every page (the API serves at most 100 a page; the gateway needs both paging values). */
  load(): void {
    const SIZE = 100;
    const page = (n: number) => this.http.get<any>(this.url('/rules'), { params: new HttpParams().set('page', n).set('pageSize', SIZE) }).pipe(map((r) => ({ n, rows: asList(r).map(mapRule) })));
    this.loading.set(true);
    page(1).pipe(
      expand((p) => (p.rows.length >= SIZE && p.n < 20 ? page(p.n + 1) : EMPTY)),
      reduce((all, p) => all.concat(p.rows), [] as Rule[]),
    ).subscribe({
      next: (rows) => { this.rules.set(rows); this.demo.set(false); this.error.set(''); this.loading.set(false); },
      error: (e) => { this.rules.set(SEED); this.demo.set(true); this.error.set(apiError(e, 'Rules could not be loaded.')); this.loading.set(false); },
    });
  }

  /** GET /rules/options: the dropdown lists. The built-in lists stay when a list is missing. */
  loadOptions(): void {
    this.http.get<any>(this.url('/rules/options')).subscribe({
      next: (res) => {
        const o = res?.data ?? res?.result ?? res ?? {};
        const or = (v: string[], fallback: string[]) => (v.length ? v : fallback);
        this.options.set({
          // Container Type / Movement Category / Special Handling: always the business lists above, not the API's.
          containerTypes: CONTAINER_TYPES,
          sizes: or(names(pick(o, 'containerSizes', 'sizes')), CONTAINER_SIZES),
          movements: MOVEMENTS,
          handling: HANDLING,
          priorities: or(names(pick(o, 'priorities', 'priority')), PRIORITIES),
        });
      },
      error: () => undefined, // keep the built-in lists
    });
  }

  /** GET /yard/blocks: the block letters for the dropdown. */
  loadBlocks(): void {
    this.http.get<any>(this.url('/yard/blocks')).subscribe({
      next: (res) => {
        const list = asList(res).map((b) => String(typeof b === 'object' ? pick(b, 'block', 'code', 'name', 'id') ?? '' : b).toUpperCase()).filter(Boolean);
        if (list.length) this.blocks.set(list);
      },
      error: () => undefined,
    });
  }

  /** GET /rules/slot-allocations: which slots active rules already hold. */
  loadAllocations(): void {
    this.http.get<any>(this.url('/rules/slot-allocations')).subscribe({
      next: (res) => {
        const out: Record<string, { ruleId: string; ruleName: string }> = {};
        for (const a of asList(res)) {
          const rule = { ruleId: String(pick(a, 'ruleId', 'id') ?? ''), ruleName: String(pick(a, 'ruleName', 'name') ?? '') };
          const one = pick(a, 'slot', 'slotName', 'slotCode', 'slotId');
          for (const n of one ? [String(one)] : names(pick(a, 'slots'))) out[n.toUpperCase()] = rule;
        }
        this.allotted.set(out);
      },
      error: () => this.allotted.set({}),
    });
  }

  /** GET /rules/{id}: the full rule, with its slots. */
  get(id: string): Observable<Rule> {
    return this.http.get<any>(this.url(`/rules/${encodeURIComponent(id)}`)).pipe(map((r) => mapRule(r?.data ?? r?.result ?? r)));
  }
  create(r: Omit<Rule, 'id' | 'created' | 'updated'>): Observable<unknown> {
    return this.http.post(this.url('/rules'), ruleBody(r));
  }
  update(id: string, r: Omit<Rule, 'id' | 'created' | 'updated'>): Observable<unknown> {
    return this.http.put(this.url(`/rules/${encodeURIComponent(id)}`), ruleBody(r));
  }
  setActive(id: string, active: boolean): Observable<unknown> {
    return this.http.patch(this.url(`/rules/${encodeURIComponent(id)}/status`), { active });
  }
  duplicate(id: string): Observable<unknown> {
    return this.http.post(this.url(`/rules/${encodeURIComponent(id)}/duplicate`), {});
  }
  remove(id: string): Observable<unknown> {
    return this.http.delete(this.url(`/rules/${encodeURIComponent(id)}`));
  }
}
