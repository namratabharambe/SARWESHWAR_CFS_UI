import { CompressionStream as NodeCompression, DecompressionStream as NodeDecompression } from 'node:stream/web';
import { readCsv, readXlsx, writeXlsx } from 'shared/utility/xlsx';

// The jsdom test page has no (De)CompressionStream (every browser does): use Node's.
Object.assign(globalThis, { CompressionStream: (globalThis as any).CompressionStream ?? NodeCompression, DecompressionStream: (globalThis as any).DecompressionStream ?? NodeDecompression });
import { buildTemplate, containerBody, parseContainerRows, TEMPLATE_COLUMNS } from './container-template';

/** A zip whose parts are deflate-compressed (method 8), the way Excel saves, to test the reader's inflate path. */
async function deflatedZip(files: [string, string][]): Promise<Uint8Array> {
  const deflate = async (b: Uint8Array) => new Uint8Array(await new Response(new Response(b as BodyInit).body!.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const n = new TextEncoder().encode(name), raw = new TextEncoder().encode(text), data = await deflate(raw);
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true); l.setUint16(8, 8, true); l.setUint32(18, data.length, true); l.setUint32(22, raw.length, true); l.setUint16(26, n.length, true);
    parts.push(new Uint8Array(l.buffer), n, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(10, 8, true); c.setUint32(20, data.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, n.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}

describe('Inventory bulk upload: Excel template and row checks', () => {
  it('writes an .xlsx the reader reads back (template headers on the first sheet)', async () => {
    const rows = await readXlsx(buildTemplate());
    expect(rows[0]).toEqual(TEMPLATE_COLUMNS.map((c) => c.header));
    expect(rows[0].slice(0, 5)).toEqual(['Container No *', 'ISO Code', 'Size/Type *', 'Shipping Line *', 'Full/Empty *']);
    const back = await readXlsx(writeXlsx([{ name: 'S', rows: [['a', 1], [null, 'b & <c>']] }]));
    expect(back).toEqual([['a', '1'], ['', 'b & <c>']]);
  });

  it('reads a file saved by Excel (compressed parts, shared strings, first sheet by its relationship)', async () => {
    const xlsx = await deflatedZip([
      ['xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="Containers" r:id="rId7"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId7" Target="worksheets/sheet3.xml"/></Relationships>'],
      ['xl/sharedStrings.xml', '<sst><si><t>Container No *</t></si><si><r><t>TGHU</t></r><r><t>7654321</t></r></si></sst>'],
      ['xl/worksheets/sheet3.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>Weight</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>24500</v></c></row></sheetData></worksheet>'],
    ]);
    expect(await readXlsx(xlsx)).toEqual([['Container No *', '', 'Weight'], ['TGHU7654321', '', '24500']]);
  });

  it('checks each row: required fields, container number format, Full/Empty, repeats; empty rows skipped', () => {
    const rows = parseContainerRows(readCsv(
      'Container No *,Size/Type *,Shipping Line *,Full/Empty *,Block,Row,Bay,Tier,Gross Weight (kg),Hazardous\n' +
      'mscu 123456-7,40\' hc,msk,F,a,a,01,g,"24,500",yes\n' +
      ',,,,,,,,,\n' +
      'ABC123,20\' GP,OOCL,Empty,,,,,,\n' +
      'TGHU7654321,20\' GP,,Loaded,,,,,heavy,\n' +
      'MSCU1234567,20\' GP,HMM,Empty,,,,,,\n'));
    expect(rows.map((r) => [r.line, r.containerNo, r.errors])).toEqual([
      [2, 'MSCU1234567', []],
      [4, 'ABC123', ['Container No ABC123 must be 4 letters + 7 digits']],
      [5, 'TGHU7654321', ['Shipping Line is required', 'Full/Empty must be Full or Empty (got "Loaded")', 'Gross Weight must be a number in kg']],
      [6, 'MSCU1234567', ['Same container as row 2']],
    ]);
    expect(containerBody(rows[0].data!)).toEqual({
      containerNo: 'MSCU1234567', sizeType: "40' HC", line: 'MSK', fullEmpty: 'Full', yardStatus: 'In Yard',
      yardSlot: { block: 'A', row: 'A', bay: '01', tier: 'G' }, grossWeightKg: 24500, isHazardous: true,
    });
  });

  it('refuses a file without a Container No column', () => {
    expect(() => parseContainerRows([['Name', 'Size']])).toThrow(/Container No/);
  });
});
