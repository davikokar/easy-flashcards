# ADR-0026: Deck lists filter the Decks, Learn and Statistics screens, stored under their own key

- Status: Active
- Date: 2026-12-05
- Decision makers: Project owner (approved the new storage key, the unsaved selection fields in the
  store, a selection that is not saved and is shared by the three screens, and Learn's bulk actions
  acting on every session), Planner
- Recorded ahead of the work it governs.

## Context

The owner asked for named **deck lists**: a user-made set of decks, chosen one by one, by
category, or both, that filters the three tab-root screens which show decks or what was done with
them — Decks, Learn and Statistics. A **Filter button** beside Search in the Header toolbar opens a
**list area** under the header holding **All**, one button per visible list, a **Manage lists**
button and an **X** that removes the filter and closes the area. **Manage lists** opens a dialog
that hides or shows All and each list — All cannot be edited or deleted — and offers **New list**.
A **New list** or **Edit list** screen has a name, a checklist of decks and a choice of categories,
and no icon. These are the owner's working names; the canonical ones belong to
[the UI vocabulary](../../../.github/instructions/ui-vocabulary.instructions.md), which also has to
resolve that it already lists *deck list* as an alias of the Decks screen.

Lists are user-created data that must survive a restart, so they are persisted, and in this repo
anything that changes what is persisted needs an ADR and the owner's approval
([ADR-0004](0004-versioned-defensive-storage.md), `AGENTS.md` *What to ask before doing*). **The
project owner approved the decision below, including the new storage key and the unsaved store
fields, on 2026-12-05.**

The forces:

- **A list refers across keys.** Its decks live under `@easy-flashcards/decks/v2` and its custom
  categories under `@easy-flashcards/categories/v1`. Each key has its own loader, which must not
  depend on another key having loaded ([ADR-0014](0014-deck-belongs-to-one-category.md) rejected
  cleaning dangling ids in a loader for that reason).
- **Filtering by category was left open.** ADR-0014 lists it under *Not decided here*, its
  Amendment 7 removed the placeholder Filter button and said the change that builds filtering
  chooses its own control, and its Amendment 9 grouped only the Community decks screen.
- **One store** ([ADR-0003](0003-single-context-reducer-store.md)). Which list is active must be
  the same on three sibling tabs, and must be reset when that list is deleted or hidden. A second
  provider would be a second store, and `I18nProvider` may hold the language and nothing else
  (ADR-0003 Amendment 9).
- **Sessions are snapshots, but their presentation is not**
  ([ADR-0002](0002-sessions-are-snapshots.md) Amendment 6): a session's category is already
  resolved through its deck at render time.
- **Statistics are derived** from the decks and the answer log by the `*Since` functions in
  `src/utils/stats.ts` ([ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md)); they take
  the decks and sessions to count as arguments.
- **Downgrades.** An older build must not be able to destroy the lists. Where a downgrade is
  possible at all ([ADR-0004](0004-versioned-defensive-storage.md) Amendment 5), a field an older
  loader does not know is dropped on its first save.

## Decision

### The data

- **`DeckList = { id, name, deckIds, categoryIds, visible, createdAt }`**:
  - `id` — minted by `createId('decklist')` in `DecksProvider`, as every other id is;
  - `name` — trimmed, as entered. It is user data and is never translated
    ([ADR-0020](0020-ui-text-translated-through-typed-catalogue.md));
  - `deckIds` — the decks chosen one by one;
  - `categoryIds` — the categories chosen, built-in or custom ids;
  - `visible` — whether the list has a button in the list area;
  - `createdAt` — a `Date.now()` number.
- **All is not a list.** It is the absence of a filter. Its only stored property is whether its
  button is shown, one flag, `allVisible`. It cannot be renamed, edited or deleted.
- **The name rule** is a pure function: the name is trimmed, non-empty, unique ignoring case among
  the lists (excluding the list being edited), and no longer than a maximum set beside the rule —
  the category name's 30 characters is the precedent; the value is a UI choice and changing it needs
  no amendment. It returns reason codes that the screen maps to catalogue text, as
  `validateCategoryName` does. It is applied when a list is created or edited, not by the loader.
- A list may match no deck — a category with no decks yet, say. That is allowed.

### The key

- **`@easy-flashcards/deck-lists/v1`**, owned by a new module, `src/storage/deckListsStorage.ts`,
  which owns reading, writing and normalising it. Nothing else calls AsyncStorage for it.
- It holds **one object**, written whole: `{ "allVisible": boolean, "lists": DeckList[] }`.
- **The selection is never in it** (see *The selection*).

### Defensive read

The loader follows [ADR-0004](0004-versioned-defensive-storage.md) and never throws on bad data:

- a missing key, a value that does not parse, or a value that is not an object reads as
  `{ allVisible: true, lists: [] }`;
- `lists` is read through `parseStoredArray`, so a non-array reads as `[]`;
- a row is dropped when its `id` is not a string or its `name` is blank; when two rows share an
  id, **the first wins**;
- `deckIds` and `categoryIds` keep only non-empty strings, without duplicates, in stored order;
  anything that is not an array reads as `[]`;
- `visible` and `allVisible` are `false` only when stored as exactly `false`; anything else reads
  as `true`;
- a `createdAt` that is not a finite number reads as `Date.now()`;
- **ids that point at nothing are kept as stored.** The loader reads only its own key and never
  checks a deck or category id against the other keys; display ignores an id that does not resolve
  (see *Keeping ids honest*).

Names that collide ignoring case, or exceed the maximum, are kept as stored: only the app writes
this key, and it applies the name rule first.

### Loading and saving

- **The key loads in the same `Promise.all`** as the decks, sessions and categories keys. **If any
  one of the four fails, the whole load fails**: the store starts empty with `error` set, and the
  save effect writes **none** of the four for that run (ADR-0004 Amendments 2 and 3). The
  deck-files sweep is unchanged and still runs only after a successful load.
- **One save effect writes it**, beside the other three keys, as one whole object. The effect
  watches the two saved list fields and never the two selection fields.
- **Downgrades leave it alone.** An older build never reads or writes this key, so the lists
  survive a downgrade. Decks or custom categories deleted in the older build leave their ids in
  the lists, which the newer build ignores on display.

### Which decks a list holds

- **A deck is in a list when its id is in `deckIds`, or its category is in `categoryIds`** — a
  union; a deck that matches both ways counts once.
- A deck's category is resolved only with `findCategory`, as everywhere else (ADR-0014 *Resolving
  an id*): a deck with no category, or whose `categoryId` no longer resolves, matches no category.
- Membership is **derived, never stored**. Re-categorising a deck moves it in or out of every list
  that selects a category, with no write to the lists.
- **No list can select "no category".** See *Not decided here*.

### Sessions follow their deck

- A session is shown under a list when **its deck exists and is in the list**, resolved at display
  time through `session.deckId`, as a session's category already is (ADR-0002 Amendment 6).
- **A `Session` stores no list.** Moving a deck into or out of a list, by its id or its category,
  moves its sessions with it, cleared ones included.
- **A session whose deck no longer exists shows only under All.** `deleteDeck` removes a deck's
  sessions, so such a session is one left by a partial save or by a deck row the decks loader
  dropped.
- ADR-0002 is not amended: Amendment 6's reasoning — presentation is not part of what a session
  recorded — covers filtering.

### Statistics

- **Every figure on the Statistics screen follows the active list**: the Mastery ring, the four Stat
  tiles, every Deck stats card and the Decks breakdown's count. The screen passes the list's decks
  and the sessions of those decks to the existing `getGlobalStatsSince`, `countSessionsSince`,
  `getDeckStatsSince`, `countSessionsByDeckSince` and `summarizeSessionsByDeck`. **`stats.ts` does
  not change.**
- **Timeframes apply on top** of the list, unchanged.
- **Search still narrows only the Deck stats cards**, as today.
- **The Deck statistics screen is not filtered.** It shows one deck, always all time (ADR-0015
  Amendment 2).
- **One accepted difference:** under All, the `Sessions` tile still counts sessions whose deck no
  longer exists, as it does today. Under a list it cannot, because such a session is in no list.

### The selection

- **Which list is active, and whether the list area is open, are store state that is never saved**:
  `activeDeckListId: string | null` (`null` is no filter, which is what All selects) and
  `listAreaOpen: boolean` ([ADR-0003](0003-single-context-reducer-store.md) Amendment 11).
- **Not saved.** At every launch there is no filter and the list area is closed.
- **Shared.** The Decks, Learn and Statistics screens read the same two fields, so choosing a list
  on one tab filters all three, and a filter is never active on a screen without the list area
  showing there.
- **The reducer keeps it consistent in the same dispatch**:
  - deleting the active list, or hiding it, clears the selection;
  - closing the list area clears the selection — this is what **X** does;
  - selecting an unknown or hidden list is ignored, and so is selecting a list while the area is
    closed, so a list is active only while the area is open;
  - `loaded` and `loadFailed` leave the selection at no filter, area closed.
- **Hiding All is allowed.** The **X** still removes the filter. With every button hidden, the
  area shows only **Manage lists** and **X**.

### Store operations

New reducer actions, each exposed as a function on `DecksContextValue` (ADR-0003):

- **`addDeckList`** appends a list. Like `addDeck`, it is not idempotent: the context function mints
  a new id on every call, so the screen guards against a second **Save**.
- **`updateDeckList`** replaces a list's name, decks and categories; an unknown list leaves the
  state unchanged.
- **`deleteDeckList`** removes a list.
- **`setDeckListVisible`** shows or hides one list's button; **`setAllListVisible`** shows or hides
  All's.
- **`selectDeckList`** sets the active list, or `null` for no filter.
- **`setListAreaOpen`** opens or closes the list area.
- `loaded` also carries the lists and All's visibility, held in the state as `allListVisible`.

### Keeping ids honest

- **`deleteDeck` removes the deck's id from every list**, and **`deleteCategory` removes the
  category's id from every list**, in the same dispatch that removes the deck or category — the
  pattern ADR-0014 set for detaching decks from a deleted category. A default or unknown category
  id still leaves the state unchanged, lists included.
- **`addDeckList` and `updateDeckList` keep only ids that resolve when they run**: a deck id that
  names a deck in the state, and a category id that `findCategory` resolves. A deck or category
  deleted while the list's screen was open is dropped on **Save**.
- **Display ignores an id that resolves to nothing.** Such an id reaches the state only from
  storage — a decks or categories key that lost rows, or a downgrade — and is written over the next
  time the list is saved.
- `addDeck`, `updateDeck`, `resetDeckStats` and every session action do not touch the lists.

### Screens and controls

- **The Filter button returns to the Header toolbar**, between Search and the App menu, on the
  Decks, Learn and Statistics screens, reversing at the owner's request ADR-0014 Amendment 7's
  removal (ADR-0014 Amendment 10). Its glyph is drawn from `View`s, as every icon but the category
  icons is.
- **The list area** sits under the header, above the Search bar — on Statistics also above the
  Timeframe chips — and shows **All** if visible, each visible list, **Manage lists** and **X**.
- **Manage lists** is a dialog; **New list** and **Edit list** are one screen on the root stack,
  above the tabs, as Settings is ([ADR-0021](0021-settings-screen-language-choice-and-tip-purchase.md)),
  so every tab reaches it. It is a screen rather than part of the dialog because the soft keyboard
  overlays the window on the test phone.
- The components are stateless; each screen supplies the data and callbacks. Names, layout, wording
  and accessibility are the UI vocabulary's and ADR-0020's.

### Search and empty states

- **Search combines with the list**: the list filters first, then the search, so both must match.
  Search behaves as today.
- **Empty states take the first that applies**: (1) nothing exists to show, unfiltered — the
  screen's current empty state; (2) the list matches nothing — a new empty state with a **Show
  all** action that selects All; (3) the search matches nothing — the current Search empty state.

### Learn's bulk actions act on every session

- **Clear completed sessions** and **Discard uncompleted sessions**, in the Learn screen's App
  menu, act on **every** session even while a list is active, as they already do under a search.
  The owner chose this; it needs no new reducer action and no amendment to
  [ADR-0008](0008-clear-completed-sessions.md). Their confirmations keep counting every session
  they act on. Whether their wording should say so is the Designer's choice; the owner does not
  require it.
- **Swipe to clear**, **Swipe to discard** and the Session options menu act on one session and
  are unaffected.

### What lists do not touch

- Lists are **never written into a deck file**, CSV, JSON or zip, never sent to the community, and
  never stored on a session.
- The **Community decks screen** (its category grouping, ADR-0014 Amendment 9), the **Categories
  tab**, the **Deck statistics screen**, the **Study screen**, the **Edit deck** and **New deck**
  screens and **Settings** are unaffected.
- The launch tab ([ADR-0006](0006-launch-on-the-tab-with-unfinished-work.md)) is chosen as before,
  over every session.
- No dependency, no permission and no change to any existing key or stored shape.

### Not decided here

- A **"no category"** choice in a list.
- What happens to the filter when a deck is added while a list is active (an import, New deck, a
  community download) and the new deck is not in it. The recommendation is to keep the filter; it
  is a UI decision and needs no amendment either way.
- A deck count on the Categories tab's tiles, and a per-category aggregation in Statistics, which
  ADR-0014 still lists as open.

## Contract for implementers

Binding so that steps working in parallel agree. Names are exact; signatures follow the semantics
above and are the implementer's.

- **`src/types.ts`**: `DeckList` with the six fields above, and `DeckListsData = { allVisible:
  boolean; lists: DeckList[] }`.
- **`src/utils/deckLists.ts`** (new, pure, no React import), tested in
  `__tests__/deckLists.test.ts`:
  - membership: `deckMatchesList`, `filterDecksByList` (returns the same array when there is no
    filter, as `filterByTitle` does), `filterSessionsByDecks`;
  - selection: `resolveActiveList` (`null` when the id is `null`, unknown or hidden),
    `visibleDeckLists`;
  - the name rule: `validateDeckListName`, returning reason codes;
  - reducer helpers: `stripDeckFromLists`, `stripCategoryFromLists`, `resolveDeckListIds`;
  - loader helpers: `normalizeDeckList`, `normalizeDeckListsData`.
- **`src/storage/deckListsStorage.ts`** (new): `loadDeckLists()` and `saveDeckLists(data)`; it owns
  the key and calls the loader helpers, as the sessions loader calls `normalizeFixedCardIds`.
  Tested in `__tests__/deckListsStorage.test.ts` with AsyncStorage mocked, as the other loaders are.
- **`src/state/reducer.ts`**: `State` gains `deckLists: DeckList[]` and `allListVisible: boolean`
  (saved) and `activeDeckListId: string | null` and `listAreaOpen: boolean` (never saved);
  `initialState` is `[]`, `true`, `null`, `false`. New actions `addDeckList`, `updateDeckList`,
  `deleteDeckList`, `setDeckListVisible`, `setAllListVisible`, `selectDeckList`, `setListAreaOpen`;
  `loaded` gains `deckLists` and `allListVisible`; `deleteDeck` and `deleteCategory` strip ids.
  Every rule above has a test in `__tests__/reducer.test.ts`, and the *counters and the answer
  log* test must still pass.
- **`src/state/DecksContext.tsx`**: loads the key in the existing `Promise.all`, saves it in the
  existing save effect, whose dependency list gains `state.deckLists` and `state.allListVisible`
  and **never** `state.activeDeckListId` or `state.listAreaOpen`. `DecksContextValue` (which spreads
  `State`) gains `addDeckList` (trims the name, mints the id, returns the list), `updateDeckList`,
  `deleteDeckList`, `setDeckListVisible`, `setAllListVisible`, `selectDeckList`, `openListArea` and
  `closeListArea`.
- **`src/utils/stats.ts` does not change.** A screen that filters calls `filterDecksByList` and
  `filterSessionsByDecks` in a `useMemo` and passes the result to the existing functions.
- **Text** goes into a new catalogue area, `src/locales/en/deckLists.ts`, with its group in every
  translated language file (ADR-0020). List names are never translated.

## Alternatives Considered

- **Store the lists in the settings key.** No new key. Rejected: that key belongs to
  `I18nProvider`, which may hold the language and nothing else (ADR-0003 Amendment 9); the reducer
  could not remove a deleted deck's id from it in the same dispatch; and an older build's
  `saveSettings` writes `{ language }` only, so changing the language in an older build would erase
  every list.
- **Store the lists as rows in the categories key.** No new key. Rejected: an older build's
  categories loader would repair list rows into categories — a fallback icon and colour — and show
  them on the Categories tab.
- **A `listIds` field on each deck, in the decks key.** Rejected: it cannot hold a list's
  categories, an empty list, a list's name or All's visibility, it changes the shape of the most
  valuable key, and a downgrade would drop it on the older build's first save.
- **A second provider for lists or for the selection.** Rejected by ADR-0003: a second store, with
  its own copy of the failed-load rule, and no atomic way to clear a selection when `deleteDeckList`
  runs in the other store.
- **The selection in each screen's local state.** Rejected: the owner chose one selection for the
  three screens, so that a filter is never active on a tab without its list area showing, and a
  session started from a filtered Decks screen is shown on the filtered Learn screen.
- **A saved selection**, restored at launch. Rejected by the owner, who chose that every launch
  starts with no filter.
- **Remove dangling ids in the loader**, against the loaded decks and categories. Rejected for the
  reason ADR-0014 gave: it couples independent loaders, and a key that failed to parse — reading
  as `[]` — would strip every list on the next save.
- **Learn's bulk actions acting only on the sessions shown.** Rejected by the owner: it needs new
  reducer actions and an ADR-0008 amendment, and the bulk actions already ignore a search.
- **Filter the Deck statistics screen too.** Rejected: it shows one deck.

## Consequences

### Positive

- **No existing key or stored shape changes**, so no existing data is at risk.
- **Lists survive a downgrade**, because an older build never touches their key.
- Deleting a deck or a custom category cleans every list in one dispatch; the app never writes a
  list pointing at something it deleted.
- **`stats.ts` is untouched.** Filtering is choosing which decks and sessions to pass, so every
  existing statistics test still holds and the figures under a list are computed by the same code
  as under All.
- The membership rule, the name rule, the loader's repairs and every reducer rule are pure or
  mocked-AsyncStorage code, so all of it is testable.

### Negative

- **A sixth key, and a fourth one in the store's load and save.** Every state change — an answer
  included — rewrites it too, because the save effect writes every key it owns. It is small, but it
  is another write that can fail silently, and one more key whose failed load blocks every save for
  that run.
- **The store holds UI selection for the first time** (ADR-0003 Amendment 11). Changing the
  selection re-renders every consumer of the context, on all three tabs.
- **The wiring is untested.** The Filter button, the list area, the dialog, the list's screen and
  the filtering in three screens are UI and `DecksContext` code, which no test renders; only a
  device run checks them.
- **The `Sessions` tile reads differently under All and under a list** for a session whose deck no
  longer exists.
- **Learn's bulk actions reach sessions the user cannot see** while a list is active, and their
  confirmations count those too.
- **A deck added while a list is active may be hidden** on the Decks screen until the filter is
  removed.
- **A re-imported deck is a new deck with a new id**, so it is not in the lists its earlier copy was
  chosen into, unless its category is selected.
- **A dangling id can sit in a list indefinitely**, until the list is next saved.
- `DecksContextValue` gains four values and eight functions; every screen consumes it.

## Amendment 1 — 2026-12-06

Recorded ahead of the work it governs, at the owner's request. The decision above is unchanged.
This changes **only the editing surface** of the New list and Edit list screens — how a draft list
is built there — and records the canonical form that surface writes.

- **What changes.** The New list and Edit list screens show categories and decks as **one list**:
  each category's row is followed by the rows of its decks, and each deck's row shows the deck's
  `description` in a small font under its name. The owner's rules: if a category is selected, all
  its decks are selected, and decks that later get that category join the list; if a category is
  not selected but some of its decks are, only those decks are in the list; and if the user
  selects a category and then deselects one of its decks, the category is deselected.
- **What does not change.** The stored shape (`deckIds`, `categoryIds`), the membership rule — a
  deck is in a list when its id is in `deckIds` or its category, resolved with `findCategory`, is
  in `categoryIds` — the key `@easy-flashcards/deck-lists/v1`, its loader and every reducer action,
  `resolveDeckListIds` in `addDeckList` and `updateDeckList` included. "Future decks of a category
  join" is not new behaviour: it is the derived membership in *Which decks a list holds*. Nothing
  persisted changes, so no storage amendment to [ADR-0004](0004-versioned-defensive-storage.md) is
  needed, and none is written.

### The draft's canonical form

The screen holds its draft, compares it and saves it in one canonical form, taken against the
decks and categories in the store at that moment; a deck's category is resolved with
`findCategory`.

1. **A deck is never in `deckIds` while its category is in `categoryIds`.** Selecting a category
   adds its id and removes its decks from `deckIds`. The Edit list screen normalises the stored
   list it opens the same way, and **Save** writes the canonical form through the unchanged
   `addDeckList` or `updateDeckList`.
2. **Deselecting a deck whose category is selected** removes the category from `categoryIds` and
   adds the category's **other** decks to `deckIds`. The list loses exactly that deck now, and,
   because the category is no longer selected, it stops gaining the category's future decks.
3. **Deselecting a category** removes it from `categoryIds` and leaves none of its decks selected.
4. **A deck with no category, or whose `categoryId` does not resolve,** sits under no category's
   row and is selected only individually, through `deckIds`. A list still cannot select "no
   category" (*Not decided here*).
5. **The Edit list screen's unsaved-changes comparison** — what enables **Save** and raises the
   discard prompt — is made between the canonical form of the draft and the canonical form of the
   stored list, each after `resolveDeckListIds`, ignoring order. Opening a list and changing
   nothing is never a change, whatever the stored list held.

- **Presentation is not decided here.** How the combined list looks, and the edge cases the
  owner's rules leave open — what selecting every deck of a category by hand does, whether a
  category with no decks is shown, and whether and where the decks with no category are grouped —
  are settled in [the UI vocabulary](../../../.github/instructions/ui-vocabulary.instructions.md),
  not in this record. Whatever it settles, rules 1 to 5 hold and the stored shape does not change.
  Selecting every deck of a category by hand is not the same list as selecting the category: only
  the category gains its future decks.
- **Contract.** The canonical form and the selection rules are pure functions in
  `src/utils/deckLists.ts`, beside `resolveDeckListIds`, each tested in
  `__tests__/deckLists.test.ts`; names and signatures are the implementer's. The screen calls them
  and does not compute the rules inline, because nothing renders the screen in a test.
- **Lists saved before this amendment.** The earlier screen's two separate checklists could save a
  list holding a deck id beside its own category's id. That is harmless — membership is a union,
  so the deck counts once — and it is not repaired on load: the loader and the reducer do not
  change. The Edit list screen opens such a list in canonical form, rule 5 does not count the
  difference as a change, and the next **Save** writes the canonical form. A list never saved again
  keeps the redundant id, as it would keep a dangling one. Re-categorising a deck elsewhere can make
  a stored list non-canonical in the same harmless way, and is resolved the same way.
- **Superseded wording.** In *Context*, "a checklist of decks and a choice of categories" describes
  the screen this amendment replaces; read it as the one combined list above. In *The data*,
  "`deckIds` — the decks chosen one by one" now means the decks chosen individually whose category
  is not chosen. The original text is left as written. The names **Categories checklist** and
  **Decks checklist** never appeared in this record: they are the UI vocabulary's and
  ARCHITECTURE.md's names for the two checklists this amendment replaces, and their successor is
  named in the UI vocabulary.
- **Alternatives considered.** *Keep the two checklists* — rejected by the owner, who asked for one
  list. *Store the expanded deck ids*, writing every deck of a selected category into `deckIds` and
  no category — rejected: decks that later get the category would not join, which the owner
  requires. *Canonicalise in the loader or the reducer* — not done: the loader reads only its own
  key (*Defensive read*), and a redundant id changes no membership, so neither needs to change.
- **Consequences.** Nothing persisted, no key, no loader and no reducer action changes, so no data
  is at risk and every build reads every list the same way. The cost: the canonical form is kept
  only by the screen, so a stored list may be non-canonical; rule 2 silently turns a category
  selection into explicit decks, so the list stops gaining that category's future decks, which the
  UI should make visible; and the combined list, like the screen it replaces, is checked only on a
  device. [ARCHITECTURE.md](../ARCHITECTURE.md) §1 and §3 still describe the two checklists; the
  change that lands this amendment updates them.

## References

- [ADR-0002](0002-sessions-are-snapshots.md) — Amendment 6: presentation resolved at render time
- [ADR-0003](0003-single-context-reducer-store.md) — the store; Amendment 11: the list fields and
  the unsaved selection
- [ADR-0004](0004-versioned-defensive-storage.md) — Amendment 7: the sixth key
- [ADR-0006](0006-launch-on-the-tab-with-unfinished-work.md) — the launch tab, unaffected
- [ADR-0008](0008-clear-completed-sessions.md) — Learn's bulk actions, unchanged
- [ADR-0012](0012-custom-categories-third-storage-key.md) — the precedent for a key of its own
- [ADR-0014](0014-deck-belongs-to-one-category.md) — `findCategory`, detaching on delete;
  Amendment 10: filtering by category and the Filter button
- [ADR-0015](0015-answers-carry-a-timestamp-under-v2-keys.md) — the `*Since` functions
- [ADR-0020](0020-ui-text-translated-through-typed-catalogue.md) — the catalogue the new text goes
  into
- [ADR-0021](0021-settings-screen-language-choice-and-tip-purchase.md) — a screen on the root
  stack, and the settings key the lists are not stored in
- [`src/state/reducer.ts`](../../../src/state/reducer.ts),
  [`src/state/DecksContext.tsx`](../../../src/state/DecksContext.tsx),
  [`src/utils/stats.ts`](../../../src/utils/stats.ts),
  [`src/utils/categories.ts`](../../../src/utils/categories.ts),
  [`src/utils/storedArray.ts`](../../../src/utils/storedArray.ts)
- `src/utils/deckLists.ts`, `src/storage/deckListsStorage.ts` — created by the work
- [ARCHITECTURE.md](../ARCHITECTURE.md) — not yet updated for this record; the change that lands
  the work updates §1–§5 and §8
