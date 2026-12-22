# Deploying Throughline

A checklist for the human steps. Everything in the repo is ready for them; nothing here
has been done yet. Order matters: database, then the pipeline, then the website.

**What gets created:** nothing new. It uses the Supabase project that already exists
(`throughline-dev`), the GitHub repository's Actions, and a Vercel project on the free
`*.vercel.app` domain.

**What it costs:** Supabase and Vercel free tiers. The pipeline calls the Anthropic
API: the one measured data point is $0.008 for a 10-story edition with 5 full
briefings on 2026-10-26, before the verification pass existed. Verification adds a
second pass per card, so expect a few cents per edition at the default size (10
briefings, 6 short items), three times a day. This estimate is **not measured yet**;
check the first few runs. `MAX_EDITION_COST_USD` (default $0.20) refuses to submit an
edition estimated above the cap.

## 1. Database (Supabase)

1. The project `throughline-dev` is **paused** (Supabase pauses free projects after a
   week with too little activity). Open it in the Supabase dashboard and click **Resume
   project**. A paused project keeps its data and can be resumed for
   [1 year](https://supabase.com/docs/guides/platform/free-project-pausing); after that
   there is just a backup to download. This one was already paused on 2026-11-24.
   Supabase's email about the pause has the exact date.
2. Apply the migrations that are missing, the SQL files in `supabase/migrations/`. Do not
   start with `supabase db push`: the first migrations went in through Supabase's
   Management API (`ROADMAP.md`, M1), so the command-line tool (CLI) probably has no record
   of them. It would try to create tables that exist and stop with an error such as
   `type "bias_rating" already exists`. Compare first.

   Run the commands in the repo's root folder. `--remote` means the hosted project; without
   it, the CLI looks for a database on your own computer.

   1. Install the CLI, version 3 or newer. Windows, with [Scoop](https://scoop.sh):
      `scoop bucket add supabase https://github.com/supabase/scoop-bucket.git`, then
      `scoop install supabase`. macOS: `brew install supabase/tap/supabase`. Check with
      `supabase --version`; `scoop update supabase` updates an old one.
   2. `supabase login` opens the browser to sign in.
   3. `supabase link <project-ref>` connects this folder to the project. The ref is the 20
      letters in its dashboard address, `supabase.com/dashboard/project/<project-ref>`.
   4. `supabase migration list --remote` shows the files under "Local" and the CLI's record
      under "Remote". If every line has both, nothing is missing: go on with step 1.3.
   5. An empty "Remote" does not say whether the tables are there. Ask the database: paste
      this into the dashboard's **SQL Editor**. It only reads.

      ```sql
      select * from (values
        ('20261025000000', to_regclass('public.articles') is not null),
        ('20261025010000', to_regproc('public.handle_new_user') is not null),
        ('20261026000000', to_regclass('public.llm_batches') is not null),
        ('20261031000000', exists (select from information_schema.columns
           where table_schema = 'public' and table_name = 'sources' and column_name = 'kind')),
        ('20261124000000', to_regclass('public.card_verifications') is not null)
      ) as migrations (timestamp, already_there);
      ```
   6. Record the ones that say `true` as applied. This changes only the record, not the
      tables. For the first three it is:

      ```bash
      supabase migration repair 20261025000000 20261025010000 20261026000000 --status applied --remote
      ```

      If "Remote" shows timestamps that no file has (the Management API can write its own),
      the next step refuses to run until they are off the record:

      ```bash
      supabase migration repair <those timestamps> --status reverted --remote
      ```
   7. `supabase db push --dry-run --remote` only looks. It should list exactly the files that
      said `false`, probably `20261031000000_verification.sql` and
      `20261124000000_verification_private.sql`. Then `supabase db push --remote` applies
      them. The CLI asks before it changes the hosted database: answer `y`.
   8. `supabase migration list --remote` now has both on every line.
3. Copy three values from the dashboard:
   - The **Project URL** and the **publishable key**, which starts with `sb_publishable_`
     (Settings > API Keys). If there is none yet, create one there. Both are safe to
     expose: row-level security only lets them read published editions. Don't use the
     `anon` key, the long one that starts with `eyJ`: Supabase is
     [retiring it in early 2027](https://supabase.com/docs/guides/getting-started/api-keys).
   - The **connection string** for the database: click **Connect** at the top of the project
     and choose **Session pooler**. It looks like this:

     ```
     postgres://postgres.<project-ref>:[YOUR-PASSWORD]@aws-<region>.pooler.supabase.com:5432/postgres
     ```

     - Put the database password in place of `[YOUR-PASSWORD]`, brackets included. If it is
       lost, set a new one under Database > Settings. One with only letters and digits saves
       trouble: other characters have to be written as percent codes (`@` is `%40`).
     - Only the Session pooler (port 5432) works. While the pipeline builds an edition it
       holds a lock in the database, so that a second run cannot build, and pay for, the
       same edition. The lock belongs to one database session. The Transaction pooler
       (port 6543) can use another session for every query, so the lock would not hold.
       The direct connection has only an IPv6 address on the free plan, which GitHub
       Actions cannot reach.
     - This one is a secret: it bypasses row-level security.

Why it matters: the website reads through the publishable key and sees only published
editions; the pipeline writes through the connection string.

## 2. Pipeline (GitHub Actions)

1. In the repository on GitHub: Settings > Secrets and variables > Actions.
   - Secrets `ANTHROPIC_API_KEY` and `GUARDIAN_API_KEY` already exist.
   - Add secret **`DATABASE_URL`** = the connection string from step 1.3, with the
     password filled in.
2. Run it once by hand: Actions > **Editions** > Run workflow > slot `morning`.
   It ingests the feeds, clusters, writes and verifies the briefings, and publishes.
   The run's summary shows an "Edition" notice with the card count and cost.
   - If the run is red and says "Edition not published" because a batch was still
     running, nothing is lost. Open the run again in an hour or so and choose **Re-run
     jobs** > **Re-run failed jobs** (GitHub offers that for 30 days). It collects the
     finished batch and keeps the slot and the date. It also fetches the news again, so a
     story that got new articles in the meantime is written, and paid for, a second time.
     The cap per edition still applies.
3. When a manual run looks right, switch the schedule on: same settings page,
   **Variables** tab, add **`EDITIONS_ENABLED`** = `true`. Editions then build at
   10:30, 16:30 and 22:30 UTC. Set the variable to anything else to pause.
   - Optional variables `EDITION_FULL` and `EDITION_TAIL` change the edition size.
4. A failed run emails you, and an edition that was not published is a failed run. GitHub
   writes to whoever created the workflow or last changed its schedule, if their
   [notification settings](https://github.com/settings/notifications) allow emails
   about Actions. When GitHub is very busy it can start a run late or skip it. A skipped
   run is not a failed one, so look at the date on the Today screen now and then.
5. Another workflow, **Purge old article text**, runs every night by itself and deletes
   article text older than 14 days, which the Privacy page promises. It needs only the
   `DATABASE_URL` secret, and it keeps running while editions are paused. Start it once
   by hand (Actions > Purge old article text > Run workflow): the log should end with
   "Purged raw text from 0 articles" on a new database.
6. GitHub switches off the schedules of a public repository after **60 days without
   activity in it**. Editions and the purge then stop, and no failed run tells you. Any
   push counts as activity. To switch them back on: Actions > the workflow > **Enable
   workflow**, once for each of the two.

## 3. Website (Vercel)

1. In Vercel: Add New > Project > import `Jason-Sh1/Throughline`.
   Set **Root Directory** to `web`. Framework preset: Next.js. No build settings to change.
2. Environment variables (Production and Preview):
   - `NEXT_PUBLIC_SUPABASE_URL` = the Project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the publishable key (only the name is the old one)
   Do **not** add `DATABASE_URL` or a secret key (`sb_secret_...`, or the old
   `service_role`) to Vercel. The website never needs them.
3. Deploy. Without the two variables the site still works, but shows the bundled
   sample edition with a "Sample edition" note. If Supabase was paused or down while
   Vercel built the site, deploy again once it is back: until then every visit to the
   Today screen waits for the database.
4. Check on a phone: the Today screen shows today's edition, a story opens, tapping
   a sentence shows its sources, and "Add to Home Screen" installs it. Turn on
   airplane mode and reopen: the edition should still be readable.

The site caches an edition for 5 minutes, so a new edition can take that long to appear.

## 4. After the first deploy

- Put the live link in the README.
- Label the gold set and record the eval baseline (`docs/evals.md`), so the CI gate
  compares against something.
- Do the screen-reader and real-phone checks listed in `docs/a11y.md`.

## 5. Once a week: the size of the database

The free plan allows 500 MB, counted over all projects of your Supabase organization
together. Above that, Supabase sends a notice, and after a grace period it can answer
every request with an error (`402`). Readers would then keep seeing the last edition that
loaded, and stories nobody has opened yet would fail.

Act before that happens. Supabase counts the average size over the billing period, so a
cleanup afterwards does not lift the block at once: it stays until the next billing period
or until you pay for the Pro plan. The rules are on Supabase's pages about
[database size](https://supabase.com/docs/guides/platform/database-size) and
[fair use](https://supabase.com/docs/guides/platform/billing-faq#fair-use-policy).

Nothing deletes old articles yet. The purge only empties their text; titles, links and,
above all, the numbers used for clustering stay.

Estimate, **not measured on the real database yet**: about 80 MB after the first run, then
6 to 10 MB a day, so it passes 500 MB after roughly 6 to 10 weeks. That is 5 KB per article
(measured with made-up articles in the real tables) times the 1,200 new articles a day
that the smoke run of 2026-11-24 found, or up to 2,000 with three runs a day, plus up to
1 MB a day for the stored requests to Claude and its answers.

Check it in the SQL Editor:

```sql
select pg_size_pretty(sum(pg_database_size(datname))) from pg_database;
```

At about 400 MB, decide: build a cleanup that deletes old articles, or pay for Supabase's
Pro plan.

## Turning things off

- Pause editions: set the `EDITIONS_ENABLED` variable to `false`. The nightly purge
  keeps running, and it should: article text stays in the database while editions are
  paused. Keep the `DATABASE_URL` secret for as long as the database exists.
- Take the site down: delete or pause the Vercel project. The database is untouched.
- Supabase pauses a free project by itself after a week with too little activity. Three
  editions a day are plenty. While editions are paused, the nightly purge alone may not
  be enough. Supabase sends a warning by email about a week before; opening the project
  in the dashboard counts as activity. Once paused, it can be resumed for 1 year, and
  until you do, the nightly purge fails and emails you every night.

## Not part of this checklist

- Sign-in (M6). It needs Supabase Auth settings (magic link, site URL) and is not built yet.
- Sentry or other monitoring: skipped by decision. Use the `pipeline_runs` table and
  the Actions failure emails.
- A custom domain: skipped by decision (free `*.vercel.app` domain).
