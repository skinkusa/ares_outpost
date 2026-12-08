# MGL-ARES-001A — Behaviour-Preserving Extraction Design

## 1. Core Design Principle
Both the browser game (`src/App.tsx`) and the future `@metaguard/lab/adapter` headless runner must execute the **exact same** pure-TypeScript simulation module (`src/engine/`). No simplified lab-only simulator is permitted.

## 2. Proposed Minimal Interfaces (`src/engine/`)
- `createColonyState(config, rng): ColonySimState` — Deterministic initialization of `stats`, `modules`, `harvesters`, `terrain`, `spicePatches`, `oreDeposits`, `techNodes`, `weather`, and `contract`.
- `stepColonyTick(state, dt, rng, clock): { state: ColonySimState; events: SimEvent[] }` — Single pure atomic tick preserving the exact update ordering of `src/App.tsx:892`.
- `applyPlayerCommand(state, command, rng, clock): ColonySimState` — Pure command reducer for build, upgrade, repair, demolish, tech unlock, shuttle trade, and harvester dispatch.
- `snapshotColonyState(state): SerializedColonyState` / `restoreColonyState(snapshot): ColonySimState` — JSON-serializable checkpointing compatible with `src/utils/colonySave.ts`.

## 3. Independently Reviewable Implementation Slices
1. **Slice 1 (`MGL-ARES-001B` — Structural Extraction):** Move tick math and command reducers from `src/App.tsx` into `src/engine/` while keeping `Math.random` and `Date.now` as default providers. Zero intended gameplay change.
2. **Slice 2 (`MGL-ARES-001C` — Randomness Injection):** Inject a seeded PRNG interface (`() => number`) into `createColonyState`, `stepColonyTick`, `applyPlayerCommand`, and `src/utils/terrain.ts` (replacing the 50 authoritative/world-init `Math.random()` sites while leaving `MarsCanvas.tsx` cosmetic randomness untouched).
3. **Slice 3 (`MGL-ARES-001D` — Clock Control):** Replace the 8 authoritative/init `Date.now()` sites with an explicit monotonic simulation clock and deterministic ID counter.
4. **Slice 4 (`MGL-ARES-001E` — Instrumentation):** Add disabled-by-default resource flow ledger and RNG draw counter.
5. **Slice 5 (`MGL-ARES-001F` — Lab Adapter):** Implement `adapters/ares-outpost/contract.json` + `adapter.mjs` conforming to `@metaguard/lab/adapter` (`schemaVersion: 1`, `selfContained: true`).

## 4. Metaguard Lab Reuse & Cross-Game Gaps
- **Directly Reusable:** `@metaguard/lab/adapter` (`schemaVersion: 1`), `fingerprintFiles`, `sha256Json`, runner execution budgets, and `MGL-GOV-001` governance.
- **Persistent-World Gaps:** Explicit Sol-horizon termination, open-system resource source/sink accounting (production, consumption, imports, exports, storm losses), and mid-run state checkpointing.
