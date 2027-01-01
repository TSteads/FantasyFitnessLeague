# Update log

Newest first. Details live in `DEVELOPMENT_NOTES.md`.

## 2027-01-01: Playtest and polish

Tested by playing as several people in separate browser sessions on a local production build. 16 of the 22 first playtest scenarios failed, one of them because the test expected the wrong thing. All fixed:

- **Names:** a taken username was silently changed, even when several people signed up at once. It is now refused, with a live check while typing. Freed names are held for 90 days. Blank-looking display names are refused and shared ones show the username too.
- **Acting at once:** a five-use invitation let in 20 people, and approving while players edited could deadlock. Both fixed, and proven on real PostgreSQL.
- **Lost work:** errors, refreshes and expired logins no longer empty a form. A double tap no longer sends a check-in unread.
- **Leagues:** rejoining during a season locked the player out. Declined requests now say so, and invitations have "Not now".
- **Getting around:** notifications open their own league and are marked read. Player and season pages have titles. Pages refresh when others act.
- **Keyboard:** dialogs lost focus when they opened.
- **Layouts:** long names and narrow screens no longer push pages sideways. Tablets have a narrow menu, and wide screens three columns.
- **New:** a reminder to save login details, show/hide password, remembered table choice, a "Waiting for you" strip for administrators, how points work, and a new look with depth and motion.
- **Large leagues:** lists over 1000 rows would have been cut short by the API. They are now read in parts.

Checked: 84 database tests, 36 browser scenarios, 279 page views on nine screen sizes, axe accessibility checks on every page, memory over 96 page changes.

Put live the same day: applied migration `000600`, `live_check.sql` passed, all 25 signed-in pages load, and the live username check works.

Not checked: on the live site, signing up through the new form, logging back in, uploads and sending a check-in. Anywhere: real phones, Safari, Firefox, reset emails.

## 2027-01-01: Put online

- Created the hosted database, applied the five migrations and deployed to Vercel: https://fantasy-fitness-league-eta.vercel.app
- Set the sign-in addresses in Supabase. Redirects need `/auth/callback**`, now corrected in the README.
- Added `supabase/live_check.sql`, which passed on the live database and left nothing behind.
- Switched off **Confirm email** in Supabase at the owner's request. Password reset emails need an email service before they reach players.
- Moved the site from Vercel's US default to London, next to the database. Pages went from 1 to 2.5 seconds to 0.3 to 0.6.
- Checked with a real account: sign-up, the demo league, every signed-in page, approving a check-in.
- Not checked yet: logging back in, uploads, a check-in through the live site, joining by invitation, reset emails.

## 2027-01-01: First version

- Built the database: tables, scoring engine, permissions, storage rules and the demo league.
- Built the app: accounts, leagues, invitations, goals, check-ins, administration, tables, fixtures, dashboard, profiles, statistics, seasons, cup, awards, notifications, settings, installable app.
- Found and fixed while testing:
  - Pages were wider than the screen on phones (header, and hidden labels in scrolling rows).
  - "Approve all" and the review counter included the administrator's own check-in, which they cannot approve. Reopen and goal requests were missing from the counter.
  - Pages used the web server's clock while rules used the database's. Both now use the database's.
- Checked: 68 database tests, 11 browser scenarios, 31 pages on desktop and phone, lint, types, production build.
- Not checked at this point: hosted Supabase and Vercel.
