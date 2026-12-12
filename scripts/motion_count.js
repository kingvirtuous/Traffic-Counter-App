#!/usr/bin/env node
/**
 * Motion-based traffic counter for a real clip — a *classical CV* stand-in for
 * the YOLO detector, used to exercise the app's actual tracker + tripwire
 * logic on real footage.
 *
 * It does NOT replace YOLO for production accuracy. It answers a narrower
 * question: on this clip, with real vehicles, do the counting rules behave?
 *
 * Pipeline:
 *   headless Chrome decodes video -> grayscale frames
 *   temporal median background -> foreground mask -> connected components
 *   component boxes -> src/engine VehicleTracker -> TripwireDetector
 *   (the same TypeScript modules the phone app runs)
 *
 * Usage (Command Prompt):
 *   scripts\test-engine.bat
 *   node scripts\motion_count.js --fps 7.5 --line 0.62 --threshold 32 --dump
 */

'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SRC = path.join(ROOT, 'traffic example.mp4');
const ENGINE_DIR = path.join(
  ROOT,
  'node_modules',
  '.cache',
  'traffic-count-engine-tests',
  'src',
  'engine'
);

function parseArgs(argv) {
  const args = {
    src: DEFAULT_SRC,
    start: 0.5,
    end: 15.8,
    fps: 7.5,
    width: 160,
    threshold: 32,
    minArea: 24,
    maxAreaRatio: 0.18,
    line: 0.62,
    direction: 'bidirectional',
    roiTop: 0,
    roiBottom: 1,
    open: true,
    close: true,
    shake: false,
    dump: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const value = argv[i + 1];
    switch (key) {
      case '--src':
        args.src = path.resolve(value);
        i += 1;
        break;
      case '--start':
        args.start = Number(value);
        i += 1;
        break;
      case '--end':
        args.end = Number(value);
        i += 1;
        break;
      case '--fps':
        args.fps = Number(value);
        i += 1;
        break;
      case '--width':
        args.width = Number(value);
        i += 1;
        break;
      case '--threshold':
        args.threshold = Number(value);
        i += 1;
        break;
      case '--min-area':
        args.minArea = Number(value);
        i += 1;
        break;
      case '--line':
        args.line = Number(value);
        i += 1;
        break;
      case '--direction':
        args.direction = value;
        i += 1;
        break;
      case '--roi-top':
        args.roiTop = Number(value);
        i += 1;
        break;
      case '--roi-bottom':
        args.roiBottom = Number(value);
        i += 1;
        break;
      case '--no-open':
        args.open = false;
        break;
      case '--no-close':
        args.close = false;
        break;
      case '--dump':
        args.dump = true;
        break;
      case '--shake':
        args.shake = true;
        break;
      default:
        break;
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
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = Math.min(
          match[2] ? parseInt(match[2], 10) : stat.size - 1,
          stat.size - 1
        );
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

function medianBackground(frames, pixelCount) {
  const background = new Uint8Array(pixelCount);
  const histogram = new Uint16Array(256);
  const half = frames.length >> 1;
  for (let p = 0; p < pixelCount; p += 1) {
    histogram.fill(0);
    for (let f = 0; f < frames.length; f += 1) {
      histogram[frames[f][p]] += 1;
    }
    let seen = 0;
    let value = 0;
    for (let v = 0; v < 256; v += 1) {
      seen += histogram[v];
      if (seen > half) {
        value = v;
        break;
      }
    }
    background[p] = value;
  }
  return background;
}

function meanOf(frame) {
  let sum = 0;
  for (let i = 0; i < frame.length; i += 1) sum += frame[i];
  return sum / frame.length;
}

/** 8-connected component labelling; returns components with bbox + area. */
function findComponents(mask, width, height, minArea, maxArea) {
  const labels = new Int32Array(mask.length);
  const components = [];
  const stack = [];
  let nextLabel = 0;

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || labels[start]) continue;
    nextLabel += 1;
    let area = 0;
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;
    stack.length = 0;
    stack.push(start);
    labels[start] = nextLabel;

    while (stack.length) {
      const index = stack.pop();
      const x = index % width;
      const y = (index - x) / width;
      area += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const neighbour = ny * width + nx;
          if (mask[neighbour] && !labels[neighbour]) {
            labels[neighbour] = nextLabel;
            stack.push(neighbour);
          }
        }
      }
    }

    if (area < minArea || area > maxArea) continue;
    components.push({
      area,
      minX,
      maxX,
      minY,
      maxY,
      centerX: (minX + maxX) / 2 / width,
      centerY: (minY + maxY) / 2 / height,
      width: (maxX - minX + 1) / width,
      height: (maxY - minY + 1) / height,
    });
  }

  return components;
}

function erode(mask, width, height) {
  const out = new Uint8Array(mask.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      if (
        mask[index] &&
        mask[index - 1] &&
        mask[index + 1] &&
        mask[index - width] &&
        mask[index + width]
      ) {
        out[index] = 1;
      }
    }
  }
  return out;
}

function dilate(mask, width, height) {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (!mask[index]) continue;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          out[ny * width + nx] = 1;
        }
      }
    }
  }
  return out;
}

function maskToAscii(mask, width, height, cols) {
  const stepX = width / cols;
  const rows = Math.max(1, Math.round((cols * height) / width));
  const stepY = height / rows;
  const lines = [];
  for (let r = 0; r < rows; r += 1) {
    let line = '';
    for (let c = 0; c < cols; c += 1) {
      let sum = 0;
      let total = 0;
      const x0 = Math.floor(c * stepX);
      const x1 = Math.min(width, Math.floor((c + 1) * stepX) + 1);
      const y0 = Math.floor(r * stepY);
      const y1 = Math.min(height, Math.floor((r + 1) * stepY) + 1);
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          sum += mask[y * width + x] ? 1 : 0;
          total += 1;
        }
      }
      const ratio = total ? sum / total : 0;
      line += ratio > 0.5 ? '#' : ratio > 0.2 ? '+' : ratio > 0.05 ? '.' : ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

function estimateShift(a, b, width, height, maxShift) {
  let best = { dx: 0, dy: 0, sad: Infinity };
  for (let dy = -maxShift; dy <= maxShift; dy += 1) {
    for (let dx = -maxShift; dx <= maxShift; dx += 1) {
      let sum = 0;
      let count = 0;
      for (let y = maxShift; y < height - maxShift; y += 2) {
        for (let x = maxShift; x < width - maxShift; x += 2) {
          const av = a[y * width + x];
          const bv = b[(y + dy) * width + (x + dx)];
          sum += Math.abs(av - bv);
          count += 1;
        }
      }
      const sad = sum / Math.max(1, count);
      if (sad < best.sad) best = { dx, dy, sad };
    }
  }
  return best;
}

async function grabAll(client, args) {
  const total = Math.max(2, Math.round((args.end - args.start) * args.fps));
  const batches = Math.ceil(total / 24);
  const frames = [];
  const times = [];
  for (let b = 0; b < batches; b += 1) {
    const from = Math.floor((total * b) / batches);
    const to = Math.floor((total * (b + 1)) / batches) - 1;
    if (to < from) continue;
    const count = to - from + 1;
    const span = args.end - args.start;
    const startTime = args.start + (span * from) / Math.max(1, total - 1);
    const endTime = args.start + (span * to) / Math.max(1, total - 1);
    const result = await evaluate(
      client,
      `window.grabFrames(${startTime}, ${endTime}, ${count}, ${args.width})`
    );
    for (const encoded of result.frames) {
      frames.push(Buffer.from(encoded, 'base64'));
    }
    for (const t of result.times) times.push(t);
  }
  return { frames, times, width: args.width, height: 0 };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.src)) throw new Error(`Video not found: ${args.src}`);
  if (!fs.existsSync(path.join(ENGINE_DIR, 'tracker.js'))) {
    throw new Error(
      'Compiled engine not found. Run scripts\\test-engine.bat first.'
    );
  }

  const { VehicleTracker } = require(path.join(ENGINE_DIR, 'tracker.js'));
  const { TripwireDetector } = require(path.join(ENGINE_DIR, 'tripwire.js'));

  const browser = findBrowser();
  const { server, port } = await startServer();
  const debugPort = 9200 + Math.floor(Math.random() * 300);
  const profileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'traffic-count-motion-')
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
    const grabbed = await grabAll(client, args);
    const width = args.width;
    const height = Math.round((width * meta.height) / meta.width);
    const frames = grabbed.frames;
    const times = grabbed.times;
    const pixelCount = width * height;

    for (const frame of frames) {
      if (frame.length !== pixelCount) {
        throw new Error(
          `Frame size mismatch: ${frame.length} vs ${pixelCount}`
        );
      }
    }

    console.log('clip   : ' + path.basename(args.src));
    console.log(
      `video  : ${meta.width}x${meta.height} ${meta.duration.toFixed(
        2
      )}s -> ${width}x${height}`
    );
    console.log(
      `frames : ${frames.length} @ ${(
        frames.length /
        Math.max(0.001, args.end - args.start)
      ).toFixed(1)} fps  (${args.start}s..${args.end}s)`
    );

    const background = medianBackground(frames, pixelCount);
    const meanBackground = meanOf(background);

    if (args.shake) {
      const reference = Math.floor(frames.length / 2);
      console.log('');
      console.log('--- camera motion (best integer shift vs middle frame) ---');
      for (const fraction of [0.1, 0.25, 0.5, 0.75, 0.9]) {
        const index = Math.min(
          frames.length - 1,
          Math.max(0, Math.floor(frames.length * fraction))
        );
        const shift = estimateShift(
          frames[reference],
          frames[index],
          width,
          height,
          4
        );
        console.log(
          `  ${times[index].toFixed(2)}s vs ${times[reference].toFixed(
            2
          )}s  dx=${shift.dx} dy=${shift.dy} sad=${shift.sad.toFixed(1)}`
        );
      }
    }

    const maxArea = Math.floor(pixelCount * args.maxAreaRatio);
    const detectionsByFrame = [];
    let totalComponents = 0;

    for (let i = 0; i < frames.length; i += 1) {
      const frame = frames[i];
      const offset = meanBackground - meanOf(frame);
      let mask = new Uint8Array(pixelCount);
      const roiTopPx = Math.floor(args.roiTop * height);
      const roiBottomPx = Math.ceil(args.roiBottom * height);
      for (let y = roiTopPx; y < roiBottomPx; y += 1) {
        const row = y * width;
        for (let x = 0; x < width; x += 1) {
          const p = row + x;
          const shifted = frame[p] + offset;
          if (Math.abs(shifted - background[p]) > args.threshold) mask[p] = 1;
        }
      }
      if (args.open) {
        mask = dilate(erode(mask, width, height), width, height);
      }
      if (args.close) {
        mask = erode(dilate(mask, width, height), width, height);
      }
      const components = findComponents(
        mask,
        width,
        height,
        args.minArea,
        maxArea
      );
      totalComponents += components.length;
      detectionsByFrame.push({ mask, components });
    }

    console.log(
      `motion : median bg, threshold ${args.threshold}, components ${totalComponents}`
    );
    if (args.dump) {
      const picks = [0.25, 0.5, 0.75].map((f) =>
        Math.min(frames.length - 1, Math.floor(frames.length * f))
      );
      for (const index of picks) {
        console.log('');
        console.log(
          `--- foreground mask @ ${times[index].toFixed(2)}s ` +
            `(${detectionsByFrame[index].components.length} components) ---`
        );
        console.log(maskToAscii(detectionsByFrame[index].mask, width, height, 56));
      }
      console.log('');
    }

    // Feed detections into the app's own tracker + tripwire.
    const tracker = new VehicleTracker();
    const detector = new TripwireDetector();
    const config = {
      lineY: args.line,
      directionMode: args.direction,
      confidenceThreshold: 0,
      debounceSeconds: 0.2,
      duplicateWindowSeconds: 1.0,
      duplicateMaxX: 0.05,
    };

    const counts = { inbound: 0, outbound: 0, total: 0 };
    const events = [];
    const perFrameCounts = [];

    for (let i = 0; i < frames.length; i += 1) {
      const nowMs = times[i] * 1000;
      const raw = detectionsByFrame[i].components.map((component) => ({
        category: 'car',
        confidence: 100,
        box: {
          x: Math.max(0, component.centerX - component.width / 2),
          y: Math.max(0, component.centerY - component.height / 2),
          width: component.width,
          height: component.height,
        },
      }));

      const tracks = tracker.update(raw);
      const crossings = detector.evaluate(tracks, tracker, config, nowMs);
      perFrameCounts.push({ t: times[i], tracks: tracks.length, raw: raw.length });
      for (const crossing of crossings) {
        counts[crossing.direction] += 1;
        counts.total += 1;
        events.push(crossing);
      }
    }

    console.log('');
    console.log('--- app engine result ---');
    console.log(
      `crossings: total ${counts.total}  inbound ${counts.inbound}  outbound ${counts.outbound}`
    );
    console.log(`suppressed by duplicate guard: ${detector.getSuppressedCount()}`);
    console.log('');

    // Raw blob crossings (no tracker) give an independent sanity number: how
    // many components' centroids cross the line, counting each frame's blob.
    let rawCrossings = 0;
    let prev = null;
    for (let i = 0; i < detectionsByFrame.length; i += 1) {
      const current = detectionsByFrame[i].components;
      if (prev) {
        for (const a of prev) {
          for (const b of current) {
            if (Math.abs(a.centerX - b.centerX) > 0.08) continue;
            if (a.centerY < args.line && b.centerY >= args.line) rawCrossings += 1;
            if (a.centerY > args.line && b.centerY <= args.line) rawCrossings += 1;
          }
        }
      }
      prev = current;
    }
    console.log(
      `raw blob crossings (no tracker, over-counts): ${rawCrossings}`
    );

    if (events.length) {
      console.log('');
      console.log('crossing events:');
      for (const event of events) {
        const match = /T(\d{2}):(\d{2})/.exec(event.timestamp) || [];
        console.log(
          `  id=${event.trackingId} ${event.direction} ` +
            `conf=${event.confidence.toFixed(0)}`
        );
        void match;
      }
    }

    const busiest = [...perFrameCounts]
      .sort((a, b) => b.raw - a.raw)
      .slice(0, 5);
    console.log('');
    console.log('busiest frames (component count):');
    for (const frame of busiest) {
      console.log(
        `  ${frame.t.toFixed(2)}s  components=${frame.raw} tracks=${frame.tracks}`
      );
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
  console.error('MOTION COUNT FAILED');
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
