# Meetly

AI-powered personalized dating app. Two applications that install and run separately:

- [frontend](frontend/README.md): React, TypeScript, Vite, Tailwind CSS. `http://localhost:5173`
- [backend](backend/README.md): Node.js, Express, TypeScript, MongoDB. `http://localhost:3000/api`

Design documents: [Priya chat](docs/priya-chat.md), [profile data model](docs/profile-data-model.md).
Hosting: [Render](docs/deployment.md).

## Local sign-in and photos

Without a Firebase project, the Firebase CLI can run sign-in and photo storage on this computer (needs Java 21 or newer):

```bash
firebase emulators:start --only auth,storage --project demo-meetly
```

Set `demo-meetly` as the project ID and uncomment the emulator settings in both environment files.
Google's window then offers made-up accounts. Accounts and photos disappear when the emulators stop.

Uploading photos also needs a Google Cloud key, because every photo is checked by Cloud Vision, which
has no emulator. See the [backend setup](backend/README.md#setup).

## Settings

Settings live in `backend/.env` and `frontend/.env.local`. Git ignores both; copy them from the
`.env.example` beside them.
# meetly
