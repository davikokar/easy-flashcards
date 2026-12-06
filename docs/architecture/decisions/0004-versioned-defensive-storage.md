# ADR-0004: Versioned storage keys, normalised defensively on read

- Status: Active
- Date: 2026-10-26
- Decision makers: Project owner
- Recorded retrospectively: the choice was made when persistence was added.

## Context

Everything the app owns is on the device, in AsyncStorage, and there is no copy anywhere else. A
user's decks are the result of work they did — importing files, and then answering every card in
them, repeatedly. Losing that is the worst thing this app can do, and there is no way back from it.

AsyncStorage has no schema. It stores a string, and what comes back is whatever was written,
possibly by an older version of the app, possibly truncated, possibly written by a build that
crashed halfway through a feature. `JSON.parse` on it succeeds or throws, and the object it returns
is `any` — TypeScript guarantees nothing about data that crossed a storage boundary.

So the shape read back can be wrong in two different ways, and they need different answers:

1. **Wrong in detail** — a missing timestamp, a card with no answer, a `results` array longer than
   its `cardIds`. Recoverable.
2. **Wrong in kind** — the app now expects a shape the stored data was never written in.
   Not recoverable by guessing.

## Decision

Two mechanisms, one per failure mode.

**Normalise defensively on read, and never throw.** Each loader in
[`src/storage/`](../../../src/storage/) validates what it got and repairs or discards per item:

- a card missing `id`, `question` or `answer` is dropped;
- a deck missing `id`, `name` or a `cards` array is dropped;
- a missing or non-numeric timestamp defaults to `Date.now()`;
- `results` is clamped to `cardIds.length`;
- an `answer` that is not `'ok'` or `'notOk'` is coerced.

A parse failure of the whole key resolves to an empty array rather than rejecting. One bad record
costs that record, not the app.

**Version the key.** Both keys carry a `/v1` suffix — `@easy-flashcards/decks/v1`,
`@easy-flashcards/sessions/v1`. A shape change the normaliser cannot absorb takes a **new key**,
reads the old one once, converts, and writes the new. Nothing rewrites what `/v1` means.

Each key is owned by exactly one module, which owns reading, writing and normalising it. Nothing
else calls AsyncStorage.

## Alternatives Considered

- **Trust the stored shape and cast.** What `JSON.parse` invites. Rejected: a single malformed
  record makes the app unable to start, and the user has no way to fix it short of clearing app
  data, which destroys everything.
- **Validate strictly and throw, showing an error screen.** Honest, and tells the user something is
  wrong. Rejected because the realistic cause is one bad row out of hundreds, and refusing to start
  over it is a worse outcome than losing the row.
- **A schema validation library (`zod`, `io-ts`).** Would make the shapes declarative and the
  normalisers shorter. Rejected as a dependency for two object shapes, and because the interesting
  behaviour here is *repair*, which a validator expresses less directly than the hand-written code
  does.
- **A `schemaVersion` field inside the stored document rather than in the key.** Equivalent in
  power and arguably tidier. Rejected because reading the version requires parsing the document,
  which is the step that can fail; a versioned key is readable without trusting the contents.
- **Migrations on write rather than on read.** Rejected because the app may be launched after
  several versions were skipped, and a read-time path handles that without a chain.

## Consequences

### Positive

- The app starts. A corrupt or outdated record costs that record and nothing else.
- Every assumption about stored data is in one file per key, where it can be read and changed
  together.
- A future incompatible change has a defined route that cannot destroy the old data, because the
  old key is still there until the conversion succeeds.
- The normalisers are pure functions over parsed JSON, so they are testable without a device.

### Negative

- **Data loss is silent.** A dropped card is not reported to the user or logged anywhere. The only
  evidence is a deck that is shorter than it was.
- The normalisers duplicate the type definitions in [`src/types.ts`](../../../src/types.ts), and
  nothing checks that the two agree. Adding a field to a type without adding it to the normaliser
  compiles.
- **They are untested.** They are the code that runs against data the app did not write, and there
  is no test for them — recorded in [ARCHITECTURE.md §8](../ARCHITECTURE.md).
- A write failure is caught and discarded so it cannot interrupt a session, which means the user is
  told nothing and finds out at the next launch.

## Amendment 1 — 2026-10-26

[ADR-0007](0007-okeish-third-answer.md) adds a third answer, `'okeish'`, and is the first shape
change since this record. The decision above still stands; two details of it moved.

**An additive field stays under `/v1`.** The boundary between *wrong in detail* and *wrong in kind*
is now stated rather than implied: a new field whose default is the **true** value for every
record written before it — not merely a plausible one — is absorbed by the normaliser under the
existing key, with no new key and no conversion. Card `okeishCount` qualifies, because no record
written before ADR-0007 can contain an Okeish answer, so a missing count is exactly zero. A field
whose missing value would have to be guessed still takes a new key.

**The normaliser rules change accordingly:**

- a missing or non-numeric `okeishCount` on a card is read as `0`;
- an `answer` of `'okeish'` is preserved; any value that is not `'ok'`, `'okeish'` or `'notOk'` is
  still coerced to `'ok'`.

**A consequence this record did not consider: downgrades.** Everything above assumes a newer app
reading data an older app wrote. ADR-0007 creates the opposite case — an older APK reading `/v1`
data that a newer one wrote — and the result is silent, permanent loss: the older decks loader
drops `okeishCount`, the older sessions loader turns every `'okeish'` into `'ok'`, and the first
save the older app makes writes that back. Versioning the key does not prevent this; it only
changes what is lost. The owner accepted it for ADR-0007, and nothing blocks a downgrade today,
because `versionCode` has never been bumped. The details are in ADR-0007's *Consequences*.

## Amendment 2 — 2026-10-30

The decision above is unchanged. Three details moved:

- **A parse failure of the whole key now really resolves to `[]`.** The decision said so, but both
  loaders called `JSON.parse` unguarded, so a corrupt key rejected the whole load. Both now read
  through `parseStoredArray` in [`src/utils/storedArray.ts`](../../../src/utils/storedArray.ts).
- **A failed load blocks every save for that run.** If the load rejects anyway — AsyncStorage itself
  failing — the store starts empty with `error` set, and the save effect in `DecksProvider` writes
  nothing while `error` is set. Before this, the first change after a failed load wrote the empty
  state over both keys, which is the data loss this record exists to prevent. The cost: anything
  done in that run is not saved (ARCHITECTURE.md §8).
- **The normalisers are tested.** `__tests__/decksStorage.test.ts` and
  `__tests__/sessionsStorage.test.ts` mock AsyncStorage and drive both loaders, so the *Negative*
  consequence "they are untested" no longer holds. The unused `clearDecks` and `clearSessions` were
  removed; each module now owns `load*`, `save*` and its normalisation.

## Amendment 3 — 2026-10-30

[ADR-0012](0012-custom-categories-third-storage-key.md) adds a **third key**,
`@easy-flashcards/categories/v1`, owned by
[`src/storage/categoriesStorage.ts`](../../../src/storage/categoriesStorage.ts). The decision above
is unchanged and applies to it in full:

- **The same `/v1` rule.** The key starts at `/v1`; a shape change its normaliser cannot absorb
  takes a new key, and an additive field whose default is the true value for every older record
  stays under `/v1` (Amendment 1).
- **The same defensive read.** The loader drops what it cannot use and repairs what it can, and a
  key that does not parse reads as `[]` through `parseStoredArray`. Its rules are listed in
  ADR-0012.
- **The same no-save-after-failed-load rule, across all three keys.** The mount load reads the three
  keys together, and if any one rejects the whole load fails: the store starts empty with `error`
  set, and the save effect writes **none** of the three for that run (Amendment 2). One save effect
  writes all three keys, each as a whole array.

**Downgrades are safe for this key**, unlike the fields Amendment 1 describes: an older build never
reads or writes `@easy-flashcards/categories/v1`, so its saves cannot overwrite it, and the custom
categories are intact when the newer build is reinstalled.

## Amendment 4 — 2026-11-03

[ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md) adds a required `answeredAt` to each
session result. No default for it is true of a result written before it, so by Amendment 1 it
takes a new key — the first time the versioned-key route has been used. Two keys move:

- **`@easy-flashcards/sessions/v1` → `@easy-flashcards/sessions/v2`**, for the new field.
- **`@easy-flashcards/decks/v1` → `@easy-flashcards/decks/v2`**, with the deck shape unchanged,
  because its card counters tally answers recorded under `sessions/v1` and would otherwise disagree
  with the log from the first launch.
- **`@easy-flashcards/categories/v1` stays.** Nothing about categories changed.

**The "reads the old one once and converts" step is not taken this time.** The project owner
waived it on 2026-11-03: *"We are in a greenfield project, so we can throw away data and reimport
the decks. Don't worry about database migrations."* The `/v1` keys are not read, not converted
and not deleted; upgrading shows an empty library, and the user re-imports. This is a waiver for a
greenfield app with the owner's consent, **not a precedent**: once the app holds data a user
cannot re-create, a new key needs its conversion again.

**The defensive read is unchanged and applies to both `/v2` keys.** One rule is added: a result
whose `answeredAt` is not a finite number reads as its session's `startedAt`, not `Date.now()`.

**Downgrades now leave two data sets.** An older build reads and writes only `/v1`, so it shows the
pre-upgrade library and never touches `/v2`; reinstalling the newer build shows the `/v2` data.
Neither overwrites the other, and they never merge.

## Amendment 5 — 2026-11-13

The decision above is unchanged. Amendment 1's "nothing blocks a downgrade today, because
`versionCode` has never been bumped" no longer holds: it has been bumped, so Android rejects an
in-place install of a build from before the bump. A downgrade is still possible by uninstalling
first, which deletes the data, and between builds sharing a `versionCode`. The details are in
[ADR-0007](0007-okeish-third-answer.md) Amendment 2.

## Amendment 6 — 2026-11-28

Recorded ahead of the work it governs, under
[ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md), with the owner's approval. The
decision is unchanged for every AsyncStorage key. What changes is *"Everything the app owns is …
in AsyncStorage"*: a deck's supporting files are persisted **outside** it, in the app's private
files directory, under `deck-files/<deckId>/`.

- **No key and no stored shape changes.** `Deck` gains no field; `@easy-flashcards/decks/v2`
  keeps its meaning. A deck and its folder are linked by the deck's id alone. A marker field was
  rejected in ADR-0023, because it could disagree with the disk and a downgraded build would drop
  it on its first save.
- **One module owns the folder**, `src/storage/deckFilesStorage.ts`, as one module owns each key;
  nothing else builds a `deck-files` path.
- **The sweep is this folder's defensive read.** At launch, after every key has loaded, it removes
  staging folders, stray files and folders that belong to no loaded deck, and never throws.
- **The no-save-after-failed-load rule covers it** (Amendment 2): after a failed load there is no
  sweep, because sweeping against an empty store would delete every deck's files.
- **The folder follows the decks key, including its losses.** A decks key that does not parse
  reads as `[]`; the next sweep then removes every folder. A save that fails after a deck was
  deleted brings the deck back without its files.
- **Downgrades leave the folder alone**: an older build never reads or writes it. A deck with
  files shows without its images there, and one deleted there keeps its folder until a newer build
  sweeps it.

## Amendment 7 — 2026-12-05

Recorded ahead of the work it governs, under
[ADR-0026](0026-deck-lists-filter-decks-learn-statistics.md), with the owner's approval. The
decision above is unchanged and applies in full to a **sixth key**,
`@easy-flashcards/deck-lists/v1`, owned by `src/storage/deckListsStorage.ts`, which holds the
user's deck lists.

- **One object, not an array**: `{ "allVisible": boolean, "lists": DeckList[] }`, with
  `DeckList = { id, name, deckIds, categoryIds, visible, createdAt }`. It is the first key the store
  writes that is not a bare array; the settings key ([ADR-0021](0021-settings-screen-language-choice-and-tip-purchase.md))
  is the precedent for an object.
- **The same `/v1` rule.** A shape change the normaliser cannot absorb takes a new key; an additive
  field whose default is the true value for every older record stays under `/v1` (Amendment 1).
- **The same defensive read**, never throwing. A missing, unparsable or non-object value reads as
  `{ allVisible: true, lists: [] }`; `lists` goes through `parseStoredArray`; a row whose `id` is
  not a string or whose `name` is blank is dropped, and the first of two rows sharing an id wins;
  `deckIds` and `categoryIds` keep only non-empty strings, without duplicates, else `[]`; `visible`
  and `allVisible` are `false` only when stored as exactly `false`; a `createdAt` that is not a
  finite number reads as `Date.now()`. The full rules are ADR-0026's.
- **Ids that point at nothing are kept.** The loader reads only its own key and never checks a deck
  or category id against the decks or categories keys, for the reason
  [ADR-0014](0014-deck-belongs-to-one-category.md) gave: a key that failed to parse would otherwise
  strip every list on the next save. Display ignores such an id.
- **The same no-save-after-failed-load rule, across four keys.** The store's mount load reads the
  decks, sessions, categories and deck-lists keys in one `Promise.all`; if any one rejects, the
  store starts empty with `error` set, and the save effect writes **none** of the four for that run
  (Amendments 2 and 3). One save effect writes all four, each whole. The settings and identity keys
  are outside that load, as before.
- **What is never stored.** The active list and whether the list area is open are store state that
  is never written to this key or any other ([ADR-0003](0003-single-context-reducer-store.md)
  Amendment 11); every launch starts with no filter.
- **Downgrades are safe for this key**, as for the categories key (Amendment 3): an older build
  never reads or writes it. Decks or custom categories deleted in an older build leave their ids in
  the lists, which the newer build ignores on display and drops the next time the list is saved.
- No existing key or stored shape changes.

## References

- [`src/storage/decksStorage.ts`](../../../src/storage/decksStorage.ts),
  [`src/storage/sessionsStorage.ts`](../../../src/storage/sessionsStorage.ts)
- [`src/utils/storedArray.ts`](../../../src/utils/storedArray.ts)
- [`src/types.ts`](../../../src/types.ts)
- [ADR-0003](0003-single-context-reducer-store.md) — the store that drives these writes
- [ADR-0007](0007-okeish-third-answer.md) — the first shape change under `/v1` (Amendment 1)
- [ADR-0012](0012-custom-categories-third-storage-key.md) — the third key (Amendment 3)
- [ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md) — the `/v2` keys (Amendment 4)
- [ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md) — deck files stored outside
  AsyncStorage, linked by deck id (Amendment 6)
- [ADR-0026](0026-deck-lists-filter-decks-learn-statistics.md) — the deck-lists key (Amendment 7)
- [ARCHITECTURE.md §5](../ARCHITECTURE.md)
- [AGENTS.md](../../../AGENTS.md) — *Storage keys*, and *What to ask before doing*
