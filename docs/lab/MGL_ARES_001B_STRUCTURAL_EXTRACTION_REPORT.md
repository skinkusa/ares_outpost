# MGL-ARES-001B — Structural Engine Extraction Report

**Original Uninstrumented Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Instrumented Reference Parent SHA (`experiment/mgl-ares-001a4`):** `2a7abafe99aca6dbe58864b839df986935e55d6b`  
**Research Branch:** `experiment/mgl-ares-001b`  
**Formal Verdict:** **REVISE** (Initial vertical extraction slice—`state.ts`, `construction.ts`, `commands.ts`—is shared by browser and headless execution and passes exact 0-tolerance parity, while the remaining resource/weather/harvester tick body in `src/App.tsx` remains to be extracted in `MGL-ARES-001B.2`.)

## 1. Gate 1 Preflight & Reconciliations
- **Fixture SHA-256 Verification:** Both `init_and_progression_r1.json` (`eca711c3934989f4d9849dd210e1733f95b4236af033e189033b8d5de0145c11`) and `init_and_progression_r2.json` (`6c02779c43e56a753bc4c47c00e8a75ce92c8dda63ea6d4bb23317d067e342cb`) verified verbatim.
- **RNG Inventory Reconciliation (50 vs. 53):** `grep -rc "Math.random"` counted *lines* (27 in `App.tsx` + 23 in `terrain.ts` = 50 lines), whereas actual *call sites* are 29 in `App.tsx` + 24 in `terrain.ts` = 53 calls (3 lines contain two `Math.random()` calls on the same line). No implementation change occurred.
- **A.4 Execution Accounting (6 total runs):** Runs 1–3 used `maxEvents: 300`, where procedural terrain init consumed >300 draws and triggered fail-closed `capacity_exceeded` (`truncated: true`, `complete: false`). Runs 4–6 used `maxEvents: 2500`, completed with `complete: true, truncated: false`, and were retained in `manifest.json`.

## 2. Extracted Architecture (`src/engine/`)
- `src/engine/state.ts`: `ColonySimState`, `snapshotColonyState()`, `restoreColonyState()`.
- `src/engine/construction.ts`: `computeConstructionUpdates(modules, dt)` — extracted directly from `src/App.tsx:914-926` and wired back into `src/App.tsx` so browser and headless paths execute identical code.
- `src/engine/commands.ts`: Pure authoritative reducers `applyToggleModuleActive` and `applySellSpice`.
- `src/engine/parity.test.ts`: Gate 1–3 verification suite.

## 3. Remaining React Orchestration Dependencies
- The remaining `setInterval` tick body in `src/App.tsx` (power/O2/water/food deltas, weather transitions, harvester dispatch, colonist morale/health, Earth contracts) still resides inside `src/App.tsx` and is queued for `MGL-ARES-001B.2`.
