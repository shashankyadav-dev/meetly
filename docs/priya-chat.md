# Priya chat design

Priya is Meetly's AI matchmaker. Today she does one job: help users complete their own profile in
conversation. She runs on Gemini through the Vercel AI SDK (`ai` and `@ai-sdk/google`).

Setup and endpoint reference: [backend](../backend/README.md), [frontend](../frontend/README.md).
What a profile contains: [profile data model](profile-data-model.md).

## High-level design

```mermaid
flowchart LR
  subgraph Browser
    Page[ChatPage] --> Hook[useChat]
    Hook --> Client[api/chat.ts]
    Page --> Inputs[Pickers, options, bio card]
  end
  subgraph Backend
    Route[POST /api/conversation] --> Service[Reply generator]
    Service --> Tools[Profile tools]
    Tools --> Profile[Profile services]
    Rest[Profile and photo endpoints] --> Profile
  end
  Client --> Route
  Inputs --> Rest
  Service --> Gemini[Gemini API]
  Profile --> Mongo[(MongoDB)]
  Rest --> Vision[Cloud Vision API]
  Rest --> Storage[(Firebase Storage)]
```

- **Only the backend talks to Gemini.** The API key never reaches the browser.
- **Gemini runs the conversation, the backend makes the rules.** Every change goes through the same
  profile services as the REST endpoints, with the same validation.
- **Two ways to save an answer.** Typed answers are saved by Priya's tools. Pickers, option buttons
  and the bio card save through REST first, then tell Priya in a normal message.
- **The profile is the memory.** Conversations are not stored. The browser sends the history with each
  message, and the current profile is added to the instructions.

## One message, step by step

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Backend
  participant G as Gemini
  participant M as MongoDB
  B->>A: Conversation and Firebase ID token
  A->>A: Verify token, validate messages
  A->>M: Load requirements and profile
  A->>G: Instructions, profile, conversation, tools
  loop Up to 6 steps
    G-->>A: Tool calls
    A->>M: Validate and save
    A->>G: Tool results
  end
  G-->>A: Message text
  opt A detail with a picker is missing and none is shown
    A->>G: Which picker does this message need?
    G-->>A: Picker, options or none
  end
  A-->>B: message, picker, bio
  B->>A: Refresh profile status
```

Replies arrive whole, not streamed, because the picker and the bio are only certain once the text
is finished.

## Low-level design: backend

| File in `backend/src` | Responsibility |
| --- | --- |
| `lib/gemini.ts` | `createGeminiModel`: the only file that knows the provider. Does not retry reached quotas (429) |
| `controllers/conversation.ts` | `postConversation`: validates the request, shapes the response |
| `services/conversation.ts` | `createReplyGenerator`: instructions, model call, limits, error mapping |
| `services/profileTools.ts` | `createProfileTools`: the tools for one reply to one user |
| `services/profile.ts` | Profile rules and storage, unaware of AI |
| `server.ts` | Connects the parts. Tests pass in a fake model instead |

### Reply generator

1. Splits the history into Priya's last message and what the user has written since.
2. Creates the tools, bound to the user ID from the verified token.
3. If the history does not start with the user, adds an opening note: a greeting for new users, a
   welcome back for those who have saved something.
4. Calls `generateText` with one tool at a time, because later calls build on earlier ones. Tools are
   switched off once a picker is shown and in the last step, so a reply always ends with a message.
5. Checks for a forgotten picker with a second, small request. If that fails, the message is sent anyway.
6. Appends a suggested bio if the model left it out of its message.

| Limit | Value |
| --- | --- |
| Model steps per reply | 6 |
| Time for the reply, including retries | 30 seconds |
| Time for the picker check | 5 seconds |
| Messages per request | 100, each up to 4000 characters |

### Tools

| Tool | Input | Effect | Enforced by the backend |
| --- | --- | --- | --- |
| `get_profile_status` | none | Returns completed, missing and invalid details, and the bio | Coordinates and photo IDs are left out |
| `update_profile` | `answers`: list of `field`, `value`, `quote` | Saves valid answers, returns the rejected ones with reasons | A saved answer changes only if `quote` is in the latest message. Location, photos and bio are refused |
| `check_profile_completion` | none | Returns `isComplete` | |
| `show_picker` | `field` | Shows the date, location or photo picker | Only for fields with a picker, and not while a bio awaits a decision |
| `show_options` | `field` | Shows the choices as buttons | As above. Choices come from MongoDB |
| `suggest_bio` | `text` | Stores a bio as a suggestion | Needs every other required detail, unless the user wrote the text |
| `approve_bio` | none | Makes the suggestion the bio | Only if Priya's previous message showed it |

The picker check has its own versions of `show_picker` and `show_options`, plus `no_picker` for
messages that need neither.

Tool failures go back to the model as `{ error }`, so Priya can say that something did not work.

### Response

```ts
{
  message: { role: 'assistant', content: string }
  picker: { field, label, inputMethod, validation } | null
  bio: { text, maxLength } | null
}
```

### Errors

| Cause | Response | What the user can do |
| --- | --- | --- |
| Gemini's safety filter | 422 `reply_blocked` | Rephrase. The refused message is not sent again |
| Quota reached or Google overloaded | 503 `assistant_busy` | Try again |
| No reply in time | 504 `assistant_timeout` | Try again |
| Any other Gemini failure | 502 `assistant_unavailable` | Try again |

Answers saved before a failure stay saved.

## Low-level design: frontend

| File in `frontend/src` | Responsibility |
| --- | --- |
| `api/chat.ts` | `requestPriyaReply`: shortens long histories, sends them, validates the response |
| `hooks/useChat.ts` | Messages, pending reply, errors, current picker and bio. Allows one request at a time |
| `pages/ChatPage.tsx` | Layout, focus, and leaving for `/home` once the profile is completed |
| `components/chat/RequestedPicker.tsx` | Date, location or photo picker. Typing is off while it is open |
| `components/chat/AnswerOptions.tsx` | Option buttons above the text input, which stays on |
| `components/chat/BioReviewCard.tsx` | Approve, edit or ask for another bio |

The frontend does not use the AI SDK. It knows only the response above, so the provider can change
without touching it.

## Security and privacy

- The endpoint needs a Firebase ID token. The user ID is not a tool input, so the model can neither
  see nor choose whose profile it changes.
- The browser supplies the history and could invent earlier replies. That can only affect the user's
  own profile.
- Messages and profile answers go to Gemini. Coordinates and photos do not. Photos go to Google Cloud
  Vision instead, only to be checked on upload.
- Logs contain the status and message of Gemini errors, never the conversation.

## Extending

- **New question of an existing type**: add a document to `profilerequirements`. No code needed.
- **New tool**: add it in `createProfileTools`, wrap its action in `runTool`, enforce its rules in code
  rather than in the instructions, and test it in `tests/services/profileTools.test.ts`.
- **Another Gemini model**: change `GEMINI_MODEL`.
- **Another provider**: change `lib/gemini.ts` and its settings.

## Known limits

- **No limit on requests per user.** One message can cause up to seven Gemini requests, plus retries,
  so a single account can use up the quota.
- **Conversations are lost** when the user leaves the page. Saved answers are not.
- **No streaming**: the user sees a typing indicator until the reply is complete.
- **Profile only**: Priya cannot see other profiles or suggest matches.
