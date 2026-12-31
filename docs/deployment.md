# Hosting on Render

`render.yaml` describes both applications: `meetly-api` (backend) and `meetly-web` (frontend, a static
site). Render builds them from the `main` branch on GitHub and deploys every push to it.

Secrets are entered in Render only. The GitHub repository must never contain them.

## 1. Database

Render does not host MongoDB, so use [MongoDB Atlas](https://www.mongodb.com/atlas).

1. Create a free cluster, preferably in Singapore, close to the API.
2. Create a database user with a generated password.
3. Under Network Access, allow the outbound addresses of `meetly-api`. Render shows them under
   Connect > Outbound once the service exists. Allow your own address too, for the next step.
4. Copy the connection string and add the database name: `mongodb+srv://<user>:<password>@<host>/meetly`.
5. Fill the database from this computer. `kb:ingest` uses Gemini, which costs a little.

```bash
cd backend
read -rs "MONGODB_URI?Connection string: " && export MONGODB_URI
npm run seed
npm run kb:ingest
.venv/bin/python scripts/demo_profiles/seed.py   # optional: 50 demo profiles
unset MONGODB_URI
```

Without `seed`, nobody can create a profile. Without `kb:ingest`, Priya cannot answer questions about Meetly.

## 2. Services

In Render: New > Blueprint, choose the repository, and enter the values it asks for.

| Service | Setting | Value |
| --- | --- | --- |
| `meetly-api` | `MONGODB_URI` | From step 1 |
| | `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `GEMINI_API_KEY` | As in `backend/.env` |
| | `FRONTEND_ORIGIN` | `https://meetly-web.onrender.com` |
| `meetly-web` | `VITE_API_BASE_URL` | `https://meetly-api.onrender.com/api` |
| | `VITE_FIREBASE_*` | As in `frontend/.env` |

If a name is taken, Render adds letters to the address. Then correct `FRONTEND_ORIGIN` and
`VITE_API_BASE_URL`, and deploy `meetly-web` again, because its address is built into the pages.

The first start of the API fails until Atlas allows its addresses. Deploy it again afterwards.

## 3. Firebase

1. `meetly-api` > Environment > Secret Files: add `firebase-key.json` with the contents of the service
   account key. Photos need it.
2. Firebase console > Authentication > Settings > Authorized domains: add the domain of `meetly-web`,
   without `https://`. Otherwise Google sign-in is refused.

## 4. Check

- `https://<meetly-api>/api/health` answers `{"status":"ok","database":"connected"}`.
- Sign in, chat with Priya, upload a photo, and reload the page on `/home`.

## Good to know

- A free API sleeps after 15 minutes without visitors, and the next visit waits about a minute.
- Set a spending cap for Gemini. The limits in `backend/.env.example` apply per user, not in total.
