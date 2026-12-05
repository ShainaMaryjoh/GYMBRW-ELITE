import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../frontend/package.json', import.meta.url));
const QRCode = require('qrcode');
const { PNG } = require('pngjs');
const decode = require('jsqr');
const folder = new URL('../frontend/public/', import.meta.url);
const code = 'DACS-001';
const qr = PNG.sync.read(await QRCode.toBuffer(code, { errorCorrectionLevel: 'H', version: 4, margin: 5, scale: 12 }));
const logo = PNG.sync.read(await readFile(new URL('logo.png', folder)));
const inset = 72;
const logoSize = 52;
const start = (qr.width - inset) / 2;
for (let y = start; y < start + inset; y++) {
  for (let x = start; x < start + inset; x++) {
    const pixel = (y * qr.width + x) * 4;
    const px = Math.floor((x - start - (inset - logoSize) / 2) * logo.width / logoSize);
    const py = Math.floor((y - start - (inset - logoSize) / 2) * logo.height / logoSize);
    let color = 255;
    if (px >= 0 && py >= 0 && px < logo.width && py < logo.height) {
      const offset = (py * logo.width + px) * 4;
      if (logo.data[offset] > 135 && logo.data[offset + 3] > 135) color = 0;
    }
    qr.data.fill(color, pixel, pixel + 3);
    qr.data[pixel + 3] = 255;
  }
}
const bytes = PNG.sync.write(qr);
const printedImage = PNG.sync.read(bytes);
const result = decode(Uint8ClampedArray.from(printedImage.data), printedImage.width, printedImage.height);
assert.equal(result?.data, code, 'The branded PNG must decode to the equipment identifier');
await writeFile(new URL('equipment-qr.png', folder), bytes);
console.log('Verified branded QR image decodes to ' + result.data);
