// Renders a poster SVG to a PDF and a PNG preview using headless Edge. The page size
// comes from the SVG (A2 = 3 mm bleed, A4/letter = exact page).  node render.mjs <dir> <scale> [A2|A4|letter]
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = process.argv[2];
const name = process.argv[4] || 'A2';
const svg = readFileSync(join(dir, `torpedo-kid-poster-${name}.svg`), 'utf8').replace(/^<\?xml[^>]*>\s*/, '');
const [mmW, mmH] = [/width="([\d.]+)mm"/, /height="([\d.]+)mm"/].map((re) => Number(svg.match(re)[1]));
const page = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: ${mmW}mm ${mmH}mm; margin: 0 } html, body { margin: 0; padding: 0; background: #fff }
svg { display: block; width: ${mmW}mm; height: ${mmH}mm }</style></head><body>${svg}</body></html>`;
const htmlPath = join(dir, '_render.html');
writeFileSync(htmlPath, page);

const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--remote-debugging-port=9350',
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-'))}`, '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 40; i++) { try { t = await (await fetch('http://127.0.0.1:9350/json')).json(); break; } catch { await sleep(250); } }
const ws = new WebSocket(t.find((x) => x.type === 'page').webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) pend.get(m.id)?.(m.result ?? m.error); };
const send = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('Page.enable');
// page size at 96 css px per inch
const pxW = Math.round((mmW / 25.4) * 96), pxH = Math.round((mmH / 25.4) * 96);
await send('Emulation.setDeviceMetricsOverride', { width: pxW, height: pxH, deviceScaleFactor: Number(process.argv[3] || 1), mobile: false });
await send('Page.navigate', { url: 'file:///' + htmlPath.replace(/\\/g, '/') });
await sleep(2500);
const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
writeFileSync(join(dir, name === 'A2' ? 'torpedo-kid-poster-A2-print.pdf' : `torpedo-kid-poster-${name}.pdf`), Buffer.from(pdf.data, 'base64'));
const png = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: pxW, height: pxH, scale: 1 } });
writeFileSync(join(dir, `torpedo-kid-poster-${name}-preview.png`), Buffer.from(png.data, 'base64'));
console.log('rendered', pxW, 'x', pxH, 'css px at scale', process.argv[3] || 1);
ws.close(); edge.kill(); process.exit(0);
