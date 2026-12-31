# Meetly frontend

React, TypeScript, Vite, Tailwind CSS. Runs independently of the backend.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill in `.env.local` first: missing variables stop the app at startup and are listed in
the browser console. In the Firebase console, enable **Authentication > Sign-in method >
Google**. To work without a Firebase project, use the
[local sign-in setup](../README.md#local-sign-in-and-photos).

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run typecheck` | Type-check only |
| `npm run lint` | Lint with oxlint |
| `npm test` | Run tests once |
| `npm run test:watch` | Run tests in watch mode |
| `npm run preview` | Serve the production build |

## Structure

| Path | Responsibility |
| --- | --- |
| `src/api` | All backend communication; attaches Firebase ID tokens |
| `src/auth` | Session state, protected routes, Google sign-in and its error messages |
| `src/components` | Shared layout |
| `src/components/auth` | Google sign-in button, account details and the account dialog |
| `src/components/ui` | Design system components, no business logic |
| `src/components/chat` | Chat messages, composer and pickers |
| `src/components/profiles` | Swipeable profile card, and the user's own details and photos |
| `src/config` | Environment validation |
| `src/hooks` | Stateful logic shared with or extracted from pages |
| `src/lib` | Third-party SDK setup (Firebase) and small helpers |
| `src/pages` | Page-level components |
| `src/profile` | How far the own profile is, and the guard for completed profiles |
| `src/styles` | Design tokens |
| `tests` | Tests and their setup, in the same folders as the code they cover in `src` |

## Design system

Live reference: `/design-system`. Tokens live in `src/styles/tokens.css`; import components
from `src/components/ui`.

- Style with tokens only (`bg-canvas`, `text-ink-secondary`, `rounded-md`). Tailwind's default
  colours, radii, shadows and font sizes are removed, so classes like `bg-blue-500` do nothing.
- Pages draw edge to edge on phones. Pad anything at the top or bottom screen edge with
  `pt-safe-top` / `pb-safe-bottom`; `px-gutter` already covers the sides.
- To ask for something inside a conversation, put a picker (`DateOfBirthPicker`, `LocationPicker`,
  `PhotoUpload`, `ChipGroup`) in a `ChatPicker`.
  `PickerSteps.tsx` has the ones the chat uses. The chat demo on `/design-system` shows each one.
- Build mobile first: base classes target phones, `sm:` and up add larger layouts.
- `accent`, `taupe` and `success` are for decoration. They are too light for text, so use
  `accent-strong`, `ink-secondary` and `success-strong` there.

## Decisions

- **Firebase owns the session**: it saves it on the device and refreshes ID tokens. `AuthProvider`
  mirrors it; nothing else stores tokens. The API client retries a 401 once with a fresh token,
  which also signs out disabled accounts.
- **Google sign-in only**, in a pop-up. Firebase's redirect alternative fails in browsers that block
  third-party storage unless Firebase's sign-in page is served from our own domain.
- **First sign-in opens the chat**, later ones `/home` or the protected page that was asked for.
- **`/home` needs a completed profile**: `RequireCompletedProfile` sends everyone else to the chat.
  `ProfileProvider` asks the backend after each reply and completes the profile once nothing is
  missing, which leads from the chat to `/home`.
- **`/profile` shows what the backend returns**, in its order and with its labels, so a new question of
  an existing type appears without a code change. It is read-only and needs a completed profile, as
  `/home` does. Signing out is there too; in the chat it stays in the account dialog, because users
  without a completed profile cannot open `/profile`.
- **Stored photos are fetched, not linked** (`StoredPhoto`): the API needs the user's token, which an
  `<img>` address cannot carry.
- **oxlint**, the Vite template default: typescript-eslint does not support TypeScript 7 yet.
- **`parse` is required on API requests** so responses are validated at the boundary, not cast.
- **Native `<dialog>`** for Modal: focus trapping, Escape and focus restoration come from the browser.
- **Self-hosted Inter**: no requests to a third-party font host.
- **Installable, not offline**: the web manifest lets phones install Meetly as an app. There is no
  service worker, because nothing in the app works offline yet.
- **Priya's messages come from Gemini** through `POST /api/conversation`, including the greeting, so
  opening the chat costs one request. The whole conversation is sent each time, cut to its latest
  part when long. It lives in memory only: leaving the page starts a new
  one, which continues from the saved answers and shows a bio that waits for approval again.
- **Choices appear as chips above the text input** (`AnswerOptions`), which stays on. They come from
  the profile requirements in MongoDB; Priya only decides which question to ask.
- **Priya can ask for a picker** (`picker` in the reply). `RequestedPicker` shows it and the text input
  is off until it is answered or skipped. The answer is saved first, and only then does Priya hear of
  it. Photos are uploaded one by one, so trying again continues where an upload failed.
- **Messages refused by the safety filter or a cooldown stay visible but are not sent along with later
  ones**, because they would get those refused too. After a cooldown, "Try again" still sends one.
- **Limits of the backend (429) show the time left** (`useCountdown`). Until then nothing is sent and there
  is no "Try again", but typing works. `getReplyProblem` chooses the text by error code; texts of the
  API are never shown.
- **Discover shows other users and demo profiles** from `GET /api/profiles`. Demo profiles carry a
  badge, and their portraits are in `public/demo-profiles`, drawn by the backend's
  [seed script](../backend/README.md#demo-profiles). Likes, unlikes and green flags are not saved.
- **`LocationPicker` takes its search as a prop** and `PhotoUpload` only returns files, so the
  components stay independent of whichever place and storage services are chosen.
- **Maps use public OpenStreetMap servers**: tiles in `PlaceMap.tsx`, search in `src/api/places.ts`.
  Both are for light use without guarantees, so switch to a paid or self-hosted service before launch.
  Positions are rounded to about 1 km before leaving the device.
