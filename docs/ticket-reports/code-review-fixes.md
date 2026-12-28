# Code Review Fixes — Architectural Work Report

## Context

This branch (`fix/code-review`) resolves all six findings raised by the two-axis (Spec + Standards) code review against `feat/calorie-calculator`, strengthening offline resilience, AI network fault tolerance, backup restore semantics, test determinism, and UI/API module cohesion without altering the app's zero-backend, local-first PWA architecture.

## Architectural Changes

### 1. Bounded AI Network Execution & Shared Proxy Error Boundary (`src/api/`)
- **Timeout isolation at the API client seam**: Both `recognizeFoodWithAi` and `recalculateDraft` now route through a single `requestAiItems` pipeline in `src/api/recognitionClient.ts` that wraps each `/api` proxy call in an internal `AbortController` linked to any external caller `AbortSignal` and a configurable timeout (default `60_000` ms).
- **Clear failure semantics**: Timeout aborts are explicitly distinguished from user-initiated cancellations so timeouts surface as recoverable inline errors while preserving uploaded photo/text or draft state, whereas manual cancellation retains `aborted` status behavior.
- **Single proxy error contract**: `ProxyErrorEnvelope` and `parseProxyErrorEnvelope` are centralized in `src/api/byokClient.ts` and reused by `src/api/recognitionClient.ts`, eliminating duplicated HTTP error-envelope parsing across `/api` callers.

### 2. True First-Visit Offline Precaching & Single Source of Truth for SW Policy (`public/sw.js`, `src/pwa-offline.test.tsx`)
- **Asset bundle precaching**: `public/sw.js` now parses `/index.html` during `install` to discover and precache same-origin `<script src>` and `<link href>` bundles (e.g., Vite's hashed `/assets/*.js` and `/assets/*.css`), ensuring offline launch works immediately after a first visit while maintaining strict network-only exclusion for `/api` and cross-origin requests.
- **Eliminated policy drift**: The runtime-unused TypeScript mirror `src/pwa/swPolicy.ts` was removed. `src/pwa-offline.test.tsx` now evaluates `public/sw.js` directly in a minimal Service Worker global harness, verifying real `install`, `activate`, and `fetch` listeners against `/api`, `/index.html`, and `/assets/*`.

### 3. Read-Only Default Daily Target Semantics for Merge Restore (`src/storage/db.ts`)
- **Explicit persistence invariant**: `getDailyTarget()` no longer persists `DEFAULT_DAILY_TARGET` as a side effect when `KEY_DAILY_TARGET` is absent from IndexedDB `settings`. `KEY_DAILY_TARGET` is now written only when explicitly saved by the user or restored from backup.
- **Correct merge-restore behavior**: On a fresh device (after normal app mount), importing a backup in `merge` mode now restores the backup's `dailyTarget`, while devices with an explicitly saved custom `dailyTarget` continue to preserve their local target during merge.

### 4. Food-Item Form Cohesion & Draft Editor Decomposition (`src/ui/`)
- **Shared food-item state & UI primitives**: Extracted `src/ui/foodItemForm.ts` (blank item creation, non-negative number parsing, field/nutrition updates, submission cleanup, unsaved-content detection) and `src/ui/FoodItemEditorCard.tsx`, shared by both `DraftEditorModal` and `MealDetailModal`.
- **Single-responsibility draft subcomponents**: Extracted `src/ui/PortionScaleControls.tsx` (reused for both whole-draft and per-item scaling) and `src/ui/DraftRecalcPanel.tsx` (AI recalculation input, loading/cancel, and status/error feedback) out of `DraftEditorModal.tsx`, reducing its scope to draft lifecycle orchestration.

### 5. Deterministic Async Test Assertions (`src/byok-settings.test.tsx`)
- Replaced synchronous `getByRole('status')` assertions following asynchronous IndexedDB save actions with `await findByRole('status')` to eliminate timing-dependent test flakiness.
