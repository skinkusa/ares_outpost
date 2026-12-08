# MGL-ARES-001B.2 — Replay & Parity Report

## 1. Classification of Verification Evidence
| Test Suite | Classification | Result |
| :--- | :--- | :--- |
| `src/engine/parity.test.ts` (SHA-256 checks) | Evidence integrity | **PASS** |
| `src/engine/parity.test.ts` (construction, commands, snapshot) | Component & state round-trip correctness | **PASS** |
| `src/engine/replay-and-continuation.test.ts` (Gate 1 replay) | Replay input integrity (`MISSING_INPUT`, `REORDERED_SITE`, `UNCONSUMED_INPUT`) | **PASS** |
| `src/engine/replay-and-continuation.test.ts` (5-tick continuation) | Multi-tick internal snapshot continuation parity (Run A vs. Snapshot/Restore Run B from `r1` state) | **PASS** (exact `deepStrictEqual` at all 5 ticks) |
| `src/lab/observability.test.ts` | Disabled-mode safety & instrumentation unit tests | **PASS** |
| `tsc --noEmit` + `vite build` | Type safety & browser bundle | **PASS** (156ms) |

## 2. Explicit Limitations
- Browser `localStorage` continuation (`colonySave.ts`) and full end-to-end browser-vs-headless replay of weather, harvester, and resource-delta ticks remain uncertified until the remaining `App.tsx` tick body is extracted in `MGL-ARES-001B.3`.
