# Profile data model

Which details a profile needs is stored in MongoDB, not in code. The backend compares a user's
answers with those requirements, so Priya can see what is completed, missing or invalid and ask
for it in any order.

## `profilerequirements`

One document per profile detail.

| Field | Meaning |
| --- | --- |
| `field` | Unique identifier, camelCase. Answers are stored under it, so never rename it |
| `label`, `description` | For people and for Priya |
| `dataType` | Kind of answer, see below |
| `isRequired` | Whether a complete profile needs it |
| `validation` | Rules, depending on `dataType` |
| `inputMethod` | `chat`, `date_picker`, `single_select`, `multi_select`, `location_picker`, `photo_upload` or `bio_review` |
| `isActive` | Inactive requirements are ignored; answers already given stay stored |
| `displayOrder` | Order in lists, not a fixed order of questions |

| `dataType` | Answer | `validation` |
| --- | --- | --- |
| `text` | Text | `maxLength` |
| `date_of_birth` | `YYYY-MM-DD` | `minAge`, `maxAge` |
| `choice` | One choice `value` | `choices`, `allowCustom`, `maxLength` |
| `choices` | List of choice values | as `choice`, plus `minItems`, `maxItems` |
| `location` | `name`, `region`, `latitude`, `longitude` | none |
| `photos` | List of photo IDs, main photo first | `minItems`, `maxItems` |
| `bio` | Not an answer, see [Bio](#bio) | `maxLength` |

A choice has a `value`, which is stored in profiles and must not change, a `label`, and optionally
`isExclusive` for choices like "None" that cannot be combined. `allowCustom` also accepts the user's
own words. Answers may use the value or the label, in any case.

### Changing requirements

`npm run seed` adds the 15 initial requirements that do not exist yet. It never changes existing
ones, so it is safe to repeat. After that, edit the documents in MongoDB; changes apply to the next
request. To stop asking for something, set `isActive` to `false`: a deleted initial requirement
comes back with the next seed.

A requirement that is set up wrongly, or having none at all, makes profile requests fail with a 500
and the reason in the log. Ignoring it could let incomplete profiles count as complete.

New fields of an existing `dataType` need no code. A new `dataType` needs a rule in
`src/schemas/profileRequirement.ts` and a check in `src/schemas/profileAnswer.ts`.

## `userprofiles`

| Field | Meaning |
| --- | --- |
| `firebaseUid` | Owner. A unique index allows one profile per user |
| `answers` | Valid answers by requirement `field` |
| `bio` | `text` and `approvedAt` of the approved bio, and a waiting `suggestion` |
| `isComplete`, `missingRequiredFields` | Copies for database queries, see below |
| `completedAt` | When the profile was first completed, see below |
| `revision` | Change counter that stops slow requests from storing outdated copies |
| `createdAt`, `updatedAt` | Set automatically |

A profile is created when its first valid answer or bio is saved.

### Completion

A profile is complete when every active required requirement has a valid answer. The bio is one of
them and counts only when approved. Optional details never matter, even with an invalid answer.

Answers are checked against the current requirements each time. `isComplete` in the database is
updated when a profile changes and by `checkProfileCompletion`. After changing requirements, the
copies of other profiles are outdated until then.

`completeProfile` turns a complete profile into the final one. It checks that the photo files exist in
the storage and sets `completedAt`. Photos whose file is lost are taken out of the profile, which is
then incomplete again. The API reports `completedAt` as `null` whenever a requirement is not met, so
clients need to look at nothing else to open the rest of the app.

### Bio

A generated bio is stored with `suggestBio` and stays a suggestion until the user says yes
(`approveBio`). A bio the user writes or edits (`PUT /api/profile/bio`) is approved at once.
`updateProfile` refuses the bio, so a batch of answers from Priya can never approve one. A new
suggestion does not replace an approved bio.

Priya suggests a bio from the saved answers once everything else required is there, photos included.
The user approves it with a button, which names the exact text, or by telling Priya, who can approve
it only after the user has answered the message that showed it.

### Privacy and photos

Coordinates are rounded to about 1 km before they are stored.

Photo files are in Firebase Storage as `photos/<photo ID>`; the profile holds only the IDs. A photo is
stored only after Cloud Vision has checked it, so a refused or uncertain photo never gets an ID.
`updateProfile` refuses photos, because an ID from a client proves nothing. `addProfilePhoto` adds
the ID of a file that has just been stored, and `removeProfilePhoto` removes one after its file is
deleted.

## `demoprofiles`

Made-up profiles for Discover, one per `demoId`, which has a unique index. They hold `firstName`,
`dateOfBirth`, `location` (`name`, `region`), `interests`, `bio` and `createdAt`. Only
[the seed script](../backend/README.md#demo-profiles) writes them.
