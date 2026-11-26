import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapComponent } from './yard-map.component';

describe('Yard Map quick search: blocks and slots', () => {
  it('finds a block ("B", "Block B") and slots by name with or without dashes', () => {
    TestBed.configureTestingModule({ imports: [YardMapComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const c = TestBed.createComponent(YardMapComponent).componentInstance;
    const slotName = c.mappedSlots().find((s) => (s.block ?? '').toUpperCase() === 'B')!.name;

    c.quickSearch.set('B');
    expect(c.searchSuggestions()[0]).toMatchObject({ kind: 'block', no: 'Block B' });
    expect(c.searchSuggestions()[0].slots!.length).toBeGreaterThan(1);

    c.pickSuggestion(c.searchSuggestions()[0]); // Block B: all its slots outlined
    expect(c.searchedBlock()).toBe('B');
    c.clearSearch();
    expect(c.searchedBlock()).toBe('');

    c.quickSearch.set('block b');
    expect(c.searchSuggestions()[0]).toMatchObject({ kind: 'block', no: 'Block B' });

    c.quickSearch.set(slotName.replace(/-/g, '')); // B2B... typed without dashes
    expect(c.searchSuggestions().some((h) => h.kind === 'slot' && h.no === slotName)).toBe(true);
  });
});
