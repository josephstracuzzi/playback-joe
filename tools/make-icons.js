// Makes the app icons from the coffee cup SVG: icon.png (512x512, window / Linux / Mac) and logo.ico (Windows,
// 16 to 256 px, each size rendered from the SVG so small sizes stay sharp). The cup is trimmed to its drawn area
// and centred with a small margin. Uses Electron's Chromium engine, like render-svg.js.
// Usage: electron tools/make-icons.js <cup.svg> <icon.png> <logo.ico> [margin, default 0.04 of the size]
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

// The arguments after this script's own path (given relative or absolute, with / or \)
const self = process.argv.findIndex(a => { try { return path.resolve(a) === __filename; } catch (e) { return false; } });
if (self === -1) { console.error('make-icons: could not find the script path in the command line'); process.exit(1); }
const args = process.argv.slice(self + 1).filter(a => !a.startsWith('--'));
const [svgPath, pngPath, icoPath, marginArg] = args;
const margin = parseFloat(marginArg) || 0.04;
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

// ICO file whose entries are PNGs (Windows Vista and later)
function makeIco(pngs) {
    const header = Buffer.alloc(6 + 16 * pngs.length);
    header.writeUInt16LE(0, 0);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(pngs.length, 4);
    let offset = header.length;
    pngs.forEach(({ size, data }, i) => {
        const e = 6 + 16 * i;
        header.writeUInt8(size >= 256 ? 0 : size, e);
        header.writeUInt8(size >= 256 ? 0 : size, e + 1);
        header.writeUInt8(0, e + 2);
        header.writeUInt8(0, e + 3);
        header.writeUInt16LE(1, e + 4);
        header.writeUInt16LE(32, e + 6);
        header.writeUInt32LE(data.length, e + 8);
        header.writeUInt32LE(offset, e + 12);
        offset += data.length;
    });
    return Buffer.concat([header, ...pngs.map(p => p.data)]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
    await win.loadURL('data:text/html,<html><body></body></html>');
    const svg = fs.readFileSync(svgPath, 'utf8');
    const sizes = [512, ...ICO_SIZES];
    const out = await win.webContents.executeJavaScript(`(async () => {
        const svgText = ${JSON.stringify(svg)};
        const R = 2048; // big render to find the drawn area precisely
        const fixed = svgText.replace(/width="100%"/, 'width="' + R + '"').replace(/height="100%"/, 'height="' + R + '"');
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('SVG failed to load')); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(fixed); });
        const big = document.createElement('canvas'); big.width = R; big.height = R;
        const bg = big.getContext('2d'); bg.drawImage(img, 0, 0, R, R);
        const px = bg.getImageData(0, 0, R, R).data;
        let x0 = R, y0 = R, x1 = -1, y1 = -1;
        for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) if (px[(y * R + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        const w = x1 - x0 + 1, h = y1 - y0 + 1, side = Math.max(w, h);
        const result = {};
        for (const size of ${JSON.stringify(sizes)}) {
            const c = document.createElement('canvas'); c.width = size; c.height = size;
            const g = c.getContext('2d');
            g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
            const inner = size * (1 - 2 * ${margin});
            const s = inner / side;
            const dw = w * s, dh = h * s;
            // Step down in halves for small sizes, so thin lines don't break up
            let src = big, sx = x0, sy = y0, sw = w, sh = h;
            while (sw * 0.5 > dw * 1.5) {
                const t = document.createElement('canvas'); t.width = Math.ceil(sw / 2); t.height = Math.ceil(sh / 2);
                const tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high';
                tg.drawImage(src, sx, sy, sw, sh, 0, 0, t.width, t.height);
                src = t; sx = 0; sy = 0; sw = t.width; sh = t.height;
            }
            g.drawImage(src, sx, sy, sw, sh, (size - dw) / 2, (size - dh) / 2, dw, dh);
            result[size] = c.toDataURL('image/png').split(',')[1];
        }
        return { result, box: [x0, y0, w, h] };
    })()`);
    fs.writeFileSync(pngPath, Buffer.from(out.result[512], 'base64'));
    fs.writeFileSync(icoPath, makeIco(ICO_SIZES.map(size => ({ size, data: Buffer.from(out.result[size], 'base64') }))));
    console.log('cup drawn area (of 2048):', out.box.join(' '), '| wrote', pngPath, 'and', icoPath, '(' + ICO_SIZES.join(', ') + ')');
    app.quit();
}).catch(err => { console.error(err); app.exit(1); });
