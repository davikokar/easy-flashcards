# ADR-0014: A deck belongs to at most one category, stored on the deck under the existing v1 key

- Status: Active
- Date: 2026-10-30
- Decision makers: Project owner
- Recorded ahead of the work it governs.

## Context

[ADR-0012](0012-custom-categories-third-storage-key.md) added categories — 21 built-in ones with
permanent `default_<key>` ids, and the user's own under `@easy-flashcards/categories/v1` — but
nothing referred to one. It named assigning decks to categories as the next step, and **required
that change to decide, in its own ADR, what deleting a category in use does**. This is that ADR.

The user wants to give a deck a category on the **Edit deck screen**, and to see the category's
icon on the deck's **Deck card** and on the **Session card** of its sessions on the Learn screen.

In this repo anything that changes what is persisted needs an ADR and the owner's approval
([ADR-0004](0004-versioned-defensive-storage.md), `AGENTS.md` *What to ask before doing*). **The
project owner approved the decision below on 2026-10-30.**

The forces:

- **A reference now crosses two keys.** The deck lives under `@easy-flashcards/decks/v1`; a custom
  category under `@easy-flashcards/categories/v1`. Each key has its own loader, and a deck can be
  read back pointing at a category that is no longer there — deleted, or lost to a corrupt
  categories key.
- **Persisted shape** (ADR-0004). A category reference is a new field on `Deck`, and the decks key
  holds the user's most valuable data.
- **Sessions snapshot their deck** ([ADR-0002](0002-sessions-are-snapshots.md)): `deckId`, a copy
  of `deckName`, a frozen `cardIds`. Whether a session should snapshot its category too has an
  obvious-looking wrong answer.
- **Editing a deck is one action** ([ADR-0011](0011-deck-editing-is-one-action.md)). The category
  is one more thing the Edit deck screen changes.

## Decision

### The field

- **`Deck.categoryId: string | null`**, required in the type. `null` means *no category*. A deck
  has at most one category.
- It is stored on the deck under **`@easy-flashcards/decks/v1`**, with no new key. Per
  [ADR-0004](0004-versioned-defensive-storage.md) Amendment 1 it stays under `/v1`, because *no
  category* is the **true** value for every deck written before this record — no older build could
  assign one.
- **An imported deck starts with no category.** The CSV format is unchanged.

### The loader

- A **non-empty string** is kept **as stored**. It is **not** checked against the categories:
  each key's loader is independent, reads only its own key, and must not depend on another key
  having loaded.
- **Anything else** — missing, `null`, a non-string, `''` — reads as `null`.

### Resolving an id

- A deck's category is the default or stored custom category whose id equals `categoryId`. **An id
  that resolves to neither displays as *no category*, everywhere.** Nothing crashes, nothing shows
  a placeholder, and the stored id is not rewritten on load.
- The resolution is derived, never stored, and is one pure function in `src/utils/`, used by every
  screen and by the reducer, so there is one answer to "which category is this deck in?".

### Assigning: through `updateDeck`

- The category is chosen on the **Edit deck screen** and committed with the rest of the edit by the
  one `updateDeck` action (ADR-0011 Amendment 1). There is no separate assign action.
- **`updateDeck` writes `null` for an id that does not resolve** at dispatch time. This covers a
  category deleted on the Categories tab while the deck's edit was open, and a deck carrying a
  dangling id from storage.

### Deleting a category detaches its decks

- **`deleteCategory` sets `categoryId` to `null` on every deck that uses the category, in the same
  dispatch** that removes the category. No state and no save ever holds a deck pointing at a
  category that was deleted through the app.
- **A default id or an unknown id still leaves state unchanged** — decks included. Defaults cannot
  be deleted (ADR-0012), and an unknown id deletes nothing, so it detaches nothing.
- **The delete confirmation tells the user how many decks lose the category.** The count is derived
  from the decks when the confirmation opens; it is not stored.
- Detaching changes nothing else on a deck: not its cards, counters, `lastStudiedAt` or sessions.

### Sessions do not store a category

- A `Session` gets **no category field**. The Learn screen resolves a session's category at render
  time through `session.deckId` → `deck.categoryId`.
- So **re-categorising a deck changes the icon on its existing sessions**, cleared ones included,
  and deleting a category removes it from them.
- **A session whose deck no longer exists shows no category icon.**
- [ADR-0002](0002-sessions-are-snapshots.md) Amendment 6 records why this is not a breach of the
  snapshot rule.

### Display

- **A deck with no category shows nothing and reserves no gap** — on the Deck card and on the
  Session card alike. A dangling id displays exactly as `null` does.

### Not decided here

Each of these is a follow-up, and none is blocked by this record:

- a deck count ("N entries") on the Categories tab's tiles;
- filtering the Decks or Learn screen by category — the Header toolbar's **Filter button** stays a
  placeholder;
- the category in Statistics;
- a category column in the CSV format.

## Alternatives Considered

- **Block deleting a category that is in use.** The user would have to re-categorise every deck
  first, with no screen that lists which decks those are. Rejected: detaching loses only the
  assignment, and the confirmation says how many decks lose it.
- **Leave decks pointing at a deleted category, and let display treat it as none.** One action
  fewer to change. Rejected: storage would accumulate dead ids that a later category could never
  reuse safely, and every consumer would carry the rule forever. Display does treat an unknown id as
  none — but as a defence against data the app did not write, not as the way deletion works.
- **Clean dangling ids in the decks loader, against the loaded categories.** Rejected: it couples
  two loaders that are independent today, and a categories key that failed to parse — reading as
  `[]` under ADR-0004 — would then strip every custom assignment on the next save. Keeping the id
  and resolving at display loses nothing until the user edits the deck.
- **Store a deck's categories as a list (`categoryIds: string[]`).** Rejected: the approved scope
  is one category per deck, and a list would need an order and a "primary" for the icon.
- **Store the category on the session as well, as a snapshot.** Rejected: a category is
  presentation, not part of what a session recorded, and a snapshot would leave old sessions showing
  a category the deck no longer has, or one that was deleted. ADR-0002 Amendment 6.
- **Keep assignments in the categories key, as a map from category to deck ids.** Puts the
  relationship in the key an older build never touches, so a downgrade would keep it. Rejected: a
  deck's own properties belong on the deck, deleting a deck would need to rewrite the categories
  key, and the map would have to be reconciled against decks the categories loader cannot see.
- **A new decks key (`/v2`).** Rejected: the field's default is true for every older deck, which
  ADR-0004 Amendment 1 absorbs under `/v1`.

## Consequences

### Positive

- No new key and no migration; every existing deck reads as uncategorised, which is what it is.
- Deleting a category is one atomic dispatch; the app never writes a deck pointing at a category it
  deleted.
- One rule for every unexpected id — display as none, write `null` on the next save — so a corrupt
  or partial categories key degrades to missing icons rather than errors.
- Sessions stay a snapshot of what was studied; nothing about them changes shape.

### Negative

- **A downgrade loses every assignment, permanently.** An older build rebuilds each deck without
  `categoryId`, and its first save writes that back. This is the same loss already accepted for
  `okeishCount` ([ADR-0007](0007-okeish-third-answer.md)) and `description` (ADR-0011). The custom
  categories themselves survive, because an older build never touches their key (ADR-0004
  Amendment 3).
- **A dangling id can sit in storage indefinitely.** It is written over only when the deck is next
  saved through `updateDeck`, or when a category with that id is deleted — which, for an id the app
  did not mint, never happens.
- **Re-categorising rewrites history's presentation.** A session studied under one category shows
  the deck's current one. That is the intent, but it means the Learn screen cannot show which
  category a deck had when a session was studied.
- **`deleteCategory` now touches decks**, so it rewrites the decks key as well as the categories key
  on the save that follows. Every save writes every key already ([ADR-0003](0003-single-context-reducer-store.md),
  ADR-0004 Amendment 3), so this adds no write, but it is the first category action whose effect
  reaches the decks.
- **A default category still cannot be withdrawn freely.** Withdrawing one would leave decks
  showing *no category* — legible, not broken — but the user would see a deck lose its category
  without having changed it. ADR-0012's rule stands: removing a default needs a rule of its own.
- Category icons render on Android only ([ADR-0013](0013-category-icons-are-android-vector-drawables.md)),
  so on iOS a categorised deck looks uncategorised.

## Amendment 1 — 2026-10-31

The decision above is unchanged. Two details of it are recorded more precisely:

- **The category also shows in two Menu sheet titles.** The Menu sheet of the **Deck options
  menu** and of the **Session options menu** shows the deck's **Category square**, at 28 points,
  immediately before the sheet's title (the deck name). It is the same category the Deck card or
  Session card already shows, passed down rather than resolved again, so the rules above hold
  unchanged: a deck with no category, a dangling id and a session whose deck no longer exists show
  no square and reserve no gap, and the title is then laid out as before. No other Menu sheet shows
  a category. Nothing persisted changed.
- **On iOS a categorised deck does not look uncategorised.** The Negative consequence above is
  wrong. A Category square paints its background in the category's colour itself, and only the
  icon inside it is an Android vector drawable, so on iOS a Category square would show as a
  coloured square with no glyph — on the Deck card, the Session card, the Category field and the
  two sheet titles alike. The Category tile is drawn the same way and would show the same. This is
  read from the code, not observed: the iOS project has never been built.

## Amendment 2 — 2026-11-03

Recorded ahead of the work it governs. The decision above is unchanged; this settles one part of
the *Not decided here* item "the category in Statistics".

- **A Deck stats card shows its deck's Category square.** Each Deck stats card in the Statistics
  screen's Decks breakdown — rendered by the new `DeckStatsCard` component, part of the Statistics
  screen redesign, and called the **Deck stats row** when this amendment was recorded; the UI
  vocabulary renamed it when the work landed — shows the deck's **Category square**, resolved
  through `findCategory`. The *Display* rule above applies unchanged: a deck with no category, or
  whose `categoryId` no longer resolves, shows no square and reserves no gap.
- **Why:** the rows had no icon, and the category is the only per-deck image the app has data for.
  Reusing it avoids inventing a per-deck icon with nothing behind it.
- **Still not decided:** a deck count on the Categories tab's tiles, filtering by category, a
  category aggregation in Statistics, and a category column in the CSV format.
- Sessions still store no category. Nothing persisted changes and no dependency is added. On iOS
  the square would show without its glyph, as Amendment 1 records for the other places.

## Amendment 3 — 2026-11-03

Recorded ahead of the work it governs. The decision above is unchanged; this settles the *Not
decided here* item "a category column in the CSV format" for **export** only.

- **An exported deck carries its category, but not as a column.** Under
  [ADR-0016](0016-deck-export-file-formats.md), a CSV export writes it once, as the
  `# category: <name>` comment line at the top of the file, and a JSON export writes it as a
  `category` object holding its `id`, `name`, `color`, `icon` and whether it is built in. A
  per-deck value repeated on every card row was rejected.
- **The category is resolved with `findCategory`**, so the *Resolving an id* rule above holds in a
  file too: a deck with no category, or whose `categoryId` no longer resolves, exports no category
  (an empty comment value, or `null`).
- **Still not decided:** reading a category back on import — the importer is unchanged and an
  imported deck still starts with no category — and how a custom category from another device
  would be matched against this one's. Also still open: a deck count on the Categories tab's tiles,
  filtering by category, and a category aggregation in Statistics.
- Nothing persisted changes and no dependency is added.

## Amendment 4 — 2026-11-04

Recorded ahead of the work it governs. The decision above is unchanged; this settles Amendment 3's
open item "reading a category back on import", under
[ADR-0017](0017-deck-import-reads-exported-formats.md).

- **A JSON-imported deck may start with a category; a CSV-imported deck still starts with none.**
  The decision's line *"An imported deck starts with no category"* now holds for CSV only. A CSV's
  `# category:` line is ignored.
- **The JSON category is matched by `category.id` alone.** Its `name`, `color`, `icon` and
  `builtIn` are not read, and **an import never creates a category.**
- **The id is resolved in the reducer, at dispatch, with `findCategory`** — the *Resolving an id*
  rule above, applied by the `addDeck` case exactly as `updateDeck` applies it. An id that resolves
  to neither a built-in nor a stored custom category is stored as `null`. So the rule that no state
  and no save holds a deck pointing at a missing category now covers import too; nothing new can
  reach the loader's dangling-id path.
- **What matches:** a built-in category always, its id being permanent; a custom category only on
  the device that minted it, and only while it exists. **A custom category from another device does
  not match**, because a custom id is minted per device; the deck imports uncategorised and the
  user is not told it had a category. Matching by name, or creating the category, was rejected in
  ADR-0017 for now.
- **Still not decided:** a deck count on the Categories tab's tiles, filtering by category, and a
  category aggregation in Statistics.
- Nothing persisted changes and no dependency is added.

## Amendment 5 — 2026-11-04

Recorded ahead of the work it governs. The decision above is unchanged; this records a second place
a category is chosen, for the deck created by hand on the **New deck screen**
([ADR-0011](0011-deck-editing-is-one-action.md) Amendment 4).

- **A category can be set when a deck is created by hand.** The New deck screen is the Edit deck
  screen's form started blank, so it carries the same **Category field**. Its default is `null`,
  *no category*.
- **It travels as `addDeck`'s requested `categoryId`, and the reducer resolves it** with
  `findCategory` at dispatch, storing `null` for an id that resolves to neither a built-in nor a
  stored custom category — exactly as Amendment 4 set up for a JSON import. A custom category
  deleted on the Categories tab while the new deck's form was open is therefore stored as `null`.
- **The *Assigning* section above is read with this in mind.** Its heading *"through
  `updateDeck`"* and its line *"committed with the rest of the edit by the one `updateDeck`
  action"* describe an existing deck. A new deck's category is committed with the rest of the new
  deck by the one `addDeck` action. There is still no separate assign action, and `updateDeck`'s
  rule for an unresolved id is unchanged.
- **Still not decided:** a deck count on the Categories tab's tiles, filtering by category, and a
  category aggregation in Statistics.
- Nothing persisted changes and no dependency is added.

## Amendment 6 — 2026-11-04

Recorded ahead of the work it governs. The decision above is unchanged; this adds one more place a
deck's category is shown, as part of the Deck statistics screen redesign.

- **The Deck statistics screen shows the deck's category.** An identity row beneath the screen's
  header shows the deck's **Category square** and the category's name, resolved only with
  `findCategory` — the *Resolving an id* rule above.
- **The *Display* rule applies unchanged.** A deck with no category, or whose `categoryId` no longer
  resolves, shows no square and no category name, and reserves no gap for them. A deck deleted
  while the screen is open shows the screen's *Deck not found* state, with no category.
- **The lists of where a category shows are extended, not rewritten.** The *Display* section above
  and Amendments 1 and 2 each name the places a category appears; read with this amendment, the
  Deck statistics screen is one of them. Amendment 1's "No other Menu sheet shows a category" still
  holds — this is a screen, not a Menu sheet.
- **Still not decided:** a deck count on the Categories tab's tiles, filtering by category, and a
  category aggregation in Statistics. Showing one deck's own category is not an aggregation.
- Sessions still store no category. Nothing persisted changes and no dependency is added. On iOS
  the square would show without its glyph, as Amendment 1 records for the other places.

## Amendment 7 — 2026-11-05

Recorded after the work it describes. The decision above is unchanged; this corrects one line of
*Not decided here*.

- **The Header toolbar's Filter button was removed, not kept as a placeholder.** The item
  "filtering the Decks or Learn screen by category — the Header toolbar's **Filter button** stays a
  placeholder" no longer holds for its second half. At the owner's request the stub, which only
  showed a "not available yet" alert on the Decks and Learn screens, was deleted with its `filter`
  glyph; the Header toolbar is now the Search button and the App menu.
- **Filtering by category is still not decided.** It remains a follow-up, now with no control
  reserved for it; the change that builds it chooses its own.
- Nothing persisted changes and no dependency is added.

## Amendment 8 — 2026-11-05

Recorded ahead of the work it governs. The decision above is unchanged; this revises what
Amendments 3 and 4 said about a category in an exported or imported file, under
[ADR-0019](0019-deck-file-format-version-2.md).

- **A file names a category by one string, the same in CSV and JSON**: a built-in category's
  permanent id, never its display name, so files stay valid when the app is translated; a custom
  category's name. Amendment 3's `# category: <name>` line and `category` object no longer hold.
- **A CSV-imported deck may start with a category.** Amendment 4's *"a CSV-imported deck still
  starts with none"* no longer holds, nor does the decision's *"An imported deck starts with no
  category"*.
- **The reducer's `addDeck` case resolves the request with a wider rule than `findCategory`**: a
  built-in id, then a stored custom category's id, then a stored custom category's name, ignoring
  case and surrounding whitespace; otherwise `null`. *Resolving an id* still holds for everything a
  deck stores and everything displayed — those are ids, resolved by `findCategory` — and the rule
  that no state holds a deck pointing at a missing category is unchanged, because `addDeck` still
  stores only a resolved id or `null`. A built-in category is never matched by name.
- **A custom category from another device now matches when this device has a custom category of the
  same name.** An import still never creates a category.
- **Still not decided:** a deck count on the Categories tab's tiles, filtering by category, and a
  category aggregation in Statistics.
- Nothing persisted changes and no dependency is added.

## Amendment 9 — 2026-11-13

Recorded ahead of the work it governs. The decision above is unchanged; this settles the *Not
decided here* item "filtering by category" for the **Community decks screen** only
([ADR-0022](0022-community-decks-shared-through-github-and-a-worker.md)).

- **The Community decks screen groups the community's decks by category.** It first shows one
  Category tile per category that has at least one listed deck, with how many, and the user opens
  one to see its decks. The Decks, Learn and Statistics screens are not filtered.
- **A community deck is grouped under the category its download would get.** Its file names a
  category by a reference ([ADR-0019](0019-deck-file-format-version-2.md)) — a built-in id or the
  author's custom category name — resolved with `resolveCategoryReference` against this device's
  custom categories, which is the rule the reducer's `addDeck` applies when the deck is downloaded
  (Amendment 8). A deck is therefore listed under the category it will have in the library. A
  built-in category is never matched by its name.
- **A deck whose reference does not resolve here is grouped with the decks that have none**, in one
  group listed after every category. That includes a custom category the author has and this
  device does not. The author's name for it is not offered as a group: it carries no colour or
  icon, and the deck would not keep it on download. No category is created.
- **Amendment 8's line "*Resolving an id* still holds for everything a deck stores and everything
  displayed" is read with this in mind.** A community deck is not a stored deck; what the screen
  shows is a file's reference, resolved as its download would resolve it. The Community deck card's
  Category square has done this since ADR-0022; this amendment records it. Everything a stored
  deck holds is still resolved by `findCategory`.
- **The grouping is derived, never stored**, from the files the screen already loads. Each
  published file already carries its `category`, so the wire format, the Worker and the repository
  do not change, and ADR-0022's listing — fetched on open and on **Try again**, nothing cached — is
  unchanged. It is computed against this device's custom categories, so creating or deleting one
  while the screen is open regroups the list.
- **Still not decided:** a deck count on the Categories tab's tiles, filtering the Decks, Learn or
  Statistics screens by category, and a category aggregation in Statistics.
- Nothing persisted changes, and no route and no dependency is added. On iOS a tile would show its
  colour without its glyph, as Amendment 1 records for the other places.

## Amendment 10 — 2026-12-05

Recorded ahead of the work it governs, under
[ADR-0026](0026-deck-lists-filter-decks-learn-statistics.md), with the owner's approval. The
decision above is unchanged; this settles the *Not decided here* item "filtering the Decks or Learn
screen by category" — and the Statistics screen with them — through **deck lists**, and brings the
Filter button back.

- **A deck list can select categories.** A deck is in a list when the list selects it by id or
  selects its category. The category is resolved only with `findCategory` — the *Resolving an id*
  rule above — so a deck with no category, or whose `categoryId` no longer resolves, matches no
  category. Membership is derived, never stored, so re-categorising a deck moves it into or out of
  a list with no write. A list selects built-in and custom categories alike.
- **The Filter button returns to the Header toolbar**, between Search and the App menu, on the
  Decks, Learn and Statistics screens, and opens the list area. This reverses, at the owner's
  request, Amendment 7's removal; Amendment 7 itself left the control to "the change that builds
  it", and this is that change. The `filter` glyph deleted then is drawn again from `View`s.
- **`deleteCategory` also removes the category's id from every list**, in the same dispatch that
  removes the category and detaches its decks. A default or unknown id still leaves the state
  unchanged, lists included.
- **Sessions still store no category, and no list.** A session is shown under a list when its deck
  is in it, resolved at display time as its category is (ADR-0002 Amendment 6). A session whose deck
  no longer exists shows only under All, as it shows no category.
- **What is filtered:** the Decks screen, the Learn screen and every figure on the Statistics
  screen. **Not filtered:** the Deck statistics screen, the Categories tab and the Community decks
  screen, whose grouping by category (Amendment 9) is unchanged.
- **Still not decided:** a deck count on the Categories tab's tiles, a per-category aggregation in
  Statistics, and a "no category" choice in a list. A list's figures on the Statistics screen sum
  its decks; they are not a per-category breakdown.
- A new storage key holds the lists ([ADR-0004](0004-versioned-defensive-storage.md) Amendment 7);
  nothing about a deck's `categoryId`, the decks key or the categories key changes. No dependency is
  added.

## References

- [ADR-0002](0002-sessions-are-snapshots.md) — snapshots; amended by this record (Amendment 6)
- [ADR-0004](0004-versioned-defensive-storage.md) — Amendment 1, new fields under `/v1`;
  Amendment 3, the categories key and downgrades
- [ADR-0007](0007-okeish-third-answer.md) — the downgrade loss first accepted
- [ADR-0011](0011-deck-editing-is-one-action.md) — `updateDeck`; amended by this record
  (Amendment 1); the New deck screen that also sets a category (ADR-0011 Amendment 4, this
  record's Amendment 5)
- [ADR-0012](0012-custom-categories-third-storage-key.md) — categories, and the requirement for
  this record; amended by this record (Amendment 1)
- [ADR-0013](0013-category-icons-are-android-vector-drawables.md) — the icons shown
- [ADR-0016](0016-deck-export-file-formats.md) — the category in an exported file (Amendment 3)
- [ADR-0017](0017-deck-import-reads-exported-formats.md) — the category read back on JSON import
  (Amendment 4)
- [ADR-0019](0019-deck-file-format-version-2.md) — the category reference in both files, and its
  resolution on import (Amendment 8)
- [ADR-0022](0022-community-decks-shared-through-github-and-a-worker.md) — community decks, grouped
  by category on the Community decks screen (Amendment 9)
- [ADR-0026](0026-deck-lists-filter-decks-learn-statistics.md) — deck lists, which filter by deck
  and by category, and the Filter button's return (Amendment 10)
- [`src/types.ts`](../../../src/types.ts) — `Deck`
- [`src/storage/decksStorage.ts`](../../../src/storage/decksStorage.ts) — the `categoryId` default
- [`src/state/reducer.ts`](../../../src/state/reducer.ts) — `updateDeck`, `deleteCategory`;
  `addDeck`, which resolves an imported or hand-made deck's category (Amendments 4 and 5)
- [`src/utils/categories.ts`](../../../src/utils/categories.ts),
  [`src/utils/deckEdit.ts`](../../../src/utils/deckEdit.ts)
- [`src/components/CategorySquare.tsx`](../../../src/components/CategorySquare.tsx),
  [`src/components/MenuSheet.tsx`](../../../src/components/MenuSheet.tsx) — the square, and the
  sheet title that shows it (Amendment 1)
- [`src/components/DeckStatsCard.tsx`](../../../src/components/DeckStatsCard.tsx) — the Deck stats
  card that shows the square on the Statistics screen (Amendment 2)
- [`src/screens/DeckStatsScreen.tsx`](../../../src/screens/DeckStatsScreen.tsx) — the Deck
  statistics screen's identity row (Amendment 6)
- [`src/components/HeaderToolbar.tsx`](../../../src/components/HeaderToolbar.tsx) — the toolbar
  the Filter button was removed from (Amendment 7)
- [ARCHITECTURE.md §1, §2, §3, §5, §8](../ARCHITECTURE.md) — updated for this record by the change
  that implemented it
- [AGENTS.md](../../../AGENTS.md) — *State ownership*, *Storage keys*, *What to ask before doing*
