# GYMBRW - ELITE

TEAM MEMBERS/COLLABORATORS:
GARCISO, SHAINA MARYJOH J. |
REYES, SOPHIA FLORENCE C. |
DINOY, ADRIAN NATHANIEL E.

GYMBRW is a React and Spring Boot fitness app with a PostgreSQL database. It uses a session cookie and CSRF tokens through relative `/api` requests. Flyway builds the schema and loads the exercise, machine, muscle, and quest catalog.

## Start the workspace on Windows

The prepared workspace uses PostgreSQL 17.7 and Maven 3.9.11 in the ignored `.local` folder. If the services are stopped, run these commands from the project root in separate PowerShell terminals.

```powershell
powershell -ExecutionPolicy RemoteSigned -File scripts/start-api.ps1 -WorkspaceDatabase
```

```powershell
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev -- --host 127.0.0.1
```

Open [http://localhost:5173](http://localhost:5173). Use `member@gymbrw.test` for training and `reviewer@gymbrw.test` for the Activity Reviewer. Read the corresponding `member` or `reviewer` password from `.local/demo-credentials.json`. Use Create Account to demonstrate the initial assessment.

## Set up a fresh checkout

Use JDK 21–25, Maven 3.9+, Node 22.12+ or 24+, and Docker Compose or a PostgreSQL 17 installation.

1. Copy the example configuration and edit `.env`. Replace the example database password. For demo accounts, set `DEMO_ENABLED=true` and choose two passwords of at least 10 characters in `DEMO_MEMBER_PASSWORD` and `DEMO_REVIEWER_PASSWORD`.

   ```powershell
   Copy-Item .env.example .env
   docker compose up -d --wait db
   ```

2. Start Spring and Vite in separate terminals from the root.

   ```powershell
   powershell -ExecutionPolicy RemoteSigned -File scripts/start-api.ps1
   ```

   ```powershell
   npm.cmd --prefix frontend ci
   npm.cmd --prefix frontend run dev -- --host 127.0.0.1
   ```

Spring applies Flyway migrations on startup. Demo mode creates the demo accounts, a reusable routine, two scheduled sessions and a sample leaderboard on its first run. On an existing PostgreSQL installation, create an empty database named `gymbrw` owned by a login named `gymbrw` and supply its password in `.env`. Change `DB_URL` and `POSTGRES_USER` there if your installation uses different values. Keep its listener on loopback.

Password recovery uses `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD`, `SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH` and `SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE` when connected to SMTP. Set `RESET_SENDER` and `PUBLIC_ORIGIN` to the sender and browser origin. Without SMTP, demo mode writes a 30-minute reset link to `<PHOTO_DIRECTORY>/demo-reset-outbox/<member-id>.txt`. The prepared workspace uses `.local/images` as its private storage directory.

## Open on your phone

Connect the laptop and phone to the same trusted Wi-Fi. Use `ipconfig` to find the IPv4 address under **Wireless LAN adapter Wi-Fi**. Start a Vite instance bound to that interface. For this workspace the tested address was `192.168.1.57`.

```powershell
npm.cmd --prefix frontend run dev -- --host 192.168.1.57
```

On the phone, open `http://192.168.1.57:5173`, substituting the address from `ipconfig` if it changes. If Windows prompts about network access, allow Node on **Private networks**. Only Vite needs to be reachable from the phone. Spring remains on `127.0.0.1:8080` and PostgreSQL on `127.0.0.1:5432`. [Vite proxy and server options](https://vite.dev/config/server-options)

### Trusted HTTPS for the live scanner

Phone browsers require a trusted secure context for camera access. On HTTP, open **Exercises → Scan Equipment QR** and enter `DACS-001` to demonstrate the same lookup. [Browser camera requirements](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

1. Install [mkcert](https://github.com/FiloSottile/mkcert#installation), then run these commands in a laptop terminal using the current Wi-Fi address.

   ```powershell
   New-Item -ItemType Directory -Force .local/tls | Out-Null
   mkcert -install
   $wifiIp = '192.168.1.57'
   mkcert -cert-file .local/tls/gymbrw-cert.pem -key-file .local/tls/gymbrw-key.pem localhost 127.0.0.1 $wifiIp
   Copy-Item (Join-Path (mkcert -CAROOT) 'rootCA.pem') .local/tls/gymbrw-rootCA.crt
   ```

2. Transfer only `gymbrw-rootCA.crt` to the phone. On iOS, open it, install the profile under **Settings → Profile Downloaded**, then enable full trust for it under **Settings → General → About → Certificate Trust Settings**. On Android, open **Settings → Security & privacy → More security settings → Install a certificate → CA certificate**, then select the file. The exact Android labels vary by version and phone maker. Use the phone browser once the user CA is trusted. [mkcert mobile setup](https://github.com/FiloSottile/mkcert#mobile-devices) · [Apple certificate trust](https://support.apple.com/en-us/102390)

3. Stop the HTTP Vite instance on the Wi-Fi address and restart Spring with secure session cookies and the HTTPS browser origin. In the frontend terminal, configure the certificate and start Vite again.

   ```powershell
   $env:SESSION_SECURE = 'true'
   $env:PUBLIC_ORIGIN = 'https://192.168.1.57:5173'
   powershell -ExecutionPolicy RemoteSigned -File scripts/start-api.ps1 -WorkspaceDatabase
   ```

   ```powershell
   $env:DEV_TLS_CERT = (Resolve-Path .local/tls/gymbrw-cert.pem).Path
   $env:DEV_TLS_KEY = (Resolve-Path .local/tls/gymbrw-key.pem).Path
   npm.cmd --prefix frontend run dev -- --host 192.168.1.57
   ```

4. Open `https://192.168.1.57:5173` on the phone, approve its camera prompt, and scan the [printable machine sticker](http://localhost:5173/equipment-sticker.html). Confirm the camera turns off after lookup or when leaving the scanner.

## Inspect PostgreSQL

| Setting | Prepared workspace |
| --- | --- |
| Type | PostgreSQL |
| Host | `127.0.0.1` |
| Port | `5432` |
| Database | `gymbrw` |
| User | `gymbrw` |
| Password | Read from `.local/pg-password` on this laptop. For Compose or your own PostgreSQL, use `POSTGRES_PASSWORD` from your local `.env`. |

Enter those values in DBeaver or pgAdmin. Expand **Schemas → public → Tables**, or open a SQL editor and run [demo-queries.sql](docs/demo-queries.sql). With the PostgreSQL command line installed, use `psql -h 127.0.0.1 -p 5432 -U gymbrw -d gymbrw -f docs/demo-queries.sql`. The prepared workspace also has a read-only JDBC shortcut.

```powershell
$env:POSTGRES_PASSWORD = (Get-Content .local/pg-password -Raw).Trim()
$driver = (Get-ChildItem .local/m2/org/postgresql/postgresql -Recurse -Filter '*.jar' | Select-Object -First 1).FullName
java --class-path $driver scripts/DbRead.java docs/demo-queries.sql
```

### Schema relationships

| Records | Relationships and constraints |
| --- | --- |
| `members`, `profiles`, `assessments`, `goals`, `weekly_targets`, `member_equipment` | Members own their profile, assessment history, goal and effective-dated weekly targets. The profile’s composite foreign key points to the current assessment for that member. |
| `exercises`, `equipment`, `muscles` | `exercise_equipment` and `exercise_muscles` map exercises to machines and muscle roles. |
| `routines`, `scheduled_sessions`, `workouts` | A routine has ordered exercises and each session snapshots its routine. A workout can reference one owned session or be independent. `workouts.session_id` is unique and a partial unique index limits each member to one active workout. |
| `workout_exercises`, `workout_sets`, `workout_sync_actions`, `personal_records` | Sets belong to a workout exercise through a composite foreign key. Set UUIDs and the `(workout_id, action_id)` primary key make repeated syncs safe. PRs reference their source sets and are rebuilt after edits or deletions. |
| `gym_attendance`, `facial_recognition_records` | A member can log one gym visit per training day. A visit may have one face match result reported by the member's browser. The server does not store a face template or photo. |
| `measurements`, `progress_photos` | Measurements are unique by member and date. Photo metadata has a UUID and owner. Image bytes are stored under the private backend directory and served after an ownership check. |
| `member_quests`, `xp_awards`, `activity_reviews`, `tier_milestones`, `notifications` | A quest is unique by member, day and code. An XP event references exactly one workout or quest, with uniqueness on each source. A review references one flagged workout and the deciding reviewer. Milestones and notifications use member-scoped uniqueness keys. |

### Presentation sequence

1. Sign in as the demo member. Open **Today → Start Workout**, log a working set, and complete the workout. Use the browser summary to show the set and PR. Run the first two data queries and refresh the browser summary to show persistence.
2. Open **Exercises → Scan Equipment QR**. Scan the sticker or enter `DACS-001`. Open one result, add it to a routine and show its mapping in the equipment query.
3. Log a waist measurement in **Progress**, or add a private photo in **Calendar**. Run the relevant query to show the new row. Use **Quests** to save progress and show the one XP award for the completed quest.
4. A workout outside the configured duration limits shows **Pending review**. Sign in as the reviewer, open **More pages → Activity Reviewer**, then approve or reject it. Check the Training leaderboard and the XP row.

## Gym attendance and optional face matching

Open **More pages → Gym Attendance** while signed in. **Check in manually** records one self-reported visit per training day using the server's configured training timezone. The page lists the latest 30 visits. No workout or attendance record is required to enroll in optional face matching.

To use the camera on a personal device, open **Set up face matching**, review the consent notice, then capture your face. After setup, **Check in with camera** compares a fresh capture to that enrollment and records a visit only when the local comparison reports a match. Use localhost or trusted HTTPS for browser camera access. Manual check-in works without the camera.

The browser loads the matching model from the app and processes frames locally. No face image, template, or score is sent to Spring Boot. The template is stored in this browser's site data for the signed-in account, not encrypted by the app. Use **Camera and privacy → Remove face from this browser** to delete it, or clear the site's browser data. Use **Remove saved match results** to delete all match metadata on your account while keeping the visits. Removing a template on one browser does not remove templates on other browsers.

A browser-reported match is not liveness or identity verification, proof of presence, or access control. Do not use it for admission, authentication, rewards, or other trust decisions. The feature does not match faces against other members.

The optional camera demo uses the pinned `@vladmandic/face-api` browser bundle. Its upstream repository is archived; reassess the dependency before deploying or relying on this feature. See [third-party licenses](frontend/public/licenses/).

Run the browser storage and comparison tests with `node --test frontend/test/attendance-device.test.js`. To run the attendance API integration tests, point `DB_URL` at a disposable PostgreSQL database, set the corresponding database credentials, and run `mvn.cmd -f backend/pom.xml "-Dtest=AttendanceIT" test`.

## Rules and verification

The demo uses Asia/Manila training days, Monday-start weeks, 150 XP per day, 50 workout XP, 100 XP per level and workout-duration flags below 60 seconds or above 14,400. The E, D, C, B, A and S training ranks use 0, 1, 5, 12, 25 and 50 eligible workouts respectively. Ranks D and above require a completed assessment. Recovery uses a 48-hour window and weights indirect sets at 40% of direct sets, with optional logged effort and time decay. Override values with the environment keys in [application.yml](backend/src/main/resources/application.yml).

Weight-loss and muscle-gain goals follow recorded body weight, strength goals count workouts with a PR, and endurance goals count completed training minutes. The weekly challenge uses the member’s goal and experience at the time it is assigned.

```powershell
mvn.cmd -f backend/pom.xml verify
npm.cmd --prefix frontend run build
node scripts/sticker.mjs
node scripts/smoke.mjs
```

Set `SMOKE_REVIEWER_PASSWORD` to the demo reviewer password for the approval and default daily-cap assertions. Set `SMOKE_RESET_OUTBOX=.local/images/demo-reset-outbox` on the prepared database to also verify the demo recovery link. The smoke script creates separate test accounts and check-ins on the configured database. Use `SMOKE_ORIGIN` for a different URL. The Playwright test uses a local Edge installation and `playwright-core` in `.local/browser`.

```powershell
npm.cmd --prefix .local/browser install playwright-core --no-audit --no-fund
node scripts/browser-check.mjs
```

Already opened workouts can log and queue sets in development mode during an outage. The production build caches the application shell on a secure origin for reopening a previously loaded workout offline. Test it using `npm.cmd --prefix frontend run preview -- --host 127.0.0.1` after building, then set `SMOKE_ORIGIN=http://localhost:4173` and `SMOKE_OFFLINE_RELOAD=true` for the browser test. The photo endpoints are excluded from the offline cache.

The prepared workspace passed Maven verification, the Vite build, Flyway migrations through V4, PostgreSQL checks, and Edge checks at 320, 768, and 1440 px. The browser suite covers front and back muscle selection, keyboard controls, switching volume periods, and offline workout sync. The branded PNG decoded to `DACS-001`. Physical phone camera permission, scanner behavior over trusted HTTPS, and a printed sticker scan still need a device check.

See [Stitch route and asset mapping](docs/stitch-map.md).
