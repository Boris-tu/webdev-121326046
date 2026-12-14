# Agent log

One entry per agent session, newest at the bottom. Be honest: what went wrong is the useful part.

<!-- Copy this block for each session:

## YYYY-MM-DD · <short title>
- Goal:
- Delegated:
- Checkpoints:
- Went wrong:
- Changed by hand:

-->

## 2026-12-13 · Exercise 1 — Connect Gemini CLI to MCP server

- **Goal:** Connect Gemini CLI to the hand-written MCP server.
- **Delegated:** Answering a question about lecture 7 via the MCP tool.
- **Checkpoint:** Verified the `find_lecture` tool call and its response.
- **Went wrong:** Nothing so far.

## 2026-12-13 · Exercise 2 — Slice 1 (Sign-in & upcoming sessions list)

- **Goal:** Implement local sign-in and the database-backed upcoming sessions list (AC-1, AC-9, AC-10, AC-11).
- **Delegated:** Implementation plan and code for Slice 1.
- **Changed in review:**
  - Renamed `src/data/db.js` to `src/data/db.mjs` instead of adding `"type": "module"` to `package.json`, keeping `mcp-server/server.js` intact, and recorded the decision in `SPEC.md`.
  - Changed the seed guard in `src/data/db.mjs` from `!== 'production'` to an explicit allowlist (`['development', 'test'].includes(process.env.NODE_ENV)`).
  - Replaced `src/data/schema.sql` with numbered migrations, split into `migrations/sqlite/0001_init.sql` and `migrations/postgres/0001_init.sql` for primary-key portability (`INTEGER PRIMARY KEY` vs `GENERATED ALWAYS AS IDENTITY`).
  - Renamed `groups` to `study_groups` to avoid Postgres reserved-word conflicts.
  - Removed unrequested `users.name` and `sessions.location_or_link` columns.
  - Added `ON DELETE CASCADE` on `registrations.session_id` and `CHECK (capacity > 0)` / `CHECK (end_time > start_time)` constraints on `sessions`.
  - Dropped `/logout` as unrequested scope for Slice 1.
  - Added an automated test for AC-1 (past sessions must not appear).
  - Required automated tests with criterion IDs in test titles (`AC-1`, `AC-9`, `AC-10`, `AC-11`), including an automated DB-delete test for AC-11, and wired `package.json` so `npm test` runs `node --test tests/slice1.test.js`.
  - Added `SESSION_SECRET` with a placeholder value to `.env.example`.
  - Confirmed route handlers only parse requests and map service results to status codes, keeping all rules in `src/services/`.
- **Checkpoint:** Passed. `npm test` runs 4/4 automated tests (`AC-1`, `AC-9`, `AC-10`, `AC-11`) in `tests/slice1.test.js`; `mcp-server` remains 12/12.
- **Went wrong:** Gemini CLI hit its daily free-tier quota limit during Step 1. Wrote the data access layer, services, Express routes, HTML screens, and `tests/slice1.test.js` by hand to finish Slice 1.

## 2026-12-14 · Exercise 3 — Slice 2 (AC-2, AC-3, AC-4, AC-5)

- **Author:** Code drafted with Gemini, then reviewed, applied, and tested locally by me (`54cd64a`).
- **Commit history note:** Commit `54cd64a` was way too big (881 lines covering multiple ACs and screens at once) instead of one small commit per working step. I am leaving git history as-is rather than rewriting it, and for the rest of Exercise 3 (Google Auth, AI agenda, MCP tools) I will log the plan here first and split the work into small commits.
- **What the agent did that I did not ask for:**
  - Expanded Slice 2 past AC-3 and AC-4 to also build AC-2 (capacity), AC-5 (organizer permissions), edit/cancel routes, and two new HTML pages (`public/create.html` and `public/session-detail.html`).
  - Added a "Generate suggested agenda" button and a `/api/sessions/:id/agenda` fetch call inside `public/session-detail.html` before the AI agenda feature (AC-7) was even implemented.
  - Bundled all 881 lines into a single commit (`54cd64a`) instead of breaking the work into small per-step commits.
- **My review of the rules against `SPEC.md`:**
  - **AC-2 (capacity):** Before adding a registration, `joinSession` subtracts `registered_count` from `capacity`. If it's `0` or less, it stops with a `409` (`"This session is full"`) and doesn't touch the database.
  - **AC-3 (group overlap):** Both `scheduleSession` and `editSession` pull all existing sessions for that group (excluding the current session when editing) and check `startA < endB && startB < endA`. If any time window overlaps, they throw a `409` so no row gets saved. Back-to-back sessions are allowed because of the strict `<`.
  - **AC-4 (member overlap):** When a user tries to join, `joinSession` fetches the sessions they are already signed up for and runs the same overlap check. If there is a clash, it returns `409` and leaves `registrations` unchanged.
  - **AC-5 (organizer permissions):** `getSessionDetail` checks if the logged-in user matches the group's `organizer_id` and only includes the `registrations` list if they do. `scheduleSession`, `editSession`, and `cancelSession` all check `organizer_id` and return `403` if a regular member tries to call them.
- **Known gap found in review:** The capacity and overlap checks run in JS before the `INSERT`, not inside a database transaction. If two requests hit the server at the exact same time, both could pass the check before either writes. I noted this in `SPEC.md`.
- **Checkpoint:** `npm test` passed 8/8 (`tests/slice1.test.js` and `tests/sessions.test.js`).

## 2026-12-14 · Exercise 3 — Slice 3 (AI Study Agenda — AC-7)

- **Plan:**
  1. Add `src/services/agenda.mjs` to generate a suggested study agenda using Gemini (`generativelanguage.googleapis.com`) with an `AbortSignal.timeout` and a deterministic fallback (10% review / 70% core work / 20% wrap-up) when the key is missing, the call fails, or the request times out.
  2. Add `POST /api/sessions/:id/agenda` in `src/routes/sessions.mjs` (auth-protected; delegates directly to the service with no model code in the route).
  3. Add `tests/agenda.test.js` testing `AC-7` with an injected fake `fetch` client (both valid Gemini output and timeout/error fallback, zero real network calls) and update `SPEC.md` traceability.
- **Changed in review:** Removed a duplicate `router.delete('/api/sessions/:id')` route that got pasted into `src/routes/sessions.mjs` when wiring the agenda endpoint. Confirmed no model call lives in `src/routes/` and verified all three `AC-7` tests pass with a fake `fetch` client (parsed Gemini JSON, timeout/error fallback, and missing-key fallback).
- **Checkpoint:** `npm test` passed 11/11; `checks/ex3.mjs` reached 14/18.

## 2026-12-14 · Exercise 3 — Slice 4 (MCP Server Tools — AC-8)

- **Plan:**
  1. Add `upcoming_sessions`, `my_sessions`, `join_session`, and `cancel_session` to `mcp-server/server.js` while keeping `find_lecture` and `search_lectures` intact.
  2. Route every project tool through `src/services/auth.mjs` (to authenticate the caller) and `src/services/sessions.mjs` (so the MCP server enforces the exact same capacity, overlap, and organizer rules as the HTTP API with zero SQL in `mcp-server/`).
  3. Redirect `console.log` to `stderr` inside `mcp-server/server.js` so database migration logs never corrupt the JSON-RPC `stdout` stream.
  4. Add `tests/mcp.test.js` covering `AC-8` (tool calls over stdio, caller auth, and shared service-layer rule enforcement) and update `SPEC.md` traceability.
- **Changed in review:** Verified `console.log` redirection keeps `stdout` strictly JSON-RPC (`mcp-server/check.mjs` passed 12/12) and confirmed `mcp-server/server.js` has no direct database queries and reuses `src/services/auth.mjs` and `src/services/sessions.mjs`.
- **Checkpoint:** `npm test` passed 12/12; `checks/ex3.mjs` reached 17/18; `mcp-server/check.mjs` passed 12/12.

## 2026-12-14 · Exercise 3 — Slice 5 (Google OAuth & Account Linking — AC-6)

- **Plan:**
  1. Add server-side Google OAuth helpers (`getGoogleAuthUrl`, `exchangeGoogleCode`, `authenticateGoogleProfile`) in `src/services/auth.mjs` using `AbortSignal.timeout(5000)`, linking verified Google emails to existing local accounts without creating a duplicate row, and rejecting unverified emails (`403`).
  2. Add `GET /auth/google` and `GET /auth/google/callback` (with CSRF `state` verification) in `src/routes/auth.mjs` and a "Sign in with Google" link in `public/login.html`.
  3. Add `tests/auth-google.test.js` covering `AC-6` (account linking, unverified rejection, Google-only user with `NULL` password hash, and fake-`fetch` code exchange) and update `SPEC.md` traceability.
- **Changed in review:** Verified `AC-6` links a verified Google email to the existing local user row without creating a second row, rejects unverified emails with `403`, keeps `password_hash` as `NULL` for Google-only users, and passes code-exchange tests with a fake `fetch` client.
- **Checkpoint:** `npm test` passed 16/16; `checks/ex3.mjs` passed 18/18; `mcp-server/check.mjs` passed 12/12.