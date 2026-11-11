import { Injectable, signal } from '@angular/core';

export type RuleCategory = 'Container Types' | 'Movement Categories' | 'Special Handling';
export type RulePriority = 'Critical' | 'High' | 'Medium' | 'Low';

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
export const CONTAINER_TYPES = ['Standard Dry', 'High Cube', 'Reefer', 'Tank', 'Open Top', 'Flat Rack', 'Platform', 'Ventilated', 'Insulated', 'Bulk'];
export const CONTAINER_SIZES = ['20 FT', '40 FT', '45 FT'];
export const MOVEMENTS = ['Import Loaded', 'Export Loaded', 'Import Empty', 'Export Empty', 'Transshipment', 'Domestic', 'DPD'];
export const HANDLING = ['Hazardous / DG', 'Customs Hold', 'Customs Examination', 'Damaged', 'ODC', 'Temperature-Controlled'];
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

/** Mock rule store. Lives for the browser session; no API is called. */
@Injectable({ providedIn: 'root' })
export class RulesStore {
  readonly rules = signal<Rule[]>(SEED);
  private seq = 100;

  nextId(): string {
    return `RL-${++this.seq}`;
  }
}
