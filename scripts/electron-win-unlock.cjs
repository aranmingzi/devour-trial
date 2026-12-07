const fs = require('node:fs');
const path = require('node:path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitWritable(filePath, maxWaitMs = 20000) {
  if (!fs.existsSync(filePath)) return;
  const deadline = Date.now() + maxWaitMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const fd = fs.openSync(filePath, 'r+');
      fs.closeSync(fd);
      return;
    } catch (err) {
      lastErr = err;
      await sleep(300);
    }
  }
  console.warn(`[win-unlock] still locked after ${maxWaitMs}ms: ${filePath} (${lastErr?.code || lastErr?.message})`);
}

/**
 * Electron-builder afterExtract / afterPack hook:
 * Waits for Windows Defender / real-time AV to release write locks on freshly
 * extracted/modified Electron executables before resedit/integrity steps write to them.
 */
module.exports = async function unlockWinExe(context) {
  const dir = context.appOutDir;
  if (!dir || !fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.exe'));
  for (const name of entries) {
    await waitWritable(path.join(dir, name));
  }
  // Extra small settle buffer for AV filter driver release
  await sleep(400);
};
