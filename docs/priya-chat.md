# Priya chat design

Priya is Meetly's AI matchmaker. She helps users complete their own profile in conversation and
answers questions about Meetly. She declines everything else. She runs on Gemini through the Vercel AI SDK (`ai` and `@ai-sdk/google`).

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
    Service --> Scope[Scope check]
    Service --> Tools[Profile tools]
    Tools --> Profile[Profile services]
    Rest[Profile and photo endpoints] --> Profile
  end
  Client --> Route
  Inputs --> Rest
  Service --> Gemini[Gemini API]
  Scope --> Gemini
  Profile --> Mongo[(MongoDB)]
  Rest --> Vision[Cloud Vision API]
  Rest --> Storage[(Firebase Storage)]
```

- **Only the backend talks to Gemini.** The API key never reaches the browser.
- **Gemini runs the conversation, the backend makes the rules.** Every change goes through the same
  profile services as the REST endpoints, with the same validation.
- **Two ways to save an answer.** Typed answers are saved by Priya's tools. Pickers, option buttons
  and the bio card save through REST first, then tell Priya in a normal message.
- **Typing always works, except for photos.** A date of birth can be typed, also in parts
  over several messages. Priya puts them together, and the backend validates the result. Dates such as
  03/04/2001 are not saved until the user has said which number is the month, and a year or day that the user has not
  written is refused, because Gemini tends to guess it.
- **A typed location is saved with its position**, which the backend looks up with Photon, the search
  the picker uses. Only a clear match is saved: the largest place with that name. Otherwise, as with
  Hyderabad in India and Pakistan, Priya asks which one is meant and the picker opens with a search for
  it. The same happens when the search fails.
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
  A->>M: Check and count the limits. Over a limit: 429 and stop
  A->>G: What is the latest message about?
  G-->>A: Its parts, by kind
  A->>A: Decide the scope. Unrelated or unclear: reply with fixed words and stop
  A->>M: Load requirements and profile
  A->>G: Instructions, profile, conversation, tools
  loop Up to 6 steps
    G-->>A: Tool calls
    A->>M: Validate and save
    A->>G: Tool results
  end
  G-->>A: Message text
  opt Not paused, a detail with a picker is missing and none is shown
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
| `services/scopePolicy.ts` | Permitted topics, the decision for a message and the fixed refusals. Pure functions, no AI |
| `services/scopeClassifier.ts` | `createScopeClassifier`: asks Gemini what a message is about and applies the policy |
| `services/abuseControl.ts` | `createAbuseControl`: requests, unrelated messages and cooldown per user |
| `services/aiUsage.ts` | Counts Gemini requests and tokens per user, day and purpose |
| `services/profileTools.ts` | `createProfileTools`: the tools for one reply to one user |
| `services/knowledge.ts`, `services/knowledgeTools.ts` | Knowledge base and the tool to search it |
| `services/profile.ts` | Profile rules and storage, unaware of AI |
| `server.ts` | Connects the parts. Tests pass in a fake model instead |

### Reply generator

1. Leaves out declined exchanges, then splits the history into Priya's last message and what the user
   has written since. The [scope check](#permitted-topics) decides whether and with which words to go on.
2. Creates the tools, bound to the user ID from the verified token.
3. If the history does not start with the user, adds an opening note: a greeting for new users, a
   welcome back for those who have saved something.
4. Calls `generateText` with one tool at a time, because later calls build on earlier ones. Tools are
   switched off once a picker is shown and in the last step, so a reply always ends with a message.
5. Checks for a forgotten picker with a second, small request, unless onboarding is paused. If that
   fails, the message is sent anyway.
6. Appends a suggested bio if the model left it out of its message, also when the message only asks
   about a bio that is still waiting for a decision.

| Limit | Value |
| --- | --- |
| Model steps per reply | 6 |
| Time for the reply, including retries | 30 seconds |
| Time for the picker check | 5 seconds |
| Time for the scope check, part of the 30 seconds | 8 seconds |
| Messages per request | 100, each up to 4000 characters |

### Permitted topics

Before Priya gets a message, a small Gemini request splits it into parts and gives each a kind:
`profile`, `meetly`, `small_talk`, an adjacent topic, `unrelated` or `unclear`. It has no tools and
decides nothing. `decideScope` turns the kinds into a scope:

| Scope | When | What happens |
| --- | --- | --- |
| `meetly_related` | Only Meetly, the own profile or small talk | Priya replies as described below |
| `allowed_product_adjacent` | Only adjacent topics on the allowlist | Priya replies, told that the topic is approved |
| `mixed` | Permitted and other parts | Priya gets only the quoted permitted words. The backend puts the refusal before her reply |
| `unrelated` | Nothing permitted | The backend declines in fixed words. No request to Priya, no tools, no knowledge search |
| `ambiguous` | Unclear, no usable classification, or a mixed message whose parts cannot be told apart | The backend asks what is meant, in fixed words |

- **Priya cannot answer what she never sees.** That is why a mixed message is cut, not only marked.
  Quotes must be the user's own words and may not contain a refused part.
- **Adjacent topics are off by default**: `date_places` and `dating_advice`. `PRIYA_ALLOWED_TOPICS`
  turns them on; an unknown name stops the server from starting.
- **Failures never permit anything.** An unusable answer counts as ambiguous. If Gemini cannot be
  reached, the request fails like any other, and the user can try again.
- **Declined exchanges are left out of later requests**, recognised by the fixed words. So "go on" cannot
  bring them back, and Priya's message before still counts: a stop because of the age, or a waiting bio.
- **Greetings, thanks and "Not now" skip the check**, as does opening the chat.
- **Her instructions say the same**, for messages the check sorts wrongly.

### Limits per user

| Limit | Default | Beyond it |
| --- | --- | --- |
| Requests in any 60 seconds | 20 | 429 `rate_limited` |
| Requests per UTC day | 200 | 429 `daily_budget_reached` |
| Unrelated messages in a row | 5 | 429 `assistant_cooldown` for 15 minutes, for every message to Priya |
| Unrelated messages per UTC day | 10 | Unrelated messages get another fixed reply (200). Everything else goes on as usual |

All are settings, see `.env.example`. They cover `POST /api/conversation` only: the profile, pickers and
photos keep working, and the account is never touched.

- **Only the scope `unrelated` counts.** Unclear messages, unusable checks and Gemini failures do not. A
  message about Meetly or the profile, also a mixed one, starts the row again. Small talk changes nothing.
- **One document per user in `aiguards`, with the user ID from the token as its key.** Each check is one
  `findOneAndUpdate` that decides and counts together, so simultaneous requests cannot see the same count.
- **Refused requests are not counted**, so trying again does not extend the wait.
- **If MongoDB does not answer, Priya does not either** (503), without waiting for it. Nothing is stored
  then, so nobody stays locked out.
- **`aiusages` has the Gemini requests and tokens** per user and UTC day, separately for the scope check
  (`scope`), Priya (`reply`) and the picker check (`picker`), also of failed replies. Tokens are added up only
  if Gemini reports them; `withoutUsage` counts the requests where it did not.
  `cachedInputTokens` is the part of `inputTokens` that Gemini reused at a lower price. To make that possible,
  the instructions are the same for every message, and the profile is a message of its own.
- **Neither contains messages.** MongoDB deletes `aiguards` after about two days without requests, and
  `aiusages` after 90 days.

### Tone during onboarding

Priya gets to know the user instead of going through a list. This is wording only, in `ONBOARDING` in
`services/conversation.ts` and in the results of the profile tools. What is saved and required stays the same.

- She takes up what the user has just said before she asks.
- She keeps to the `displayOrder` of the requirements. The backend names the next detail as `askNext` and corrects
  `nextField`, until the user puts a detail off.
- She may ask one small follow-up about an answer, such as why they date now, but never two in a row.
- After "skip all optional questions", the backend leaves the optional details out of what she sees and refuses their
  options, for the rest of the chat. A detail the user brings up again is possible.
- She does not take the user's word for photos: if the user says they have added one and none is saved, or wants to
  add one now, the backend opens the photo picker and tells her what is really saved.
- She shows that she understood an answer, value included, instead of reporting it as saved.

Everywhere, she sounds young and friendly in simple words (`INTRODUCTION`): no slang, few emojis and exclamation
marks, and no emojis for safety, privacy, legal, age or other serious topics. The user's bio keeps the user's own style.

### Questions during onboarding

Users can ask about Meetly at any time, but Priya does not keep a topic going herself.

| The user | Priya |
| --- | --- |
| Asks more about Meetly right after an answer about it | Stays with it, decided by the scope check: no question for the profile, no picker |
| Asks something new she can answer | Answers completely and returns to a missing detail in the same reply. The backend adds its picker or options |
| Asks in their own words for more about the same topic | Pauses onboarding for this reply, which is only about that |
| Asks something she cannot answer without a question back | Pauses onboarding for this reply and asks it |
| Closes the topic ("thanks") or asks to continue | Goes on with a missing detail |
| Says "yes" to something she offered | Gives it and returns to a missing detail. Otherwise each offer would lead to the next one |

- **Gemini decides which case** it is, from the conversation. **The backend enforces the rest**:
  no pause for a new question, and while paused no picker, no options, no new bio
  and no picker check.
- **The pause lasts one reply and is not stored.** The profile is untouched, so what was missing
  stays missing, and resuming always starts from the current profile.
- **Answers still count.** `update_profile` works while paused, for messages that contain both.
- Only the instructions decide how she returns, and keep her from asking for a detail in plain words
  while paused. Tests with a fake model cannot prove either, so try prompt changes with Gemini.

### After onboarding

Once nothing required is missing, Priya stops leading back to the profile, and `conversation.ts`
gives her other instructions (`AFTER_ONBOARDING` instead of `ONBOARDING`).

- Optional details are asked for only when the user wants to add something. Otherwise "skip" could
  never work, because nothing about the conversation is stored.
- The backend enforces part of this: `pause_onboarding` then never returns to a detail, and shows no
  picker or options.
- If a required detail goes missing or becomes invalid, she leads back to it again.

### Knowledge about Meetly

Priya answers questions about Meetly only from the Markdown files in `backend/knowledge`.

| Step | Where | What happens |
| --- | --- | --- |
| Ingest | `npm run kb:ingest`, `services/knowledge.ts` | Splits the files, embeds new passages as `RETRIEVAL_DOCUMENT`, stores them in `knowledgechunks`, removes old ones |
| Split | `services/knowledgeChunks.ts` | One passage per heading, long sections by paragraph. Headings stay with the text and are embedded with it |
| Search | `services/knowledge.ts` | Embeds the question as `RETRIEVAL_QUERY`, compares it with all approved passages by cosine similarity, returns the best five above the threshold |
| Answer | `search_meetly_knowledge` | Gives Priya headings and text, never scores or embeddings |

- **Only documents whose status starts with `approved` are searched.** Anything else counts as a draft.
- **Ingesting is safe to repeat.** A hash of model, title, heading and text tells what has changed.
  Nothing is written if embedding fails.
- **The threshold is measured, not guessed.** With the first document, unrelated questions reached at
  most 0.55, documented ones at least 0.60, so it is 0.58. Measure again when the documents grow.
- **It cannot tell whether a passage has the answer.** "Does Meetly have a dark mode?" is as similar to
  the document as questions it does answer. Priya then gets passages and has to say that they do not.
- **A failed search is not an empty one.** Priya says that she cannot check right now.
- **Questions go to Google to be embedded**, rephrased by Priya without personal details. They are not
  logged.

### Too young

A date of birth under the minimum age stops the conversation. The backend writes that reply itself:
it names the year, asks for nothing else and shows no picker. If Gemini stops in its own words, they
are replaced as well. Until the user gives a valid date,
every reply repeats it and nothing is saved. The stop is recognised from Priya's previous message and
not stored, so it ends when the chat is opened again. A date saved earlier stays.

### Tools

| Tool | Input | Effect | Enforced by the backend |
| --- | --- | --- | --- |
| `pause_onboarding` | `reason`, `quote`, `nextField` | This reply stays with another topic, or returns to `nextField` after a new question | A follow-up counts only if `quote` is in Priya's previous message, outside its questions. Returns only to a detail that is missing, and to none once everything required is there. While paused, shows no picker or new bio. Not before the user has written, or while a bio has to be shown |
| `get_profile_status` | none | Returns completed, missing and invalid details, and the bio | Coordinates and photo IDs are left out |
| `update_profile` | `answers`: list of `field`, `value`, `quote`; `nextField` | Saves valid answers, returns the rejected ones with reasons. Shows the picker or options of `nextField`, which saves a request, unless an answer still needs the user | A saved answer changes only if `quote` is in the latest message. A first answer needs a quote from any of the user's messages, and free text has to share words with what was said. A location is looked up and saved only if it is clear. Photos and bio are refused, and so is a message like "done" as a text answer |
| `check_profile_completion` | none | Returns `isComplete` | |
| `show_picker` | `field` | Shows the date, location or photo picker | Only for fields with a picker, and not while a bio awaits a decision |
| `show_options` | `field` | Shows the choices as buttons | As above. Choices come from MongoDB |
| `search_meetly_knowledge` | `question` | Returns approved passages about Meetly | Nothing below the threshold, no drafts. Added by `services/knowledgeTools.ts` |
| `suggest_bio` | `contradiction`, `text` | Stores a bio as a suggestion | Needs every other required detail, and refused while Priya reports two answers that contradict each other, unless the user wrote the text |
| `approve_bio` | none | Makes the suggestion the bio | Only if Priya's previous message showed it |

The picker check has its own versions of `show_picker` and `show_options`, plus `no_picker`, which also
lists the missing details that are typed so that no similar one gets its options, for
messages that need neither.

Tool failures go back to the model as `{ error }`, so Priya can say that something did not work.

### Response

```ts
{
  message: { role: 'assistant', content: string }
  picker: { field, label, inputMethod, validation, place? } | null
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
| Over a [limit](#limits-per-user) | 429 | Wait. The chat counts down, then offers to try again |
| Limits cannot be checked | 503 `usage_check_unavailable` | Try again |

Answers saved before a failure stay saved.

## Low-level design: frontend

| File in `frontend/src` | Responsibility |
| --- | --- |
| `api/chat.ts` | `requestPriyaReply`: shortens long histories, sends them, validates the response |
| `hooks/useChat.ts` | Messages, pending reply, errors, current picker and bio. Allows one request at a time |
| `pages/ChatPage.tsx` | Layout, focus, and leaving for `/home` once the profile is completed |
| `components/chat/RequestedPicker.tsx` | Date, location or photo picker. Typing stays on and closes it, but nothing is sent while it saves. For photos typing is off until they are added or skipped |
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
  Vision instead, only to be checked on upload, which includes detecting faces.
- Logs contain the status and message of Gemini errors, never the conversation.

## Extending

- **New question of an existing type**: add a document to `profilerequirements`. No code needed.
- **New tool**: add it in `createProfileTools`, wrap its action in `runTool`, enforce its rules in code
  rather than in the instructions, and test it in `tests/services/profileTools.test.ts`.
- **More knowledge**: add or change a file in `backend/knowledge` with the same metadata, then run
  `npm run kb:ingest`.
- **Another Gemini model**: change `GEMINI_MODEL`.
- **Another provider**: change `lib/gemini.ts` and its settings.

## Known limits

- **The daily budget counts messages, not tokens.** One message can cause up to eight Gemini requests, each
  tried at most twice, and embeds a question for each knowledge search, which `aiusages` leaves out.
- **Limits are per account.** They do not stop someone with many Google accounts.
- **Conversations are lost** when the user leaves the page. Saved answers are not.
- **No streaming**: the user sees a typing indicator until the reply is complete.
- **The scope check can be wrong.** It is a model too. Try changes to it with Gemini, since tests with a
  fake model only prove what happens after the classification.
- **A mixed message stays whole in later requests**, because an answer can continue in the next message.
  Only her instructions then keep Priya from returning to the declined part.
- **Profile only**: Priya cannot see other profiles or suggest matches.
