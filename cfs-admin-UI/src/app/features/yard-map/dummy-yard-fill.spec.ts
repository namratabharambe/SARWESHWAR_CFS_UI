import { DUMMY_YARD_FILL, dummyYardDrops } from './dummy-yard-fill';
import { dropSlots } from './yard-map.service';

describe('dummy yard fill (blocks E, G, F, I)', () => {
  beforeEach(() => (DUMMY_YARD_FILL.on = true));
  afterEach(() => (DUMMY_YARD_FILL.on = false));
  const slot = (name: string, block: string) => ({ name, block });
  const slots = [slot('E-1-A', 'E'), slot('E-3-A', 'E'), slot('E-2-A', 'E'), slot('F-1-B-1', 'F'), slot('A-1-A', 'A'), slot('G-1-A', 'G'), slot('G-3-A', 'G'), slot('G-5-A', 'G'), slot('I-5-C', 'I')];

  it('fills only the dummy blocks, 20 ft slots, G upwards, with real-looking numbers', () => {
    const drops = dummyYardDrops(slots, new Set());
    expect(drops.length).toBeGreaterThan(0);
    expect(new Set(drops.map((d) => d.location.split('-')[0]))).toEqual(new Set(['E', 'F', 'G', 'I']));
    for (const d of drops) {
      expect(d.containerNo).toMatch(/^[A-Z]{4}\d{7}$/);
      expect(dropSlots(d.location)?.size).toBe(20); // never the even (40 ft) stack E-2-A
      expect(d.location).toMatch(/-(G|1|2|3)$/);
    }
    expect(new Set(drops.map((d) => d.containerNo)).size).toBe(drops.length); // all different
    expect(drops.some((d) => d.location === 'E-1-A-G')).toBe(true);
  });

  it('leaves slots with a real container alone', () => {
    expect(dummyYardDrops(slots, new Set(['E-1-A'])).some((d) => d.location.startsWith('E-1-A-'))).toBe(false);
  });

  it('fills 15 slots each of blocks D and C, spread over the block, every one at least on the ground', () => {
    const many = ['C', 'D'].flatMap((b) => Array.from({ length: 40 }, (_, i) => ({ name: `${b}-${2 * i + 1}-A`, block: b })));
    const drops = dummyYardDrops(many, new Set());
    for (const b of ['C', 'D']) {
      const used = new Set(drops.filter((d) => d.location.startsWith(b + '-')).map((d) => d.location.replace(/-(G|\d)$/, '')));
      expect(used.size).toBe(15);
      expect([...used].some((n) => Number(n.split('-')[1]) > 60)).toBe(true); // reaches the far end of the block
      for (const n of used) expect(drops.some((d) => d.location === n + '-G')).toBe(true);
    }
  });
});
