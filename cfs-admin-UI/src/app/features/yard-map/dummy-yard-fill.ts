/**
 * DUMMY DATA, for demos only: fills yard blocks E, G, F and I with made-up containers, and 15 slots each of blocks D and
 * C, so the Yard Map shows full, partly full and empty stacks.
 *
 * To remove it later:
 *   1. delete this file;
 *   2. in yard-map.service.ts remove the import of `dummyYardDrops` and the `...dummyYardDrops(...)` part of `inYard`
 *      (both are marked "DUMMY");
 *   3. remove the DUMMY lines in src/vitest-setup.ts.
 * Or keep the file and set DUMMY_YARD_FILL.on to false.
 *
 * Nothing is sent to the backend: the containers exist only in the browser, on the map. Slots that already hold a
 * real container are left alone.
 */
import type { DropLocation } from '../tasks/task-api';

/** Switch: set on to false for no dummy containers on the map (the unit tests turn it off in vitest-setup.ts). */
export const DUMMY_YARD_FILL = { on: true };

/** Blocks filled with dummy containers (every 20 ft slot, some left empty). */
export const DUMMY_BLOCKS = ['E', 'G', 'F', 'I'];

/** Blocks where only some slots get dummy containers: block name -> number of slots, spread evenly over the block. */
export const DUMMY_PART_BLOCKS: Record<string, number> = { D: 15, C: 15 };

/** Made-up but real-looking owner prefixes (4 letters + 7 digits, like a real container number). */
const PREFIXES = ['MSKU', 'MSCU', 'TGHU', 'CMAU', 'OOLU', 'HLXU', 'TCLU', 'SEGU', 'BMOU', 'CAIU'];

/**
 * How many containers stand in a slot, by its position, so the blocks look like a working yard:
 * empty, 1, 2, 3 or 4 high (G, 1, 2, 3 = full stack).
 */
const HEIGHTS = [3, 4, 2, 0, 4, 1, 3, 2, 4, 0, 1, 3];

/** The slot name without a tier suffix (E-1-A-1 -> E-1-A); null when it is not a block-stack-row name. */
function baseName(name: string): string | null {
  const m = /^([A-Z0-9]+)-(\d+)-([A-Z])(?:-\d+)?$/i.exec(name.trim());
  return m ? `${m[1].toUpperCase()}-${Number(m[2])}-${m[3].toUpperCase()}` : null;
}

/**
 * The dummy containers for the given yard slots (only the dummy blocks, only 20 ft slots, i.e. odd stack numbers),
 * as stacker drops at a fixed tier: `E-1-A-G`, `E-1-A-1` ... `realSlots` are slot names (E-1-A) that already hold a real
 * container; those slots get no dummy ones.
 */
export function dummyYardDrops(slots: readonly { name: string; block?: string }[], realSlots: ReadonlySet<string>): DropLocation[] {
  if (!DUMMY_YARD_FILL.on) return [];
  /** The 20 ft slots (odd stack numbers) of a block, in order, without the ones holding a real container. */
  const slotsOf = (block: string) =>
    [
      ...new Set(
        slots
          .filter((s) => (s.block ?? '').trim().toUpperCase() === block)
          .map((s) => baseName(s.name))
          .filter((n): n is string => !!n && Number(n.split('-')[1]) % 2 === 1 && !realSlots.has(n)),
      ),
    ].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  // [slot, how many containers]: whole blocks follow HEIGHTS (some empty); the part blocks get their slots spread
  // evenly over the block, each 1 to 4 high.
  const filled: [string, number][] = [];
  for (const b of DUMMY_BLOCKS) slotsOf(b).forEach((name, i) => filled.push([name, HEIGHTS[i % HEIGHTS.length]]));
  for (const [b, count] of Object.entries(DUMMY_PART_BLOCKS)) {
    const all = slotsOf(b);
    const n = Math.min(count, all.length);
    for (let i = 0; i < n; i++) filled.push([all[Math.floor((i * all.length) / n)], HEIGHTS[i % HEIGHTS.length] || 2]);
  }

  const out: DropLocation[] = [];
  let serial = 0;
  filled.forEach(([name, high]) => {
    for (let tier = 0; tier < high; tier++) {
      serial++;
      const no = `${PREFIXES[serial % PREFIXES.length]}${String(9000000 + serial * 37).slice(-7)}`;
      out.push({
        taskId: '',
        containerNo: no,
        cycle: '',
        location: `${name}-${tier === 0 ? 'G' : tier}`,
        taskType: 'DUMMY',
        status: 'Completed',
        priority: '',
        source: 'Dummy data',
        equipmentId: '',
        operatorName: '',
        due: 0,
        createdAt: 0,
        containerSize: '20FT',
      });
    }
  });
  return out;
}
