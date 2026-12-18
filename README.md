# Pipeline — Job Search HQ

A polished, responsive job-search workspace for tracking applications from first interest through interviews, offers and outcomes. Pipeline is a static, sign-in-free web app: job records are saved in the browser that is open, with portable CSV and JSON backups.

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

## Privacy and storage

The app uses `localStorage` in the current browser. Records are not sent to a Pipeline server because this repository has no backend or account system. Browser-local data is **not encrypted** and does not sync between devices or browser profiles. Anyone with access to the same browser profile may be able to access it. Download a JSON backup regularly and before clearing browser data. Do not store information you are not comfortable leaving in browser storage.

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

When served over HTTPS, Pipeline registers its service worker for offline shell caching. The cache is intentionally limited to first-party app files; remote web fonts are optional and may not be available offline.

## Project structure

- `index.html` — semantic application shell and dialogs.
- `styles.css` — responsive visual system and accessible states.
- `app.js` — application model, storage, analytics, calendar, imports/exports and interactions.
- `service-worker.js` — scoped offline shell cache.
- `manifest.webmanifest` and `icon.svg` — install metadata and icon.

## Checks

The project is dependency-free. Run JavaScript syntax validation with:

```bash
node --check app.js
node --check service-worker.js
```

## Roadmap for a multi-user product

A real team product would need authenticated accounts, server-side encrypted persistence, synchronized devices, role-based collaboration, server backups, notification delivery, and a privacy/deletion policy. Those capabilities are not implied by this static edition.
