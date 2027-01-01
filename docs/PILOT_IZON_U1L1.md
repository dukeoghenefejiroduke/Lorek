# Closed Android Pilot Runbook — `izon-u1-l1`

This runbook prepares and verifies the single closed Android pilot for **`izon-u1-l1`** (`Basic Greetings`, listening exercise `iz-u1-l1-listen`) against staging using the existing Expo app and Express/MongoDB/Cloudflare R2 backend.

> **Safety rules**
> - Never run `backend/src/seed.js`, `deleteMany()`, or `drop()` against staging or production.
> - Use only real native speaker recordings. Leave `audioUrl: null` until a speaker clip with explicit `permissionToPublish: true` and a speaker-supplied dialect is approved by a reviewer/admin.
> - Never commit secret values (MongoDB URIs, JWT secrets, R2 keys, or `SENTRY_AUTH_TOKEN`).

---

## 1. Staging Backend Environment Variables (Render)

Set these variables on the staging backend service (`https://lorek.onrender.com/api` by default). Confirm values remain server-side only:

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `PORT` | Yes | Assigned by Render (defaults to `5000` in `backend/src/server.js`) |
| `MONGODB_URI` | Yes | **Confirmed name** read by `backend/src/config/database.js` and `upsertIzonU1L1Pilot.js` |
| `REDIS_URL` | Optional | Caching/readiness probe (`/ready` checks Redis `ready`) |
| `JWT_SECRET` | Yes | Strong random secret |
| `REFRESH_TOKEN_SECRET` | Yes | Strong random secret |
| `ALLOWED_ORIGINS` | Recommended | Comma-separated web/admin origins if browser testers are used |
| `R2_ENDPOINT` | Yes | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | Yes | Scoped R2 access key |
| `R2_SECRET_ACCESS_KEY` | Yes | Scoped R2 secret key |
| `R2_BUCKET_NAME` | Yes | Public bucket for **approved** audio only (`public/approved/...`) |
| `R2_PRIVATE_BUCKET_NAME` | **Yes (critical)** | Separate **non-public** bucket for pending/rejected/withdrawn audio: **Public Access OFF, no `r2.dev` subdomain, no custom domain**. Do **not** leave unset — `backend/src/services/r2Service.js:21` falls back to `R2_BUCKET_NAME` if omitted (logs a warning). |
| `R2_PUBLIC_URL` | Optional | Custom public domain attached **only** to `R2_BUCKET_NAME` |

---

## 2. Non-Destructive Staging Upsert (`izon-u1-l1` only)

Run from `backend/` against the staging database:

```bash
MONGODB_URI="<staging-mongodb-uri>" node src/scripts/Izo/upsertIzonU1L1Pilot.js
```

Expected behavior:
- Idempotent (safe to re-run); deletes/drops nothing.
- Preserves existing lesson text and any already-approved audio.
- Requires the `IZON` language document to already exist.
- Ensures exactly:
  - 1 Course: `Izon Beginner Course`
  - 1 Section: `Beginner Track`
  - 1 Unit: `Unit 1 — Greetings & Introductions`
  - 1 Module: `order: 1`, `level: beginner`
  - 1 Lesson: `Basic Greetings` (tagged `izon-u1-l1`), with 4 exercises (`multiple-choice`, `translation`, `fill-blank`, `listening` id `iz-u1-l1-listen`)
  - 1 Vocabulary entry: `Seridou / Baidẹ` (or reuses existing `Seridou`), tagged `izon-u1-l1` and `iz-u1-l1-listen`, with `pronunciation.audio.url: null` and `verified: false` until a real clip is approved.

Check staging for any leftover legacy fake sample audio URLs before inviting testers (read-only query in `mongosh` or MongoDB Atlas):

```javascript
db.vocabularies.find(
  {
    $or: [
      { "pronunciation.audio.url": /sample-verified|ogbia-sample/i },
      { "pronunciation.audio.url": /private\/pending/i }
    ]
  },
  { izonWord: 1, "pronunciation.audio": 1 }
)
```

Expected result: **0 documents**.

---

## 3. Staging Curl Verification Checks

Set variables in your shell first (do not paste real tokens into docs or git):

```bash
BASE="https://lorek.onrender.com"
LEARNER_TOKEN="<learner-jwt>"
REVIEWER_TOKEN="<reviewer-or-admin-jwt>"
LESSON_ID="<izon-u1-l1-mongo-_id>"
CONTRIB_ID="<audio-contribution-_id>"
```

1. **Health check** (no auth):
   ```bash
   curl -i "$BASE/api/health"
   ```
   Expected: `200 OK`, JSON with `"status":"ok"`.

2. **Lesson fetch as learner** (`LessonDetailScreen` calls `GET /api/lessons/:id` using Mongo `_id`):
   ```bash
   curl -s -H "Authorization: Bearer $LEARNER_TOKEN" "$BASE/api/lessons/$LESSON_ID" | jq '.data.exercises[] | {id, type, word, audioUrl, correctAnswer}'
   ```
   Expected: `200 OK`; all 4 exercises present; `iz-u1-l1-listen` has `audioUrl: null` before approval (and never leaks `private/pending/` or unverified URLs).

3. **Learner blocked from moderation endpoints**:
   ```bash
   curl -i -H "Authorization: Bearer $LEARNER_TOKEN" "$BASE/api/admin/pending-audio"
   curl -i -X POST -H "Authorization: Bearer $LEARNER_TOKEN" -H "Content-Type: application/json" \
     -d '{"wordId":"<wordId>","contributionId":"<contribId>","action":"withdraw"}' \
     "$BASE/api/admin/verify-audio"
   ```
   Expected: `403 Forbidden` on both.

4. **Pending / rejected / withdrawn audio blocked on approved stream**:
   ```bash
   curl -i "$BASE/api/audio/approved/$CONTRIB_ID/stream"
   ```
   Expected:
   - Before approval (pending): `404 Not Found`
   - While approved (`status: 'approved'`, `permissionToPublish: true`, `verified: true`): `302 Found` to approved public URL
   - After rejection or withdrawal: `404 Not Found`

5. **Takedown (withdraw) as reviewer/admin**:
   ```bash
   curl -i -X POST -H "Authorization: Bearer $REVIEWER_TOKEN" -H "Content-Type: application/json" \
     -d '{"wordId":"<wordId>","contributionId":"<contribId>","action":"withdraw"}' \
     "$BASE/api/admin/verify-audio"
   ```
   Expected: `200 OK`; `status: "withdrawn"`, `verified: false`, `audioUrl: null`; R2 object removed; matching lesson exercise `audioUrl` cleared; vocabulary entry and lesson text preserved.

6. **XP-once lesson completion**:
   ```bash
   curl -s -X POST -H "Authorization: Bearer $LEARNER_TOKEN" -H "Content-Type: application/json" \
     -d '{"score":100,"timeSpent":60}' "$BASE/api/lessons/$LESSON_ID/complete"
   ```
   Expected: First completion awards XP (`> 0`); repeat completion returns `0` extra XP.

---

## 4. Android Pilot Prep & Manual Test Checklist

### Launch Expo against staging

From `frontend/`:

```bash
EXPO_PUBLIC_API_URL="https://lorek.onrender.com/api" npx expo start
```

For a standalone Android build against staging:

```bash
EXPO_PUBLIC_API_URL="https://lorek.onrender.com/api" npx expo run:android
```

- `web/app/` does **not** need rebuilding for native Android testers. Rebuild the Expo web export only if browser testers will use `/app` and need client changes (such as the `AudioPlayer.js` replay-after-finish fix).

### Ordered Manual Checklist (use separate Learner and Reviewer accounts)

1. Confirm staging `/api/health` returns `200 OK`.
2. Sign in as **Learner** on Android and open **Izon Beginner Course → Unit 1 → Basic Greetings (`izon-u1-l1`)**.
   - Lesson routes via MongoDB `_id` (`LessonsScreen` → `LessonDetailScreen`).
   - Confirm `iz-u1-l1-listen` renders cleanly with `audioUrl: null` (no broken player, no leaked URL).
3. Complete the lesson **without audio**: confirm completion succeeds and awards XP **once**.
4. Re-complete the lesson: confirm **no extra XP** is awarded.
5. Submit a **real native speaker recording** for `Seridou / Baidẹ` with an explicit speaker-selected **dialect** and **`permissionToPublish: true`**.
6. As **Learner**, confirm the pending clip does **not** appear in the lesson and `/api/audio/approved/:contributionId/stream` returns `404`.
7. In Cloudflare R2, confirm the pending object landed in `R2_PRIVATE_BUCKET_NAME` (not `R2_BUCKET_NAME`) and is unreachable without a presigned URL.
8. Sign in as **Reviewer (`role: "moderator"` or `"admin"` — `backend/src/models/User.js` does not include a `"reviewer"` enum value)**, open pending audio, **play** the signed preview URL, verify the dialect tag, and test **reject** on a throwaway clip (confirm learner still gets `404`).
9. **Approve** a consented real speaker clip for `Seridou / Baidẹ`.
10. As **Learner** on Android, reopen `izon-u1-l1`: confirm the approved clip **plays**, finishes, and **replays** reliably using both the replay button and pressing play again after completion.
11. **Withdrawal test**: as **Reviewer/Admin**, call `POST /api/admin/verify-audio` with `action: "withdraw"`. Confirm:
    - `/api/audio/approved/:contributionId/stream` returns `404`.
    - The approved R2 object is deleted / unreachable.
    - Reloading `izon-u1-l1` shows `audioUrl: null` (no error screen).
    - Vocabulary entry and lesson text remain intact.
    - Confirm learner receives `403` when attempting moderation endpoints.

---

## 5. Rotate Hardcoded `SENTRY_AUTH_TOKEN` in `codemagic.yaml`

A `SENTRY_AUTH_TOKEN` value is currently hardcoded in `codemagic.yaml` (line 9). Rotate it before piloting:

1. **Revoke the exposed token in Sentry**:
   - Open Sentry → **Settings → Developer Settings / Auth Tokens** (or **Account → API → Auth Tokens**).
   - Locate the compromised token and **Revoke / Delete** it immediately.
2. **Create a new least-privilege token** (e.g., `project:releases`, `org:read`) for source map uploads only.
3. **Store it in Codemagic encrypted secrets**:
   - Open Codemagic → **App settings / Team settings → Environment variables**.
   - Create a group (e.g., `sentry_secrets`) and add variable `SENTRY_AUTH_TOKEN` with **Secure** toggled **ON**.
4. **Update `codemagic.yaml`**:
   - Delete the literal `SENTRY_AUTH_TOKEN: ...` line from `environment.vars`.
   - Reference the encrypted group under `environment.groups` (e.g., `- sentry_secrets`).
5. **Confirm git hygiene**: run `git grep -n "SENTRY_AUTH_TOKEN"` and confirm only variable names/references remain. Consider rotating any other tokens committed in git history.

---

## 6. How to Repeat for the Next Language

1. Confirm the target `Language` document exists in MongoDB.
2. Author one real lesson with reviewer-checked text and vocabulary entries (never invent words, dialects, pronunciations, or audio).
3. Add a dedicated non-destructive upsert script following `backend/src/scripts/Izo/upsertIzonU1L1Pilot.js`:
   - Stable lesson tag and listening exercise `id` with `audioUrl: null`.
   - Preserve existing lesson text and approved audio on re-runs.
4. Keep `R2_PRIVATE_BUCKET_NAME` non-public with no `r2.dev` or custom domain.
5. Run the same local round-trip checks (upsert idempotency, schema validation, no audio leaks, XP-once, withdrawal takedown → `404`), then run the curl checks and manual Android checklist above using separate learner and reviewer accounts.
