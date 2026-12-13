# STRIVE-Independent-Learning-Site: local response prototype

This is where I will store the files for my STRIVE project.

## Publish the static pages with GitHub Pages

The repository root contains `index.html`, which GitHub Pages uses as the site's homepage. In the repository's **Settings → Pages**, set **Build and deployment** to **Deploy from a branch**, select the `main` branch and `/(root)` folder, then save. Push your changes to `main` to publish the HTML pages and their assets.

GitHub Pages only hosts static files. Quiz and survey submissions use the local Node server described below, so they will not save responses on a GitHub Pages site.

This is a local-only prototype for testing response collection. The course pages do not send data to a public service. The server listens on `127.0.0.1`; do not expose it to a network or use it to collect real learner data.

## Run it

1. Install Node.js 20 or newer.
2. From this folder, run `npm install`.
3. Run `npm start`.
4. Open `http://127.0.0.1:3000` and submit test responses.

The consent notice appears on each participating check, quiz, and survey. Continue only with fictional test answers. It explains that responses stay on this computer and may include sensitive topics. No name, email, IP address, or browser user-agent is stored. A random participant ID is kept in an HttpOnly browser cookie so repeated test attempts can be grouped.

The prototype records knowledge-check answers and scores, quiz attempts/answers/scores, and survey answers. Activity pages do not yet have answer fields, so no activity submissions are captured. The database is prepared to link a participant to a future account, but this prototype has no sign-up or login.

## Stored data

By default, SQLite stores data outside the course folder:

- Windows: `%USERPROFILE%\\.strive-course-prototype\\responses.sqlite`
- Other systems: `~/.strive-course-prototype/responses.sqlite`

Each submission stores its random participant ID, course item, type, schema version, attempt number, server-calculated score (where applicable), consent version/time, submission time, and question answers. Answers are stored as JSON values to preserve text, selected-choice labels, and checkbox selections.

Question field names are the stored question IDs. If a form's questions or answer meanings change, increment its `data-schema-version` and update its server-side definition so exports from different versions remain interpretable.

To use a different local database file, set `STRIVE_DB_PATH` before starting the server. For example, in PowerShell:

```powershell
$env:STRIVE_DB_PATH = "$env:TEMP\strive-test.sqlite"
npm start
```

## Export and delete test data

Run `npm run export:responses` to print all local submissions and answers as JSON. Treat that output as sensitive; do not commit it or share real personal data.

To delete all prototype records, stop the server with `Ctrl+C`, then delete the SQLite database file shown at startup. SQLite may also have `-shm` and `-wal` sidecar files beside it; delete those after the server is stopped. This prototype does not provide per-learner deletion.

There is no automatic expiration; test responses remain in the database until you delete the file.

## Before any public release

This prototype is not an account system, a production database service, or a finished privacy program. Before collecting real responses, choose a hosted database/authentication service, require secure account authentication if desired, restrict administrative access, add learner-accessible deletion/export, set a retention policy, and review whether sensitive questions are necessary. Never put database credentials in browser JavaScript.

## Tests

Run `npm test` for database/API tests. Tests use temporary databases and do not touch the default response database.
# STRIVE-Independent-Learning-Site
This is where I will store the files for my STRIVE project.
