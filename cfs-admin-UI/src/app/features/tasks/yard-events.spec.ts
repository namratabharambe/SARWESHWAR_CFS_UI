import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiUrlService } from 'core/services/api.url.service';
import { TaskApi } from './task-api';

describe('TaskApi.hasYardEvent', () => {
  const check = (body: unknown) => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: ApiUrlService, useValue: { yardOpsApiUrl: '/y' } }] });
    let found: boolean | undefined;
    TestBed.inject(TaskApi).hasYardEvent('MSCU 1234567').subscribe((f) => (found = f));
    const req = TestBed.inject(HttpTestingController).expectOne((r) => r.url === '/y/yard-events');
    expect(req.request.params.get('containerNo')).toBe('MSCU 1234567');
    req.flush(body);
    return found;
  };

  it('is true only when an event names the container (spaces and case ignored)', () => {
    expect(check({ items: [{ containerNo: 'OTHER0000001' }, { containerNumber: 'mscu1234567' }] })).toBe(true);
  });
  it('is false when the list has other containers only', () => {
    TestBed.resetTestingModule();
    expect(check([{ containerNo: 'OTHER0000001' }])).toBe(false);
  });
});
