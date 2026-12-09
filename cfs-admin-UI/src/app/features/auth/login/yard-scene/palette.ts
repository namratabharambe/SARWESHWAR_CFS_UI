import { Light } from './engine';

export type DayPart = 'morning' | 'day' | 'evening' | 'night';

export interface Palette {
  part: DayPart;
  /** CSS sky behind the canvas: top of the panel, top of the picture, horizon. */
  sky: [string, string, string];
  ink: string; // headline colour over the sky
  muted: string;
  sun: { x: number; y: number; r: number; color: string; glow: string } | null;
  moon: { x: number; y: number; r: number } | null;
  stars: boolean;
  clouds: string | null;
  far: { water: string; ship: string; cranes: string; land: string; lights: boolean };
  light: Light;
}

const norm = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

export const PALETTES: Record<DayPart, Palette> = {
  morning: {
    part: 'morning',
    sky: ['#8fbbe0', '#bcd6ec', '#f4d9b8'],
    ink: '#0f2851',
    muted: '#34506f',
    sun: { x: 300, y: 214, r: 20, color: '#fff4dc', glow: 'rgba(255,214,160,0.55)' },
    moon: null,
    stars: false,
    clouds: 'rgba(255,255,255,0.78)',
    far: { water: '#a9c2d6', ship: '#6f8399', cranes: '#93a8bf', land: '#a7b8c9', lights: false },
    light: { L: norm(-0.55, 0.6, 0.6), rgb: [255, 243, 226], amb: 0.58, dif: 0.5, night: false },
  },
  day: {
    part: 'day',
    sky: ['#5d9bd5', '#93c2ea', '#dcebf6'],
    ink: '#0f2851',
    muted: '#2f4a68',
    sun: { x: 940, y: 40, r: 18, color: '#ffffff', glow: 'rgba(255,255,240,0.5)' },
    moon: null,
    stars: false,
    clouds: 'rgba(255,255,255,0.9)',
    far: { water: '#8fb2cf', ship: '#5f758d', cranes: '#8aa1ba', land: '#9fb3c6', lights: false },
    light: { L: norm(0.25, 0.9, 0.45), rgb: [255, 255, 250], amb: 0.62, dif: 0.48, night: false },
  },
  evening: {
    part: 'evening',
    sky: ['#34487a', '#7d6f9c', '#f2a467'],
    ink: '#ffffff',
    muted: '#e8ddf0',
    sun: { x: 1010, y: 236, r: 22, color: '#ffd6a0', glow: 'rgba(255,150,80,0.55)' },
    moon: null,
    stars: false,
    clouds: 'rgba(255,196,170,0.6)',
    far: { water: '#8a7f9e', ship: '#4b4f6b', cranes: '#5f6585', land: '#6c6d8c', lights: true },
    light: { L: norm(0.7, 0.35, 0.55), rgb: [255, 212, 172], amb: 0.48, dif: 0.55, night: false },
  },
  night: {
    part: 'night',
    sky: ['#060f22', '#0e1f3f', '#263a62'],
    ink: '#ffffff',
    muted: '#c6d3e6',
    sun: null,
    moon: { x: 960, y: 70, r: 14 },
    stars: true,
    clouds: null,
    far: { water: '#1b2a46', ship: '#121c31', cranes: '#1d2b47', land: '#18243c', lights: true },
    light: { L: norm(-0.3, 0.8, 0.5), rgb: [150, 172, 220], amb: 0.36, dif: 0.32, night: true },
  },
};

export function dayPart(date: Date): DayPart {
  const h = date.getHours();
  if (h >= 5 && h < 10) return 'morning';
  if (h >= 10 && h < 17) return 'day';
  if (h >= 17 && h < 19) return 'evening';
  return 'night';
}
