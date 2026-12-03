import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { OperatorStore } from '../operator.store';
import { ManualMoveComponent } from './manual-move.component';

describe('Manual Move', () => {
  it('a known container fills Move From; steps tick off; Confirm needs all three (and notes for Other)', () => {
    const tasks = signal([{ id: 'T1', container: 'GESU1234567', status: 'Completed', source: 'GATE', dest: 'F-5-A-1', created: 1 }]);
    const logManual = vi.fn();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: OperatorStore, useValue: { tasks, logManual, confirm: vi.fn() } }] });
    const c = TestBed.createComponent(ManualMoveComponent).componentInstance;

    c.setContainer('gesu 123');
    expect([c.container(), c.containerOk(), c.suggest().map((x) => x.id)]).toEqual(['GESU123', false, ['GESU1234567']]);
    c.setContainer('G');
    c.search(); // search icon: matches from the first character
    expect(c.suggest().map((x) => x.id)).toEqual(['GESU1234567']);
    c.setContainer('GESU1234567');
    expect([c.containerOk(), c.from()]).toEqual([true, c.known()!.loc]); // last location filled in
    c.to.set(c.from());
    expect(c.same()).toBe(true); // same From and To: step 2 not done
    c.to.set('C-3-1-2');
    expect(c.steps().map((x) => x.ok)).toEqual([true, true, false]);
    c.reason.set('Other');
    expect(c.ready()).toBe(false); // Other needs a note
    c.notes.set('Blocked lane');
    expect(c.ready()).toBe(true);
    c.submit();
    expect(logManual).toHaveBeenCalledWith('GESU1234567', "40' Dry");
    c.reset();
    expect(c.dirty()).toBe(false);
  });
});
