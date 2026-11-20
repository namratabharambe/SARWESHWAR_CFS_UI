import { mapContainerMove } from './task-api';

describe('mapContainerMove', () => {
  const cand = (rank: number, loc: string, ai: number, extra = {}) => ({ rank, parking_location: loc, ai_score: ai, distance_meters: 18.6 + rank, ...extra });
  it('recommended_slot on the left, the other candidates by rank on the right', () => {
    const best = cand(1, 'B-2-B-G', 97.02, { is_nearest: true, physical_spot_names: ['B-1-B', 'B-3-B'], score: { travel_cost: 0.031, total_cost: 2.98 } });
    const r = mapContainerMove({ recommended_slot: best, candidates: [cand(3, 'F-2-B-G', 96.9), best, cand(2, 'F-2-A-G', 97.01)] });
    expect(r.suggested).toMatchObject({ slot: 'B-2-B-G', score: 97, label: 'Excellent', tags: ['19.6 m', 'Nearest', 'Twin B-1-B + B-3-B'] });
    expect(r.suggested?.factors).toEqual([{ name: 'Travel', weight: 0, score: 97, note: 'cost 0.031' }]);
    expect(r.alternatives.map((a) => a.slot)).toEqual(['F-2-A-G', 'F-2-B-G']);
  });
  it('no candidates: no suggestion', () => {
    expect(mapContainerMove({ status: 'SUCCESS', candidates: [] }).suggested).toBeUndefined();
  });
});
