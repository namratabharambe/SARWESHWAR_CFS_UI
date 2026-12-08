import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { ContainerNoDirective, cleanContainerNo } from './container-no.directive';

describe('Container number: 4 letters + 7 digits only', () => {
  it('cleanContainerNo keeps 4 letters then 7 digits and nothing else', () => {
    expect(cleanContainerNo('mscu1234567')).toBe('MSCU1234567');
    expect(cleanContainerNo('MSCU12345678999')).toBe('MSCU1234567'); // extra digits dropped
    expect(cleanContainerNo('MSCUX1234567')).toBe('MSCU1234567'); // 5th letter dropped
    expect(cleanContainerNo('MS1CU1234567')).toBe('MSCU1234567'); // digit among the letters dropped
    expect(cleanContainerNo('MSCU 123-456 7')).toBe('MSCU1234567'); // spaces / symbols dropped
    expect(cleanContainerNo('MSCU12A34')).toBe('MSCU1234'); // letter among the digits dropped
    expect(cleanContainerNo('')).toBe('');
  });

  @Component({
    standalone: true,
    imports: [FormsModule, ContainerNoDirective],
    template: `<input appContainerNo [ngModel]="v()" (ngModelChange)="v.set($event)" />`,
  })
  class Host {
    public readonly v = signal('');
  }

  it('on the input: extra characters are not let in, and the model gets the clean value', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const input: HTMLInputElement = f.nativeElement.querySelector('input');
    expect(input.getAttribute('maxlength')).toBe('11');
    for (const typed of ['msc', 'mscu1', 'mscu1x', 'MSCU1234567', 'MSCU12345678']) {
      input.value = typed;
      input.dispatchEvent(new Event('input'));
    }
    expect(input.value).toBe('MSCU1234567');
    expect(f.componentInstance.v()).toBe('MSCU1234567');
  });
});
