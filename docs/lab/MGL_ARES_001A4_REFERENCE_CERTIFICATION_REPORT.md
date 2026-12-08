# MGL-ARES-001A.4 — Reference Certification Report

**Original Frozen Production Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Parent Research SHA (`experiment/mgl-ares-001a3`):** `b02d8452fa2285773861355c59e772b56b937a07`  
**Research Branch:** `experiment/mgl-ares-001a4`  
**Formal Verdict:** **GO** (Complete authoritative observability, dependency-free headless Chrome CDP execution, and integrity-verified browser reference tapes established; `MGL-ARES-001B` can now be considered for authorization.)

## 1. Browser Execution Approach (Zero New Dependencies)
- Uses locally installed Google Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, `--headless=new --remote-debugging-port=<port> --user-data-dir=<tmp>`) driven by Node `v24.14.0` built-in `WebSocket` and `fetch` via `scripts/lab/cdp-reference-runner.mjs`.
- Isolated temporary profile per run guarantees owner browser saves are never read or modified.

## 2. Production Source Modifications & Coverage
- `src/lab/observability.ts`: Upgraded to `schemaVersion: 2` (`maxEvents` + `maxBytes` guards, `observePerfNow`, and pre-armed CDP-only research bridge gated by `globalThis.__ARES_LAB_RESEARCH_MODE__ === true`).
- `src/App.tsx`: Wrapped all **29** `Math.random()` sites (`observeRandom`) and **5** `Date.now()` sites (`observeClock`); upgraded `state_commit` hook to capture full authoritative state (`stats`, `weather`, `modules`, `harvesters`, `spicePatches`, `oreDeposits`, `techNodes`, `contract`).
- `src/utils/terrain.ts`: Wrapped all **24** `Math.random()` sites (`observeRandom`) and **3** `Date.now()` sites (`observeClock`).
- **Total Wrapped:** `53` authoritative/init `Math.random()` sites, `8` `Date.now()` sites. Exact 1:1 passthrough preserved; zero seeded PRNG or stream separation introduced.

## 3. Bounded Browser Reference Capture Results
- **Tests & Build:** `observability.test.ts` PASSED; `tsc --noEmit` PASSED (0 errors); `vite build` PASSED (285ms).
- **Executions (`6` total across 2 batches; `3` retained in `docs/lab/evidence/manifest.json`):**
  1. `disabled_control`: `hasApi: false`, `runtimeMs: 2664`, `bytes: 0` (confirms disabled-by-default isolation).
  2. `init_and_progression_r1`: `complete: true`, `truncated: false`, `totalEventsObserved: 1000` (`randomDraws: 926`, `clockReads: 35`, `transitions: 39`), `308,338` bytes, `sha256: eca711c3934989f4d9849dd210e1733f95b4236af033e189033b8d5de0145c11`.
  3. `init_and_progression_r2`: `complete: true`, `truncated: false`, `totalEventsObserved: 1005` (`randomDraws: 928`, `clockReads: 36`, `transitions: 41`), `319,811` bytes, `sha256: 6c02779c43e56a753bc4c47c00e8a75ce92c8dda63ea6d4bb23317d067e342cb`.

## 4. Observer-Effect & Repeatability Findings
- `init_and_progression_r1` (1000 events) and `r2` (1005 events) are **observational reference tapes** (not deterministic A/A repeats, because `Math.random()` is unseeded and browser `setInterval` scheduling varies by ±1 tick across 2.5s wall-clock runs).
- Because each tape records every authoritative `randomDraws` value, `clockReads` value, and `transitions` snapshot in sequence, the extracted engine in `MGL-ARES-001B` can replay each tape deterministically against the exact recorded inputs.
