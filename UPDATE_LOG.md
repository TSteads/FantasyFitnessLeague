# Update log

Newest first. Details live in `DEVELOPMENT_NOTES.md`.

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
