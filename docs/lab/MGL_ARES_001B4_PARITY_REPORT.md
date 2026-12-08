# MGL-ARES-001B.4 — Behavioural Parity Report

## 1. B.3 Baseline Verification
- `b3_reference_8ticks.json` (`071e66e55b7b2cb143485fcafd02542316cf9379d67e3285c683f70b2d0c6b07`) and `b3_replay_8ticks.json` (`3fed877307f87a1df8737d50589f057ce044027f6bc49a9743f5369345002fdc`) verified verbatim.

## 2. Extracted Browser Build Replay & Test Results
| Check | Scope | Result |
| :--- | :--- | :--- |
| `observability.test.ts` | Disabled-mode safety & instrumentation | **PASS** |
| `parity.test.ts` | Fixture SHA-256, construction, commands, snapshot round-trip | **PASS** |
| `replay-and-continuation.test.ts` | Strict Gate 1 replay + 5-tick internal snapshot continuation | **PASS** |
| `tsc --noEmit` + `vite build` | Type safety & production bundle | **PASS** (278ms) |
| 8-Tick Browser Replay (`docs/lab/evidence/b4/b3_manifest.json`) | Extracted browser build (`randomExact: true` 902/902, `clockExact: true` 35/35, `8/8` ticks, `9/9` commits, `finalStateExact: true`, `firstDivergence: null`) | **PASS** (`3.51s` runtime, `~354 KiB`) |

## 3. Remaining Parity Gaps
- Full headless replay of the remaining `App.tsx` tick body (resource deltas, weather, harvesters, contracts) and browser `localStorage` continuation (`colonySave.ts`) remain pending full tick extraction.
