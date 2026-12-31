# Meetly backend

Node.js, Express, TypeScript, MongoDB with Mongoose. Runs independently of the frontend.

## Setup

Needs Node 22.18 or newer and a running MongoDB.

```bash
npm install
cp .env.example .env
npm run seed
npm run kb:ingest
npm run dev
```

Set `FIREBASE_PROJECT_ID` in `.env` to the project the frontend uses; with any other value every
signed-in request gets a 401. To work without a Firebase project, use the
[local sign-in setup](../README.md#local-sign-in-and-photos). Also set `GEMINI_API_KEY`: the server does not start without it. Then `http://localhost:3000/api/health` should report `ok`.

Photos need the Firebase Storage bucket, the Cloud Vision API and a service account key:

1. Set `FIREBASE_STORAGE_BUCKET` to the bucket name in the Firebase console under **Storage**.
2. Create a key under **Project settings > Service accounts > Generate new private key**. It gives full
   access to the project, so keep the file outside the repository.
3. Enable the **Cloud Vision API** and billing in the Google Cloud project of that key.
4. Set `GOOGLE_APPLICATION_CREDENTIALS` to the absolute path of the file and restart.

The key is also needed with the emulators, because Cloud Vision has none: photos are then stored
locally, but still sent to Google to be checked. With a `demo-` project ID, use the key of any real
project that has the API enabled.

Without a key everything else works, and photo requests get a 503.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run from source, restarting on changes |
| `npm run build` | Type-check and compile to `dist/` |
| `npm start` | Run the compiled server |
| `npm run seed` | Add missing profile requirements to MongoDB; run it after filling in `.env` |
| `npm run kb:ingest` | Embed `knowledge/*.md` with Gemini and store it in MongoDB for Priya. Run it after filling in `.env` and after every change to these files; only changed passages are embedded again |
| `npm run typecheck` | Type-check only |
| `npm run lint` | Lint with oxlint |
| `npm test` | Run tests once. Needs MongoDB on `127.0.0.1:27017` or `MONGODB_TEST_SERVER`; uses temporary databases |
| `npm run test:watch` | Run tests in watch mode |

## Demo profiles

50 made-up profiles for Discover, added by a Python script (3.9 or newer):

```bash
python3 -m venv .venv
.venv/bin/pip install -r scripts/demo_profiles/requirements.txt
.venv/bin/python scripts/demo_profiles/seed.py
```

It uses `MONGODB_URI` from the environment or `.env`. Repeating it adds no duplicates and restores
demo profiles that were changed in MongoDB. Edit them in `scripts/demo_profiles/profiles.py` and run
it again. It also draws the portraits into `frontend/public/demo-profiles`.

Test it with `.venv/bin/python scripts/demo_profiles/test_seed.py`. To take the demo profiles out of
Discover, drop the `demoprofiles` collection; users are not in it.

## Structure

| Path | Responsibility |
| --- | --- |
| `src/server.ts` | Entry point: checks settings, connects to MongoDB, listens, shuts down |
| `src/app.ts` | Builds the Express app: security headers, CORS, JSON, routes, errors |
| `src/config` | Environment validation |
| `src/routes` | Maps URLs to controllers |
| `src/controllers` | Reads requests and sends responses, no business logic |
| `src/services` | Business logic |
| `src/models` | Mongoose models, described in [profile data model](../docs/profile-data-model.md) |
| `src/schemas` | Zod schemas of profile requirements and answers |
| `src/seeds` | Initial profile requirements, and the script that loads the knowledge base |
| `scripts/demo_profiles` | Python script that adds the [demo profiles](#demo-profiles) |
| `knowledge` | What Priya may say about Meetly, see [Priya chat](../docs/priya-chat.md#knowledge-about-meetly) |
| `src/middleware` | Sign-in check and error responses |
| `src/lib` | MongoDB, Firebase, Gemini and Cloud Vision setup, `HttpError`, `parseBody` |
| `tests` | Tests, in the same folders as the code they cover in `src` |

## API

| Endpoint | Sign-in | Response |
| --- | --- | --- |
| `GET /api/health` | No | 200, or 503 when MongoDB is disconnected |
| `GET /api/me` | Yes | `{ "uid": "...", "email": "..." }` of the signed-in user |
| `GET /api/profile` | Yes | Own profile status: `isComplete`, `completedAt`, `completed`, `missing`, `invalid`, `missingRequiredFields`, `bio` |
| `PATCH /api/profile` | Yes | `{ "saved": [], "rejected": [], "status": {} }`. Body: `{ "firstName": "Asha" }`, one or more fields; `null` removes an answer |
| `PUT /api/profile/bio` | Yes | Own profile status. Body: `{ "text": "..." }`, approved because the user wrote it |
| `POST /api/profile/bio/approval` | Yes | Own profile status. Body: `{ "text": "..." }`, the suggestion the user has seen; 409 `bio_changed` if there is a newer one |
| `POST /api/profile/completion` | Yes | Own profile status. Completes the profile if nothing is missing; check `completedAt` |
| `POST /api/profile/photos` | Yes | 201 with `{ "photoId": "...", "status": {} }`. Body: one JPG, PNG or WebP file itself, up to 10 MB |
| `DELETE /api/profile/photos/:photoId` | Yes | Own profile status, after deleting an own photo |
| `GET /api/profiles` | Yes | `{ "profiles": [] }` for Discover: up to 50 other users with a completed profile, latest first, then all demo profiles. Each has `id`, `isDemo`, `firstName`, `age`, `location`, `interests`, `bio` and `photo` |
| `GET /api/photos/:photoId` | Yes | The photo as WebP, for every signed-in user |
| `POST /api/conversation` | Yes | `{ "message": { "role": "assistant", "content": "..." }, "picker": null, "bio": null }`, the next reply from Priya |

`PATCH /api/profile` saves the valid fields even if others are invalid, and answers 200 either way:
check `rejected`.

Photos cannot be changed with `PATCH /api/profile`. Uploading can also answer 400 `invalid_photo`, 409
`too_many_photos`, 413, 415 `unsupported_photo_type`, 422 `photo_rejected`, 422
`photo_review_required`, 503 `photo_storage_unavailable` and 503 `photo_moderation_unavailable`. The
photo is stored in none of these cases. Both 422 errors have `reasons`:

| Error | `reasons` |
| --- | --- |
| `photo_rejected` | `adult`, `violence`, `racy`, `no_face`, `screenshot`, `document`, `meme` |
| `photo_review_required`: the check could not decide | `unclear_face`, `possible_weapon`, `possible_screenshot`, `possible_document`, `possible_meme` |

`{ "error": { "code": "photo_rejected", "message": "...", "reasons": ["adult"] } }`.

`POST /api/conversation` takes `{ "messages": [{ "role": "user", "content": "..." }] }`: the whole
conversation, oldest first, ending with a `user` message. An empty list
returns Priya's greeting. `role` is `user` or `assistant`. At most
100 messages of 4000 characters, and 100 kB in total. Besides 400 and 401 it can answer:

| Status | Code | Meaning |
| --- | --- | --- |
| 422 | `reply_blocked` | Gemini's safety filter refused |
| 502 | `assistant_unavailable` | Gemini failed or is set up wrongly; the log says why |
| 429 | `rate_limited` | More than 20 requests within a minute |
| 429 | `assistant_cooldown` | A break after 5 unrelated messages in a row |
| 429 | `daily_budget_reached` | More than 200 requests on this UTC day |
| 503 | `usage_check_unavailable` | The limits cannot be checked, because MongoDB does not answer |
| 503 | `assistant_busy` | Gemini quota reached or Google overloaded; the log says which |
| 504 | `assistant_timeout` | No reply within 30 seconds |

Every 429 is from Meetly's own limits, never from Gemini. It has a `Retry-After` header and the same
number of seconds as `error.retryAfterSeconds`. See [limits](../docs/priya-chat.md#limits-per-user).

`picker` is `null`, or asks the client to show a picker or options with the message:
`{ "field", "label", "inputMethod", "validation" }`, for a location sometimes with `place`, a town to
search for first, where `inputMethod` is `date_picker`,
`location_picker`, `photo_upload`, `single_select` or `multi_select`. For the last two,
`validation.choices` are the options, straight from MongoDB. The client saves the answer first (photos with
`POST /api/profile/photos`, the rest with `PATCH /api/profile`) and then
sends a message that says what was picked.

`bio` is `null`, or a suggested bio in the message that waits for a decision:
`{ "text", "maxLength" }`. The user approves it (`POST /api/profile/bio/approval`), saves an edited
one (`PUT /api/profile/bio`), or answers Priya in words.

Errors always look like `{ "error": { "code": "not_found", "message": "..." } }`. Throw an
`HttpError` for messages the client may see; anything else is logged and sent as a plain 500.

In `GET /api/profiles`, `photo` is `{ "type": "stored", "id": "<photo ID>" }`, or
`{ "type": "demo", "id": "demo-01" }` for a portrait that is part of the frontend.

## Decisions

- **Demo profiles have their own collection**, `demoprofiles`, not a flag on user profiles. They have no
  Firebase account, and nothing that reads or changes users can include them by mistake.
- **Discover sends public details only**: the age instead of the date of birth, no coordinates and no
  user ID. It does not filter by partner preference yet.
- **Protected by default**: routes added after `requireAuth` in `src/routes/index.ts` need a
  Firebase ID token. The user is in `response.locals.user`.
- **Priya works on the profile through tools** in `src/services/profileTools.ts`, which call the
  services in `profile.ts`. They are created for each request with the user ID from the token, so the
  model cannot choose whose profile it changes. Fields and choices come from MongoDB.
- **Priya only talks about Meetly and the user's own profile.** A separate check sorts every message
  before she sees it, and code decides what happens, see
  [permitted topics](../docs/priya-chat.md#permitted-topics). `PRIYA_ALLOWED_TOPICS` opens further topics.
- **Limits for Priya are counted in MongoDB**, not in memory or Redis. MongoDB is there already, and
  counts hold across restarts and several servers.
- **The backend enforces what matters, not the prompt**: photos only come from the picker, a typed
  location is saved only with the position of a clear match from the place search,
  a bio is suggested only when
  everything else required is there, answered fields change only if the quoted words are in the latest message, and a bio can be
  approved only if Priya's previous message showed it.
- **A second, small Gemini request checks for forgotten pickers** when a reply has none although a
  detail with a picker is missing. Instructions alone did not make the model open them reliably.
- **Priya answers questions about Meetly from `knowledge/`**, searched by meaning. The embeddings are in
  the local MongoDB and compared in Node.js, so no vector database is needed.
- **Profile answers go to Google** as part of the prompt. The coordinates of a location do not.
- **Google accounts only**: valid tokens from other Firebase sign-in methods get a 403.
- **Conversations are not stored**: the client sends the whole conversation each time, so it could
  also invent earlier replies. That can only affect the user's own profile.
- **Gemini errors are logged by status and message only**: the SDK's error objects contain what the
  user wrote.
- **The service account key is for photos only**, to check and store them: checking ID tokens needs just the project ID.
- **Photos go through this API, never directly to Firebase**: `storage.rules` denies all direct access.
- **Every photo is encoded again** as WebP, at most 2048 pixels wide and high. That proves it is an
  image and removes metadata, such as where it was taken.
- **Every photo is checked by Cloud Vision before it is stored**, since every signed-in user can load
  stored photos. Google gets the file as it would be stored, so without metadata. The limits are in
  `src/services/photoModeration.ts`.
- **One request asks for SafeSearch, faces, labels and text.** Google bills each of the four.
- **Every photo needs a clear face.** Faces are detected, not recognised: nothing tells whose they are.
  With a clear face, text alone never counts against a photo.
- **Nobody reviews photos**, so one the check cannot decide on is refused with `photo_review_required`.
- **A photo that cannot be checked is refused** with a 503: an outage, a timeout and a missing or
  malformed answer never count as approval. An empty list of faces is an answer, no labels at all are
  not. A list Google leaves out looks the same as an empty one, so missing text goes unnoticed.
- **Photos stored before this check existed are not checked again.**
- **The Auth emulator needs a `demo-` project ID**: with an emulator set, the Firebase SDK accepts
  unsigned tokens, so the server refuses to start with it on a real project.
- **Revoked sessions last up to an hour**: ID tokens are checked without asking Firebase whether the
  account was disabled since. Asking would need a service account key.
- **Node runs TypeScript directly** and loads `.env` itself, so there is no `tsx` or `dotenv`.
  Imports therefore end in `.ts`; the build rewrites them to `.js`.
- **The server exits if MongoDB is unreachable at startup** instead of accepting requests that fail.
