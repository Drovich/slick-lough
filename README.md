# Slick Lough

Website of Slick Lough, a summer event in Mézin (Lot-et-Garonne): https://lisselac.fr

Static [Astro](https://astro.build) site hosted on OVH. The live competition page (`/resultats`) runs on Supabase; past editions are static pages (`/resultats/<year>`) that work without it.

## Develop

```bash
npm install
cp .env.example .env   # Supabase project URL and publishable key
npm run dev            # http://localhost:4321 (or: docker compose up)
npm test               # ranking and lottery tests
```

## Deploy

Every push to `main` runs the tests, builds, and uploads `dist/` to OVH over FTP (`.github/workflows/deploy.yml`).
GitHub secrets: `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`.

## Supabase

- `supabase-schema.sql`: tables, access rules, photo bucket. Safe to re-run in the SQL editor after any change.
- `supabase-populate.sql`: fake data for testing.
- Logins: three shared accounts (`admin@`, `arbitre@`, `participant@slicklough.internal`) created under Authentication, each with `{"role": "<role>"}` in its user metadata. People only type the password.
- On the free plan the project pauses after a week without activity. Resume it from the dashboard a few weeks before the event.

## After an edition

1. Once the project is paused, download the backup from the dashboard into `archives/<year>/` (git-ignored: it holds personal data).
2. `node scripts/export-results.js archives/<year>/<backup>.gz <year>` writes `src/data/results/<year>.json`.
3. Commit and push: `/resultats/<year>` is published.

## New edition

1. Resume the Supabase project and run `supabase-schema.sql`.
2. Clear last year's data in the SQL editor:
   ```sql
   truncate participants, mk_matches, lottery_winners, competition_config cascade;
   update role_locks set locked = false;
   ```
3. Update the bouldering problems and lottery settings in `/admin`, and the event details in `src/config.ts`: date, form and kitty links, then `wip: false`.

The 2026 site as it ran during the event is kept on the `archive2026` branch.
