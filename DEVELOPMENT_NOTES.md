# Development notes

Reference for anyone changing this project. Keep it accurate: update the relevant section rather than adding a new one. The dated history is in `UPDATE_LOG.md`.

## Status

Phases 1 to 3 of the brief are built and tested locally: leagues, goals, check-ins, scoring, tables, fixtures, seasons, cup, awards, achievements, statistics, demo league, installable app.

**Live since 2027-01-01:** https://fantasy-fitness-league-eta.vercel.app (Vercel project `fantasy-fitness-league`, deploys from `main`). Database: Supabase project `rtengcsadibjlpxunvmc`, London. `fantasy-fitness-league.vercel.app` without `-eta` is someone else's site.

**Waiting to go live (2027-01-01):** migration `000600` and everything in the "Playtest and polish" entry of the log are on `feat/ffl-app`, tested locally only. Apply `000600` in the SQL Editor first, run `live_check.sql`, then merge to `main`. The migration was rehearsed on real PostgreSQL over existing accounts: nobody's name changed. It can only be run once.

**Checked live (the first version):** migrations `000100` to `000500`; row level security on all 30 tables, no direct writes, no anonymous access; a full gameweek, tables, outsider access and the demo league through `supabase/live_check.sql`; the `pg_cron` job running; public pages and the redirect to login; sign-up with a real account; the demo league, all signed-in pages and approving a check-in; home on a phone-sized screen.

**Hosting region:** `vercel.json` pins the site to London (`lhr1`), next to the database. Vercel's default is the US, which made pages take 1 to 2.5 seconds instead of 0.3 to 0.6. If the database ever moves, move this too.

**Not checked live:** logging back in, photo and avatar upload, submitting a check-in through the site, a second person joining by invitation, and reset emails. Migrations were run in the SQL Editor, so the Supabase command line has no record of them: run `supabase migration repair --status applied` for each before ever using `db push`.

## Shape of the code

| Where | What |
| --- | --- |
| `supabase/migrations` | The whole backend, in order: `000100` tables, `000200` engine, `000300` public functions, `000400` security and storage, `000500` demo league, `000600` usernames and simultaneous actions |
| `app/(auth)`, `app/auth` | Sign-in pages, email link callback |
| `app/(app)` | Signed-in pages. `layout.tsx` is the shell, `admin/` needs a league administrator |
| `app/api/avatar`, `app/api/photo` | Serve private files after a permission check |
| `lib/data.ts` | All reads. `getViewer()` and `getLeague()` are cached per request |
| `lib/actions` | Server actions. Each one calls a database function through `call()` in `run.ts` |
| `components` | `ui.tsx` and `kit.tsx` are shared pieces, `charts.tsx` holds every chart, `forms.tsx` has forms, toasts and confirm dialogs |
| `proxy.ts` | Refreshes the session and sends signed-out visitors to `/login` (Next 16's name for middleware) |
| `app/(auth)/welcome` | Shown once after signing up: what to log in with, and advice to use a password manager |
| `app/api/username` | Live username check for the sign-up and settings forms. Advice only: the database decides |
| `lib/use-draft.ts` | Keeps half-filled check-in and goal forms in `sessionStorage`, in that browser tab only. Cleared on sending and on the log-in page |
| `components/live.tsx` | Refreshes the page on return to the tab and once a minute. Waits while someone types or a dialog is open, stops after ten idle minutes |
| `dev` | Local Supabase stand-in, throwaway PostgreSQL, screen-size sweep, icon builder. Never deployed or used by the app |

## Rules to keep

1. **The database decides everything.** Clients can only `select`, limited by row level security. Every change goes through a `public.*` `security definer` function that checks who is calling. Never add insert, update or delete policies or compute points in the app.
2. **New tables and functions need explicit grants.** See the lists in `000400`. A new public function must be granted to `authenticated` or it cannot be called. New projects on Supabase no longer expose tables automatically, and the migrations do not rely on it.
3. **No service-role key.** Nothing needs it. Do not add one.
4. **Use `private.clock()`, never `now()`, in game logic.** Tests and the demo replay time through it. `sync_league` returns it and `getLeague().nowMs` uses it, so pages and rules agree on what is late.
5. **History does not change.** Scoring is stored per gameweek, goals are versioned, final tables are copied to `season_standings`, and a finished season refuses corrections.
6. **Body numbers leave the database only through `player_progress`**, which applies the player's privacy settings. Notes are never shared. Photos go through `/api/photo`, which asks `photo_path`.
7. **Lock before you count.** Anything limited or unique (usernames, invitation uses, approvals) takes its lock first. Administrators' actions lock the gameweek before the check-in; keep that order or they deadlock. `tests/races.test.mjs` proves it on real PostgreSQL. PGlite has one connection and cannot.
8. **Once deployed, add migrations. Do not edit applied ones.**

## Accounts and names

- **Usernames** are unique whatever the capitals, 3 to 20 letters, numbers or underscores, and some are reserved (`admin`, `support` and so on). `private.claim_username` takes a lock per name, so simultaneous sign-ups cannot share one. A clash refuses the sign-up; it never renames anyone.
- **Renaming** is limited to three times in 90 days. The old name is held for its owner for 90 days (`private.held_usernames`), so nobody can step into it.
- **`username_status` is the only function anonymous visitors may call.** It answers free, taken, reserved or invalid, and nothing else.
- **Supabase hides what a sign-up trigger says** and returns a plain 500, so `register` asks for the username's status again to explain a refusal. The stand-in copies this.
- **Display names** may repeat. `getPeople` then shows `Name (@username)` for each of them. Invisible characters are stripped.
- **Leaving and rejoining** during a season reactivates the player with their points. Missed gameweeks stay at 0.

## How the competition works

- **Gameweek:** `scheduled → open → closed → confirmed`. `process_season` moves it along, called by `sync_league` on page load and by `pg_cron` every five minutes. Both are safe to repeat. A gameweek confirms when it has closed and every check-in is approved (or automatic approval is on). Missing check-ins score 0.
- **Closing time:** deadline plus the late window, but never later than the start of the next gameweek. The last gameweek has no such cap.
- **Goal types:** `weight_change`, `weight_range`, `metric`, `habit`. Progress is measured against a straight line from start to target, with a tolerance of 10% of the goal or 0.5% of body weight, whichever is larger. Losing or gaining over 2% in a week is flagged `rapid_change` and limited to partial points. More than 2% past the target is flagged `beyond_goal`.
- **Changing goals:** free during the review period (four gameweeks by default), then an administrator approves. A new goal counts from its `effective_from` gameweek.
- **Approval:** an administrator cannot approve their own check-in or goal when another administrator exists. Counters and "Approve all" leave those out.
- **Tables:** ties on fitness points go to gameweeks completed, then perfect gameweeks. Ties on league points go to results between the tied players, then points difference, then fitness points. Whatever is still level is shared. `Tiebreaks` explains it under the table.
- **Fixtures:** round robin, repeated. With an odd number, byes differ by at most one between players.
- **Cup:** seeded by the overall table, byes to top seeds. A level tie goes to goal points, workouts, then the higher seed. Once the next round has been played, correcting an earlier score does not change who went through.
- **Month:** a block of four gameweeks, not a calendar month.
- **Demo league:** one private copy per user with six profiles that have no login. `is_demo` keeps it apart. The `view as` cookie picks whose page is shown. Demo players cannot check in.
- **Deleted account:** the login, body data and files go. Results stay under "Former player".

## Front end

- Colours and type are tokens in `app/globals.css`. Chart colours were checked for colour-blind separation on the card background: goal `#87ab12`, workouts `#3987e5`, nutrition `#d55181`, check-in `#c98500`. Keep the order.
- **Forms:** `ActionForm` sends by hand with `onSubmit`, because React empties a form after its action even when it failed. Pass `clear` where the form should empty on success. A second click while sending is ignored.
- **Motion** lives in `app/globals.css` and is switched off by the visitor's reduced-motion setting. `LinkPending` inside a link shows a line at the top while its page loads. Table rows slide to their new place (`useSlidingRows`).
- **Widths:** bottom bar on phones, narrow icon rail from 768 px, full sidebar from 1024 px, three columns on the home page from 1792 px, and the content grows to 1920 px on ultrawide screens.
- Long names may break anywhere except in tables, and grid columns never grow past the page. Both are base rules in `globals.css`.
- Season-long tables are read with `every()` in `lib/data.ts`, because the API returns at most 1000 rows per request.
- `getWaiting()` is the one count of what an administrator has to do. The menu badge and the home page both use it.
- Wrap sideways-scrolling rows in `ScrollStrip`. Screen-reader-only text inside an unpositioned scroller widens the whole page on phones.
- Photos are resized in the browser (`lib/image.ts`), which also strips location data.
- The Content Security Policy in `next.config.ts` allows only the site and the Supabase project. A new outside service must be added there.

## Testing

| Command | Covers |
| --- | --- |
| `npm test` | 84 tests: scoring rules, season lifecycle, permissions, accounts, demo, and 8 race tests on a throwaway PostgreSQL 17 (`embedded-postgres`) |
| `npm run test:e2e` | 36 scenarios in Chrome against the production build: `season.spec.ts` plays a season, `playtest.spec.ts` behaves like real people. Own database and ports (54322, 3100). `E2E_SLOT=1` and up gives a run its own ports and build, so the two files can run side by side. Set `PW_CHANNEL` for another browser |
| `supabase/live_check.sql` | Run in the SQL Editor of a hosted project. Plays a gameweek and undoes it. Success is an error starting `LIVE CHECK PASSED` |
| `npm run sweep -- folder` | Every page on nine sizes from 320 to 3440 px: status, console errors, overflow, cut-off or tiny controls, broken numbers, dialogs, axe accessibility checks, screenshots |

The stand-in supports only what the app uses. If a new query fails locally with "is not available locally", extend `dev/supabase.mjs`. It does not reproduce email delivery, rate limits or email confirmation.

## Limits and ideas

- Kilograms only.
- No push notifications, reminder emails or health-app syncing.
- **Email:** the owner chose to switch off **Confirm email** on the live project (2027-01-01), so friends can join without an email service. Addresses are therefore unverified, and password reset emails will not reach players. To change this, connect SMTP first, then switch it back on. See the README.
- Extra formats beyond the category battle and the cup, such as team leagues, are not built.
