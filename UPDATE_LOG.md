# Update log

Newest first. Details live in `DEVELOPMENT_NOTES.md`.

## 2027-01-01: First version

- Built the database: tables, scoring engine, permissions, storage rules and the demo league.
- Built the app: accounts, leagues, invitations, goals, check-ins, administration, tables, fixtures, dashboard, profiles, statistics, seasons, cup, awards, notifications, settings, installable app.
- Found and fixed while testing:
  - Pages were wider than the screen on phones (header, and hidden labels in scrolling rows).
  - "Approve all" and the review counter included the administrator's own check-in, which they cannot approve. Reopen and goal requests were missing from the counter.
  - Pages used the web server's clock while rules used the database's. Both now use the database's.
- Checked: 68 database tests, 11 browser scenarios, 31 pages on desktop and phone, lint, types, production build.
- Not checked: hosted Supabase and Vercel. Deployment still needs the owner's accounts.
