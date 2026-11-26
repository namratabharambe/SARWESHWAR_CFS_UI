import { TestBed } from '@angular/core/testing';
import { YARD_KPIS, YardPrefs } from './yard-prefs';

describe('Yard Map KPI card switches', () => {
  it('hides a card, remembers it, and Reset shows all again', () => {
    localStorage.clear();
    const p = TestBed.inject(YardPrefs);
    expect(YARD_KPIS.every((k) => p.shows(k.key))).toBe(true);
    p.set('occupied', false);
    expect(YARD_KPIS.filter((k) => p.shows(k.key)).map((k) => k.label)).toEqual(['Total Blocks', 'Total Slots', 'Available']);
    expect(JSON.parse(localStorage.getItem('yard-map-display-prefs')!)).toEqual(['occupied']);
    p.reset();
    expect(p.shows('occupied')).toBe(true);
  });
});
