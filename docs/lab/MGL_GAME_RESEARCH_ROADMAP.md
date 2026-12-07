# MGL-GAME-RESEARCH-ROADMAP — Ares Outpost

## Staged Integration Roadmap

### Stage A — Project Discovery & Governance (Complete)
- **Deliverables:** `AGENTS.md`, `docs/lab/MGL_ONBOARD_001_RESEARCH_READINESS.md`, `docs/lab/MGL_GAME_RESEARCH_ROADMAP.md`, `docs/lab/MGL_GAME_RESEARCH_PROFILE.json`.
- **Owner Approval:** Authorized under `MGL-ONBOARD-001`.

### Stage B — Headless Engine Extraction & Adapter (`MGL-ARES-001`, Recommended Next)
- **Deliverables:** Pure-TS `src/engine/` (`initState`, `stepTick`) extracted from `src/App.tsx`; `adapters/ares-outpost/contract.json` + `adapter.mjs` matching `@metaguard/lab/adapter` (`schemaVersion: 1`).
- **Acceptance Criteria:** `loadAdapterContract()` and `compileAdapterContract()` pass with `selfContained: true`.
- **Owner Approval:** Required before modifying `src/App.tsx` simulation wiring.

### Stage C — Determinism & Seeded PRNG
- **Deliverables:** Replace `Math.random()` (108 sites) and `Date.now()` (41 sites) in simulation/terrain paths with an injected seeded PRNG and explicit simulation clock.
- **Acceptance Criteria:** Same-seed A/A replay produces identical state digests.

### Stage D — Scientific Instrumentation
- **Deliverables:** Disabled-by-default telemetry collector for resource conservation laws, harvester cycle times, and RNG draw counts.
- **Acceptance Criteria:** Zero RNG side-effects when disabled; zero production save breakage.

### Stage E–I — Lab Validation & Research Campaigns
- **Initial Experiments:**
  1. `ARES-RES-001`: Early-game Sol 1–10 life-support & power stability across dust storms.
  2. `ARES-RES-002`: Harvester fleet (`scout` / `heavy` / `titan`) ROI & payback Sols.
  3. `ARES-RES-003`: Colony Charter Phase 1–3 pacing distribution.
