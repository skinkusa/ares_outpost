# MGL-ARES-001A.3 — Minimal Scientific Observability Instrumentation Report

**Frozen Production Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Parent Research SHA (`experiment/mgl-ares-001a2`):** `9240810849e50e9223af3250b424189f4d6c5876`  
**Research Branch:** `experiment/mgl-ares-001a3`  
**Formal Verdict:** **REVISE** (Disabled-by-default instrumentation and focused unit tests pass; live browser smoke capture remains pending an authorized browser harness.)

## 1. Production Files Modified
- `src/App.tsx` (+14 lines): Imported `isResearchCaptureEnabled` and `observeTransition` from `./lab/observability`; added disabled-by-default `tick_entry` hook inside `setInterval` (`src/App.tsx:892`) and a disabled-by-default `state_commit` `useEffect` observing committed `stats`, `weather`, `modules.length`, and `harvesters.length`.
- `src/lab/observability.ts` (new): Isolated disabled-by-default capture module (`observeRandom`, `observeClock`, `observeTransition`, bounded `maxEvents`, immutable `structuredClone` snapshots, fail-closed `truncated`/`complete` flags).
- `src/lab/observability.test.ts` (new): Focused unit test suite (synthetic inputs only).

## 2. Disabled-Mode Safety & Validation
- `npx tsx src/lab/observability.test.ts`: **PASSED** (verifies disabled-by-default state, 1:1 `Math.random()` / `Date.now()` passthrough, immutable snapshots, bounded `maxEvents` overflow/truncation reporting, and deactivation).
- When disabled, `observeTransition` returns immediately with zero serialization, zero buffer growth, zero extra timers, and zero React state updates.

## 3. Observer-Effect Limitations & Remaining Gaps
- Live browser smoke capture was not executed because no Playwright/Puppeteer dependency is installed (installing dependencies is prohibited).
- Authoritative `Math.random()` (27 sites in `src/App.tsx`, 23 in `src/utils/terrain.ts`) and `Date.now()` (8 sites) call-site wrapping is intentionally deferred to keep production diff minimal (`+14` lines) until Lab review approves full call-site instrumentation.
