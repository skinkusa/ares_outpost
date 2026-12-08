# MGL-ARES-001B.4 — Shared Authoritative Engine Extraction Report

**Original Production Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Instrumented Reference SHA (`experiment/mgl-ares-001a4`):** `2a7abafe99aca6dbe58864b839df986935e55d6b`  
**B.3 Research Parent SHA (`experiment/mgl-ares-001b3`):** `be532f1f063673363386ee2654c0f561e53080fe`  
**Research Branch:** `experiment/mgl-ares-001b4`  
**Formal Verdict:** **REVISE** (Player command unification—`applyToggleModuleActive` and `applySellSpice`—plus `computeConstructionUpdates` are now genuinely shared between `src/App.tsx` and `src/engine/headless.ts`, and 8-tick browser replay passes with zero divergences, while the remaining resource-delta, weather, harvester, and contract tick body in `src/App.tsx` still awaits extraction.)

## 1. Shared Browser + Headless Implementation Inventory
- `src/engine/construction.ts` (`computeConstructionUpdates`): Invoked by both `src/App.tsx:915` and `src/engine/headless.ts`.
- `src/engine/commands.ts` (`applyToggleModuleActive`, `applySellSpice`): Unified and invoked by both `src/App.tsx` (`handleToggleModuleActive`, `handleSellSpice` — preserving exact `Math.round(amount * pricePerKg)`, `totalCreditsEarned`, and `rocketLaunchSeq`) and `src/engine/headless.ts`.
- `src/engine/state.ts` (`ColonySimState`, `snapshotColonyState`, `restoreColonyState`): Used by headless continuation tests.
- `src/engine/economy.ts` (`stepTimeOfDay`): Used by `src/engine/headless.ts`.

## 2. Remaining Authoritative Logic in `src/App.tsx`
- Resource production/consumption deltas (power, O2, water, food, ore, alloy, spice), weather/radiation transitions, harvester dispatch/movement/collection, colonist morale/health, Earth contracts, and `localStorage` persistence orchestration (`src/utils/colonySave.ts`).
