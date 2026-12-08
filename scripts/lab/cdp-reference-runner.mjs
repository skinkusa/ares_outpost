/**
 * MGL-ARES-001A.4 — Dependency-Free CDP Browser Reference Runner
 * Uses locally installed Google Chrome + Node 24 built-in WebSocket/fetch.
 * Launches an isolated temporary Chrome profile so owner saves are never touched.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const CHROME_BIN =
  process.env.CHROME_BIN ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGET_URL = process.env.TARGET_URL || 'http://127.0.0.1:4173/';
const OUT_DIR = process.env.OUT_DIR || '/tmp/ares_mgl_001a4/docs/lab/evidence';

async function waitForJson(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CDPClient {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    this.ws.close();
  }
}

async function runScenario({ scenarioId, durationMs = 2500, captureEnabled = true, maxEvents = 400 }) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ares-cdp-'));
  const port = 9222 + Math.floor(Math.random() * 500);
  const chrome = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  const t0 = performance.now();
  try {
    const targets = await waitForJson(`http://127.0.0.1:${port}/json/list`);
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    });
    const cdp = new CDPClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    if (captureEnabled) {
      await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
        source: `
          globalThis.__ARES_LAB_RESEARCH_MODE__ = true;
          globalThis.__ARES_LAB_CAPTURE_CONFIG__ = ${JSON.stringify({
            scenarioId,
            subjectSha: 'c480f8094d71b03b38eaa2113322e795b5ab89cf',
            maxEvents,
            maxBytes: 1024 * 1024,
          })};
        `,
      });
    }

    await cdp.send('Page.navigate', { url: TARGET_URL });
    await new Promise((r) => setTimeout(r, durationMs));

    const evalRes = await cdp.send('Runtime.evaluate', {
      expression: `JSON.stringify({
        hasApi: Boolean(globalThis.__ARES_LAB_API__),
        bundle: globalThis.__ARES_LAB_API__ ? globalThis.__ARES_LAB_API__.getEvidenceBundle() : null,
        title: document.title
      })`,
      returnByValue: true,
    });

    cdp.close();
    const parsed = JSON.parse(evalRes.result.value);
    return {
      scenarioId,
      captureEnabled,
      runtimeMs: Math.round(performance.now() - t0),
      ...parsed,
    };
  } finally {
    chrome.kill('SIGKILL');
    await new Promise((r) => setTimeout(r, 200));
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  // 1. Disabled-mode smoke run (observer-effect control)
  results.push(await runScenario({ scenarioId: 'disabled_control', durationMs: 2000, captureEnabled: false }));
  // 2. Enabled init + ordinary tick progression (Run 1)
  results.push(await runScenario({ scenarioId: 'init_and_progression_r1', durationMs: 2500, captureEnabled: true, maxEvents: 2500 }));
  // 3. Enabled init + ordinary tick progression (Run 2 — matched repeat)
  results.push(await runScenario({ scenarioId: 'init_and_progression_r2', durationMs: 2500, captureEnabled: true, maxEvents: 2500 }));

  const manifest = {
    schemaVersion: 1,
    programmeId: 'MGL-ARES-001A.4',
    targetUrl: TARGET_URL,
    executions: results.map((r) => {
      const b = r.bundle;
      let fixtureFile = null;
      let sha256 = null;
      let bytes = 0;
      if (b) {
        fixtureFile = `${r.scenarioId}.json`;
        const text = JSON.stringify(b);
        bytes = Buffer.byteLength(text, 'utf8');
        sha256 = crypto.createHash('sha256').update(text).digest('hex');
        fs.writeFileSync(path.join(OUT_DIR, fixtureFile), text);
      }
      return {
        scenarioId: r.scenarioId,
        captureEnabled: r.captureEnabled,
        hasApi: r.hasApi,
        title: r.title,
        runtimeMs: r.runtimeMs,
        fixtureFile,
        bytes,
        sha256,
        summary: b
          ? {
              complete: b.complete,
              truncated: b.truncated,
              terminationReason: b.terminationReason,
              totalEventsObserved: b.totalEventsObserved,
              randomDraws: b.randomDraws.length,
              clockReads: b.clockReads.length,
              transitions: b.transitions.length,
            }
          : null,
      };
    }),
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
