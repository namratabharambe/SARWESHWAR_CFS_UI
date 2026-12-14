import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { SensorMasterComponent } from './sensor-master.component';
import { GATE_CAMERAS, REACH_STACKERS, minutesAgo } from './sensor-master.data';
import { EQUIPMENT_ROUTES } from '../equipment.routes';

/** The page as the route opens it: /equipment/sensors (gate) or /equipment/sensors/stackers (stacker). */
const render = (view: 'gate' | 'stacker' = 'gate') => {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { view } } } }] });
  const f = TestBed.createComponent(SensorMasterComponent);
  f.detectChanges();
  return { f, el: f.nativeElement as HTMLElement };
};
const links = (el: HTMLElement) => [...el.querySelectorAll<HTMLAnchorElement>('nav a')];

describe('Equipment > Sensor Master', () => {
  it('is a tab of the Equipment module', async () => {
    expect(await EQUIPMENT_ROUTES.find((r) => r.path === 'sensors')!.loadComponent!()).toBe(SensorMasterComponent);
    expect(EQUIPMENT_ROUTES.find((r) => r.path === 'sensors/stackers')?.data?.['view']).toBe('stacker');
  });

  it('sample data: 3 cameras at Gate In and 3 at Gate Out; each reach stacker has an edge box, cameras and proximity sensors', () => {
    expect(GATE_CAMERAS.filter((c) => c.gate === 'Gate In').length).toBe(3);
    expect(GATE_CAMERAS.filter((c) => c.gate === 'Gate Out').length).toBe(3);
    for (const s of REACH_STACKERS) {
      expect(new Set(s.devices.map((d) => d.kind))).toEqual(new Set(['Edge Box', 'Camera', 'Proximity Sensor']));
    }
  });

  it('Gate Cameras (default, the active tab as on Inbound): a Gate In and a Gate Out list of 3 cameras each', () => {
    const { el } = render();
    const sections = [...el.querySelectorAll('section')];
    expect(sections.map((s) => s.getAttribute('aria-label'))).toEqual(['Gate In cameras', 'Gate Out cameras']);
    expect(sections.map((s) => s.querySelectorAll('tbody tr').length)).toEqual([3, 3]);
    // Page links like Gate Events > Inbound: underlined when open, each with its own address
    const active = el.querySelector('nav a[aria-current="page"]')!;
    expect(active.textContent).toContain('Gate Cameras');
    expect(active.className).toContain('border-brand');
    expect(links(el).map((a) => a.getAttribute('href'))).toEqual(['/equipment/sensors', '/equipment/sensors/stackers']);
    expect(el.textContent).not.toContain('Total cameras'); // no count cards
    expect(el.querySelector('h2')).toBeNull(); // no Sensor Master title / Sample data badge
    const tabs = links(el).map((b) => [...b.querySelectorAll('span')].map((s) => s.textContent?.trim()));
    expect(tabs).toEqual([['Gate Cameras', 'Demo'], ['Reach Stacker Sensor Health', 'Demo']]); // a Demo mark on each tab
  });

  it('Reach Stacker Sensor Health: every machine with its devices and worst health; the picker shows one', () => {
    const { f, el } = render('stacker');
    expect(el.querySelector('nav a[aria-current="page"]')!.textContent).toContain('Reach Stacker Sensor Health');
    expect(el.querySelectorAll('section').length).toBe(REACH_STACKERS.length);
    const rs2 = [...el.querySelectorAll('section')].find((s) => s.getAttribute('aria-label') === 'Reach Stacker 2')!;
    expect(rs2.querySelector('header')!.textContent).toContain('Critical'); // a proximity sensor is offline
    expect(rs2.textContent).toContain('Edge Box');
    expect(rs2.textContent).toContain('Proximity Left');

    f.componentInstance.stackerId.set('RS-01');
    f.detectChanges();
    expect([...el.querySelectorAll('section')].map((s) => s.getAttribute('aria-label'))).toEqual(['Reach Stacker 1']);
  });

  it('says how long ago a device was seen', () => {
    expect(minutesAgo(0)).toBe('Just now');
    expect(minutesAgo(47)).toBe('47 min ago');
    expect(minutesAgo(135)).toBe('2 h 15 min ago');
    expect(minutesAgo(120)).toBe('2 h ago');
  });
});
