import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RulesComponent } from './rules.component';
import { RulesStore, mapRule } from './rules.store';

describe('Rule form: which slots another rule holds', () => {
  it('only existing rules hold slots; a deleted rule (still in slot-allocations) frees them', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const store = TestBed.inject(RulesStore);
    store.rules.set([mapRule({ id: 'R1', name: 'Reefer', category: 'Container Types', slots: { A: ['A-1-A'] } })]);
    store.allotted.set({ 'A-1-A': { ruleId: 'R1', ruleName: 'Reefer' }, 'B-9-A': { ruleId: 'R-DELETED', ruleName: 'Old rule' } });
    const c = TestBed.createComponent(RulesComponent).componentInstance;
    expect(c.takenByOthers()).toEqual({ 'A-1-A': 'Reefer' });
  });
});
