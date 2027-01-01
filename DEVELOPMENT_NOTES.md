# Development notes

Reference for anyone changing this project. Keep it accurate: update the relevant section rather than adding a new one. The dated history is in `UPDATE_LOG.md`.

## Status

Phases 1 to 3 of the brief are built and tested locally: leagues, goals, check-ins, scoring, tables, fixtures, seasons, cup, awards, achievements, statistics, demo league, installable app.

**Live since 2027-01-01:** https://fantasy-fitness-league-eta.vercel.app (Vercel project `fantasy-fitness-league`, deploys from `main`). Database: Supabase project `rtengcsadibjlpxunvmc`, London. `fantasy-fitness-league.vercel.app` without `-eta` is someone else's site.

**Checked live:** all five migrations; row level security on all 30 tables, no direct writes, no anonymous access; a full gameweek, tables, outsider access and the demo league through `supabase/live_check.sql`; the `pg_cron` job running; public pages and the redirect to login; sign-up with a real account; the demo league, all signed-in pages and approving a check-in; home on a phone-sized screen.

**Hosting region:** `vercel.json` pins the site to London (`lhr1`), next to the database. Vercel's default is the US, which made pages take 1 to 2.5 seconds instead of 0.3 to 0.6. If the database ever moves, move this too.

**Not checked live:** logging back in, photo and avatar upload, submitting a check-in through the site, a second person joining by invitation, and reset emails. Migrations were run in the SQL Editor, so the Supabase command line has no record of them: run `supabase migration repair --status applied` for each before ever using `db push`.

## Shape of the code

| Where | What |
| --- | --- |
| `supabase/migrations` | The whole backend, in order: `000100` tables, `000200` engine, `000300` public functions, `000400` security and storage, `000500` demo league |
| `app/(auth)`, `app/auth` | Sign-in pages, email link callback |
| `app/(app)` | Signed-in pages. `layout.tsx` is the shell, `admin/` needs a league administrator |
| `app/api/avatar`, `app/api/photo` | Serve private files after a permission check |
| `lib/data.ts` | All reads. `getViewer()` and `getLeague()` are cached per request |
| `lib/actions` | Server actions. Each one calls a database function through `call()` in `run.ts` |
| `components` | `ui.tsx` and `kit.tsx` are shared pieces, `charts.tsx` holds every chart, `forms.tsx` has forms, toasts and confirm dialogs |
| `proxy.ts` | Refreshes the session and sends signed-out visitors to `/login` (Next 16's name for middleware) |
| `dev` | Local Supabase stand-in, page tour, icon builder. Never deployed or used by the app |

## Rules to keep

1. **The database decides everything.** Clients can only `select`, limited by row level security. Every change goes through a `public.*` `security definer` function that checks who is calling. Never add insert, update or delete policies or compute points in the app.
2. **New tables and functions need explicit grants.** See the lists in `000400`. A new public function must be granted to `authenticated` or it cannot be called. New projects on Supabase no longer expose tables automatically, and the migrations do not rely on it.
3. **No service-role key.** Nothing needs it. Do not add one.
4. **Use `private.clock()`, never `now()`, in game logic.** Tests and the demo replay time through it. `sync_league` returns it and `getLeague().nowMs` uses it, so pages and rules agree on what is late.
5. **History does not change.** Scoring is stored per gameweek, goals are versioned, final tables are copied to `season_standings`, and a finished season refuses corrections.
6. **Body numbers leave the database only through `player_progress`**, which applies the player's privacy settings. Notes are never shared. Photos go through `/api/photo`, which asks `photo_path`.
7. **Once deployed, add migrations. Do not edit applied ones.**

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
- Wrap sideways-scrolling rows in `ScrollStrip`. Screen-reader-only text inside an unpositioned scroller widens the whole page on phones.
- Photos are resized in the browser (`lib/image.ts`), which also strips location data.
- The Content Security Policy in `next.config.ts` allows only the site and the Supabase project. A new outside service must be added there.

## Testing

| Command | Covers |
| --- | --- |
| `npm test` | 68 tests: scoring rules, season lifecycle, permissions, demo |
| `npm run test:e2e` | 11 scenarios in Chrome against the production build, with its own database and ports (54322, 3100). Set `PW_CHANNEL` for another browser |
| `supabase/live_check.sql` | Run in the SQL Editor of a hosted project. Plays a gameweek and undoes it. Success is an error starting `LIVE CHECK PASSED` |
| `npm run tour -- folder` | Every page on desktop and phone: status, console errors, sideways overflow, screenshots |

The stand-in supports only what the app uses. If a new query fails locally with "is not available locally", extend `dev/supabase.mjs`. It does not reproduce email delivery, rate limits or email confirmation.

## Limits and ideas

- Kilograms only.
- No push notifications, reminder emails or health-app syncing.
- **Email:** the owner chose to switch off **Confirm email** on the live project (2027-01-01), so friends can join without an email service. Addresses are therefore unverified, and password reset emails will not reach players. To change this, connect SMTP first, then switch it back on. See the README.
- Extra formats beyond the category battle and the cup, such as team leagues, are not built.
