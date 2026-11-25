import { normalizeGateCounts } from './gate-event.interface';

/** GET /gate/api/v1/gate/counts (live shape). */
const COUNTS = {
  clientId: '01a0b4b8-9eea-76b2-9c67-b6351b71016f', siteId: '01a0b4b9-9c2b-7ac0-8426-b4410df8164c', userId: '01a1a212-50b1-72e7-bbcc-5fada873ba87',
  totalGateIn: 135, totalGateOut: 166, todayGateIn: 46, todayGateOut: 29, GateinReviewCount: 2, GateOutReviewCount: 10,
  GateinocrVerifiedCount: 133, GateOutocrVerifiedCount: 156, totalCount: 301, pendingReview: 12, ocrVerified: 289,
  InYard: 2038, avgDwellTime: '3.3 days', activeAlert: 25,
};

describe('GET /gate/counts', () => {
  it('reads every KPI the gate events and dashboard cards show', () => {
    expect(normalizeGateCounts(COUNTS)).toMatchObject({
      totalGateIn: 135, totalGateOut: 166, todayGateIn: 46, todayGateOut: 29, totalCount: 301,
      gateInReviewCount: 2, gateOutReviewCount: 10, GateinocrVerifiedCount: 133, GateOutocrVerifiedCount: 156,
      pendingReview: 12, ocrVerified: 289, inYard: 2038, avgDwellTime: '3.3 days', activeAlert: 25,
    });
  });
});
