# Study Groups

<!-- Exercise 2. Write the non-goals first. Every acceptance criterion must be checkable in under a minute.
     Keep these headings exactly as they are: the self-checks look for them by name.
     The full target is on the course site under Resources → The course project. -->

## Project option
Study groups.

## Goals
- A member signs in, browses study groups and upcoming sessions, and joins one that has free places and does not clash with their schedule.
- An organizer creates a study group, schedules time-boxed sessions without group clashes, and sees who registered for each session.
- A member or organizer can generate a suggested study agenda for a session using an AI model with a reliable fallback.

## Non-goals
- No real-time chat, video calls, or file/notes sharing inside study groups.
- No external calendar sync (Google Calendar/iCal) or email/push notifications.
- No mobile app: one web UI that also works on a phone screen and with a keyboard alone.

## Constraints
- Node with Express, SQLite locally and PostgreSQL (Neon) in production, with plain HTML, CSS, and JavaScript in the UI.
- Passwords are stored only as a bcrypt hash, never as readable text.
- Strict layering: HTTP routes and MCP tools call the same service functions; only the data-access layer executes SQL.
- Application ES modules under `src/` use the `.mjs` extension (starting with `src/data/db.mjs`) rather than adding `"type": "module"` to `package.json`, so CommonJS scripts like `mcp-server/server.js` continue to run without changes.
- Database migrations are maintained in parallel folders (`migrations/sqlite/` and `migrations/postgres/`) with identical tables and constraints to handle primary-key syntax differences between SQLite and Postgres.
- Deleting a session cascades to its registrations (`ON DELETE CASCADE` on `registrations.session_id`) so AC-11 session deletion succeeds without foreign-key errors, accepting that associated sign-up records are removed with the session.
- `users.password_hash` is nullable to support Google-only accounts, but the authentication service must require a non-null password hash for every local sign-in.

## The model feature
- Model: Gemini 2.5 Flash, text, called from `services/agenda.js` and nowhere else.
- Input: the study group topic, session duration in minutes, and optional goal notes—never any member's email or personal data.
- Output: a suggested time-boxed study agenda, clearly labelled as a suggestion and validated against the session's duration.
- When it fails: no key, a timeout (`AbortSignal.timeout`), or a 429 rate limit all return a deterministic fallback template (Intro 10%, Core Practice 70%, Review 20%) with a readable note saying the AI service is unavailable, while the rest of the screen keeps working.

## Auth
- Local: e-mail and password, stored as a bcrypt hash, with an HTTP-only session cookie.
- Provider: Sign in with Google, using the authorization-code flow on the server.
- Linking: matched on Google's account id or verified email. An address Google has not marked as verified is never linked to an existing local account.

## MCP tools
| Tool | What it does | Who may call it |
| --- | --- | --- |
| `upcoming_sessions` | Lists upcoming study sessions with their group name, time window, and free places left | anyone |
| `my_sessions` | Lists the upcoming study sessions the signed-in member is currently registered for | the token's owner |
| `join_session` | Registers the member for a session, enforcing capacity and both group and member clash rules | the token's owner |
| `cancel_session` | Cancels an existing study session and frees all registrations for that group | the group's organizer |

## UI
Plain HTML, CSS, and vanilla JavaScript. Four screens: sign in, the list of study groups and upcoming sessions, one session's detail view with join/leave and AI agenda suggestion, and create group/session. The checklist is in `docs/UI.md`.

## Architecture
<!-- Exercise 3. One request traced through every layer, naming the file for each one, plus one place where your own code does not match this layering. -->

### Request trace: `POST /api/sessions/:id/join`
1. **UI (`public/session-detail.html`):** When a signed-in member clicks **Join session**, the page sends `POST /api/sessions/:id/join` with the session cookie.
2. **App entry & middleware (`src/index.mjs`):** Express parses the request body, `express-session` restores `req.session.user` from the cookie, and the router forwards `/api/sessions/:id/join` to `src/routes/sessions.mjs`.
3. **HTTP route (`src/routes/sessions.mjs`):** `requireApiAuth` checks `req.session.user` (returning `401` if missing). The handler parses `Number(req.params.id)`, passes `(sessionId, req.session.user.id)` to `joinSession` in the service layer, and converts any `ServiceError` into its HTTP status and JSON `{ error }` response.
4. **Service layer (`src/services/sessions.mjs`):** `joinSession` enforces all business rules—checking that the session exists (`404`), the member is not already registered (`409`), `capacity - registered_count > 0` (`409`, AC-2), and the session does not overlap any session the member is already registered for (`409`, AC-4)—before asking the data layer to insert the registration and returning the updated session.
5. **Data access layer (`src/data/access.mjs` & `src/data/db.mjs`):** Runs the parameterized SQL queries (`findSessionById`, `findRegistration`, `listSessionsForUser`, `createRegistration`) against the `better-sqlite3` database initialized by `db.mjs`.

### Where the code departs from strict layering
- `src/services/sessions.mjs` defines `ServiceError(status, message)` with HTTP status codes (`400`, `403`, `404`, `409`) directly inside the service layer instead of throwing transport-agnostic domain error codes that `src/routes/` maps to HTTP statuses.
- In automated tests (`tests/slice1.test.js` and `tests/sessions.test.js`), tests import `src/data/access.mjs` directly (bypassing the service/HTTP layers) to verify database counts and run `deleteSessionById` for AC-11.

## Acceptance criteria
<!-- Every criterion carries an id. A test proves it by naming that id in its title, for example
     test('AC-3 a booking that overlaps another is refused with 409', ...).
     Say who acts, what they see, and what must be true in the database. -->
- [AC-1] A signed-in member who opens `/sessions` sees only upcoming sessions whose start time is in the future.
- [AC-2] A member who tries to join a session with no free places sees "This session is full" (HTTP 409), and no new row appears in `registrations`.
- [AC-3] An organizer who tries to schedule a session that overlaps an existing session in the same group gets HTTP 409 with a readable clash message, and no new row appears in `sessions`.
- [AC-4] A member who tries to join a session that overlaps another session they are already registered for gets HTTP 409 with a readable clash message, and no new row appears in `registrations`.
- [AC-5] An organizer who opens their group's session sees the list of registered members, while a regular member who attempts to edit or cancel that session gets HTTP 403 and `sessions` remains unchanged.
- [AC-6] Signing in with Google using a verified email that already has a password account signs into that same account: no second row appears in `users`.
- [AC-7] With no model key set or when the provider times out, requesting a study agenda returns the deterministic fallback template and shows a readable notice, without breaking the page.
- [AC-8] The MCP tool `join_session` refuses a full or clashing session with the same error message the HTTP API returns, and leaves `registrations` unchanged.

### Slice 1: sign-in and the upcoming sessions list
- [AC-9] A visitor who opens `/sessions` without signing in is redirected to `/login`.
- [AC-10] After signing in with a seeded account, `/sessions` shows the seeded upcoming sessions with their group title, time window, and free places.
- [AC-11] Deleting one session row in the database and reloading `/sessions` removes that session from the screen.

## Traceability
<!-- Filled in from Exercise 3 onward: each AC id, and the test that names it. -->
| Criterion | Test |
| --- | --- |
| AC-1 | `tests/slice1.test.js` — `AC-1 /sessions returns only upcoming sessions whose start time is in the future` |
| AC-2 | `tests/sessions.test.js` — `AC-2 joining a full session returns 409 "This session is full" and leaves registrations unchanged` |
| AC-3 | `tests/sessions.test.js` — `AC-3 scheduling an overlapping session in the same group returns 409 and inserts no row` |
| AC-4 | `tests/sessions.test.js` — `AC-4 joining a session that overlaps another registered session returns 409 and leaves registrations unchanged` |
| AC-5 | `tests/sessions.test.js` — `AC-5 organizer sees registered members; regular member gets 403 on edit/cancel and sessions stay unchanged` |
| AC-6 | `tests/auth-google.test.js` — `AC-6 verified Google email matching an existing password account signs into the same account with no second row in users` |
| AC-7 | `tests/agenda.test.js` — `AC-7 returns parsed AI agenda items using a fake client` & `AC-7 falls back to deterministic agenda when the model times out or fails` |
| AC-8 | `tests/mcp.test.js` — `AC-8 lists project tools and enforces auth + service-layer rules over stdio` |
| AC-9 | `tests/slice1.test.js` — `AC-9 visitor opening /sessions without signing in is redirected to /login` |
| AC-10 | `tests/slice1.test.js` — `AC-10 signed-in member sees seeded upcoming sessions with group title, time window, and free places` |
| AC-11 | `tests/slice1.test.js` — `AC-11 deleting a session row in the database removes it from /api/sessions` |

## Spec vs result
<!-- After the agent builds the slice: which criteria passed, which it missed or reinterpreted, and what you changed in this spec because of it. -->
- **Passed:** AC-1, AC-9, AC-10, and AC-11 all pass via `npm test` (`tests/slice1.test.js`).
- **Missed or reinterpreted:** The agent's initial Slice 1 plan used `schema.sql` instead of a numbered migration, added an unrequested `/logout` route, omitted an explicit past-session check for AC-1, and used `NODE_ENV !== 'production'` as the seed guard.
- **Spec changes made:** Recorded under `## Constraints` that migrations live in parallel `migrations/sqlite/` and `migrations/postgres/` folders, `registrations.session_id` uses `ON DELETE CASCADE`, `users.password_hash` is nullable for Google-only accounts (with local sign-in requiring a non-null hash), and ES modules in `src/` use `.mjs` so `mcp-server/server.js` stays CommonJS.
- **Known concurrency gap (Slice 2):** In `src/services/sessions.mjs`, the capacity check (AC-2) and overlap checks (AC-3, AC-4) read existing rows before inserting outside a database transaction. Under concurrent requests, two callers could pass the check simultaneously before either insert commits; fixing this requires wrapping the check-and-insert in a transaction.