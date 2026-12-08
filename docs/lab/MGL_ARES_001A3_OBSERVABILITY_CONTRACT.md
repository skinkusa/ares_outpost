# MGL-ARES-001A.3 — Observability Contract

## 1. Activation
- Disabled by default (`isResearchCaptureEnabled() === false`).
- Explicit programmatic activation via `enableResearchCapture({ scenarioId, subjectSha, maxEvents })`.
- No player-facing UI controls or public production exposure.

## 2. Evidence Schema (`schemaVersion: 1`)
- `programmeId`: `'MGL-ARES-001A.3'`
- `scenarioId`, `subjectSha`
- `complete: boolean`, `truncated: boolean`, `terminationReason: 'active' | 'stopped' | 'capacity_exceeded' | 'error'`
- `maxEvents`, `totalEventsObserved`
- `randomDraws[]`: `{ seq, siteId, context, value }`
- `clockReads[]`: `{ seq, siteId, context, value }`
- `transitions[]`: `{ seq, kind, payload }` (deep-cloned via `structuredClone`)
- `errors[]`: captured instrumentation errors without crashing gameplay.

## 3. Fail-Closed Integrity
- Any overflow (`totalEventsObserved >= maxEvents`) or serialization error sets `complete = false` and stops recording; incomplete bundles are ineligible for scientific acceptance.
