import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { ReviewCorrectionComponent } from './review-correction.component';

const HC = "40' HC";
const ev = (id: string, conf = 97): any => ({
  id,
  timestamp: Date.UTC(2026, 9, 20, 10, 52),
  containerNo: 'GESU1234567',
  truckNo: 'MH12AB1234',
  size: HC,
  confidence: conf,
  status: 'Verified',
  containers: [{ index: 1, containerNo: 'GESU1234567', confidence: conf, sealNo1: 'MSCU765432', size: HC }],
  photos: [],
  rawVisit: { visitId: id, truckConfidence: 0.96, events: [{ eventType: 'GATE_IN', deviceId: 'CAM-L6-IN-01' }] },
});

describe('ReviewCorrectionComponent', () => {
  it('starts from the OCR values, resets per event, and keeps an unread container in review on save', () => {
    TestBed.configureTestingModule({ imports: [ReviewCorrectionComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ReviewCorrectionComponent);
    fixture.componentRef.setInput('event', ev('V-1'));
    fixture.detectChanges();
    const c = fixture.componentInstance;

    expect(c.form()).toMatchObject({ container: 'GESU1234567', truck: 'MH12AB1234', sizeType: HC, seal: 'MSCU765432', needsReview: false });
    expect(c.camera()).toBe('CAM-L6-IN-01');
    expect(c.conf().truck).toBe(96);

    c.set('truck', 'MH12AB9999');
    expect(c.changed()).toBe(true);
    c.reset();
    expect(c.form().truck).toBe('MH12AB1234');

    let saved: any;
    c.save.subscribe((v) => (saved = v));
    c.set('container', '  ');
    c.onSave();
    expect(saved.needsReview).toBe(true); // board pin 2: no silent entry

    fixture.componentRef.setInput('event', ev('V-2', 70));
    fixture.detectChanges();
    expect(c.form()).toMatchObject({ container: 'GESU1234567', needsReview: true }); // new event resets the form
  });
});
