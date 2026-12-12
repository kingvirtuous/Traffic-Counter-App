#!/usr/bin/env node
/**
 * Extract frames from a local video without ffmpeg.
 *
 * Uses headless Chrome/Edge as the decoder, drives it over the Chrome
 * DevTools Protocol, and serves the video with HTTP range support so seeking
 * works. Outputs a contact sheet plus a few full-resolution frames.
 *
 * Usage (Command Prompt):
 *   node scripts\extract_frames.js
 *   node scripts\extract_frames.js --count 20 --out ai\samples\example-frames
 */

'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SRC = path.join(ROOT, 'traffic example.mp4');
const DEFAULT_OUT = path.join(ROOT, 'ai', 'samples', 'example-frames');

function parseArgs(argv) {
  const args = {
    src: DEFAULT_SRC,
    out: DEFAULT_OUT,
    count: 16,
    cols: 4,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--src' && value) {
      args.src = path.resolve(value);
      i += 1;
    } else if (key === '--out' && value) {
      args.out = path.resolve(value);
      i += 1;
    } else if (key === '--count' && value) {
      args.count = Math.max(2, Number(value) || 16);
      i += 1;
    } else if (key === '--cols' && value) {
      args.cols = Math.max(1, Number(value) || 4);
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
  if (ext === '.png') return 'image/png';
  if (ext === '.js') return 'text/javascript; charset=utf-8';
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

      let stat;
      try {
        stat = fs.statSync(filePath);
      } catch {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      if (!stat.isFile()) {
        res.writeHead(404);
        res.end('not found');
        return;
      }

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
        if (Number.isNaN(start) || Number.isNaN(end)) {
          res.writeHead(416);
          res.end();
          return;
        }
        if (start > end || start >= stat.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
          res.end();
          return;
        }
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
      const address = server.address();
      resolve({ server, port: address.port });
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
      waiter.reject(
        new Error(message.error.message || JSON.stringify(message.error))
      );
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
      // browser not ready yet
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

function saveDataUrl(dataUrl, filePath) {
  const base64 = String(dataUrl).replace(/^data:image\/png;base64,/, '');
  fs.writeFileSync(filePath, Buffer.from(base64, 'base64'));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.src)) {
    throw new Error(`Video not found: ${args.src}`);
  }

  const browser = findBrowser();
  fs.mkdirSync(args.out, { recursive: true });

  const { server, port } = await startServer();
  const debugPort = 9300 + Math.floor(Math.random() * 400);
  const profileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'traffic-count-chrome-')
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

    const pageUrl = `http://127.0.0.1:${port}/scripts/frame_grabber.html`;
    await client.send('Page.navigate', { url: pageUrl });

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
    if (!ready) throw new Error('The frame grabber page did not initialize.');

    const meta = await evaluate(client, 'window.ready');
    const duration = Number(meta.duration);
    if (!Number.isFinite(duration) || duration <= 0) {
      throw new Error('Could not read the video duration.');
    }

    const times = [];
    for (let i = 0; i < args.count; i += 1) {
      const fraction = args.count === 1 ? 0 : i / (args.count - 1);
      times.push(
        Math.min(duration - 0.05, Math.max(0, fraction * duration))
      );
    }

    console.log(
      `video: ${path.basename(args.src)}  ${meta.width}x${meta.height}  ` +
        `${duration.toFixed(2)}s`
    );

    const montageDataUrl = await evaluate(
      client,
      `window.montage(${JSON.stringify(times)}, ${args.cols})`
    );
    const montagePath = path.join(args.out, 'contact-sheet.png');
    saveDataUrl(montageDataUrl, montagePath);
    console.log('contact sheet: ' + montagePath);

    const detailTimes = [0.25, 0.5, 0.75].map((fraction) =>
      Math.min(duration - 0.05, duration * fraction)
    );
    for (let i = 0; i < detailTimes.length; i += 1) {
      const dataUrl = await evaluate(
        client,
        `window.frame(${detailTimes[i]})`
      );
      const framePath = path.join(
        args.out,
        `frame-${String(i + 1).padStart(2, '0')}-${detailTimes[i].toFixed(1)}s.png`
      );
      saveDataUrl(dataUrl, framePath);
      console.log('frame: ' + framePath);
    }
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
  console.error('FRAME EXTRACTION FAILED');
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
