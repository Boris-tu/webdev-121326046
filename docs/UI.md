# UI checklist

"Modern" is not a style. It is a short list of things a user notices when they are
missing: the screen tells you what is happening, you can get through it with a keyboard,
the text is readable, and nothing jumps around while it loads.

## Layout and typography

- [x] **One spacing scale and one type scale.** Sizes come from a small set of design tokens, not from numbers typed where they were needed.
  - how I checked: Defined `--space-1` through `--space-6` and `--text-sm` through `--text-xl` in `public/styles.css` and linked it across `login.html`, `sessions.html`, `create.html`, and `session-detail.html`.
- [x] **Responsive at 380, 768 and 1280 pixels wide.** No horizontal scrollbar, no text running under another element.
  - how I checked: Tested `/login`, `/sessions`, `/create`, and `/sessions/1` in Chrome DevTools Device Toolbar at 380px, 768px, and 1280px widths and confirmed `document.documentElement.scrollWidth <= window.innerWidth` with wrapped navigation and full-width form controls.
- [x] **Nothing jumps while the page loads.** Images and cards reserve their space before their content arrives.
  - how I checked: Set `min-height` on `#sessions-list`, list item cards, `#meta`, and `#agenda-list` in `public/styles.css` so layout height stays stable when `/api/sessions` and `/api/sessions/:id` resolve.

## The four states, on every screen

A screen that only handles "it worked" is a screen that lies to the user on the day it matters.

- [x] **Loading.** Something tells the user the app is working, within about 100 ms.
  - how I checked: Verified initial HTML renders `"Loading upcoming sessions..."` on `/sessions`, `"Loading session..."` on `/sessions/:id`, `"Loading study groups..."` on `/create`, and buttons immediately disable with `"Signing in..."`, `"Creating..."`, `"Scheduling..."`, and `"Generating..."` on submit.
- [x] **Empty.** The screen says what this list is for and what to do next, instead of showing nothing.
  - how I checked: Deleted all upcoming sessions in local dev and verified `/sessions` displays `"No upcoming sessions yet. Select \"+ Create Group / Session\" above to schedule one."`, and an empty group renders `"No members registered yet."`
- [x] **Error.** A sentence a person can read. Never a raw JSON body, never a stack trace, never just "Error".
  - how I checked: Triggered a 409 overlap conflict, a 409 full-session join, a 404 session detail (`/sessions/999`), and an aborted `/api/sessions` fetch in DevTools; each rendered a human-readable sentence inside `.banner.error` or `#title`.
- [x] **Success.** The user can see that what they did took effect, without reloading the page to find out.
  - how I checked: Created a group, scheduled a session, and joined/left a session; verified immediate green `.banner.success` confirmation and updated free-place counts in place without a manual browser reload.

## Keyboard and accessibility

- [x] **The main flow works with the keyboard alone.** Sign in, do the core action, sign out, without touching the mouse.
  - how I checked: Navigated solely with `Tab`, `Shift+Tab`, and `Enter` from `/login` (signed in with the local test account) → `/sessions` → `/sessions/1` → `Join session` → `Sign out` back to `/login`.
- [x] **The focused element is visible.** A `:focus-visible` outline that is not switched off.
  - how I checked: Inspected `public/styles.css` (`:focus-visible { outline: 3px solid var(--color-focus); outline-offset: 2px; }`) and tabbed through every interactive link, input, select, and button across all 4 pages.
- [x] **Text contrast is at least 4.5:1.** Name the tool you measured with.
  - how I checked: Checked with Chrome DevTools CSS Overview / Accessibility contrast inspector: body text `#111827` on `#ffffff` is 17.7:1, primary button `#ffffff` on `#0b57d0` is 6.7:1, and muted text `#4b5563` on `#ffffff` is 7.5:1.
- [x] **Every input has a label** a screen reader reads, not just placeholder text.
  - how I checked: Verified every `<input>` and `<select>` (`#email`, `#password`, `#group-title`, `#group-select`, `#start-time`, `#end-time`, `#capacity`, `#goal-notes`) has a matching `<label for="...">` and checked the Chrome DevTools Accessibility tree.
- [x] **The page has a correct `<title>` and `lang`.**
  - how I checked: Verified `<html lang="en">` and unique `<title>` tags (`Sign In — Study Groups`, `Upcoming Sessions — Study Groups`, `Create Group & Session — Study Groups`, `Session Details — Study Groups`) on all 4 pages.
- [x] **Touch targets are at least 44 pixels.**
  - how I checked: Set `min-height: 44px; min-width: 44px;` on `button`, `input`, `select`, and `a` in `public/styles.css` and verified rendered bounding boxes in DevTools Computed styles.

## The model feature

- [x] **It shows that it is thinking.** A model call is slow and a free service may have been asleep; a frozen button is the worst possible answer.
  - how I checked: Clicked `"Generate suggested agenda"` on `/sessions/1` and verified the button immediately disables (`"Generating..."`) while `#agenda-note` shows `"Generating suggestion..."`.
- [x] **It shows when it failed,** and the rest of the screen still works.
  - how I checked: Tested without `GEMINI_API_KEY` (and with an invalid key) and verified `#agenda-note` displays `"Suggested draft (Fallback agenda used (AI key not configured))"` while the deterministic 3-part agenda renders and Join/Leave/Cancel controls continue working normally.
- [x] **The user can tell the model's suggestion from a fact.** It is labelled as a suggestion, not presented as data the app knows.
  - how I checked: Verified the section heading reads `"Suggested Study Agenda (AI)"`, includes the helper note `"Generated suggestions are starting points and may need review for your group."`, and prefixes output with `"AI-generated suggestion:"` or `"Suggested draft (...)"`.

## Decisions

- [x] **Dark mode, or a written decision not to have one.**
  - what I decided and why: Decided not to ship a dark theme in this release and instead standardized on a single high-contrast light token set in `public/styles.css` (`#111827` on `#ffffff` / `#f8fafc`). Maintaining a second palette would double contrast verification across status banners and form controls without adding core study-group functionality, though the CSS variables in `:root` make adding `prefers-color-scheme: dark` straightforward later.

## Evidence

- [Live deployment on Render](https://webdev-121326046.onrender.com)
- ![Sessions list states (loading, empty, error, success)](screenshots/sessions-states.png)
- ![Session detail and AI suggested agenda thinking and fallback states](screenshots/session-detail-ai.png)