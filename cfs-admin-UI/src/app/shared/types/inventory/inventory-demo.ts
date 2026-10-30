import { ContainerInventoryItem } from './inventory.interface';
import { fmtDateTime } from './inventory-view';

/**
 * Sample containers shown while live inventory loading is switched off (see LIVE_DATA_ENABLED in InventoryService),
 * so the Screen Specification (PN120 Rev 5) screens have something to show. Ids start with DEMO- so screens can tell.
 */
export const DEMO_PREFIX = 'DEMO-';

const DAY_MS = 86_400_000;

type Seed = [no: string, size: string, status: string, line: string, customer: string, slot: string, time: string, dwell: number, hold: string, damaged: boolean];

/** The ten rows of Fig 1.1 in the specification. */
const PDF_ROWS: Seed[] = [
  ['GESU1234567', "40' HC", 'Import', 'MAERSK', 'Global Logistics Ltd', 'A-12-03', '10:24', 1, '', false],
  ['TCLU9876543', "20' Dry", 'Export', 'CMA CGM', 'TransWorld Ltd', 'B-04-01', '08:12', 1, '', false],
  ['MSKU4567890', "40' HC", 'Import', 'MSC', 'Oceanic CHA', 'C-10-02', '14:29', 7, 'Customs Hold', false],
  ['GNDU2345678', "40' HC", 'Gate-Out', 'ONE', 'Evergreen Freight', 'D-06-01', '11:03', 3, '', false],
  ['HMMU7654321', "40' HC", 'Outbound', 'HMM', 'Blue Ocean Ltd', 'A-05-12', '16:44', 12, 'Damage Hold', true],
  ['SUDU1122334', "20' Reefer", 'Outbound', 'HAMBURG SÜD', 'Sunrise Trading', 'C-02-08', '09:21', 18, '', false],
  ['TEMU9988776', "20' Dry", 'Import', 'CMA CGM', 'Globe India', 'B-11-07', '18:05', 5, '', false],
  ['COSU4455667', "20' Dry", 'Special Hold', 'COSCO', 'EastWest Logistics', 'D-01-15', '10:40', 15, 'Customs Hold', false],
  ['APLU6677889', "40' HC", 'Export', 'APL', 'Rapid Movers', 'A-08-04', '11:10', 4, '', false],
  ['UETU2244556', "20' Tank", 'Export', 'MSC', 'Petro Logistics', 'E-01-03', '15:33', 20, '', false],
];

const LINES = ['MAERSK', 'MSC', 'CMA CGM', 'ONE', 'COSCO', 'APL', 'HAMBURG SÜD', 'HMM', 'Evergreen'];
const CUSTOMERS = ['Global Logistics Ltd', 'TransWorld Ltd', 'Oceanic CHA', 'Evergreen Freight', 'Sunrise Trading', 'Globe India', 'EastWest Logistics', 'Rapid Movers', 'Petro Logistics'];
const SIZES = ["40' HC", "20' Dry", "40' HC", "20' Reefer", "40' Dry", "20' Tank"];
const PREFIXES = ['MSCU', 'TCLU', 'CMAU', 'ONEU', 'COSU', 'APLU', 'HLXU', 'HDMU', 'EGHU'];
const STATUSES = ['Import', 'Export', 'Import', 'Outbound', 'Export', 'Gate-Out', 'Import', 'Special Hold'];

function build(i: number, s: Seed): ContainerInventoryItem {
  const [no, size, status, line, customer, slot, time, dwell, hold, damaged] = s;
  const [block, row, bay] = slot.split('-');
  const arrival = new Date(Date.now() - dwell * DAY_MS);
  const [h, m] = time.split(':').map(Number);
  arrival.setHours(h, m, 0, 0);
  const out = status === 'Gate-Out';
  return {
    id: `${DEMO_PREFIX}${i + 1}`,
    containerNo: no,
    sizeType: size,
    line,
    fullEmpty: i >= PDF_ROWS.length && i % 5 === 4 ? 'Empty' : 'Full',
    currentLocation: out ? 'Gate Out' : slot,
    block,
    row,
    bay,
    tier: String(1 + (i % 4)).padStart(2, '0'),
    yardStatus: out ? 'Gate Out' : status === 'Outbound' ? 'Ready Out' : status === 'Special Hold' ? 'Hold' : dwell > 14 ? 'Overstay' : 'In Yard',
    lastAction: out ? 'Gated Out' : 'Gated In',
    lastUpdated: fmtDateTime(arrival.toISOString()),
    daysInYard: dwell,
    holds: hold,
    hasWarning: damaged,
    warningText: damaged ? 'Side wall damaged' : undefined,
    customerName: customer,
    bookingNo: `BKG${String(1234567 + i * 37).padStart(8, '0')}`,
    blNumber: `BOE${String(9876543 - i * 11).padStart(7, '0')}`,
    cargoDescription: 'General cargo',
    grossWeightKg: 18000 + ((i * 1370) % 12000),
    sealNo: `SL${100200 + i * 7}`,
    arrivalDate: arrival.toISOString(),
    cargoType: status === 'Export' ? 'Export' : i >= PDF_ROWS.length && i % 5 === 4 ? 'Empty' : 'Import',
  };
}

/** Ten PDF rows followed by deterministic filler so paging, filters and the dwell heatmap have volume. */
export function demoContainers(): ContainerInventoryItem[] {
  const rows: Seed[] = [...PDF_ROWS];
  for (let i = PDF_ROWS.length; i < 64; i++) {
    const dwell = (i * 7) % 23 + 1;
    rows.push([
      `${PREFIXES[i % PREFIXES.length]}${String(1000000 + ((i * 7919) % 8999999)).slice(0, 7)}`,
      SIZES[i % SIZES.length],
      STATUSES[i % STATUSES.length],
      LINES[i % LINES.length],
      CUSTOMERS[(i * 3) % CUSTOMERS.length],
      `${'ABCDE'[i % 5]}-${String(1 + ((i * 5) % 14)).padStart(2, '0')}-${String(1 + ((i * 3) % 12)).padStart(2, '0')}`,
      `${String(6 + (i % 14)).padStart(2, '0')}:${String((i * 13) % 60).padStart(2, '0')}`,
      dwell,
      i % 9 === 0 ? 'Customs Hold' : '',
      i % 17 === 0,
    ]);
  }
  return rows.map((s, i) => build(i, s));
}
