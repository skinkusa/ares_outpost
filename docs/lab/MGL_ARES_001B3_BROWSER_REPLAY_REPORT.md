# MGL-ARES-001B.3 — Original Browser Replay Certification Report

**Original Production Subject SHA (`origin/main`):** `c480f8094d71b03b38eaa2113322e795b5ab89cf`  
**Instrumented Browser Reference SHA (`experiment/mgl-ares-001a4`):** `2a7abafe99aca6dbe58864b839df986935e55d6b`  
**Parent Extraction SHA (`experiment/mgl-ares-001b2`):** `7bda821db9b81f13b8c534df985bd40d0f8a558a`  
**Research Branch:** `experiment/mgl-ares-001b3`  
**Formal Verdict:** **GO** (Exact bit-for-bit original browser replay certified across 8 consecutive authoritative ticks, 9 committed states, 910 random draws, and 36 clock reads with zero divergences.)

## 1. Root Cause of Previous Replay Gap
In `MGL-ARES-001B.2`, `src/lab/replay.ts` was implemented and unit-tested in isolation, but was not yet wired into `src/lab/observability.ts` (`observeRandom`/`observeClock`) or pre-armed by the CDP browser runner, and capture previously terminated on wall-clock time (`2500ms`) rather than an exact tick boundary (`stopAtTick`).

## 2. Minimal Research-Only Replay Integration
- `src/lab/observability.ts`: Connected `installReplayTape` / `consumeReplayRandom` / `consumeReplayClock` (disabled by default; activated only when `globalThis.__ARES_LAB_RESEARCH_MODE__ === true` and `globalThis.__ARES_LAB_REPLAY_TAPE__` is pre-armed via CDP `Page.addScriptToEvaluateOnNewDocument`) and added `CaptureConfig.stopAtTick` so both reference and replay runs terminate at the exact same tick boundary (`8`).
- `scripts/lab/cdp-replay-runner.mjs`: Launches two independent isolated headless Chrome profiles—Run 1 captures `b3_reference_8ticks.json` (`stopAtTick: 8`), Run 2 injects Run 1's `randomDraws` + `clockReads` before document load and captures `b3_replay_8ticks.json`, then performs a bit-for-bit comparison.

## 3. Actual Browser Replay Certification Results
| Metric | Reference (`b3_reference_8ticks`) | Replay (`b3_replay_8ticks`) | Comparison |
| :--- | :--- | :--- | :--- |
| Authoritative Ticks (`tick_entry`) | `8` | `8` | **EXACT MATCH** |
| Committed States (`state_commit`) | `9` | `9` | **EXACT MATCH** (all 9 commits bit-for-bit identical) |
| Random Draws (`randomDraws`) | `910` | `910` | **EXACT MATCH** (`randomExact: true`) |
| Clock Reads (`clockReads`) | `36` | `36` | **EXACT MATCH** (`clockExact: true`) |
| Final Authoritative State | Complete | Complete | **EXACT MATCH** (`finalStateExact: true`) |
| First Divergence | — | — | **`null` (0 divergences)** |
| Runtime | `1,919 ms` | `1,569 ms` | `3.49 s` cumulative (< 90s cap) |
| Retained Size | `181,933` bytes | `181,930` bytes | `355 KiB` (< 4 MiB cap) |
| SHA-256 | `071e66e55b7b2cb143485fcafd02542316cf9379d67e3285c683f70b2d0c6b07` | `3fed877307f87a1df8737d50589f057ce044027f6bc49a9743f5369345002fdc` | Diff is solely the 3-byte `scenarioId` length (`reference` vs `replay`) |
