import { crc32, deflateSync } from 'node:zlib';
import { type Plugin, runnerImport } from 'vite';

const ID = 'virtual:glyphs';
/** As many shades as four bits hold. */
const SHADES = 16;

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

/** A black PNG whose opacity is the ink on each pixel, with two pixels to a byte. */
function maskOf(ink: Uint8Array): Buffer {
  const size = Math.sqrt(ink.length);
  const shade = (i: number) => Math.round(((ink[i] ?? 0) / 255) * (SHADES - 1));
  const rows = Array.from({ length: size }, (_, y) => [
    0, // Not filtered.
    ...Array.from({ length: size / 2 }, (_, x) => {
      const i = y * size + x * 2;
      return shade(i) * SHADES + shade(i + 1);
    }),
  ]);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([4, 3], 8); // Bits a pixel, and colors from a palette.
  const opacity = Uint8Array.from({ length: SHADES }, (_, i) => (i * 255) / (SHADES - 1));
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', head),
    chunk('PLTE', new Uint8Array(SHADES * 3)),
    chunk('tRNS', opacity),
    chunk('IDAT', deflateSync(Uint8Array.from(rows.flat()), { level: 9 })),
    chunk('IEND', new Uint8Array()),
  ]);
}

/**
 * Draws the pictures of the forms and patterns with the app's own maths while it is built. They never
 * change, and drawing them on every visit held up the pictures of the studies.
 */
export const glyphs = (): Plugin => ({
  name: 'glyphs',
  resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
  async load(id) {
    if (id !== `\0${ID}`) return;
    // Read by Vite like the rest of the app, since Node would not find its modules.
    const { module } =
      await runnerImport<typeof import('./src/engine/glyphs')>('./src/engine/glyphs.ts');
    const urls = [...module.drawGlyphs()].map(([name, ink]) => [
      name,
      `data:image/png;base64,${maskOf(ink).toString('base64')}`,
    ]);
    return `export default ${JSON.stringify(Object.fromEntries(urls))}`;
  },
});
