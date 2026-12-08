# MGL-ARES-001B.2 — Authoritative Engine Extraction Report

**Original Production Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Instrumented Browser Reference SHA (`experiment/mgl-ares-001a4`):** `2a7abafe99aca6dbe58864b839df986935e55d6b`  
**Parent Extraction SHA (`experiment/mgl-ares-001b`):** `f8c9bc59ff720f1c167945f1f15fdb587b741142`  
**Research Branch:** `experiment/mgl-ares-001b2`  
**Formal Verdict:** **REVISE** (Gate 1 strict replay validator, headless execution entry point, and 5-tick continuation parity pass, while the remaining resource-delta, weather, harvester, and contract tick logic in `src/App.tsx` still awaits extraction in `MGL-ARES-001B.3`.)

## 1. Extracted Module Inventory
- `src/lab/replay.ts`: Research-only strict recorded-input replay validator (`installReplayTape`, `consumeReplayRandom`, `consumeReplayClock`, `assertReplayExhausted`, `uninstallReplayTape`) with fail-closed `MISSING_INPUT`, `REORDERED_SITE`, and `UNCONSUMED_INPUT` detection.
- `src/engine/state.ts`: `ColonySimState`, `snapshotColonyState`, `restoreColonyState`.
- `src/engine/construction.ts`: `computeConstructionUpdates` (shared by `src/App.tsx:915` and `src/engine/headless.ts`).
- `src/engine/commands.ts`: `applyToggleModuleActive`, `applySellSpice` (used by `src/engine/headless.ts`; `src/App.tsx` browser command wiring remains to be unified).
- `src/engine/economy.ts`: `stepTimeOfDay` (pure Sol/timeOfDay advancement).
- `src/engine/headless.ts`: `stepHeadlessSlice` (headless entry point executing commands, construction progress, and Sol/timeOfDay advancement).

## 2. Remaining Authoritative Logic in `src/App.tsx`
- Resource production/consumption deltas (power, O2, water, food, ore, alloy, spice), weather & radiation transitions, harvester dispatch/movement/collection, colonist health/morale, Earth contracts, and `localStorage` persistence orchestration (`src/utils/colonySave.ts`).
