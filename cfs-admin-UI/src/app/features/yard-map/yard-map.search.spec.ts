import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { YardMapComponent } from './yard-map.component';

describe('Yard Map quick search: blocks and slots', () => {
  it('finds a block ("B", "Block B") and slots by name with or without dashes', () => {
    TestBed.configureTestingModule({ imports: [YardMapComponent], providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    const http = TestBed.inject(HttpTestingController);
    const c = TestBed.createComponent(YardMapComponent).componentInstance;
    for (const r of http.match((req) => req.url.includes('parking-spots'))) {
      r.flush([
        { id: 'b1', name: 'B-23-F', bay: 'B', stackNumber: 23, row: 'F', activeContainers: 0, centerLatitude: 18.9030, centerLongitude: 73.0469 },
        { id: 'b2', name: 'B-25-F', bay: 'B', stackNumber: 25, row: 'F', activeContainers: 0, centerLatitude: 18.9031, centerLongitude: 73.0470 },
      ]);
    }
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
