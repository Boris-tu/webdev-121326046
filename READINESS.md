# Production Readiness Report

## Live URL

- **Production URL:** https://webdev-121326046.onrender.com
- **Health endpoint:** `GET https://webdev-121326046.onrender.com/health` → `200 {"status":"ok"}`
- **Database:** Neon Serverless Postgres (`eu-central-1`, Frankfurt) connected via `DATABASE_URL` (`pg` connection pool with TLS).
- **How I checked:** Ran `curl -sS https://webdev-121326046.onrender.com/health`, signed in with a test account created locally during initial verification, removed the seeded demo account from Neon production, completed the live Google OAuth 2.0 flow (`/auth/google` → Google account prompt → `/auth/google/callback`), and queried `GET /api/sessions` with the returned `HttpOnly` session cookie to confirm Postgres migrations (`0001_init.sql`) and user/session data persisted across requests.

## Environment variables

| Variable | Required | Purpose | Where configured |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | Set to `production` on Render (enables `secure` session cookies and disables automatic demo seeding). | Render Environment Variables |
| `PORT` | Auto | Listening port injected by Render (`10000` in production, defaults to `3000` locally). | Render runtime |
| `DATABASE_URL` | Yes | Neon Postgres connection string (`postgresql://...?sslmode=require`). When unset, falls back to local SQLite (`database.db` or `:memory:` in tests). | Render Environment Variables |
| `SESSION_SECRET` | Yes | Secret key used by `express-session` to sign session cookies. | Render Environment Variables |
| `SEED_DEMO` | Optional | Unset / `false` in production; only seeds a local non-production database when `NODE_ENV !== 'production'`. | Local `.env` only |
| `DEMO_PASSWORD` | Optional | Optional local dev password for seeding; if omitted, `src/data/db.mjs` generates a random password via `crypto.randomBytes`. | Local `.env` only |
| `GEMINI_API_KEY` | Optional | Google Gemini API key for `/api/sessions/:id/agenda`. Falls back to deterministic agenda generation when unset or unavailable. | Render Environment Variables |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth 2.0 client ID for `/auth/google` (configured in production on Render). | Render Environment Variables |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth 2.0 client secret for `/auth/google/callback` (configured in production on Render). | Render Environment Variables |
| `GOOGLE_REDIRECT_URI` | Optional | Explicit OAuth callback URL (`https://webdev-121326046.onrender.com/auth/google/callback`, configured in production on Render). | Render Environment Variables |

- **How I checked:** Verified `.env` is excluded by `.gitignore` and absent from `git status`, `.env.example` documents every variable with placeholder values, and Render booted cleanly using the configured environment variables.

## What happens when things fail

- **Neon Postgres unreachable or query error:** `pg` rejects the query promise, Express route `try/catch` blocks pass unexpected errors to `handleError` (`src/routes/sessions.mjs`), which logs the server error and returns a clean `500 {"error":"Internal server error"}` JSON payload instead of crashing the container or leaking stack traces.
- **Gemini API timeout, 429 rate limit, or outage:** `generateSessionAgenda` (`src/services/agenda.mjs`) enforces an `AbortSignal.timeout(5000)` and catches any non-2xx HTTP response, network error, or malformed JSON output, returning HTTP `200` with a deterministic 3-block study agenda and `notice: "Fallback agenda used (AI provider unavailable or timed out)"`.
- **Google OAuth outage or unconfigured credentials:** `/auth/google` returns `503 Google sign-in is not configured` when credentials are missing, and `/auth/google/callback` catches token/userinfo failures with `502` while local email/password login remains operational.
- **Render free-tier cold start:** After ~15 minutes of inactivity, Render spins down the container; the next HTTP request takes about 20–40 seconds to wake the container and reconnect the `pg` pool to Neon before serving `/health` or `/login`.
- **How I checked:** Verified timeout and HTTP error branches in `tests/agenda.test.js` and `tests/services-coverage.test.js`, OAuth 502/503 branches in `tests/routes.test.js`, and cold-start wake-up plus live OAuth callback on `https://webdev-121326046.onrender.com`.

## The four states of one screen

Screen examined: **Upcoming Study Sessions (`/sessions` in `public/sessions.html`)**

1. **Loading:** Initial HTML renders `<ul id="sessions-list" class="card-list" aria-live="polite"><li>Loading upcoming sessions...</li></ul>` immediately on first paint while `fetch('/api/sessions')` is in flight.
2. **Empty:** When `GET /api/sessions` returns `[]` (no future sessions), the list renders `"No upcoming sessions yet. Select \"+ Create Group / Session\" above to schedule one."`
3. **Error:** If `GET /api/sessions` fails with a non-OK status or network error, `#error-banner` (`role="alert"`) renders a readable message (`"Could not load upcoming sessions. Please refresh the page."`) without raw JSON or stack traces; `401` redirects cleanly to `/login`.
4. **Success:** Renders each upcoming session card with group title, localized start/end window, and live `free_places` count linking to `/sessions/:id`.
- **How I checked:** Verified all four states in Chrome DevTools (using network throttling for Loading, an empty DB for Empty, request blocking for Error, and live Neon data for Success); see `docs/UI.md`.

## The request waterfall

Opening `/sessions` on a warm instance produces the following network requests:

1. `GET /sessions` (`200 text/html`, ~3.2 KB) — Express serves `public/sessions.html` after checking `req.session.user` in memory.
2. `GET /styles.css` (`200 text/css`, ~3.3 KB) — Loaded in `<head>` in parallel with HTML parsing.
3. `GET /api/sessions` (`200 application/json`, ~220 B) — Triggered by `loadSessions()` on script execution; runs one `SELECT ... LEFT JOIN registrations ... GROUP BY s.id, g.id` query against Neon Postgres (~15–35 ms from Frankfurt Render to Frankfurt Neon).
- **How I checked:** Measured in Chrome DevTools Network panel with cache disabled on `https://webdev-121326046.onrender.com/sessions`.

## Security basics checked

- **Authentication & session cookies:** Passwords are hashed with `bcrypt` (cost factor 10, not stored or returned in API responses). Session cookies are configured in `src/index.mjs` with `httpOnly: true`, `sameSite: 'lax'`, `secure: true` in production behind `app.set('trust proxy', 1)`, and destroyed server-side on `POST /logout`.
- **OAuth CSRF protection & account linking:** `/auth/google` generates a 128-bit `crypto.randomBytes(16)` `state` parameter stored in the server session and verified on `/auth/google/callback`; unverified Google emails (`email_verified !== true`) are rejected with `403` before account linking.
- **Authorization & SQL injection prevention:** Organizer-only operations (`scheduleSession`, `editSession`, `cancelSession`) enforce `organizer_id === userId` in `src/services/sessions.mjs` (`403` otherwise). Every SQL query in `src/data/access.mjs` uses parameterized placeholders (`?` / `$1, $2`).
- **Secrets hygiene:** `.env` is gitignored and verified absent by `checks/ex4.mjs`; production secrets live exclusively in Render environment variables, and no hardcoded passwords remain in `src/`.
- **How I checked:** Audited `src/index.mjs`, `src/data/db.mjs`, `src/routes/auth.mjs`, `src/services/auth.mjs`, `src/services/sessions.mjs`, and `src/data/access.mjs`, and verified cookie flags (`HttpOnly; Secure; SameSite=Lax`) via `curl -I`.

## Known gaps, ranked by risk

1. **High — In-memory `express-session` store (`MemoryStore`):** Sessions are stored in Node process memory, so a Render restart or horizontal scale-out logs active users out and leaks memory over long uptimes. *Mitigation:* Replace `MemoryStore` with `connect-pg-simple` backed by the existing Neon Postgres pool.
2. **Medium — No self-service local sign-up or password reset:** The demo seed account was removed from production, so new production users sign in via Google OAuth (`/auth/google`), while users who opt out of Google have no self-service registration or password-reset screen. *Mitigation:* Add a `POST /register` endpoint and email-based password reset flow.
3. **Medium — No rate limiting on `/login` or `/api/sessions/:id/agenda`:** An automated client could brute-force local passwords or exhaust Gemini API quota. *Mitigation:* Add `express-rate-limit` on `/login` and `/api/sessions/:id/agenda`.
4. **Medium — HTML escaping in client-side `innerHTML` templates:** `public/create.html` and `public/session-detail.html` interpolate group titles and AI agenda fields into `innerHTML`. *Mitigation:* Switch to `document.createElement` + `textContent` across all client renderers.
5. **Low — No UI form for editing an existing session:** `PUT /api/sessions/:id` is implemented and covered by service tests, but `public/session-detail.html` currently exposes Join, Leave, and Cancel buttons without an inline Edit form.
6. **Low — Former demo credentials in earlier Git history:** Earlier commits on `main` (prior to `be0c025`) contained a hardcoded local demo seed password. History was intentionally left unrewritten because the seeded `test@example.com` user and all related rows were deleted from the production Neon database, `NODE_ENV=production` disables automatic seeding, and current `HEAD` requires `DEMO_PASSWORD` or generates a random password—so the historical credentials no longer open any account. *Mitigation:* Keep `test@example.com` removed from production and avoid force-pushing rewritten history.
- **How I checked:** Reviewed production startup logs on Render (`connect.session() MemoryStore` warning), audited `public/*.html`, `src/routes/`, and `git log`, and verified `SELECT email FROM users;` in Neon returns only `fragilevaca@gmail.com`.

## The model feature in production

- **Feature & provider:** Study session agenda generator (`POST /api/sessions/:id/agenda` in `src/services/agenda.mjs`), calling Google Gemini (`gemini-2.5-flash` via `generativelanguage.googleapis.com`).
- **What data leaves the app:** Only the study group title (`session.group_title`), calculated session duration in minutes, and the user's optional `goal_notes` text are sent to Google's API. User emails, user IDs, passwords, session cookies, and attendee lists stay on the server.
- **Cost per call:** Based on Google AI Gemini API pricing checked on **2026-12-14** for `gemini-2.5-flash` ($0.15 per 1M input tokens, $0.60 per 1M output tokens), one agenda request uses ~120 input tokens and ~180 output tokens, costing approximately **$0.00013 (~0.013 cents)** per request (or **$0.00** on the Gemini API free tier).
- **Behavior when provider is down or slow:** Enforces a 5-second timeout (`AbortSignal.timeout(5000)`). On timeout, HTTP 429/5xx, missing key, or invalid JSON, `generateSessionAgenda` falls back deterministically to a 3-part agenda (`Review & Warm-up`, `Core Practice`, `Wrap-up & Next Steps`) with an explicit fallback notice so the page stays usable.
- **How I checked:** Inspected `src/services/agenda.mjs`, verified outbound payload structure in `tests/agenda.test.js`, and tested fallback mode on the live deployment.

## The MCP server in production

- **Deployment model:** `mcp-server/server.js` runs as a local stdio JSON-RPC 2.0 server (`npm run mcp`), sharing the exact same `src/services/auth.mjs` and `src/services/sessions.mjs` service layer and database (`DATABASE_URL` when pointed at Neon, or local SQLite).
- **Who may call MCP tools and what that grants:**
  - Read-only course tools (`find_lecture`, `search_lectures`) require no credentials and only read static `mcp-server/lectures.json`.
  - Stateful study-group tools (`upcoming_sessions`, `my_sessions`, `join_session`, `cancel_session`) require valid user credentials (`email` and `password` arguments or `MCP_USER_EMAIL` / `MCP_USER_PASSWORD` environment variables) verified via `authenticateLocal` (`bcrypt.compare`). Once authenticated, the tool executes strictly as that user (`user.id`), inheriting all service-layer rules: capacity limits, time-overlap rejection, and organizer-only permission on `cancel_session`.
- **How I checked:** Ran `node mcp-server/check.mjs -- npm run --silent mcp` (12/12 checks passed) and `tests/mcp.test.js` verifying unauthenticated rejection and organizer-only enforcement over stdio.
