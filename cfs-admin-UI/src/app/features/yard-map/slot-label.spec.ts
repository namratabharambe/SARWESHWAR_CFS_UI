import { slotLabel } from './yard-map.service';

describe('slotLabel (odd + even display)', () => {
  it('shows a 40 ft container on its even stack, as the AI suggestion does', () => {
    expect(slotLabel('B-1-B-G', '40FT')).toBe('B-2-B-G');
    expect(slotLabel('B-2-B-G', '40')).toBe('B-2-B-G');
    expect(slotLabel('A-23-F-2', '45G1')).toBe('A-24-F-2');
  });
  it('leaves 20 ft slots and non-yard locations as they are', () => {
    expect(slotLabel('B-1-B-G', '20FT')).toBe('B-1-B-G');
    expect(slotLabel('GATE', '40FT')).toBe('GATE');
    expect(slotLabel(undefined, '40')).toBe('');
  });
});
