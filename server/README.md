# Bolchal AI tutor server

Conversation practice in the app sends the role-play to this small server, which asks Claude (`claude-opus-5-5`) for the tutor's next line, a translation, a gentle correction of your last message, and reply suggestions. Your Anthropic API key stays here and never ships inside the app.

## Run it

```bash
cd server
npm install
# macOS / Linux
ANTHROPIC_API_KEY=sk-ant-... npm start
# Windows PowerShell
$env:ANTHROPIC_API_KEY="sk-ant-..."; npm start
```

It listens on port 8787 (set `PORT` to change it). Check it with `http://localhost:8787/health`.

## Point the app at it

- **Web app:** works automatically with `http://localhost:8787`.
- **Phone:** in the app, go to Settings → AI tutor server and enter `http://<your computer's IP>:8787`, with the phone on the same network. Or set `EXPO_PUBLIC_TUTOR_URL` before starting Expo or building.

## Notes

- Each tutor turn is one Claude request at low effort with structured JSON output. If the model declines a message, the server-side fallback (`fallbacks: "default"`) retries it on another model in the same call.
- Set `TUTOR_MODEL` to use a different Claude model.
- **Protect it before sharing it.** Set `TUTOR_TOKEN` to a long random string and the server rejects requests without `Authorization: Bearer <token>`. Enter the same token in the app under Settings → AI tutor server.
- Each client address gets up to 40 tutor turns per 10 minutes. Change this with `TUTOR_RATE_LIMIT`.
- For production, also host it behind HTTPS.

## Friends and weekly leagues

The same server also runs the friends league (`social.mjs`). Players join with a display name and get a friend code; adding a friend's code makes you friends both ways, and the app shows a weekly XP ranking of you and your friends (weeks start on Monday). Finishing a week in first place with at least 50 XP moves you up a tier (Bronze, Silver, Gold, Diamond). Finishing last in a group of three or more moves you down.

- **Data:** stored in `server/data/social.json` (change with `SOCIAL_FILE`). It holds display names, friend codes, a hash of each player's secret, friend links and weekly XP. It is in `.gitignore`.
- **Limits:** `SOCIAL_RATE_LIMIT` requests per client address per 10 minutes (default 120). Names are 20 characters, a week can hold at most 10,000 XP, and XP can only go up within a week.
- **Trust:** there is no real sign-in. Each player's secret stops others from changing their score, but the app reports its own XP, so a determined player could fake it. This suits friends and small groups, not a public leaderboard.
- It uses the same `TUTOR_TOKEN` if you set one, and the same address in Settings → AI tutor server.
- Run it behind HTTPS before sharing it.

## Content error reports

The lesson screen has a **Report** button. Reports go to `POST /report` and are appended to `server/data/reports.jsonl` (change with `REPORTS_FILE`), one JSON line each: language, unit, exercise type, reason, an optional note, the exercise text, and platform. They contain no name, email or account id. `REPORTS_RATE_LIMIT` sets reports per client address per 10 minutes (default 30). It uses the same `TUTOR_TOKEN` if you set one. If the app cannot reach the server, it keeps reports on the device and sends them with the next one.

Turn the reports into a spreadsheet for reviewers with `node scripts/export-reports.mjs`, which writes `reports.csv`. Apply fixes in `src/content.js`.
