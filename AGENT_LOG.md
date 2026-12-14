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

## 2026-12-14 Exercise 3 — Slice 2 (AC-2, AC-3, AC-4, AC-5)
- **Author:** Drafted with Gemini (AI assistant), applied, reviewed, and verified locally by Boris Ivanov (`54cd64a`).
- **Scope note:** Expanded beyond the original AC-3/AC-4 plan to include AC-2 (capacity), AC-5 (organizer permissions), edit/cancel routes, and the remaining two UI screens (`create.html`, `session-detail.html`) in a single commit. Future slices will be split into smaller commits with the plan logged beforehand.
- **Rule review against `SPEC.md`:**
  - **AC-2 (capacity):** `joinSession` in `src/services/sessions.mjs` checks `session.capacity - session.registered_count <= 0` and throws `409` (`"This session is full"`) before inserting into `registrations`.
  - **AC-3 (group clash):** `scheduleSession` and `editSession` compare `[start, end)` against existing sessions in the same group via `timesOverlap` (`startA < endB && startB < endA`) and throw `409` before writing to `sessions`.
  - **AC-4 (member clash):** `joinSession` checks `timesOverlap` against all sessions returned by `listSessionsForUser(userId)` and throws `409` before inserting into `registrations`.
  - **AC-5 (organizer permissions):** `getSessionDetail` only attaches `registrations` when `row.organizer_id === userId`. `scheduleSession`, `editSession`, and `cancelSession` throw `403` if `organizer_id !== userId`.
- **Known gap identified in review:** The overlap and capacity checks run in JavaScript before the `INSERT`, not inside a database transaction (`BEGIN IMMEDIATE` / serializable transaction), so two concurrent requests could both pass the check before either writes. Documented in `SPEC.md`.
- **Checkpoint:** `npm test` passed 8/8 (`tests/slice1.test.js` + `tests/sessions.test.js`).