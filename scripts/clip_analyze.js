#!/usr/bin/env node
/**
 * Offline clip inspector.
 *
 * Decodes a local video with headless Chrome (no ffmpeg required) and prints:
 *   - resolution / duration
 *   - an ASCII luminance map of the average frame (scene layout)
 *   - an ASCII map of temporal variation (where things move)
 *   - a per-sample frame-to-frame motion timeline
 *
 * Usage (Command Prompt):
 *   node scripts\clip_analyze.js
 *   node scripts\clip_analyze.js --src "traffic example.mp4" --cols 56 --samples 80
 */

'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SRC = path.join(ROOT, 'traffic example.mp4');

function parseArgs(argv) {
  const args = { src: DEFAULT_SRC, cols: 56, samples: 80 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--src' && value) {
      args.src = path.resolve(value);
      i += 1;
    } else if (key === '--cols' && value) {
      args.cols = Math.max(16, Number(value) || 56);
      i += 1;
    } else if (key === '--samples' && value) {
      args.samples = Math.max(4, Number(value) || 80);
      i += 1;
    }
  }
  return args;
}

function findBrowser() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Chrome or Edge was not found.');
}

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  return 'application/octet-stream';
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const filePath = path.resolve(ROOT, relative);
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      const stat = fs.statSync(filePath);
      const type = mimeType(filePath);
      const range = req.headers.range;
      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match) {
          res.writeHead(416);
          res.end();
          return;
        }
        let start = match[1] ? parseInt(match[1], 10) : 0;
        let end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
        end = Math.min(end, stat.size - 1);
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': type,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
        'Content-Type': type,
      });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

function makeCdpClient(wsUrl) {
  const socket = new WebSocket(wsUrl);
  let nextId = 1;
  const pending = new Map();
  const opened = new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', () => reject(new Error('CDP socket error')));
  });
  socket.addEventListener('message', (event) => {
    let message;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!message.id) return;
    const waiter = pending.get(message.id);
    if (!waiter) return;
    pending.delete(message.id);
    if (message.error) {
      waiter.reject(new Error(message.error.message || 'CDP error'));
    } else {
      waiter.resolve(message.result);
    }
  });
  function send(method, params = {}) {
    const id = nextId;
    nextId += 1;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  return {
    opened,
    send,
    close() {
      try {
        socket.close();
      } catch {
        // ignore
      }
    },
  };
}

async function waitForJson(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch {
      // not ready
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('Timed out waiting for the browser debug endpoint.');
}

async function evaluate(client, expression, awaitPromise = true) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const details = result.exceptionDetails;
    throw new Error(
      (details.exception && details.exception.description) ||
        details.text ||
        'Page evaluation failed'
    );
  }
  return result.result ? result.result.value : undefined;
}

const RAMP = ' .:-=+*#%@';

function luminanceToAscii(values, width, height) {
  const lines = [];
  for (let y = 0; y < height; y += 1) {
    let line = '';
    for (let x = 0; x < width; x += 1) {
      const v = values[y * width + x];
      const index = Math.min(
        RAMP.length - 1,
        Math.max(0, Math.round((v / 255) * (RAMP.length - 1)))
      );
      line += RAMP[index];
    }
    lines.push(line);
  }
  return lines.join('\n');
}

function variationToAscii(values, width, height) {
  const max = values.reduce((acc, v) => Math.max(acc, v), 0) || 1;
  const lines = [];
  for (let y = 0; y < height; y += 1) {
    let line = '';
    for (let x = 0; x < width; x += 1) {
      const v = values[y * width + x] / max;
      const index = Math.min(
        RAMP.length - 1,
        Math.max(0, Math.round(v * (RAMP.length - 1)))
      );
      line += RAMP[index];
    }
    lines.push(line);
  }
  return { text: lines.join('\n'), max };
}

function sparkline(values, bins) {
  const blocks = ' .:-=+*#%@';
  const out = [];
  const size = Math.max(1, Math.ceil(values.length / bins));
  for (let i = 0; i < values.length; i += size) {
    const slice = values.slice(i, i + size);
    const avg = slice.reduce((a, b) => a + b, 0) / slice.length;
    out.push(blocks[Math.min(blocks.length - 1, Math.round(avg * 9))]);
  }
  return out.join('');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.src)) throw new Error(`Video not found: ${args.src}`);

  const browser = findBrowser();
  const { server, port } = await startServer();
  const debugPort = 9800 + Math.floor(Math.random() * 150);
  const profileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'traffic-count-analyze-')
  );

  const child = spawn(
    browser,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      `--remote-debugging-port=${debugPort}`,
      '--remote-allow-origins=*',
      `--user-data-dir=${profileDir}`,
      '--window-size=1280,720',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client = null;
  try {
    const targets = await waitForJson(
      `http://127.0.0.1:${debugPort}/json/list`,
      20000
    );
    const page = targets.find((target) => target.type === 'page');
    if (!page || !page.webSocketDebuggerUrl) {
      throw new Error('No browser page target was available.');
    }
    client = makeCdpClient(page.webSocketDebuggerUrl);
    await client.opened;
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Page.navigate', {
      url: `http://127.0.0.1:${port}/scripts/frame_grabber.html`,
    });

    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline) {
      const state = await evaluate(
        client,
        `typeof window.ready === 'object' && !!window.ready`,
        false
      );
      if (state) {
        ready = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('Frame grabber page did not initialize.');

    const meta = await evaluate(client, 'window.ready');
    const height = Math.max(
      8,
      Math.round((args.cols * meta.height) / meta.width)
    );

    console.log('clip : ' + path.basename(args.src));
    console.log(
      `size : ${meta.width}x${meta.height}  duration: ${meta.duration.toFixed(
        2
      )}s  aspect: ${(meta.width / meta.height).toFixed(3)}`
    );
    console.log(`grid : ${args.cols}x${height}  samples: ${args.samples}`);
    console.log('');

    const report = await evaluate(
      client,
      `window.analyzeGrid(${args.samples}, ${args.cols})`
    );

    const maxStd = report.std.reduce((acc, v) => Math.max(acc, v), 0);
    console.log('--- average luminance (scene layout) ---');
    console.log(
      luminanceToAscii(report.mean, report.width, report.height)
    );
    console.log('');
    console.log('--- temporal variation (movement zones) ---');
    console.log(
      `brightness of characters = per-cell std dev over time (max ${maxStd.toFixed(
        1
      )})`
    );
    console.log(
      variationToAscii(report.std, report.width, report.height).text
    );
    console.log('');
    console.log('--- frame-to-frame motion (mean abs gray delta, 0-255) ---');
    const diffs = report.diffs;
    console.log(
      'timeline: ' + sparkline(diffs, 60) + '   (left = 0s, right = end)'
    );
    const values = diffs.filter((_, i) => i > 0);
    const avg = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
    const sorted = [...values].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 0;
    console.log(
      `delta avg ${avg.toFixed(2)}  median ${median.toFixed(
        2
      )}  max ${Math.max(...values).toFixed(2)}`
    );
    console.log('');
    console.log('per-sample delta:');
    const step = report.sampleIntervalSeconds;
    const line = diffs
      .map((d, i) => `${(i * step).toFixed(1)}s:${d.toFixed(1)}`)
      .join('  ');
    console.log(line);
  } finally {
    if (client) client.close();
    try {
      server.close();
    } catch {
      // ignore
    }
    try {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } catch {
      // ignore
    }
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

main().catch((error) => {
  console.error('CLIP ANALYSIS FAILED');
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
