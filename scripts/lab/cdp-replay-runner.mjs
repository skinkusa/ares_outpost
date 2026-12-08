/**
 * MGL-ARES-001B.3 — Actual Original Browser Replay Certification Runner
 * 1. Captures an 8-tick reference execution in isolated headless Chrome.
 * 2. Replays the exact recorded authoritative randomDraws + clockReads in a
 *    fresh isolated headless Chrome instance.
 * 3. Performs exact bit-for-bit comparison of inputs and committed authoritative state.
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
const OUT_DIR = process.env.OUT_DIR || '/tmp/ares_mgl_001b3/docs/lab/evidence';
const STOP_AT_TICK = 8;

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

async function runBrowser({ scenarioId, replayTape = null }) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ares-b3-'));
  const port = 9300 + Math.floor(Math.random() * 400);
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

    const initScript = `
      globalThis.__ARES_LAB_RESEARCH_MODE__ = true;
      ${replayTape ? `globalThis.__ARES_LAB_REPLAY_TAPE__ = ${JSON.stringify(replayTape)};` : ''}
      globalThis.__ARES_LAB_CAPTURE_CONFIG__ = ${JSON.stringify({
        scenarioId,
        subjectSha: 'c480f8094d71b03b38eaa2113322e795b5ab89cf',
        maxEvents: 3000,
        maxBytes: 2 * 1024 * 1024,
        stopAtTick: STOP_AT_TICK,
      })};
    `;
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript });
    await cdp.send('Page.navigate', { url: TARGET_URL });

    // Poll until capture stops at STOP_AT_TICK (max 15s)
    let bundle = null;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const evalRes = await cdp.send('Runtime.evaluate', {
        expression: `JSON.stringify(globalThis.__ARES_LAB_API__ ? globalThis.__ARES_LAB_API__.getEvidenceBundle() : null)`,
        returnByValue: true,
      });
      bundle = JSON.parse(evalRes.result.value);
      if (bundle && bundle.terminationReason !== 'active') break;
      await new Promise((r) => setTimeout(r, 150));
    }

    cdp.close();
    return {
      scenarioId,
      runtimeMs: Math.round(performance.now() - t0),
      bundle,
    };
  } finally {
    chrome.kill('SIGKILL');
    await new Promise((r) => setTimeout(r, 200));
    try {
      fs.rmSync(profileDir, { recursive: true, force: true });
    } catch {}
  }
}

function compareBundles(ref, rep) {
  const randomExact = JSON.stringify(ref.randomDraws) === JSON.stringify(rep.randomDraws);
  const clockExact = JSON.stringify(ref.clockReads) === JSON.stringify(rep.clockReads);

  const refCommits = ref.transitions.filter((t) => t.kind === 'state_commit');
  const repCommits = rep.transitions.filter((t) => t.kind === 'state_commit');
  const refTicks = ref.transitions.filter((t) => t.kind === 'tick_entry');
  const repTicks = rep.transitions.filter((t) => t.kind === 'tick_entry');

  let firstDivergence = null;
  const minCommits = Math.min(refCommits.length, repCommits.length);
  for (let i = 0; i < minCommits; i++) {
    const a = JSON.stringify(refCommits[i].payload);
    const b = JSON.stringify(repCommits[i].payload);
    if (a !== b) {
      firstDivergence = { commitIndex: i, refSeq: refCommits[i].seq, repSeq: repCommits[i].seq };
      break;
    }
  }
  if (!firstDivergence && refCommits.length !== repCommits.length) {
    firstDivergence = {
      reason: 'commit_count_mismatch',
      refCommits: refCommits.length,
      repCommits: repCommits.length,
    };
  }

  return {
    randomExact,
    clockExact,
    refRandomCount: ref.randomDraws.length,
    repRandomCount: rep.randomDraws.length,
    refClockCount: ref.clockReads.length,
    repClockCount: rep.clockReads.length,
    refTickCount: refTicks.length,
    repTickCount: repTicks.length,
    refCommitCount: refCommits.length,
    repCommitCount: repCommits.length,
    finalStateExact:
      refCommits.length > 0 &&
      repCommits.length > 0 &&
      JSON.stringify(refCommits[refCommits.length - 1].payload) ===
        JSON.stringify(repCommits[repCommits.length - 1].payload),
    firstDivergence,
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const refRun = await runBrowser({ scenarioId: 'b3_reference_8ticks' });
  if (!refRun.bundle || !refRun.bundle.complete) {
    throw new Error(`Reference run incomplete: ${JSON.stringify(refRun.bundle?.terminationReason)}`);
  }

  const replayTape = {
    randomDraws: refRun.bundle.randomDraws,
    clockReads: refRun.bundle.clockReads,
  };
  const repRun = await runBrowser({ scenarioId: 'b3_replay_8ticks', replayTape });

  const refText = JSON.stringify(refRun.bundle);
  const repText = JSON.stringify(repRun.bundle);
  fs.writeFileSync(path.join(OUT_DIR, 'b3_reference_8ticks.json'), refText);
  fs.writeFileSync(path.join(OUT_DIR, 'b3_replay_8ticks.json'), repText);

  const comparison = compareBundles(refRun.bundle, repRun.bundle);
  const manifest = {
    schemaVersion: 1,
    programmeId: 'MGL-ARES-001B.3',
    stopAtTick: STOP_AT_TICK,
    reference: {
      runtimeMs: refRun.runtimeMs,
      bytes: Buffer.byteLength(refText, 'utf8'),
      sha256: crypto.createHash('sha256').update(refText).digest('hex'),
      complete: refRun.bundle.complete,
      terminationReason: refRun.bundle.terminationReason,
    },
    replay: {
      runtimeMs: repRun.runtimeMs,
      bytes: Buffer.byteLength(repText, 'utf8'),
      sha256: crypto.createHash('sha256').update(repText).digest('hex'),
      complete: repRun.bundle.complete,
      terminationReason: repRun.bundle.terminationReason,
    },
    comparison,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'b3_manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(JSON.stringify(manifest, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
