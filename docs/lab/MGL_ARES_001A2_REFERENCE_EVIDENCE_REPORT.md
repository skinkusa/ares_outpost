# MGL-ARES-001A.2 — Pre-Extraction Reference Evidence Report

**Frozen Production Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Architecture Research Parent SHA (`experiment/mgl-ares-001a`):** `0d56273105902ff3900caa554d2ef855cc0ca88e`  
**Research Branch:** `experiment/mgl-ares-001a2`  
**Formal Verdict:** **NO-GO** (Uninstrumented reference capture cannot establish reliable tick-level authoritative evidence without minimal production instrumentation.)

## 1. Production Equivalence Verification
`git diff --stat c480f8094d71b03b38eaa2113322e795b5ab89cf..0d56273105902ff3900caa554d2ef855cc0ca88e` confirms **zero production-code differences** (only the 4 `docs/lab/MGL_ARES_001A_*` documentation files differ).

## 2. Feasibility Assessment (Why Uninstrumented Capture Fails)
1. **No Tick-Boundary Observability:** `src/App.tsx:892` runs inside a React `useEffect` `setInterval` closure and exposes no external hook (`window.*` or event emitter). Only `src/utils/colonySave.ts` writes to `localStorage` on a coarse 5-second `window.setInterval(write, 5000)` (`src/App.tsx:790`), which misses intermediate ticks, React batching boundaries, and exact command-to-tick ordering.
2. **Interleaved Global `Math.random()` Consumption:** `src/App.tsx` (27 sites) and `src/components/MarsCanvas.tsx` (57 sites, driven by `requestAnimationFrame` at 60Hz) share global `Math.random()`. Without separating authoritative vs. cosmetic RNG streams or instrumenting call sites, an external `Math.random` wrapper cannot attribute draws to authoritative simulation vs. canvas particles, making replay tapes non-deterministic across frame rates.
3. **No Installed Browser Automation Runner:** `package.json` contains no Playwright/Puppeteer dependency, and installing new dependencies is prohibited under `MGL-ARES-001A.2`.
4. **Observer-Effect Risk:** Any external DOM/timer patching without tick-level hooks alters `setInterval` vs. `requestAnimationFrame` scheduling and cannot guarantee observer neutrality.

## 3. Minimum Required Research Instrumentation (Next Authorized Step)
To capture authoritative reference tapes without altering gameplay behaviour:
1. Add a **disabled-by-default** research hook in `src/App.tsx` (activated only when `window.__ARES_CAPTURE__` is explicitly set) that emits `(tickIndex, stateSnapshot, commandLog)` at the exact boundary of `src/App.tsx:892`.
2. Tag or isolate authoritative `Math.random()` / `Date.now()` reads in `src/App.tsx` and `src/utils/terrain.ts` from `MarsCanvas.tsx` cosmetic reads during capture so draw ordering is exact and frame-rate independent.

## 4. Resource & Budget Compliance
- **Simulation Executions:** `0` (stopped early per §6 & §11 rather than fabricating synthetic fixtures).
- **Production / Dependency Modifications:** `0` / `0`.
- **Paid API Expenditure:** `$0.00`.
