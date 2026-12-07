import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9374;
const OUT_DIR = path.resolve('build');
const USER_DIR = path.join(os.tmpdir(), `devour-icon-gen-${Date.now()}`);
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(USER_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proc = spawn(
  CHROME,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${USER_DIR}`,
    '--window-size=600,600',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function waitForWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(120);
  }
  throw new Error('Chrome CDP not ready');
}

function buildIco(pngBuffers, sizes) {
  const count = pngBuffers.length;
  const headerSize = 6;
  const entrySize = 16;
  const dirSize = headerSize + entrySize * count;
  const totalSize = dirSize + pngBuffers.reduce((s, b) => s + b.length, 0);
  const out = Buffer.alloc(totalSize);

  // ICONDIR
  out.writeUInt16LE(0, 0);     // reserved
  out.writeUInt16LE(1, 2);     // type = 1 (ICO)
  out.writeUInt16LE(count, 4); // count

  let offset = dirSize;
  for (let i = 0; i < count; i++) {
    const sz = sizes[i];
    const buf = pngBuffers[i];
    const pos = headerSize + i * entrySize;
    out.writeUInt8(sz >= 256 ? 0 : sz, pos + 0); // width (0 = 256)
    out.writeUInt8(sz >= 256 ? 0 : sz, pos + 1); // height
    out.writeUInt8(0, pos + 2);                  // color palette
    out.writeUInt8(0, pos + 3);                  // reserved
    out.writeUInt16LE(1, pos + 4);               // planes
    out.writeUInt16LE(32, pos + 6);              // bpp
    out.writeUInt32LE(buf.length, pos + 8);      // bytes in res
    out.writeUInt32LE(offset, pos + 12);         // image offset
    buf.copy(out, offset);
    offset += buf.length;
  }
  return out;
}

try {
  const wsUrl = await waitForWsUrl();
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send('Runtime.enable');

  const evalRes = await send('Runtime.evaluate', {
    returnByValue: true,
    expression: `(() => {
      function renderIcon(size) {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        const S = size / 512;
        ctx.scale(S, S);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // 1) Rounded squircle ocean badge
        const r = 104;
        const pad = 16;
        const w = 512 - pad * 2;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pad + r, pad);
        ctx.lineTo(pad + w - r, pad);
        ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
        ctx.lineTo(pad + w, pad + w - r);
        ctx.quadraticCurveTo(pad + w, pad + w, pad + w - r, pad + w);
        ctx.lineTo(pad + r, pad + w);
        ctx.quadraticCurveTo(pad, pad + w, pad, pad + w - r);
        ctx.lineTo(pad, pad + r);
        ctx.quadraticCurveTo(pad, pad, pad + r, pad);
        ctx.closePath();

        // Deep abyssal to sunlit aqua gradient
        const bg = ctx.createRadialGradient(210, 155, 25, 256, 270, 310);
        bg.addColorStop(0, '#0f5c7a');
        bg.addColorStop(0.52, '#07334a');
        bg.addColorStop(1, '#031521');
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.clip();

        // Diagonal underwater god-rays
        ctx.save();
        const ray = ctx.createLinearGradient(120, 0, 340, 420);
        ray.addColorStop(0, 'rgba(130, 244, 255, 0.24)');
        ray.addColorStop(0.6, 'rgba(72, 212, 240, 0.06)');
        ray.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(95, 0); ctx.lineTo(225, 0); ctx.lineTo(360, 512); ctx.lineTo(175, 512);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(275, 0); ctx.lineTo(355, 0); ctx.lineTo(485, 512); ctx.lineTo(395, 512);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Outer luminescent vortex ring
        ctx.save();
        ctx.strokeStyle = 'rgba(78, 232, 255, 0.25)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(256, 260, 178, 0.35, Math.PI * 1.85);
        ctx.stroke();
        ctx.restore();

        // Ambient bioluminescent bubbles
        const bubbles = [
          [110, 145, 22, 0.85],
          [148, 102, 13, 0.7],
          [392, 140, 26, 0.92],
          [425, 192, 14, 0.72],
          [372, 396, 18, 0.78],
          [125, 378, 15, 0.65],
        ];
        for (const [bx, by, br, ba] of bubbles) {
          const bgrad = ctx.createRadialGradient(bx - br * 0.32, by - br * 0.32, br * 0.1, bx, by, br);
          bgrad.addColorStop(0, 'rgba(225, 254, 255, ' + ba + ')');
          bgrad.addColorStop(0.45, 'rgba(90, 236, 255, ' + (ba * 0.55) + ')');
          bgrad.addColorStop(1, 'rgba(30, 170, 220, 0.12)');
          ctx.fillStyle = bgrad;
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(185, 250, 255, ' + (ba * 0.8) + ')';
          ctx.lineWidth = Math.max(2, br * 0.12);
          ctx.stroke();
        }

        // 2) Hero Fish Emblem (angled upward-right, energetic devour pose)
        ctx.save();
        ctx.translate(256, 268);
        ctx.rotate(-0.18);

        // Soft neon aura behind fish
        const aura = ctx.createRadialGradient(12, 0, 24, 0, 0, 185);
        aura.addColorStop(0, 'rgba(82, 245, 255, 0.42)');
        aura.addColorStop(0.55, 'rgba(42, 185, 235, 0.16)');
        aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 185, 0, Math.PI * 2);
        ctx.fill();

        const outline = '#041f2d';
        ctx.strokeStyle = outline;
        ctx.lineWidth = 10;

        // Tail fin
        const tailG = ctx.createLinearGradient(-165, -80, -85, 80);
        tailG.addColorStop(0, '#ffd86b');
        tailG.addColorStop(0.5, '#3ef0ff');
        tailG.addColorStop(1, '#1598c4');
        ctx.fillStyle = tailG;
        ctx.beginPath();
        ctx.moveTo(-88, 0);
        ctx.quadraticCurveTo(-136, -68, -172, -88);
        ctx.quadraticCurveTo(-142, -16, -138, 0);
        ctx.quadraticCurveTo(-142, 16, -172, 88);
        ctx.quadraticCurveTo(-136, 68, -88, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Dorsal fin
        const finG = ctx.createLinearGradient(0, -136, 0, -40);
        finG.addColorStop(0, '#ffe47a');
        finG.addColorStop(0.45, '#59f2ff');
        finG.addColorStop(1, '#1da3cc');
        ctx.fillStyle = finG;
        ctx.beginPath();
        ctx.moveTo(-58, -56);
        ctx.quadraticCurveTo(-6, -142, 58, -110);
        ctx.quadraticCurveTo(38, -72, 48, -56);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Ventral fin
        ctx.beginPath();
        ctx.moveTo(-46, 54);
        ctx.quadraticCurveTo(-10, 114, 34, 88);
        ctx.quadraticCurveTo(18, 66, 26, 54);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Main fish body
        const bodyG = ctx.createLinearGradient(0, -92, 0, 96);
        bodyG.addColorStop(0, '#62f5ff');
        bodyG.addColorStop(0.35, '#25cae8');
        bodyG.addColorStop(0.75, '#1285b2');
        bodyG.addColorStop(1, '#baf8ff');
        ctx.fillStyle = bodyG;
        ctx.beginPath();
        ctx.moveTo(152, 2);
        ctx.bezierCurveTo(126, -78, 12, -98, -96, -34);
        ctx.quadraticCurveTo(-114, 0, -96, 34);
        ctx.bezierCurveTo(12, 98, 124, 78, 152, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Top rim highlight
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 255, 255, 0.85)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(-64, -36);
        ctx.quadraticCurveTo(22, -74, 114, -34);
        ctx.stroke();
        ctx.restore();

        // Bioluminescent stripe accents
        ctx.fillStyle = 'rgba(255, 232, 128, 0.88)';
        for (const [sx, sy, sr] of [[-52, -4, 7], [-24, -10, 8], [8, -12, 8], [38, -8, 6.5]]) {
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }

        // Pectoral side fin
        ctx.fillStyle = finG;
        ctx.beginPath();
        ctx.moveTo(18, 18);
        ctx.quadraticCurveTo(-24, 68, -62, 50);
        ctx.quadraticCurveTo(-34, 24, -10, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Determined glowing eye
        ctx.fillStyle = '#fff9d6';
        ctx.beginPath();
        ctx.arc(82, -16, 25, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 6.5;
        ctx.strokeStyle = outline;
        ctx.stroke();

        // Iris + pupil
        ctx.fillStyle = '#062638';
        ctx.beginPath();
        ctx.arc(88, -16, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(93, -23, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(82, -10, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Subtle confident smile / jaw line
        ctx.strokeStyle = outline;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(138, 14);
        ctx.quadraticCurveTo(116, 26, 98, 18);
        ctx.stroke();

        ctx.restore(); // end fish
        ctx.restore(); // end badge clip

        // Crisp metallic cyan-gold outer bezel
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pad + r, pad);
        ctx.lineTo(pad + w - r, pad);
        ctx.quadraticCurveTo(pad + w, pad, pad + w, pad + r);
        ctx.lineTo(pad + w, pad + w - r);
        ctx.quadraticCurveTo(pad + w, pad + w, pad + w - r, pad + w);
        ctx.lineTo(pad + r, pad + w);
        ctx.quadraticCurveTo(pad, pad + w, pad, pad + w - r);
        ctx.lineTo(pad, pad + r);
        ctx.quadraticCurveTo(pad, pad, pad + r, pad);
        ctx.closePath();
        const borderG = ctx.createLinearGradient(pad, pad, pad + w, pad + w);
        borderG.addColorStop(0, '#8ff7ff');
        borderG.addColorStop(0.5, '#26b6e0');
        borderG.addColorStop(1, '#ffd46e');
        ctx.strokeStyle = borderG;
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.restore();

        return c.toDataURL('image/png').split(',')[1];
      }

      const sizes = [512, 256, 128, 64, 48, 32, 24, 16];
      const out = {};
      for (const s of sizes) out[s] = renderIcon(s);
      return out;
    })()`,
  });

  if (evalRes.exceptionDetails) {
    throw new Error(evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text);
  }
  const map = evalRes.result.value;
  fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), Buffer.from(map[512], 'base64'));

  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const icoBufs = icoSizes.map((s) => Buffer.from(map[s], 'base64'));
  const ico = buildIco(icoBufs, icoSizes);
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), ico);

  console.log(JSON.stringify({
    pngPath: path.join(OUT_DIR, 'icon.png'),
    pngBytes: fs.statSync(path.join(OUT_DIR, 'icon.png')).size,
    icoPath: path.join(OUT_DIR, 'icon.ico'),
    icoBytes: ico.length,
    icoSizes,
  }, null, 2));

  ws.close();
} finally {
  try { proc.kill('SIGKILL'); } catch {}
  try { fs.rmSync(USER_DIR, { recursive: true, force: true }); } catch {}
}
