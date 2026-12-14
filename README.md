# STRIVE Independent Learning: course site and response API

This repository contains the static course pages and a Node/SQLite API for course submissions and reviews.

## Publish the static pages with GitHub Pages

The repository root contains `index.html`, which GitHub Pages uses as the site's homepage. In the repository's **Settings → Pages**, set **Build and deployment** to **Deploy from a branch**, select the `main` branch and `/(root)` folder, then save. Push your changes to `main` to publish the HTML pages and their assets.

GitHub Pages hosts only static files. It cannot accept or store shared quiz, survey, knowledge-check, review, or forum submissions; those need the separately hosted Node API described below. With no API URL configured, reviews and forum topics/replies can be saved to each visitor's browser, but that data is private to that browser and is not shared. This project has not been deployed or connected to public storage yet.

## Run locally

1. Install Node.js 20 or newer.
2. From this folder, run `npm install`.
3. Run `npm start`.
4. Open `http://127.0.0.1:3000`.

The local API uses the default database path below and accepts same-origin requests. The quiz/survey clients use `api-config.js`; an empty API URL sends them to this site's origin. The review page uses browser-only `localStorage` when that URL is empty. To use the local SQLite review API instead, set `window.STRIVE_API_BASE_URL` in `api-config.js` to `http://127.0.0.1:3000`. For shared reviews, set it to the deployed API origin.

## Configure a GitHub Pages site and hosted API

1. Deploy the Node API to a host that supports Node.js and durable persistent storage. Mount that storage and set `STRIVE_DB_PATH` to a file on it. A hosted service's default filesystem may be temporary.
2. Set `NODE_ENV=production` and set `STRIVE_ALLOWED_ORIGINS` to the exact GitHub Pages origin, such as `https://your-account.github.io` (no path or trailing slash). Multiple origins may be comma-separated. Do not use `*`.
3. If the API is behind a trusted reverse proxy, set `TRUST_PROXY_HOPS` to the actual number of trusted proxy hops, and only if the proxy overwrites forwarded-address headers. An incorrect value can make rate limiting ineffective or apply it to all visitors.
4. In `api-config.js`, set `window.STRIVE_API_BASE_URL` to the deployed API origin, such as `https://your-api-host.example` (no trailing slash). This is public configuration, not a secret.
5. Test review reads/posts and quiz/survey submissions from the published HTTPS site. Production participant cookies are cross-site when the API and GitHub Pages are on different domains; browsers may restrict them, so verify repeated-attempt grouping in target browsers.

SQLite is suitable for a small pilot with one API instance using a durable disk. Do not store the database on an ephemeral filesystem or share it across multiple API replicas. Back up the database and test restoration. For multi-instance deployments or higher availability, use a managed database instead.

## Data collected

The API stores knowledge-check answers and scores, quiz attempts/answers/scores, survey answers, and (when configured) shared course reviews. If no API URL is configured, course reviews use browser `localStorage` instead of the API. Activity pages currently use file-upload forms and are not captured by the API; uploads are deferred pending a separate storage and privacy design.

The notice on each knowledge check, quiz, and survey explains that responses are sent to the configured course API and asks the learner to agree. Some questions concern autism, age, or personal circumstances. Each course submission includes a random participant ID in an HttpOnly cookie to group repeated attempts. The API does not write IP addresses or browser user-agent strings into SQLite; the host may independently keep request logs.

Reviewers do not need accounts. A username is self-selected and unverified. In shared API mode, usernames, ratings, review text, and timestamps are public, and reviews are published immediately. Without an API URL, reviews are saved only in the current browser's localStorage; they persist across refreshes until that browser's site data is cleared and are not shared across visitors or devices. The page displays the 50 most recent reviews. The forum's built-in Rules thread preserves its sample replies; user-created topics (up to 50), replies, and nested replies are saved only in the current browser's localStorage. The banned sample user cannot be replied to. Forum topics/replies are not shared with other visitors or stored in SQLite. The shared API's rate limiter temporarily uses IP addresses in memory (five posts per client per 15-minute window); those addresses are not stored with reviews in SQLite.

## Stored data and database path

By default, SQLite stores data outside the course folder:

- Windows: `%USERPROFILE%\\.strive-course-prototype\\responses.sqlite`
- Other systems: `~/.strive-course-prototype/responses.sqlite`

Course submissions store the participant ID, course item, type, schema version, attempt number, server-calculated score (where applicable), consent version/time, submission time, and question answers. Answers are stored as JSON to preserve text, selected-choice labels, and checkbox selections. Shared API reviews store the username, 1–10 rating, review text, and submission time in SQLite. Browser-only reviews stay in that browser's localStorage and are not part of the database or export.

Question field names are the stored question IDs. If a form's questions or answer meanings change, increment its `data-schema-version` and update its server-side definition so exports from different versions remain interpretable.

To use a different local database file, set `STRIVE_DB_PATH` before starting the server. For example, in PowerShell:

```powershell
$env:STRIVE_DB_PATH = "$env:TEMP\strive-test.sqlite"
npm start
```

## Export and delete test data

Run `npm run export:responses` to print course submissions and answers as JSON. Treat that output as sensitive; do not commit it or share real personal data. Shared API reviews are stored in SQLite and returned by the public reviews API, but the export command does not currently include them.

To delete local records, stop the server with `Ctrl+C`, then delete the SQLite database file. SQLite may also have `-shm` and `-wal` sidecar files beside it; delete those after the server is stopped. The API does not currently provide individual review or learner deletion.

There is no automatic expiration; data remains in the database until it is deleted.

## Before collecting real learner data

This project is not an account system or a finished privacy program. Before collecting real responses, configure durable hosted storage, HTTPS, backups, access controls for the API host, a retention policy, learner-accessible export/deletion, and review moderation/filtering. Review the questions for necessity and obtain appropriate privacy/legal review. Usernames are not verified, and immediate publication means anyone can post. Never put database credentials in browser JavaScript.

## Tests

Run `npm test` for database/API tests. Tests use temporary databases and do not touch the default response database.
