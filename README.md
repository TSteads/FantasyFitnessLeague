# Fantasy Fitness League

Private fitness competitions between friends, run like fantasy football. Everyone sets their own goal, checks in once a week and earns up to 20 points. You compete in two tables at once: total fitness points, and a head-to-head league with a fixture every gameweek.

**Live site:** https://fantasy-fitness-league-eta.vercel.app

![The dashboard, showing this week's fixture, the countdown and the latest result](docs/home.png)
![The dashboard, head-to-head table and fixtures on a phone](docs/phone.png)

Players and results in the pictures are fictional, from the built-in demo league.

- **Private leagues:** invite by link or 8-character code, optional approval, owner and administrator roles, several leagues per person.
- **Fair scoring:** progress counts as a percentage of your own plan, so cutting, bulking and maintaining compete as equals. Goals without a scale work too. Extreme change earns no extra.
- **A full season:** round-robin fixtures, knockout cup, weekly awards, Player of the Month, achievements, champions and a permanent history.
- **Private by default:** weight, measurements, notes and photos are yours unless you choose to share them. The database enforces this, not the screen.
- **Works on a phone:** installable, with a check-in that takes about a minute.

## How points work

| Part | Points | Rule |
| --- | --- | --- |
| Personal goal | 10 / 5 / 0 | On plan / partly / not |
| Workouts | 4 | Shared out by how many you completed |
| Nutrition objective | 4 | Half for "mostly" |
| On-time check-in | 2 | 0 when late |

Administrators can change these. Each gameweek keeps the scoring it was played under. A fixture win is worth 3 league points and a draw 1.

## Run it on your computer

You need [Node.js 22](https://nodejs.org) or newer. You do not need a Supabase account or Docker to try it: the project has a small local stand-in for Supabase.

```bash
git clone https://github.com/TSteads/FantasyFitnessLeague.git
cd FantasyFitnessLeague
npm install
```

Create a file named `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-development-only
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

Then use two terminals:

```bash
npm run dev:supabase     # database, accounts and file storage, kept in .local-db
```
```bash
npm run dev              # the app, at http://localhost:3000
```

Password reset links are printed in the first terminal. `npm run dev:supabase:reset` starts again with an empty database.

## Put it online

### 1. Supabase (database, accounts, photos)

1. Create a project at [supabase.com](https://supabase.com/dashboard). The free plan is enough.
2. Apply the migrations. Either use the command line:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR_PROJECT_REF
   npx supabase db push
   ```

   or open **SQL Editor** and run each file in [`supabase/migrations`](supabase/migrations) in order, `000100` to `000600`. Use one method, not both.
3. Copy the **Project URL** and the **publishable key** (older projects: `anon` key) from the project's API settings. The app never needs the secret or `service_role` key. Do not put it anywhere in this project.
4. Under **Authentication > URL Configuration**, set **Site URL** to your web address and add `https://YOUR-ADDRESS/auth/callback**` to the redirect URLs (the stars matter, because links carry extra details). Add `http://localhost:3000/auth/callback**` if you develop against this project.
5. Sort out email. Supabase's built-in sender is for testing: it is heavily limited and may only deliver to your own team. For real players, connect your own sender under **Authentication > Emails > SMTP Settings**. Without one, players can only sign up if you switch off **Confirm email** (Authentication > Sign In / Providers > Email), and password resets will not reach them.
6. Check it. Paste [`supabase/live_check.sql`](supabase/live_check.sql) into the SQL Editor and run it. It plays a gameweek with made-up players and then undoes everything, so it always ends in an error. You want the one that starts with `LIVE CHECK PASSED`.

Gameweeks open, close and confirm on a five-minute schedule through `pg_cron`. If that extension is unavailable, the same work happens whenever a member opens the app.

### 2. Vercel (the website)

1. At [vercel.com/new](https://vercel.com/new), import this GitHub repository. The default settings are right.
2. Add the environment variables below, then deploy.
3. Copy the address shown under **Domains** on the project page, not a guess: the short version of a name may belong to someone else. Put it into Supabase (step 4 above).

From then on, every push to `main` goes live, and every pull request gets its own preview.

### Environment variables

| Name | Needed | What it is |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Publishable (or `anon`) key. Safe in a browser |
| `NEXT_PUBLIC_SITE_URL` | No | Your web address, used in emails and invitation links. On Vercel the app works it out |

They are built into the site, so redeploy after changing them. `.env.local` is ignored by Git; only `.env.example` is committed.

## Start your first season

1. Create a league and share the invitation link from **Administration > Members**.
2. Create a season in **Administration > Season**. Twelve gameweeks is the default.
3. Everyone sets a goal. Setting a goal enters you.
4. Press **Start season**. Fixtures are drawn for you.
5. Players check in each week and an administrator approves. Or switch on automatic approval in **Settings**.

## Demo data

In the app, open **Your leagues** and press **Load demo league**. You get six fictional players (two cutting, two bulking, two maintaining), one finished season and one in progress. Only you can see it, and it cannot mix with real leagues. **Reset** restores it and **Remove** deletes it. There is nothing to install or seed.

## Update the project

```bash
git checkout -b my-change
# edit, then:
npm run lint && npm run typecheck && npm test && npm run test:e2e
git add -A && git commit -m "Describe the change"
git push -u origin my-change
```

Open a pull request on GitHub. The same checks run there. Merging to `main` deploys.

To change the database, add a **new** file to `supabase/migrations` and run `npx supabase db push`. Never edit a migration that has already been applied. If you fork or move the repository, point your copy at it with `git remote set-url origin NEW_URL` and reconnect it in Vercel under **Settings > Git**.

| Command | What it does |
| --- | --- |
| `npm test` | Scoring, season, permission, account and demo tests, plus many people acting at the same instant on a real PostgreSQL server |
| `npm run test:e2e` | A whole season in Google Chrome against the production build, then a playtest: mistakes, double clicks, refreshes, clashes and snooping, each player in their own browser session |
| `npm run sweep -- out` | Opens every page on nine screen sizes, from a 320 px phone to an ultrawide monitor, and reports errors, anything that does not fit and accessibility faults (needs the app running) |
| `npm run icons` | Rebuilds the app icons |

## Good to know

- Weights are in kilograms.
- Push notifications, reminder emails and health-app syncing are not built. Notifications appear inside the app.
- How it all fits together is in [DEVELOPMENT_NOTES.md](DEVELOPMENT_NOTES.md). What changed and when is in [UPDATE_LOG.md](UPDATE_LOG.md).
