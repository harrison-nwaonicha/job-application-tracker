# Pipeline — Job Search HQ

A polished, responsive job-search workspace for tracking applications from first interest through interviews, offers and outcomes. The frontend remains a static GitHub Pages app. Signed-in users get a private account workspace stored in Supabase; device-only mode and portable CSV/JSON backups are also available.

## What it does

- Track a role’s company, stage, priority, location, work arrangement, employment type, salary range, source, recruiter, contact email and CV version.
- Keep application deadlines, follow-ups, interview dates and a concrete next step attached to each role.
- Work from a sortable, searchable application list or a drag-and-drop stage board.
- Review a monthly calendar and upcoming agenda for interviews, deadlines and follow-ups.
- See a stage funnel, response/interview/offer rates, source breakdown and recent activity history.
- Prepare for interviews and record debrief notes against the specific application.
- Import/export CSV and download or merge a versioned JSON backup. CSV import supports the older Pipeline export format and skips duplicate company/role/application-date records.
- Undo a recent delete or clear action, switch light/dark/system themes, and use keyboard shortcuts: **N** for a new application and **/** or **⌘/Ctrl+K** to search.
- Install as a lightweight PWA and reopen the app shell offline after a successful first visit.
- Create an account or sign in with email and password to sync a private workspace across devices. Each account can access only its own workspace.
- Continue in device-only mode when preferred. Existing browser records are never added to an account unless the user explicitly reviews and confirms an import.

## Privacy and storage

Signed-in workspaces are stored in Supabase Postgres in the `application_workspaces` table. Row Level Security (RLS) is enabled and checks the authenticated user ID for every read and write; the browser uses only a publishable key, never a service-role key. Per-account browser caches are keyed by the authenticated user ID and are used for responsiveness and pending/offline changes. Device-only and pre-existing records stay in the separate `pipeline-workspace-v1` browser key until the user explicitly chooses to import them. Signing out clears the visible workspace but does not delete the account's cloud records or its local cache.

Browser caches are **not encrypted** and can be read by someone with access to the same browser profile or device. Network sync requires internet access; use the built-in JSON backup regularly and before clearing browser data. Supabase availability, project status, plan limits, and the project owner's backup/retention arrangements affect long-term service durability. Do not store information you are not comfortable keeping in the service or device profile. The database project is in the EU (Ireland); operators should assess applicable privacy and data-protection obligations for their users.

## Supabase configuration

This static client is configured for the Supabase project using its browser-safe publishable key. Do not put a secret/service-role key in any file served by GitHub Pages. The project schema is additive and consists of `public.application_workspaces` with one row per authenticated user, a JSON workspace, and a revision used to detect concurrent edits. RLS and authenticated-only SQL grants enforce owner-only access.

In Supabase **Authentication → URL Configuration**, set the Site URL to the deployed Pages URL and add that exact URL as an allowed redirect:

```text
https://harrison-nwaonicha.github.io/job-application-tracker/
```

Add a separate `http://localhost:8080/` redirect during local development if needed. Hosted Auth normally requires users to verify their email before their first sign-in. Password recovery also returns to an allowlisted URL. Supabase's default email sender is best-effort and rate-limited; configure a custom SMTP provider before relying on registration or recovery emails at production scale.

## Run locally

No build step or dependency installation is required. Serve this directory over HTTP (service workers need localhost or HTTPS):

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>. The app also works as a static site on GitHub Pages.

## Deploy with GitHub Pages

1. In the repository’s **Settings → Pages**, select **Deploy from a branch**.
2. Select `main` and the repository root, then save.
3. Wait for GitHub Pages to publish the site. A custom domain can be configured under the same Pages settings; configure its DNS at the domain registrar and enable HTTPS after verification.

When served over HTTPS, Pipeline registers its service worker for offline shell caching. The cache includes the local Supabase browser SDK and account-sync code, but Supabase API/auth requests are never cached. Remote web fonts are optional and may not be available offline.

## Project structure

- `index.html` — semantic application shell and dialogs.
- `styles.css` — responsive visual system and accessible states.
- `app.js` — application model, storage, analytics, calendar, imports/exports and interactions.
- `cloud-sync.js` — Supabase Auth, account-scoped local cache, private workspace sync and explicit device-record import.
- `vendor/supabase-2.120.1.js` — pinned browser SDK bundle; see `vendor/SUPABASE-JS-LICENSE.txt`.
- `service-worker.js` — scoped offline shell cache.
- `manifest.webmanifest` and `icon.svg` — install metadata and icon.

## Checks

The project is dependency-free. Run JavaScript syntax validation with:

```bash
node --check app.js
node --check cloud-sync.js
node --check service-worker.js
```

The checks above validate JavaScript syntax. Before making schema changes, review Supabase RLS policies and the project's current security issues. Do not test isolation by creating real users unless you have dedicated test accounts; the RLS policies should be reviewed directly and tested in a controlled environment.
