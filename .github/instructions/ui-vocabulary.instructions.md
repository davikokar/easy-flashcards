---
description: Canonical names for Easy Flashcards tabs, screens, areas, controls, and UI interactions.
applyTo: "src/screens/**, src/components/**, src/navigation/**"
---

# UI vocabulary

> **Maintenance — owner: Designer. Mode: in-change.**
> If you **add** a named screen, area, dialog, or control, name it here in the same change. You
> built it, you know it, and a vocabulary file that lags the UI misleads every agent it is injected
> into. **Renaming, removing, or resolving a collision between existing terms is the Designer's** —
> those need the whole vocabulary in view, not one entry.

Use these canonical names when discussing, implementing, and testing Easy Flashcards' UI. Prefer
the product-facing name in prose and include the symbol when extra precision is useful. Treat
aliases as input synonyms only: use the canonical bold name in responses, implementation notes,
and tests.

Where a symbol predates its canonical name, the symbol is given in parentheses and the mismatch is
called out. Use the canonical name in prose; use the real symbol in code.

Quoted labels and messages in this file are the **English** text of the UI catalogue, the default
language; the UI follows the device's language, and the names here stay as they are. See *Writing
UI* and *Naming and the catalogue*.

## Tabs

The app has **four tabs**, in this order. They are peers — switching tab is not navigation into a
hierarchy, and each tab keeps its own stack.

- **Decks tab** (`DecksTab`): where decks are imported, started, and deleted.
  Aliases: **decks**, **library**
- **Learn tab** (`LearnTab`): where sessions live. Also holds the Study screen.
  Aliases: **sessions**, **study tab**
- **Categories tab** (`CategoriesTab`): where categories are shown and the user's own are created and
  deleted. Described under **Categories tab** below. Aliases: **categories**
- **Statistics tab** (`StatsTab`): where results are read. Never writes anything except the reset.
  Aliases: **stats**, **statistics**

The app opens on the **Learn tab** when any session is unfinished, and on the **Decks tab**
otherwise ([ADR-0006](../../docs/architecture/decisions/0006-launch-on-the-tab-with-unfinished-work.md)).
Say "the app launches on the tab with unfinished work", not "the app defaults to Learn".

## Screens

Each tab has one **root screen**; every other screen is a **detail screen** pushed onto that tab's
stack. The two Categories screens are described in more detail under **Categories tab** below.

- **Decks screen** (`DecksScreen`, route `DecksList`): The list of imported decks, one **Deck card**
  each. Root of the Decks tab. Aliases: **deck library**. Never **deck list**: that is a saved set
  of decks, described under **Deck lists** below.
- **Edit deck screen** (`EditDeckScreen`, route `EditDeck`, param `deckId`): One deck's title,
  description, category and cards as editable fields. Pushed onto the Decks stack from **Edit deck**
  in the Deck options menu. The same component also serves the **New deck screen**. Aliases: **deck
  editor**
- **New deck screen** (`EditDeckScreen`, route `NewDeck`, no params): the **Edit deck screen**'s form
  started blank, to create a deck by hand. Titled `New deck`. Pushed onto the Decks stack from **Add
  deck manually** in the **Add deck menu**. One component, two routes: say **Edit deck screen** for
  an existing deck and **New deck screen** for a new one. Described under **Edit deck screen**
  below.
- **Community decks screen** (`CommunityDecksScreen`, route `CommunityDecks`, no params): the decks
  other users shared, grouped by category on **one screen with two levels** — the **Category
  level**, then the **Deck level** of the chosen group — plus a search field. Titled `Community
  decks` at the Category level. Pushed onto the Decks stack from **Import from community** in the
  **Add deck menu**. Described under **Community decks screen** below
  ([ADR-0022](../../docs/architecture/decisions/0022-community-decks-shared-through-github-and-a-worker.md),
  [ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md) Amendment 9).
  Not the **Decks screen**: nothing on it is in the library until downloaded. Aliases: **community
  list**
- **Learn screen** (`LearnScreen`, route `LearnList`): The list of sessions, one **Session card**
  each, unfinished ones first. Root of the Learn tab. Aliases: **session list**
- **Study screen** (`StudyScreen`, route `Study`, params `sessionId` and optional `mode`): One
  session being studied — the flip card, the answer buttons, the progress header, and the
  end-of-session summary — or, with `mode: 'review'`, one completed session's errors being
  reviewed (**review mode**, below). Pushed onto the Learn stack. Aliases: **study view**, **the
  session screen**
- **Categories screen** (`CategoriesScreen`, route `CategoriesList`): The built-in and custom
  categories as tiles. Root of the Categories tab.
- **New category screen** (`NewCategoryScreen`, route `NewCategory`): The form that creates a
  custom category. Pushed onto the Categories stack. Aliases: **category editor**
- **Settings screen** (`SettingsScreen`, route `Settings`, no params): four sections of **Settings
  rows** — **General** (**Change language**), **App** (**Share app**, **Rate app**, **Customer
  support**, **About**), **Community and support** (**Buy me a coffee**) and **Legal** (**Privacy
  policy**, **Terms**). Not part of any tab: it is pushed onto a root stack above the tabs from the
  **Settings** item of the **App menu**, so the tab bar is hidden there and Back returns to the
  tab it came from ([ADR-0021](../../docs/architecture/decisions/0021-settings-screen-language-choice-and-tip-purchase.md)).
  Aliases: **settings**, **the preferences screen** (avoid the second)
- **New list screen** (`DeckListEditScreen`, route `NewDeckList`, no params): the form that creates a
  **deck list** — a name and the **Category and deck list**. Titled `New list`.
  Pushed onto the **root stack**, above the tabs, from the **New list button** of the **Manage
  lists dialog**, so the tab bar is hidden there and Back returns to the tab it came from. One
  component, two routes, as the Edit deck screen and the New deck screen are: say **Edit list
  screen** for an existing list and **New list screen** for a new one. Described under **New list and
  Edit list screens** below
  ([ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)).
  Aliases: **list editor**
- **Edit list screen** (`DeckListEditScreen`, route `EditDeckList`, param `listId`): the same form
  for a stored list. Titled `Edit list`. Pushed onto the root stack from a **List row**'s **Edit
  list button**. Its header also carries the **List options menu**.
- **Statistics screen** (`StatsScreen`, route `StatsOverview`): the **Timeframe chips**, the
  **Aggregated stats** across every deck — or across the **Active list**'s decks — then the **Decks
  breakdown**, one **Deck stats card** per deck. Root of the Statistics tab. Aliases: **stats
  overview**
- **Deck statistics screen** (`DeckStatsScreen`, route `DeckStats`, param `deckId`): One deck's
  **Deck identity row**, **Overall mastery card**, **Session history card** and **Card performance
  section**, titled with the deck's name. **Always all time** — it ignores the Statistics screen's
  timeframe. Its header carries the **Deck statistics menu**. Pushed onto the Statistics stack.
  Described under **Deck statistics screen** below.
  Aliases: **per-deck statistics**, **card breakdown**

Use **screen** only for a route in a navigator. Use **tab** for the four above, **dialog** for
modal content, **sheet** for the bottom sheet, and **area** for a region inside a screen.

**The Settings screen, the New list screen and the Edit list screen are neither a tab root nor a
detail screen of a tab.** They sit on a root stack above the tabs; use **screen** for them as for
the others.

## Screen structure

The split here is by **folder, not by suffix** — there is no `*Screen` / `*Content` pair.

- **Screens** (`src/screens/`) are the stateful half: they call `useDecks()` and `useNavigation()`,
  derive what they need with `src/utils/stats.ts` inside a `useMemo`, and own local UI state.
- **Components** (`src/components/`) are the stateless half: plain props and callbacks, no store
  and no navigator.

`AppMenu` is the one exception and a deliberate one: it calls `exportSampleDeck` directly because
it has no screen to belong to. The **Header toolbar** mounts it (boxed) on the Decks, Learn and
Statistics screens; the Categories screen mounts it (boxed) directly, with no Search button; the
navigator sets no default `headerRight`. It takes optional `extraItems` so a
screen can add items without `AppMenu` gaining store knowledge: each root screen overrides
`headerRight` itself (via `navigation.setOptions`), and the Learn screen's Header toolbar passes
`menuItems` that supply **Clear completed sessions** and **Discard uncompleted sessions**.

## Header and menus

- **App menu** (`AppMenu`, labelled `App menu`): the three-dot control at the right of the header
  on every tab's root screen — inside the **Header toolbar** on the Decks, Learn and Statistics
  screens, and on its own on the Categories screen (boxed in both). Holds **Export sample deck**
  and **Settings**, which opens the **Settings screen**; on the Learn screen it also holds two items,
  first **Clear completed sessions** and then **Discard uncompleted sessions**. Detail screens do not show it. Aliases: **the
  header menu**, **the overflow menu**
- **Kebab menu** (`KebabMenu`): the reusable three-dot control. Default label `More options`;
  callers override it. Opens a **Menu sheet**. Has a `plain` variant (bare dots) and a `boxed`
  variant (a bordered rounded square, used by the **Header toolbar**). Aliases: **three-dot menu**,
  **options button**
- **Menu sheet** (`MenuSheet`): the bottom sheet a Kebab menu opens — a dimmed backdrop and a list
  of **Menu items**, each with an optional **Menu icon** and an optional `destructive` flag that
  colours it danger. This is the app's only menu surface (a **menu** is a list of actions; the
  **Session setup dialog** is a dialog, not a second menu). Aliases: **bottom sheet**, **action
  sheet**. A sheet with a title can also show a **Category square** (28-point) on the same row,
  before the title; only the **Deck options menu** and the **Session options menu** pass one, and
  with no category the title is unchanged. The square keeps its own label (``Category: {name}``),
  read before the title, since the title never names the category. A **Menu item** can also be
  **selected** (the **Card sort menu** only): its label turns `colors.primary`, a trailing tick
  (**Answer icon** `tick`) shows, and `accessibilityState.selected` is true — so the choice is not
  marked by colour alone. Every other sheet is a list of actions and marks nothing.
- **Menu icon** (`MenuIcon`): the small glyph on a menu item, and also used outside menus (the
  **Header toolbar**, the **Search bar**, the **Card search field**, the **Sort button**, the
  **Deck meta row**, the **Session card footer**, the **Stat tiles**, the **Remove card button**, the
  **Clear swipe area**, the **Discard swipe area**, the **Deck list area**, the **Manage lists
  dialog**, the **Zoom button** and the **Image viewer**). The available names
  are the `MenuIconName` type in
  [src/components/MenuIcons.tsx](../../src/components/MenuIcons.tsx), and every glyph is drawn from
  nested `View`s. An optional `size` scales a glyph from its 20-point grid. **Reuse an existing
  name rather than adding a second glyph for an existing idea**, and remember that adding one means
  drawing it, not importing it. `tally` (four strokes struck through by a slash) is the **Total
  reviews** tile's glyph and means "answers recorded"; it is not `replay`, which belongs to the
  **Replay button** and the **Review errors button**, and reviews as a statistic are never the
  error review. `sort` (two vertical arrows side by side, the left pointing up and the right
  down) is the **Sort button**'s glyph and means ordering the list, not narrowing it. `back` (a
  left-pointing arrow: a triangular head and a stem) is the **Back to sessions** action's glyph and
  means leaving the Study screen's summary for the Learn list; it is not the header's back arrow,
  which the navigator draws. `broom` (a small broom tilted 45 degrees, handle at the upper right,
  with two plus-shaped sparkles at the upper left) is the glyph of **clearing**: the session is
  hidden from the Learn list and its results are kept. It is on **Clear completed sessions**,
  **Clear session** and the **Clear swipe area**. It is not `delete`, which stays for **Discard
  session**, **Discard uncompleted sessions**, the **Discard swipe area** and every real deletion (decks, cards, categories, **Reset statistics**).
  `filter` (a funnel: a wide top bar over a downward-pointing cone that narrows into a short stem)
  is the **Filter button**'s glyph and means narrowing what a screen shows to a **deck list**; it
  is not `sort`, which orders a list, and not `search`, which matches text. `eye` (an almond
  outline — a rounded square turned 45 degrees, two opposite corners fully rounded — with a solid
  round pupil) and `eyeOff` (the same eye with a slash from its upper left to its lower right) are the two states of the **Visibility toggle**: shown and hidden in the
  **Deck list area**. They mean nothing else here. The **Manage lists button** is `settings`,
  the **Edit list button** is `edit` (the pencil) and the **Close lists button** is `close`.
  `zoomIn` (the `search` lens with a plus drawn inside it — two 1.5-point bars, 5 points long,
  centred in the lens) is the **Zoom button**'s glyph and means enlarging an image; it is not
  `search`, which matches text, and the plus is what tells them apart. The **Image viewer**'s
  **Close button** is `close`.
- **Export sample deck dialog** (in `AppMenu`): the centred `Modal` explaining the two sample
  files it saves, a CSV and a JSON of the same deck — how the CSV is laid out, what the JSON adds
  back, and that basic HTML is allowed, in a body that scrolls — with **Export** and **Cancel**
  fixed below it. **Export** opens one
  system save dialog per file, CSV first; cancelling either skips that file
  ([ADR-0016](../../docs/architecture/decisions/0016-deck-export-file-formats.md) Amendment 3). The
  dialog closes once at least one file was saved, and a final `Alert` reports the outcome. Its
  **Export** button is not the **Custom separator dialog**'s, which is a different button in a
  different dialog. One of the seven dialogs in the app that are not an `Alert`; the
  others are the **Session setup dialog**, the **Category picker**, the **Custom colour dialog**,
  the **Custom separator dialog**, the **Language dialog** and the **Manage lists dialog**.
- **Settings row** (`SettingsRow`): one full-width row of the **Settings screen** — a **Menu icon**
  (`globe`, `share`, `star`, `mail`, `info`, `cup`, `lock` or `file`), a label, and an optional
  muted value after the label (the current language on **Change language**, the version on
  **About**). There is no chevron. **Buy me a coffee** shows a spinner at the end of the row while
  the purchase runs.
- **Language dialog** (`LanguageDialog`): the centred `Modal` that **Change language** opens — a
  scrolling radio list with `System default` first and then each language written in itself, a
  tick on the selected one, and **Cancel**. Picking a language closes it and applies the choice at
  once. Not the **Category picker**, which is also a radio list.

Everything else that interrupts the user is a native `Alert` — confirmations, failures and
outcomes.

- **Alerts**: named by their title in camelCase plus `Alert`, which is also their catalogue owner
  (see *Naming and the catalogue*). The titled confirmations and refusals are `emptyDeckAlert`
  (`Empty deck`), `deleteDeckAlert`, `titleNeededAlert` (`Title needed`), `cardIncompleteAlert`
  (`Card incomplete`), `removeCardsAlert` (`Remove cards?`), `discardChangesAlert` (the **Discard
  prompt**; the Edit deck, New category and New list / Edit list screens each have one),
  `deckUnavailableAlert`, `clearCompletedSessionsAlert`, `discardSessionAlert`,
  `clearSessionAlert`, `deleteCategoryAlert` and `deleteDeckListAlert` (`Delete list?`). The
  Settings screen's alerts are `aboutAlert`, `linkFailedAlert`,
  `emailFailedAlert`, `coffeeThanksAlert` and `coffeeUnavailableAlert`, in the `settings`
  catalogue file. The Deck statistics screen's `Reset statistics` alert is its
  `resetAlert`, and the import and export outcome alerts are the `importAlert`, `exportAlert` and
  `sampleExport` groups of the `importExport` catalogue file, not screens' own.

## Header toolbar

- **Header toolbar** (`HeaderToolbar`): the rounded-square buttons at the right of the header on
  the Decks, Learn and Statistics screens, in this order: **Search button**, **Filter button**, then
  the **App menu** (the Kebab menu in its `boxed` variant). Each screen sets the toolbar as
  `headerRight` itself, supplying the Search button's label, the Filter button's label and what to
  do when it is pressed and, optionally, `menuItems` for the App menu. The three buttons are the
  same 36-point bordered square, each with a 48-point touch target. All three screens use
  the same header style: a `colors.background` header (not the `surface` default of the other
  screens) and a 24-point, 700-weight title; the Categories screen uses that header style too but
  not the toolbar. It was the **Decks toolbar** before the Learn screen used it.
- **Search button**: labelled `Search decks` on the Decks and Statistics screens and `Search
  sessions` on the Learn screen. **Toggles the Search bar**: pressing it opens the bar, and
  pressing it while the bar is open behaves exactly like the **Close search button** — clears the
  query and hides the bar. While the bar is open the button is **active**: primary-coloured border
  and glyph, and `accessibilityState.expanded` is true.
- **Filter button**: the `filter` glyph, labelled `Filter by deck list` on all three screens, with
  `accessibilityState.expanded` false. **It opens the Deck list area and then disappears**: it is
  not rendered while the area is open, so Search and the App menu move to the right by one slot,
  and it comes back when the area is closed by the **Close lists button**. It is not a toggle and it
  never looks active, because a filter is only ever active while the area is open. It reappears
  with the screen reader's focus on it, and the area it opened takes the focus when it opens, so
  neither press leaves focus on a button that is gone. It was a placeholder stub until
  [ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md) Amendment 7 removed it;
  [ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)
  brings it back with a purpose.

## Search

- **Search bar** (`SearchBar`): the rounded `surface` bar at the top of a screen's content, above the
  list and below the header (and below the **Deck list area** while that is open), shown only while
  search is open. A search glyph (the `search` Menu
  icon), the **Search input**, and the **Close search button**. Stateless: the screen owns the
  query and whether the bar is open. The list filters as the user types; a title matches when
  **every typed word appears in it, in any order, case-insensitively**. A blank query shows
  everything. What is searched is the **title** — the deck's name on Decks and Statistics, the
  session's deck name on Learn, the deck's title on the Community decks screen (where the bar has
  **no Search button**: it is always shown once any community deck is listed, and what it
  searches depends on the level, see **Community decks screen**). Aliases: **search field**
- **Search input**: the text field inside the Search bar. Auto-focused on open, with auto-correct
  and auto-capitalise off and a `search` return key. Placeholder `Search decks` on Decks and
  Statistics, `Search sessions` on Learn, `Search community decks` on the Community decks screen at
  both levels (not auto-focused there). Accessibility label `Search text` — deliberately not the
  Search button's label, so the two can be told apart by label alone.
- **Close search button**: the × (the `close` Menu icon — not the **Answer icon** `cross`) at the
  end of the Search bar, labelled `Close search`. Clears the query and hides the bar.
- **Search empty state**: the **Empty state** shown when a query is typed and matches nothing, in
  place of the list: title `No matches`, message `Nothing matches "{query}".`, action
  **Clear search**. **Clear search** empties the query but **leaves the Search bar open** and
  focused for the next try; only the Close search button and the Search button close it. On the
  Community decks screen it replaces the **Search results list** or the **Deck level**'s list, and
  the Search bar never closes. Distinct
  from `No decks yet`, `No sessions yet`, `No statistics yet` and `No community decks yet`, which
  mean there is nothing to search. **While a deck list is active** the message names it, ``Nothing
  matches "{query}" in "{name}".`` (`deckLists.searchEmptyState.messageInList`), because the deck
  may exist outside the list; the title and the action are unchanged. A search narrows what the
  list already narrowed — **the list filters first, then the search** — so this state means the
  list has decks (or sessions) and the query matches none of them; a list with nothing in it is
  the **List empty state**, which takes precedence.

## Deck lists

Added by [ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md).
A **deck list** (`DeckList`) is a named set of decks the user makes, to narrow what the **Decks**,
**Learn** and **Statistics** screens show. Say **deck list**, or **list** when the context is
clear; never "the filter" for the list itself — the **Filter button** opens the lists and a list
*filters*. It is not the **Decks screen** (never "the deck list"), not a **category** (a deck has at
most one category and can be in any number of lists) and not a **session**. A list's **name is
user data** and is never translated. The rules every screen follows:

- **A deck is in a list when it is chosen one by one or its category is chosen** (a union; a deck
  matching both counts once). A deck with no category, or whose category no longer exists, is in a
  list only by being chosen itself. Nothing offers a list "no category" choice.
- **A session follows its deck**: it shows under a list when its deck is in it, looked up at
  render time, and a session whose deck is gone shows only under **All**. A session stores no list.
- **The Statistics screen follows the list** in every figure (the **Mastery ring**, the four **Stat
  tiles**, each **Deck stats card** and the **Decks breakdown** count); the **Timeframe chips** apply
  on top. The **Deck statistics screen** shows one deck and is never filtered.
- **Lists are shown in the order they were created**, after **All**, which is always first. There is
  no reordering.
- **The selection is shared by the three screens and never saved.** The **Active list** and whether
  the **Deck list area** is open are the same on the Decks, Learn and Statistics screens, and every
  launch starts with no filter and the area closed.
- **Deck lists are not in a deck file, not sent to the community and not on a session.**

- **All** (`All`): the default list. It is **not stored as a list**: choosing it is having **no
  filter**. It can be hidden from the **Deck list area** (the **Visibility toggle** on its **List
  row**) but cannot be renamed, edited or deleted. Not the **All** chip of the **Card status
  chips**, which narrows cards by status, and not the **All time** **Timeframe chip**.
- **Active list**: the deck list whose **List button** is selected, or none (**no filter**) when
  **All** is selected or no button is. Held by the store as `activeDeckListId`, `null` for none.
  Deleting or hiding the active list returns to no filter in the same step; so does the **Close
  lists button**; **List empty state**'s **Show all** selects **All**.
- **Deck list area** (`DeckListArea`, owner `deckListArea`): the fixed row **directly under the
  header**, shown only while it is open, **above** the **Search bar** when that is open and, on the
  Statistics screen, above the **Timeframe chips** as well. One horizontal row, 48 points high, with
  `spacing.md` side padding on the screen's `colors.background`: on the left a horizontally scrolling
  radio group of **List buttons**, then, as the last items of the same scrolling row, the
  **Manage lists button** and the **Close lists button**. **There is no New list button and no
  help button in it**: **New list** is in the **Manage lists dialog**. With every list hidden it
  holds only the two icon buttons. Stateless: the screen supplies the lists and callbacks. The
  scroll group is a `radiogroup` labelled `Deck lists` with `importantForAccessibility="yes"`
  that wraps only the **List buttons** — the two icon buttons are its siblings in the scroll
  content, not radios — and scrolls the selected button into view when the selection changes. The
  row's end padding is 16 points, like the header's end inset, so the two icon buttons sit under
  the **Header toolbar**'s **Search button** and **App menu** when the **List buttons** fit or the
  row is scrolled to its end; otherwise they scroll with the list. That alignment is built from
  the same 36-point squares, 6-point hit slop and 8-point gap, and has **not been measured on a
  device**. **It takes the screen reader's
  focus when the Filter button opens it** and not when a tab simply shows it already open.
  - **List button**: one pill, `All` or a list's name. A `radio` labelled with the name, with
    `accessibilityState` `{ checked, selected }` both set. **Selected is a `colors.primary` fill with
    `colors.background` text; the others a `surfaceAlt` fill with `colors.textMuted` text** — the
    **Timeframe chip**'s look, deliberately, so the two radio rows read alike. A pill is at least
    36 points high with `spacing.md` side padding, 14-point 600-weight text on **one line, at most
    160 points wide, truncated with an ellipsis**, inside a 48-point-high, 48-point-minimum touch
    target. A chip, not a **Button**. Pressing one selects it; pressing the selected one does
    nothing.
  - **All button**: the first **List button**, text `All`; absent when **All** is hidden.
  - **Manage lists button**: the `settings` glyph in the **Header toolbar**'s bordered 36-point
    square (`surface` fill, `border` outline, `colors.textMuted` 20-point glyph) with a 6-point
    hit slop, so a 48-point touch target, labelled `Manage lists`, hint `Show, hide, add and edit
    lists`. Opens the **Manage lists
    dialog**. An **outlined** icon button, not a filled **Button**.
  - **Close lists button**: the `close` glyph in the same bordered square with the same hit slop,
    labelled `Close deck
    lists`, hint `Removes the filter and hides the lists`. **Removes any filter and closes the
    area in one step**, so the **Filter button** comes back. Not the **Close search button**.
- **Manage lists dialog** (`ManageListsDialog`, owner `manageListsDialog`): the centred `Modal`
  the **Manage lists button** opens, titled `Manage deck lists`, with the muted line `Hidden lists are
  not shown in the filter.`, a scrolling column of **List rows**, then the **New list button** and
  **Close** fixed below it, stacked and full width as in the other dialogs. The seventh dialog that
  is not an `Alert`; it uses the same dimmed backdrop, `surface` panel, 420-point maximum width and
  90% maximum height as the others, and `accessibilityViewIsModal`. Each screen of the three mounts
  its own, and its open state is local to the screen. **Nothing in it waits for a Save**: a
  **Visibility toggle** applies and persists at once. **Close**, the backdrop and the Back button
  close it. **New list** and **Edit list** close it first and then open the screen, and the
  dialog is **not** reopened when that screen is left.
  - **List row**: one `surfaceAlt` rounded row at least 56 points high — a **Visibility toggle**, the
    name (up to two lines, 16 points, `colors.text`, or `colors.textDim` while the list is hidden)
    and an **Edit list button**. **All**'s row is first, shows the **Default pill** after the name,
    and has **no Edit list button**; every other row is a stored list, in stored order.
  - **Visibility toggle**: a 48-point button at the start of the row showing `eye` in `colors.primary`
    when the list is shown and `eyeOff` in `colors.textDim` when it is hidden — a different glyph,
    not only a different colour. A `switch` with `accessibilityState.checked`, labelled with the
    list's name (`All, the default list` for All) and the hint `Shows or hides this list in the
    filter`. Hiding the **Active list** returns to no filter.
  - **Default pill**: the small neutral pill `Default` after **All**'s name — the **Deck identity
    row**'s pill look on a darker ground (`surface` fill, `border` outline, 12-point
    `colors.textMuted` text, not tinted) — that marks **All** as the default list. Hidden from
    accessibility, since All's toggle label says it.
  - **Edit list button**: the `edit` glyph in `colors.textMuted`, a 48-point button at the end of a
    stored list's row, labelled ``Edit {name}``. Opens the **Edit list screen**.
  - **New list button**: the primary **Button** `New list`. Opens the **New list screen**.
  - With no stored list the column shows **All**'s row and the muted hint `No lists yet. Create one
    to filter your decks.`
- **List empty state**: the **Empty state** shown **in place of the list** when a deck list is active
  and nothing of the screen's content is in it, with the action **Show all**, which selects
  **All** and leaves the area open. Titles and messages: on the Decks and Statistics screens `No
  decks in this list` / ``No deck is in "{name}" yet. Edit the list to add some.``; on the Learn
  screen `No sessions in this list` / ``No sessions to show for the decks in "{name}".``. On the
  Statistics screen it replaces the **Timeframe chips**, the **Aggregated stats** and the **Decks
  breakdown** as well, as `No statistics yet` does. **Precedence, first that applies**: nothing exists
  (`No decks yet`, `No sessions yet`, `No sessions to show`, `No statistics yet`), then the **List
  empty state**, then the **Search empty state**.
- **Learn screen's bulk actions ignore the list.** **Clear completed sessions** and **Discard
  uncompleted sessions** act on **every** session even while a list is active, as they already
  ignore a search ([ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)).
  While a list is active their confirmation says so, with an extra whole message of its own
  (`learn.clearCompletedSessionsAlert.messageInList`, `learn.discardUncompletedSessionsAlert.messageInList`):
  ``Clear {n} completed session(s) of all decks, not only "{name}"? …``. Without an active list the
  wording is unchanged.
- **Statistics captions under a list**: the **Decks** and **Total cards** **Stat tiles** read ``In
  "{name}"`` and ``Across decks in "{name}"`` (`deckLists.statTile.*`) instead of `In your library`
  and `Across all decks`, which would be false there.

## New list and Edit list screens

One component, `DeckListEditScreen` (owner `deckListEditScreen`), on two routes of the **root stack**,
`NewDeckList` and `EditDeckList`, reached from the **Manage lists dialog**
([ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)).
It is a screen, not part of the dialog, because the soft keyboard overlays the window on the test
phone. It is **modelled on the New category screen and the Edit deck screen**: a draft held on the
screen, nothing reaching the store until **Save**, one `addDeckList` or `updateDeckList`, the same
**Discard prompt**, and a form that is a `ScrollView` inside a `KeyboardAvoidingView` with
`behavior="padding"`. It renders **every row** rather than a `FlatList`: windowing stopped at its
first rows below the tall name header. Top to bottom:

- **List name field**: the `Name` **FormField**, at most **30 characters** (typing stops at the
  limit), **auto-focused on the New list screen** and not on the Edit list screen. Beneath it a
  helper line holds the error and a `{n}/30` counter, as the New category screen's **Name field**
  does, as a polite live region. The error appears only **after the user has typed**: `Enter a
  name.`, `Use 30 characters or fewer.` or `A list with this name already exists.` — compared
  ignoring case against the other lists (the one being edited excluded) **and against `All`**, in
  the current language and in English, because All is the default list.
- **Category and deck list** (owner `deckListEditScreen`; built inside the screen, no component of
  its own): the one list in which categories and decks are chosen together, under one **Selection
  heading**. It replaces the **Categories checklist** and the **Decks checklist**, whose names are
  retired ([ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)
  Amendment 1). Only decks and categories that exist are shown: one deleted while the screen is open
  drops out of the list and of the draft.
  - **Selection heading**: `Categories and decks` (16-point bold, a header) with ``{n} deck(s)
    included`` at its end (a polite live region; *n* counts the decks that would be in the list,
    chosen through their category or one by one), and the caption `Check a category to include all
    its decks, also those added later. Or check decks one by one.`
  - **Groups**, always in this order, `spacing.md` apart (rows within a group `spacing.xs`):
    1. **Category groups**: every category that has at least one deck, built-in and custom in
       **one** alphabetical list by display name, ignoring case — a **Category check row**, then
       its **Deck check rows**.
    2. **No-category group**: the **No-category heading**, then the **Deck check rows** of the
       decks with no category or whose stored category no longer resolves. Present only when such
       decks exist.
    3. **Empty-categories group**: the **Empty-categories heading**, then a **Category check row**
       for every category that has no deck, with no trailing text. Present only when one exists,
       and shown even when selecting one has nothing to include *today*: a checked category also
       takes the decks that get it later. With no deck at all the heading is replaced by the muted
       line `You have no decks yet.`
  - Within a group the decks are alphabetical by name, ignoring case.
  - **Category check row**: a **Check row** with the **Category square** (28-point) before the name,
    the name in 600 weight, and the deck count (``{n} deck(s)``) at the end — in the **mixed state**
    ``{selected} of {n}`` instead. **There is no "no category" row**: a list cannot select it.
  - **Deck check row**: a **Check row** **indented** under its category, with no Category square,
    the deck's name over its **Deck description** (smaller and muted, at most two lines, nothing
    for `''`) and the card count (``{n} card(s)``) at the end.
  - **No-category heading** (`Decks with no category`) and **Empty-categories heading**
    (`Categories with no decks yet`): a **Group heading**, plain 13-point 600-weight
    `colors.textMuted` text with a header role — **not a row**: no box, no press, no Category
    square, so it cannot be taken for a category a list could choose.
  - **Selection rules** — the draft is `categoryIds` and `deckIds`, and a deck shows checked when
    its id is chosen or its category is:
    1. **Checking a category** checks every deck under it, and they are no longer kept one by one.
    2. **Unchecking a category** unchecks every deck under it.
    3. **Unchecking a deck of a checked category** unchecks the category and keeps the category's
       other decks checked one by one; the category row turns **mixed** (or unchecked when that
       was its only deck). The list stops gaining that category's future decks.
    4. **Checking decks one by one under an unchecked category** shows the category **mixed**, and
       **never checks it for the user, not even when every deck is checked**: only a checked
       category gains future decks, so the two lists differ. Pressing a mixed category row checks
       it (rule 1).
    5. A deck with no category is chosen one by one only.
  - **Mixed state** (of a **Check row**): drawn as a `colors.primary` 2-point outline with a
    centred 12-by-2-point `colors.primary` bar and no fill — between the empty box (`textDim`
    outline) and the filled, ticked one, so the three states differ by shape and not colour alone.
    Exposed as `accessibilityState.checked: 'mixed'`.
- **Save button** (on these screens): the `Save` text button at the end of the header, labelled
  `Save list` (not `Save deck` or `Save category`). **Disabled until the name is valid**, and on
  the Edit list screen also **until the draft differs from the stored list** — compared in the
  canonical form of [ADR-0026](../../docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)
  Amendment 1, so opening a list and changing nothing is never a change. A list with nothing
  chosen can be saved; it simply matches nothing. Saving goes back to the screen it came from and
  **does not select the list**. The New list screen ignores a second press (`addDeckList` mints a
  new id every call).
- **Discard prompt** (`discardChangesAlert`, in the `deckLists` catalogue file): leaving with unsaved
  changes shows `Discard changes?` with **Keep editing** and a destructive **Discard**; the message
  is `This list has not been saved.` on the New list screen and `Your edits to this list have not
  been saved.` on the Edit list screen. On the New list screen "unsaved" means the name is
  non-blank or anything is chosen.
- **List options menu** (Edit list screen only): the `plain` **Kebab menu** at the far right of the
  header, after **Save**, labelled `List options`; its **Menu sheet** is titled with the list's
  stored name and holds **Delete list** (`delete` glyph, destructive) and nothing else, as the
  **Category options menu** does.
- **Delete list**: confirmed by the `deleteDeckListAlert`, `Delete list?` — ``"{name}" will be
  deleted. Your decks, categories and statistics are not affected.`` — with **Cancel** and a
  destructive **Delete**. It deletes only the list; if it is the **Active list** the screens return
  to no filter. It leaves the screen without the **Discard prompt**. There is no Delete list on
  the New list screen, and none in the **Manage lists dialog**.
- **List not found state**: the **Empty state** `List not found` (message `This list has been
  deleted.`, action `Back`) on the Edit list screen when the list no longer exists.

## Decks screen

- **Deck card** (`DeckCard`): one deck's row — a header (the **Category square** at the top left
  when the deck has a category, then the **Deck title row** over the **Deck description**, and the
  **Deck options menu**), a **Mastery bar**, and a **Deck meta row**. A deck with no category shows no square and leaves no gap.
- **Deck title row**: the first line of the Deck card's header — the deck's name on one truncated
  line and, immediately after it, the **Deck card count**. The name shrinks first, so the count stays
  beside it however long the title is. While the title is an **Expanded title** the name wraps and
  the count stays beside its first line.
- **Expanded title** (`useTitleToggle`, in `src/components/`): the state of a **Deck card**,
  **Session card** or **Deck stats card** whose title is shown in full over as many lines as it
  needs, instead of one truncated line. A **long press** toggles it, on the title itself on a Deck
  card and a Session card, and anywhere on a Deck stats card, whose tap still opens the Deck
  statistics screen; a long press does not also tap. There is no timer: it stays until the next long
  press. Only the title expands, never the **Deck description**. Screen-reader users get the same
  through a custom action labelled `Show full title` / `Show shortened title`
  (`common.titleToggle.*`), on the title and on the Deck stats card respectively. The state is local
  to the mounted card, so it starts collapsed again whenever the list unmounts the item and never
  carries to another deck or session. Not the **Search button**'s `accessibilityState.expanded`.
- **Deck card count**: the deck's number of cards in parentheses, in a smaller muted font, such as
  `(120)`, from the message ``({count})`` (`decks.deckCard.cardCount`). Because the number alone
  says little, it is read as `{n} cards` (`common.counts.cards`). Shown only on the Deck card. Not
  the **Card count pill** of the Deck identity row, and not the card count of a **Community deck
  card**.
- **Deck description** (a `Text` in `DeckCard`, `SessionCard`, `DeckStatsCard` and, in a smaller
  size, the **Deck check row** of the **Category and deck list**): the deck's
  description as **plain text** under its title, in a smaller muted font and at most two lines. A
  deck with no description (`''`) draws nothing and takes no space. A **Session card** shows its
  deck's description **as it is now** and none when the deck is gone, as with the category square;
  a session stores no description. Not searched.
- **Mastery bar** (`MasteryBar`): the darker inset panel on a Deck card and a **Deck stats card** — a **Mastery track** with one
  segment per answer, then a three-column legend of **Answer icon** (tick, question mark, cross) and
  percentage, with no text label. Segments and icons are green `Ok`, amber `Okeish`, red `Not ok`,
  sized by each answer's share of all reviews (`answerShares`). A deck with no reviews shows an
  empty track, `--` in every column and grey icons, not 0%. The `Ok` percentage
  is the deck's success rate. Not the **Success bar**, which carries one rate; do not call this one
  by that name. Labelled `Mastery: {summary}` as a whole. Used on a Deck card and a Deck stats
  card only: the Deck statistics screen shows the **Mastery track** and the **Answer tiles**
  instead, never this panel.
- **Mastery track** (`MasteryTrack`, the track half of the Mastery bar): the segmented tri-colour
  track on its own — one rounded segment per answer, in the order green `Ok`, amber `Okeish`,
  red `Not ok`, sized by each answer's share of all reviews (`answerShares`) on a `surfaceAlt`
  base, a 2-point inset and gap, and no segment narrower than 4 points. It has **no legend and no
  text of its own**: whatever carries it says the numbers, because colour alone must not (the
  **Mastery bar** adds a legend; the **Overall mastery card** adds the **Answer tiles**; a **Card
  stats row** adds shares text). No reviews gives an empty track. Height is a prop: 10 points on
  the Mastery bar and the Overall mastery card, 8 on a Card stats row.
- **Deck meta row**: the footer of a Deck card — on the left, two lines: a clock glyph, `{n}
  session(s)` and the **Active pill**, then `Last: {date}` (or `Last: Never`); on the right, the
  **Start session button**, vertically centred. The structure is the same on every card, reviewed or
  not; only the first line wraps, at very large font sizes.
- **Active pill**: `{n} active`. Tinted primary with a dot when `n` is above zero, muted grey when
  it is zero.
- **Start session button**: the small rounded-square primary button with a play glyph at the end of
  the Deck meta row, labelled ``Start session for {deck name}``. Icon-only, with no visible text.
  Creates a **new** session over the whole deck, **shuffled and not inverted**
  ([ADR-0010](../../docs/architecture/decisions/0010-inverted-sessions.md) Amendment 1), and
  navigates across tabs into the Study screen; it does not resume an active one. Deck order is
  reached only through **Start session with options** with **Shuffle** unchecked.
- **Deck options menu**: the Kebab menu on a Deck card, labelled ``Options for {deck name}``. Its
  Menu sheet is titled with the deck name, after the deck's **Category square** when it has a
  category. Holds **Start session with options** (play glyph; opens the **Session setup dialog**,
  where **Shuffle** is checked by default and the only way to get deck order is to uncheck it), **Edit
  deck** (opens the **Edit deck screen**), **Export to file** (`export` glyph; opens the **Export
  format menu**), **Share to community** (`share` glyph; after an `Alert` that asks to confirm,
  publishes the deck, or updates its published copy, through the Worker — see **Community decks
  screen**) and **Delete deck** (destructive, confirmed by an `Alert`) — always last. It was **Shuffle and
  start session** before
  [ADR-0010](../../docs/architecture/decisions/0010-inverted-sessions.md).
- **Session setup dialog** (`SessionSetupDialog`): the centred `Modal` that **Start session with
  options** opens, titled `Start session` over the deck's name. It holds two independent **Session
  options** and the **Start** and **Cancel** buttons. Not the **Session options menu**, which is the
  Kebab menu on a Learn **Session card** — "session options" there are menu items, here they are
  checkboxes. Aliases: **options dialog**, **start options**
  - **Session options**: two checkbox rows, **Inverted** (the card front shows the answer and the
    back the question) and **Shuffle** (random card order). They are independent — either, both or
    neither. A row is a `Pressable` with `accessibilityRole="checkbox"`, labelled `Inverted` or
    `Shuffle`, with its checked state in `accessibilityState`. **Every time the dialog opens,
    Shuffle starts checked and Inverted unchecked**; nothing chosen in an earlier opening carries
    over. With those defaults, **Start** does the same as the **Start session button**. Unchecking
    **Shuffle** gives deck order
    ([ADR-0010](../../docs/architecture/decisions/0010-inverted-sessions.md) Amendment 1).
  - **Start**: the primary Button. Creates a **new** session with the chosen options and navigates
    across tabs into the Study screen, as the Start session button does. An empty deck alerts
    `Empty deck` instead, on every start path including this one.
  - **Cancel**: the secondary Button; also the backdrop and the Back button. Creates nothing.
- **Inverted session**: a session whose faces are swapped — the Flip card's front shows each
  card's answer and its back the question
  ([ADR-0010](../../docs/architecture/decisions/0010-inverted-sessions.md)). The direction is fixed
  when the session is created and never changes. It is kept by the **Replay button** and **Study
  the whole deck again**, and a **Review pass** shows the faces in the
  original session's direction. Only starting from a deck chooses a direction; the plain **Start
  session button** is never inverted. Statistics do not distinguish it.
- **Export to file**: the item in the **Deck options menu** (`export` glyph, **before Delete deck**
  and after Edit deck) that starts exporting that deck
  ([ADR-0016](../../docs/architecture/decisions/0016-deck-export-file-formats.md)). Not
  destructive, so no confirmation and no `Alert` before the save dialog; it changes nothing stored.
  Works on a deck with no cards. It is a **chain of menus**, not one dialog: **Export format menu**,
  then for CSV the **CSV separator menu**, then for Custom the **Custom separator dialog**, then
  the system save dialog. Not **Export sample deck**, which is in the **App menu**
  and shares only the `export` glyph and the verb: it saves a fixed sample deck as two files, with
  no format choice.
- **Export format menu**: the **Menu sheet** **Export to file** opens, titled `Export deck to file`,
  with exactly two items, each with the `file` glyph: **JSON**, then **CSV**. Both are implemented;
  there are no stubs in it. **JSON** goes straight to the save dialog; **CSV** opens the **CSV
  separator menu**. Importing has no format menu: **Import deck from file** opens the system picker
  and the app detects the format from the file.
- **CSV separator menu**: the **Menu sheet** **CSV** opens in the Export format menu, titled `CSV
  separator`, with four items and no icons: `Comma (,)`, `Semicolon (;)`, `Tab` and `Custom…`
  (a real ellipsis character, because it opens another step). The first three go straight to the
  save dialog; **Custom…** opens the **Custom separator dialog**. The items have no `file` glyph
  because they are values, not files. Not the **Session options menu**.
- **Custom separator dialog** (`CustomSeparatorDialog`): the centred `Modal` **Custom…** opens,
  titled `Custom separator` over the deck's name — the **Session setup dialog**'s shape. It holds
  the **Separator field**, a **Separator message** and the **Export** and **Cancel** buttons. The
  fifth dialog that is not an `Alert`. Stateless and controlled: the screen holds the typed text,
  validates it, and passes the reason it is unusable as `error`. The text starts empty every time
  it opens. The dialog is lifted clear of the keyboard, since the keyboard overlays the window.
  - **Separator field**: the single-line **FormField** labelled `Separator`, auto-focused, with the
    placeholder `For example |`. It does not cap the length, so a second character is reported
    rather than silently refused.
  - **Separator message**: the one line under the field, always present so the buttons do not move.
    Empty while the text is usable. Otherwise it says why not: `Enter one character.` (empty —
    muted, not red, because a blank field is a prompt rather than a mistake and this is what the
    user sees on opening), `Use a single character.`, `Quotes, # and line breaks cannot be
    used.`, `Spaces are not allowed. Use the Tab option for a tab.` and `Letters and digits are
    not allowed.` (all danger red). Announced as a polite live region.
  - **Export**: the primary Button. **Disabled while the separator message shows any reason**;
    shows a spinner while the file is being written. Hands off to the system save dialog.
  - **Cancel**: the secondary Button; also the backdrop and the Back button. Writes nothing.
- **Add deck button**: the floating action button at the bottom right, a primary rounded square
  labelled `Add a deck`. It is
  the app's only FAB. Shows a spinner while an import is in flight. Opens the **Add deck menu**.
  Aliases: **the + button**, **the FAB**
- **Add deck menu**: the Menu sheet behind the Add deck button, titled `Add a deck`, with three items:
  **Import deck from file**, which opens the system file picker directly — there is no format
  choice; the user picks a CSV or JSON file and the app detects the format from its content
  ([ADR-0017](../../docs/architecture/decisions/0017-deck-import-reads-exported-formats.md)) —
  **Import from community** (`globe` glyph), which opens the **Community decks screen**, and
  **Add deck manually**, which opens the **New deck screen**. Do not describe the app as supporting
  XML or JSONL.
- **Decks empty state**: `No decks yet`. While a deck list is active and none of its decks exist,
  the **List empty state** shows instead.

## Community decks screen

Reached from **Import from community** in the **Add deck menu**. **One screen, one route**
(`CommunityDecks`), with two **levels** held as local state — the chosen group, or none. A level is
not a screen and not a route: say **level**, never "screen" or "page" for them. Nothing here is in
the library until a **Download button** is pressed, which adds a copy as a new deck
([ADR-0022](../../docs/architecture/decisions/0022-community-decks-shared-through-github-and-a-worker.md)).
Decks are grouped by the category their download would get on this device
([ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md) Amendment 9);
the grouping is derived on every render and never stored.

- **Category level**: the first level and the one the screen opens on, titled `Community decks`.
  A three-column wrapping grid of **Category tiles** (the Categories screen's look and grid), one
  per category that has at least one community deck, **alphabetical by display name**, then the
  **Other tile** last if any deck belongs to the **Other group**. Each tile carries a **Deck count
  caption**. Pressing a tile opens the **Deck level** of that group and **clears the query**. With
  no community deck at all the level is the **Empty state** `No community decks yet`, and the
  Search bar is not shown. While the query is non-empty the grid is replaced by the **Search
  results list**.
- **Deck level**: the second level — the **Community deck cards** of the one chosen group, in the
  order the files are listed, under a header titled with the group's display name (the category's
  name, or `Other` for the Other group). **While the Deck level is open, every removal of the
  screen becomes "back to the Category level"**: the header's back arrow, Android's Back and
  pressing the Decks tab again (which pops its stack to the top) each step back one level first,
  and a further press then leaves as usual; at the Category level they leave the screen at once.
  Returning also **clears the query**, so a query typed at one level is never carried to the other.
  If the open group disappears — e.g. its custom category is deleted on another tab — the screen
  falls back to the Category level by itself, the header title returns to `Community decks` and
  the query is cleared. The Search bar filters **within the group only**, with the same
  placeholder. Its cards **do not show the
  Category square** — every card is in the same group and the header names it. Not a new
  **Decks screen**, and not the **Deck card** list.
- **Deck count caption** (`common.counts.decks`): the second line of a Category tile on the Category
  level — how many community decks the group holds, as `{n} deck(s)` — a smaller, muted, single
  line under the name, which keeps its two lines. It is the **tile's** count, not the **Deck card
  count** (cards in a deck) and not the `{n} deck(s)` of the **Decks breakdown** heading. Hidden
  from accessibility: the tile's label already says the count. It exists on this level only; the
  Categories screen and the **Category picker** still show no count.
- **Other group**: the community decks that have **no category, or a category this device does not
  have** — a built-in id this device does not know, or a custom category of the author's that the
  user has no category of the same name for. It is a group, **not a category**: it cannot be chosen
  for a deck, it never appears in the Categories tab, and nothing about it is stored. A deck's
  category square is never drawn for it. Its name is `Other`. Not the **No category choice**, which
  is a choice in the **Category picker**, and not a user category that happens to be called
  `Other`, which gets an ordinary tile of its own.
- **Other tile**: the Category tile of the Other group, always **last**, never sorted among the
  categories. It uses the tile's **`none` look** — the dashed `surfaceAlt` square with the `close`
  Menu icon, as the **No category choice** does — and its name `Other` in the normal text colour
  (not dimmed). Pressable like any other tile on this level. The look says *not a real category*;
  the name and its position say *what it is*.
- **Search results list**: what the Category level shows **instead of the grid** while the query is
  non-empty — a flat list of the **Community deck cards** whose title matches, **across every
  group**, in the order the files are listed. Its cards **keep their Category square** (a deck in
  the Other group has none), because there the group is not otherwise visible. Not a level of its
  own: clearing the query brings the grid back, and no tile is pressable while it shows. Nothing
  in it opens a **Deck level**.
- **Community deck card** (`CommunityDeckCard`): a deck's row — its **Category square** (in the
  Search results list only; the Deck level passes none, and with none there is no gap), title,
  description, card count (`{n} card(s)`), the **Package size** (`common.fileSize`: `{n} KB` under a
  megabyte, else `{n} MB`, in English; only on a
  deck shared with files, next to the card count), a `Yours` pill when this device published it,
  and the **Download button**. Not the **Deck card**.
- **Download button**: the primary icon-only Button (`import` glyph) at the end of a Community deck
  card, labelled ``Download {name}``. Adds a copy to the library as a new deck and says so in an
  `Alert`. The guard against a double tap is **screen-wide**: a press on **any** card within a
  second of the last download is ignored, not only a second press on the same card. A deck shared
  with files is downloaded as a zip: its button shows the Button's loading spinner and every
  Download button on the screen is disabled until it ends.
- **Try again** (`community.retryButton`): the action of the load-failure **Empty state**
  (`Could not load decks` plus the error's message). It reloads the list and **resets the screen to
  the Category level with the query cleared**, whatever level was open.

## Edit deck screen

Titled `Edit deck`. A scrolling form: the **Deck fields**, the **Category field**, then one **Card
editor** per card, then the **Add card button**. Everything is a draft held on the screen; nothing
reaches the store until **Save**
([ADR-0011](../../docs/architecture/decisions/0011-deck-editing-is-one-action.md)).

The same component is the **New deck screen** (route `NewDeck`), titled `New deck`. It has the same
form, but the draft starts **blank with no cards** and the **Title** field is focused on open. The
sections below say where the two differ; everything else applies to both.

- **Deck fields**: two labelled text fields at the top. **Title** (single line) and **Description**
  (multi-line, placeholder `Optional`). Followed by the **Category field** and then a count heading,
  `{n} card(s)`. Besides here, the description is shown on the **Deck card**, **Session card** and
  **Deck stats card** as the **Deck description**, and on the **Community deck card**; it is not
  searched.
- **Category field** (`CategoryField`): the labelled row under Description, in the same style as the
  text fields — the label `Category`, then a row holding the **Category square** and the
  category's name on one truncated line, with a right-pointing chevron at its end. With no
  category it shows the dimmed text `No category` and no square, and the row is no shorter. A
  button, labelled ``Category: {name}`` or `Category: none`, with the hint `Opens the category
  picker`; it opens the **Category picker**. Stateless: the screen holds the draft category.
- **Category picker** (`CategoryPicker`, group labelled `Category picker`): the centred `Modal`
  the Category field opens, titled `Category`, over a scrolling three-column grid of **category
  tiles** and a **Cancel** button below it that stays in view. The **No category choice** comes
  first; then every category, default and custom alike, in **one** alphabetical list. A radio
  group: each tile is a `radio` labelled with the category's name, with its state in
  `accessibilityState.selected`, and the selected one has a ring and a tick. Choosing a tile
  changes the **draft** only and closes the picker; **Cancel**, the backdrop and the Back button
  close it with no change. The third dialog in the app that is not an `Alert`, after the **Export
  sample deck dialog** and the **Session setup dialog** (the **Custom colour dialog** is the
  fourth and the **Custom separator dialog** the fifth). Not the **Colour picker** or the **Icon picker**, which sit inline on the New category
  screen.
- **No category choice**: the first tile of the Category picker, labelled `No category` — a dashed
  square with a `close` glyph rather than a category's colour and pictogram. Picking it clears the
  draft's category. It is selected whenever the draft has none, which includes a deck whose stored
  category no longer exists. The **Other tile** of the Community decks screen borrows this look but
  is not this choice.
- **Card editor** (`CardEditor`): one card's panel — a `Card {n}` heading with the **Remove card
  button** at its end, then a multi-line **Question** field and a multi-line **Answer** field, both
  raw HTML text. Fields are labelled ``Question for card {n}`` and ``Answer for card {n}``. Not the
  **Flip card** on the Study screen.
- **Remove card button**: the danger-coloured delete glyph in a Card editor's header, labelled
  ``Remove card {n}``. Removes the card from the draft at once, with no prompt; the confirmation is
  at Save.
- **Add card button**: the secondary Button `Add card` after the last Card editor. Appends an empty
  card, scrolls to it and focuses its Question field.
- **Save button**: the `Save` text button at the end of the header, labelled `Save deck`.
  **Disabled until something differs from the stored deck** — the category included. It refuses, with an `Alert`, a blank
  title (`Title needed`) or a card missing its question or answer (`Card incomplete`, naming the
  card). If cards were removed, an `Alert` titled `Remove cards?` says how many go with their
  statistics, with **Cancel** and a destructive **Save**. A successful save goes back to the Decks
  screen. On the **New deck screen** the button is the same `Save`, labelled `Save deck`, and is
  **disabled until the draft differs from the blank form** — a non-blank trimmed title or
  description, a category, or any card. It refuses a blank title and an incomplete card with the
  same two alerts, never shows `Remove cards?` (nothing was stored to lose), and on success goes
  back to the Decks screen with **no success alert**, the new deck first in the list.
- **Discard prompt**: leaving by the back arrow or the Back button with unsaved changes shows an
  `Alert` titled `Discard changes?` with **Keep editing** and a destructive **Discard**. On the
  **New deck screen** the message is `This deck has not been saved.`, and "unsaved changes" means
  the draft differs from the blank form.
- **Deck not found state**: the **Empty state** `Deck not found`, with action `Back to decks`, if
  the deck no longer exists. The **New deck screen** has no such state.

## Learn screen

- **Session card** (`SessionCard`): one session's row — a header (the **Category square** at the top
  left when the session's deck has a category, then the deck name on one truncated line (an
  **Expanded title** after a long press) over the
  **Deck description**, and the **Session options menu**), a **Session results bar**, and a
  **Session card footer**. Active and completed cards share this structure and the same neutral
  border; the pill and the footer buttons are what differ. Only **listed** sessions get one —
  active, or completed and not cleared. The square shows the deck's category **as it is now**, not
  as it was when the session was studied, and a session whose deck is gone shows none
  ([ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md)).
- **Session status pill**: the small rounded pill on the first line of the **Session card footer**,
  just above the `Started` line, whose text is
  ``In progress — {answered}/{total} cards`` on an active session and ``Completed — {n} cards`` on a
  completed one. Active is tinted primary with a dot; completed is tinted success with a tick
  (**Answer icon**). "In progress" and "Completed" are the user-facing words; **active** is the
  word used in code and in prose about state.
- **Inverted pill**: the neutral (`surfaceAlt` fill, `border` outline, muted text) pill reading
  `Inverted`, shown beside the Session status pill on an **inverted session**, in both active and
  completed states, and absent otherwise. It wraps under the status pill when the row is too narrow.
  Labelled `Inverted session`. Deliberately not tinted: direction is not a state. The Study screen
  shows the same pill in its **Progress header**.
- **Session results bar** (`SessionResultsBar`): the segmented track and legend on a Session card
  and in the **Session summary** and **Review summary**,
  labelled ``Progress: {answered} of {total} answered — {n} ok, {n} okeish, {n} not ok``. One
  segment per answer — green ok, amber okeish, red not ok — each sized by its share of **all the
  session's cards** (`sessionProgressShares`), so the unfilled remainder of the track is the
  unanswered part. Below it, a **legend** of three **Answer icons** (tick, question mark, cross),
  each with its count; the icons are grey while nothing is answered. Not the **Session progress
  bar** on the Study screen, which shows position through the session as one white bar, and not the
  **Success bar** or the **Mastery bar**, which are sized by answers as a share of *reviews* or a
  single rate.
- **Session card footer**: the bottom area of a Session card, under a divider, laid out like the
  **Deck meta row** — on the left, two lines close together: the **Session status pill** (and the
  **Inverted pill**), then a clock glyph and `Started {date}`; on the right the buttons below,
  vertically centred against both lines: the **Resume button** on an active session; on a completed
  one the **Review errors button** (when the session ever had errors) to the left of the **Replay
  button**. A long status or the date wraps rather than truncates when the buttons leave little room.
- **Resume button**: the primary icon-only Button with a play glyph, shown **only on an active
  session**, labelled ``Resume session for {deck name}``. Continues that session in the Study
  screen.
- **Replay button**: the secondary icon-only Button with a `replay` glyph, shown **only on a
  completed session**, labelled ``Replay session for {deck name}``. In one step (`replaySession`) it
  creates a **new, active, counted** session over the same cards that still exist in the deck,
  **clears the original** (a **Cleared session**: the completed Session card leaves the list and a
  new active one takes its place), keeps the original's **inverted** setting, and opens the
  new session in the Study screen. No confirmation. If the deck is gone or no card resolves it
  shows a `Deck unavailable` alert and changes nothing. Not **Study the whole deck again** on the
  **Session summary**, which is also counted and over the whole deck but clears nothing.
- **Review errors button**: the warning icon-only Button with a `replay` glyph, shown **only on a
  completed session that ever had missed or unsure cards** (hidden when it never had any, and when
  its deck no longer resolves), to the left of the Replay button. Labelled ``Review the {n} missed
  or unsure card(s) for {deck name}`` while any are outstanding, and ``All missed or unsure cards
  fixed for {deck name}`` when none are. It starts a **review**, not a session: it opens the Study
  screen in **review mode** and creates nothing, clears nothing and changes no statistic
  ([ADR-0009](../../docs/architecture/decisions/0009-error-review-marks-cards-fixed.md)). It was
  the **Replay missed button**, which created a counted session. "Unsure" appears in its label as in
  the **Review summary** action, which uses this same button (`ReviewErrorsButton`, with no `done`
  state). It has three parts:
  - **Review badge**: the small round badge on the button's top-right corner, a sibling of the
    button so that dimming a disabled button does not fade it, and hidden from accessibility.
    Warning-ringed and showing the **Review count** while errors are outstanding; success-ringed
    and showing the **Review done tick** when none are.
  - **Review count**: the number in the badge — the outstanding missed or unsure cards, the same
    number a tap would review. Capped at `99+`.
  - **Review done tick**: the tick (**Answer icon**) in the badge once every missed or unsure card is
    fixed. The button is then **disabled**, and its label says everything is fixed.
- The **Search button** on this screen belongs to the **Header toolbar**; it opens the
  **Search bar** (placeholder `Search sessions`).
- **Cleared session**: a completed session the user removed from the Learn list
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md)). It is hidden
  from the Learn screen but kept and **still counted everywhere** (Sessions tile, Deck meta row,
  Figures ribbon, Session history card), and there is no way to show it again. A session becomes cleared in four ways:
  **Clear session** (one), **Swipe to clear** (one, by gesture), **Clear completed sessions** (all),
  and the **Replay button** (the replayed one). Say "clear", never "delete", for this; only
  **Discard session**, **Swipe to discard** and **Discard uncompleted sessions** really delete, and
  only an active session. An active session cannot be cleared.
- **Clear completed sessions**: the destructive item at the top of the **App menu** on the Learn
  screen (`broom` glyph). With nothing to clear it alerts `No completed sessions to clear.`;
  otherwise an `Alert` says how many completed sessions will be removed from the list and that
  their results stay in Statistics, with **Cancel** and a destructive **Clear**. It acts on **every**
  completed session even while a deck list is active (see **Deck lists**), and then says so.
- **Discard uncompleted sessions**: the destructive item in the **App menu** on the Learn screen,
  after **Clear completed sessions** (`delete` glyph). A real delete of **every active session**
  at once, which also **removes their answers from Statistics**
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 4).
  It keeps its confirmation: an `Alert` gives how many sessions will be discarded and says their
  answers are removed from Statistics, with **Cancel** and a destructive **Discard**; with no
  active session it alerts that there is nothing to discard and changes nothing. Completed
  sessions, cleared or not, are never touched. It too acts on **every** active session while a
  deck list is active, and then says so. Not **Discard session**, which discards one, and
  not **Clear completed sessions**, which archives and deletes nothing.
- **Swipe to clear**: the gesture that clears one session — dragging a **completed, not-yet-cleared**
  Session card to the right, which reveals the **Clear swipe area** on its left. Releasing past a
  threshold slides the card off and **clears the session at once, with no confirmation** — the
  owner's explicit request
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 3);
  there is no `Alert` and no cancel step, and nothing undoes it. A shorter drag springs back and
  clears nothing. It is for **completed** cards only: it only ever offers **Clear session**, and
  deletes nothing; an **active** card swipes to discard instead (**Swipe to discard**). A swipe to
  the left does nothing. It is an
  accelerator, not the only path — **Clear session** in the **Session options menu** stays the
  way to do it without a gesture, keeps its `clearSessionAlert` confirmation, and is what
  screen-reader users have instead of the swipe. Not the
  **Study screen**'s flip card swipe, which moves between cards. One component, `SessionSwipeRow`
  (`action: 'clear' | 'discard'`), serves both swipes with the same gesture rules.
- **Swipe to discard**: the gesture that discards one session — dragging an **active** Session
  card to the right, which reveals the **Discard swipe area** on its left. Releasing past the same
  threshold as **Swipe to clear** slides the card off and **discards the session at once, with no
  confirmation** — the owner's explicit request
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 4);
  there is no `Alert` and no cancel step, and **nothing undoes it**. A shorter drag springs back
  and discards nothing, and a swipe to the left does nothing. Unlike a clear, a discard is a real
  delete: the session's answers leave every statistic. It is an accelerator, not the only path —
  **Discard session** in the **Session options menu** stays the way to do it without a gesture,
  keeps its `discardSessionAlert` confirmation, and is what screen-reader users have instead of the
  swipe. A **completed** card never swipes to discard. Not **Swipe to clear**, which archives and
  deletes nothing, and not the **Study screen**'s flip card swipe.
- **Clear swipe area**: the `colors.success` area revealed on the left of a Session card while it
  is moved by **Swipe to clear**, holding the `broom` **Menu icon** tinted `colors.background`.
  Decoration for the gesture only: hidden from accessibility, and faded in as the card is
  moved, so nothing of it shows at rest. Green because clearing keeps the results, unlike **Discard session**,
  which is danger red. Not a button and not the **Clear completed sessions** item, though both
  show the `broom` glyph.
- **Discard swipe area**: the `colors.danger` area revealed on the left of a Session card while it
  is moved by **Swipe to discard**, holding the `delete` **Menu icon** tinted `colors.background`.
  Built and behaving as the **Clear swipe area** — hidden from accessibility, faded in as the card
  is moved, nothing of it at rest — and red because a discard loses the session's answers. Not a
  button and not the **Discard uncompleted sessions** item or **Discard session**, though all
  show the `delete` glyph.
- **Session options menu**: the Kebab menu on a Session card, labelled
  ``Options for the {deck name} session``. Its Menu sheet is titled with the deck name, after the
  session's deck's **Category square** when it has a category. Holds one destructive item,
  confirmed by an Alert: **Discard session** when the session is active (a real delete, which also
  **removes the session's answers from Statistics** — its Alert says so,
  [ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 2) and
  **Clear session** when completed
  (archives it as a **Cleared session**; the confirmation says its results stay in Statistics).
  **Swipe to discard** and **Swipe to clear** are the same two actions by gesture, without the
  confirmation.
  **Clear session** carries the `broom` glyph and **Discard session** the `delete` glyph, so the
  two never look alike. **Clear session** was **Delete session** before ADR-0008.
- **Sessions empty state**: `No sessions yet` when no session exists at all, and `No sessions to
  show` when sessions exist but every one is cleared (its message says cleared sessions still count
  in Statistics). Both carry a **Go to decks** action. While a deck list is active and none of
  its decks has a listed session, the **List empty state** shows instead.

## Study screen

The densest screen in the app, and the one with vocabulary worth being precise about.

- **Review mode**: the Study screen opened with `mode: 'review'` on a **completed** session, by the
  **Review errors button** or the **Session summary**'s review action. It works through that
  session's missed or unsure cards in **Review passes**, records an Ok as that card being **fixed**
  on the session, and otherwise **changes no statistic and creates no session**
  ([ADR-0009](../../docs/architecture/decisions/0009-error-review-marks-cards-fixed.md)). Unlike
  an ordinary session its answers are not in `session.results`. It is **a review, not a session**:
  say "review", not "review session".
- **Review pass**: one run through the cards outstanding when it began — a snapshot, each card
  once, in session order, not looping. Fixing a card mid-pass does not shorten the pass on screen.
  Its answers live only in the screen; leaving mid-pass loses nothing stored, and the next pass
  holds whatever is still outstanding. It uses the session's direction (**inverted** or not).
- **Progress header**: `Card {n} of {total}` on the left, `Ok {n}` on the right. Only plain ok
  answers are counted there, not okeish. In review mode `{total}` is the **pass length** and `Ok`
  counts the pass's own answers. On an **inverted session** the **Inverted pill** sits
  between them, labelled `Inverted session: the front shows the answer`; a normal session shows
  nothing there.
- **Session progress bar**: the thin **Success bar** under the progress header. It shows **how far
  through the session the user is** (in review mode, through the pass), not how well they are
  doing — the same component, a different
  meaning. Say which you mean. Not the **Session results bar** on the Learn screen's Session cards.
  It is drawn in fixed white (`colors.text`, via `SuccessBar`'s `color` prop), **not** the
  success/warning/danger rate colours, so it cannot be read as a rate.
- **History strip** (`HistoryStrip`, labelled `Answers so far`): the horizontal row of small tiles,
  one per answer — green for ok, yellow (warning) for okeish, red for not ok. The tile for the
  card on screen is taller and outlined. Auto-scrolls to keep the current card in view. In review
  mode it shows the **pass's own** answers, not the session's. Tapping a tile shows that answered
  card, as swiping back does; the tile for the card already on screen does nothing. Its tiles are the **History strip**'s
  and are not the **Answer tiles** of the Deck statistics screen, which are counts.
  Aliases: **the history tiles**
- **Flip card** (`FlipCard`): the card itself. Two faces, **Question** and **Answer**, rotated with
  a `rotateY` animation. Its accessibility label is the **action**, not the state — `Show answer`
  while the question is up, `Show question` while the answer is. Each face scrolls independently.
  Flipping it is what unlocks the **Answer buttons**. Aliases: **the card**. Its props are `front`
  and `back`, and the face labels (`QUESTION`, `ANSWER`) and hints (`Tap to reveal the answer`)
  are **roles, not card fields**: the front is always labelled `QUESTION` and the back `ANSWER`,
  whichever of the card's fields each shows. In an **inverted session** the front therefore shows
  the card's answer under `QUESTION`; the **Inverted pill** is what explains it. Do not relabel
  the faces by direction. For a deck with files it can carry a **Zoom button** as a **sibling** of
  its tap-to-flip `Pressable`, drawn over the card and never inside the `Pressable`: tapping the
  button does not flip the card, and a tap or swipe on the card never reaches the button, so a
  screen reader focuses the two separately.
- **Zoom button** (owner `zoomButton`, drawn by `FlipCard`, no component of its own): the small `zoomIn` button on the **Flip card**
  that opens the **Image viewer**. Present **only when** the Study screen draws its faces as **Web
  card faces** and the face **on screen** draws at least one image from the deck's files; a face
  with none shows no button, and flipping to the other face shows or hides it for that face. A
  reference inside a tag the face's sanitiser removes (such as `<style>`, `<link>` or `<video>`) is
  not drawn, so it is not counted, and inline `<svg>` and inline `data:` images never count (see
  **Image viewer**, *Not zoomable*). The question side
  never offers the answer side's images. Labelled `Zoom image`, hint `Opens the images on this side
  of the card full screen`, `accessibilityRole="button"`, with the label on the `Pressable` that
  has the press handler. **Position**: the top-right corner of the card, 8 points from the card's
  top and right edges, in the free corner opposite the `QUESTION` / `ANSWER` label, on top of the
  face. **Size**: a 36-point `radius.md` rounded square with a 6-point hit slop, so a 48-point
  touch target; icon-only, so it is the same at every font scale. **Colours**: `colors.background`
  fill, `colors.border` outline, `colors.textMuted` 20-point glyph. The fill is darker than both
  faces (`surface`, `surfaceAlt`) so the button reads on either; that is why it is **not** the
  **Header toolbar** buttons' `colors.surface` fill, which would vanish into the question face.
  The outline, glyph, size and corner radius are the Header toolbar's, because it is the same kind
  of control; a pressed state dims it to half opacity. Pressing it **records
  nothing**: no answer, no counter, no `fixedCardIds`, no session change, and it does not flip the
  card or enable the **Answer buttons**. It works the same in review mode. An outlined icon
  button, not a filled **Button**.
  ([ADR-0024](../../docs/architecture/decisions/0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md)
  Amendment 3.)
- **Image viewer** (`ImageViewer`, owner `imageViewer`): the full-screen `Modal` the **Zoom button**
  opens, holding a script-free sandboxed WebView that shows **only the images of the face that was
  on screen**, one under another in the order the face refers to them, as wide as the screen at
  most, with pinch and pan zoom up to 5 times the fitted size (and the WebView's built-in
  double-tap zoom). It is the only WebView outside a card face. **Not a dialog**: it is not one of
  the dialogs counted under *Header and menus*, takes no `Cancel` and asks nothing; and not the
  **Menu sheet**, which is the app's one menu surface. **Layout**: full screen, fading in, opaque
  `colors.background` on the `Modal`'s root and on the WebView, and the page is built with the same
  colour (`buildImageViewerDocument` takes it as its second argument), so there is no seam between
  them. It is a theme token, not a raw colour, and **no scrim**, since it covers the screen rather
  than dimming it. It covers the card, the swipe
  and the **Answer buttons**, and the Study screen is not visible behind
  it. Top to bottom, a **top bar** and the WebView. The top bar is as high as its **Close
  button**'s touch target, 48 points, plus the top safe-area inset, with `spacing.md` side padding,
  and holds the **Close button** at the **right**, where the Zoom button was; the WebView fills
  the rest, above the bottom safe-area inset, so the bar never covers an image. It is drawn under
  the status bar (translucent), so both insets come from `useSafeAreaInsets()`. The root carries
  `accessibilityViewIsModal` and the label `Image viewer`, and the **Close button** comes first in
  reading order.
  - **Close button** (of the **Image viewer**, owner `imageViewer`, text `common.actions.close`): the
    `close` glyph in a 36-point, `radius.md` bordered square with a 6-point hit slop, so a 48-point
    touch target — `colors.surface` fill, `colors.border` outline, `colors.textMuted` 20-point
    glyph, the **Header toolbar**'s look — labelled `Close`, `accessibilityRole="button"`.
    Closes the viewer, and so does Android **Back** (`onRequestClose`). Not the **Close search
    button** or the **Close lists button**, which are in other areas, and not the **Answer icon**
    `cross`.
  - **Closing and failing**: closing returns to the same card and the same face, unchanged. The
    viewer closes by itself, with no message, when its WebView errors, gets an HTTP error or loses
    its render process, and when no image is left to show (it renders nothing and closes at once).
    It never shows an error page. Closing this way does not switch the Study screen's faces to
    **Rich text**. **Opening it records nothing**, in a session or in a review.
  - **Not zoomable**: inline `<svg>` drawings, background images from the deck's CSS files, and
    inline `data:` images written directly in the card's HTML. The face draws them, but they are
    not images it refers to in the deck's files, so the viewer never offers them; a face with only
    those shows no **Zoom button**.
- **Answer buttons**: three **icon-only** Buttons side by side at the bottom, in this order: **Not
  ok** (danger, cross), **Okeish** (warning, question mark), **Ok** (success, tick). They have no
  visible text; the accessibility labels are `Not ok`, `Okeish`, and `Ok`. They are **disabled
  until the user has flipped the current card at least once**, so the answer is read before it is
  graded; the requirement starts over for each new card. They are also **disabled while
  reviewing** (an already answered card). In review mode they work the same, but only **Ok** writes
  anything — it marks the card fixed; **Okeish** and **Not ok** are shown in the pass and recorded
  nowhere, and the card comes back in the next pass.
- **Okeish**: the third answer — half-remembered, or got with effort. It is stored as `okeish`,
  counts as a review but **earns no credit** in the success rate (`ok / (ok + okeish + not ok)`, so
  an okeish-only card is 0%, not `--`), and a **review** treats it as an error along with the
  missed cards ([ADR-0007](../../docs/architecture/decisions/0007-okeish-third-answer.md)). The UI
  word is always "okeish"; "unsure" appears only in the labels of the **Review errors button** and
  the review actions (`Review the missed or unsure cards`, labelled ``Review the {n} missed or
  unsure card(s)``).
- **Swipe hint**: the dim line between the card and the buttons. It is **empty except while
  reviewing**, when it reads `Reviewing an answered card — swipe left to get back to where you were`.
  Nothing on screen advertises swiping right; the gesture is undiscoverable until tried. It reads
  the same inside a Review pass.
- **Reviewing** (-ing): looking back at a card that was already answered. It is read-only —
  an answer cannot be changed and the Answer buttons are disabled
  ([ADR-0005](../../docs/architecture/decisions/0005-answers-recorded-immediately.md)). The card
  the user is actually on is the **frontier**. Swiping right **wraps**: from the frontier it goes
  to the newest answered card, then each older one, and from the oldest it returns to the frontier
  (`previousReviewIndex`); it does nothing until a card has been answered. Swiping left steps
  toward the frontier one card at a time and stops there. Do not call reviewing "going back" —
  that is navigation.
- **Review, Reviewing, Reviewed, Reviews** — four words that must not be mixed up:
  **Reviewing** (-ing) is the swipe-back above. **Review** as a noun, a verb or in a compound
  (**Review errors button**, **Review pass**, **Review summary**, `Review the missed or unsure
  cards`, **review mode**) is the error review of a completed session. **`Reviewed {n}`** (the
  Session summary) and **`Reviews`** / `{n} reviews` / `Total reviews` (the Statistics screens, the Mastery bar)
  are counts of recorded answers, **which a review never adds to**. Never say "reviews" for the
  error review, nor "reviewing" for it. Two more uses are *not* the error review: `Reviewed {date}`
  on a **Card stats row** (when a card was last answered) and the **Card status** `Needs review`
  (a success rate below 40%, which a card can have without any session ever being reviewed).
- **Session summary**: what an ordinary session becomes once every card is answered, titled
  `Session complete`. A card holding the large success rate in success green (the share of Ok
  answers, labelled ``Success rate {rate}``), the **Session results bar** — the same segmented
  green / amber / red bar as a Session card, with the **Answer icon** legend and counts in place of
  `Ok {n}` / `Okeish {n}` / `Not Ok {n}` text — and `Reviewed {n}` on its own line. Below the card,
  up to three **Summary buttons**, one **Summary action** row each, in this order:
  `Review the missed or unsure cards` (the **Review errors button** itself — warning variant,
  `replay` glyph and **Review badge** with the outstanding not ok and okeish count; **hidden when
  there are none**) which starts a **review** — it replaces the summary with review mode, creating
  no session — `Study the whole deck again` (not the **Replay button**: it starts a new session over
  the whole deck with `startSession` and clears nothing; it only borrows the Replay button's look —
  secondary variant, `replay` glyph) and `Back to sessions` (the secondary icon-only Button with the `back` glyph). Aliases:
  **end-of-session summary**
- **Summary action**: one row under the **Session summary** or the **Review summary**: the
  explanatory text on the left, taking the flexible width and wrapping at large font sizes, and
  the **Summary button** at the right at its fixed size, vertically centred. One row per action,
  full width. The text is hidden from accessibility because the button's label says the same.
- **Summary buttons**: the icon-only Buttons at the right of the **Summary actions**. They are
  the Learn screen's footer buttons, same size, shape, variants and glyphs — the **Review errors
  button** (shared component `ReviewErrorsButton`), the **Replay button**'s look and a `back`
  button — with the text beside them rather than in them. Labelled ``Review the {n} missed or
  unsure card(s)`` (the count is in the **Review badge** and the label, not in the visible text),
  `Study the whole deck again` and `Back to sessions`. Never disabled: the review button is
  absent when nothing is outstanding.
- **Review summary**: what review mode becomes when a **Review pass** ends (or at once, when nothing
  is outstanding), titled `Review complete`. A card, not a rate: the **Session results bar** of the
  pass's own answers (omitted when the pass answered nothing), then either
  `{n} still to fix` or, when none remain, the **All fixed state**. Actions, as **Summary
  actions**: `Review the missed or unsure cards` (the **next pass**, only while any remain) and
  `Back to sessions`. There is no success rate, no Success bar and no `Reviewed {n}`, because
  nothing was recorded.
- **All fixed state**: the success-coloured tick (**Answer icon**) over `All fixed`, shown in the
  Review summary in place of `{n} still to fix` once every missed or unsure card is fixed.
- **Study empty state**: `Nothing to study` (message `This session is no longer available.`), with
  a **Back to sessions** action. Also what review mode shows for a session that is missing, still
  active, or whose deck is gone.

## Categories tab

Added by [ADR-0012](../../docs/architecture/decisions/0012-custom-categories-third-storage-key.md)
and [ADR-0013](../../docs/architecture/decisions/0013-category-icons-are-android-vector-drawables.md).
A deck belongs to at most one category
([ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md)), chosen in the
  **Category field** on the Edit deck screen and shown as the **Category square** on its Deck card,
  on its **Deck stats card**, in the **Category pill** of the Deck statistics screen and on the Session cards of its sessions. The only tiles that show a deck count are those of the **Community decks screen**'s **Category level** (the **Deck count caption**); the Categories screen's and the Category picker's tiles show none.

- **Categories tab** (`CategoriesTab`): the fourth tab, **between the Learn tab and the Statistics
  tab**, with its own stack. Where the categories are shown and the user's own are created and
  deleted. Aliases: **categories**
- **Categories screen** (`CategoriesScreen`, route `CategoriesList`): root of the Categories tab.
  Its header carries the boxed **App menu** only — no Search button, so it does
  not use the **Header toolbar**. One scrolling column of two sections, with the **New category
  button** pinned below it.
- **New category screen** (`NewCategoryScreen`, route `NewCategory`): pushed onto the Categories
  stack by the New category button. A scrolling form: a **category tile** preview, the **Name
  field**, the **Colour picker** and the **Icon picker**, with the **Custom colour dialog** opening
  over it from the Colour picker's **Custom colour swatch**. Modelled on the Edit deck screen — a
  draft held on the screen, nothing reaches the store until **Save**, with the same **Discard
  prompt**.
  Aliases: **category editor**
- **Custom categories section**: the first section — the heading `Custom categories`, the subtitle
  `{n} available`, then the user's own categories as **category tiles**, alphabetical. With none it
  shows the hint `Your own categories will appear here.` instead of tiles.
- **Default categories section**: the second section — `Default categories`, `{n} built in`, then
  the built-in categories alphabetically, each coloured along the palette's red, violet, blue,
  green, yellow, orange ramp. Not pressable and not editable.
- **Category tile** (`CategoryTile`): a coloured rounded square with the category's icon centred in
  `colors.background`, and its name below on up to two lines. The sections lay them out as a
  wrapping three-column grid. **On the Categories screen** a tile is a **button only in the Custom
  categories section**, labelled ``Options for {name}``, which opens the **Category options menu**;
  a default tile has no press behaviour. The **preview** on the New category screen is the same component, labelled
  ``Preview: {name}``, and shows the dimmed placeholder `Category name` while the name is blank.
  The **Category picker** reuses it as a radio: a `selected` tile gets a light ring and a tick in
  its corner (the **Answer icon** `tick` on a light disc), so it is not marked by colour alone, and
  the **No category choice** is its `none` look — a dashed `surfaceAlt` square with a `close`
  **Menu icon** instead of a category colour and pictogram. The **Community decks screen**'s
  **Category level** reuses it a third way: every tile, default and custom alike, is a button
  labelled ``{name}, {n} deck(s)`` that opens the **Deck level**, with the **Deck count caption**
  under the name, and the **Other tile** is its `none` look. It is therefore pressable in three
  places, with three meanings — options (custom tiles on the Categories screen), choose (the
  picker) and open the group (the Category level) — and **not pressable** among the Default
  categories on the Categories screen.
- **Category icon** (`CategoryIcon`): the pictogram on a tile, in the **Category square** or in the
  Icon picker — an Android
  vector drawable drawn with `Image` and tinted, hidden from accessibility. The one icon
  mechanism that is **not** drawn from `View`s, for category icons only
  ([ADR-0013](../../docs/architecture/decisions/0013-category-icons-are-android-vector-drawables.md)).
  Not a **Menu icon**; do not add a category pictogram to `MenuIcon`.
- **New category button**: the full-width primary Button `New category`, pinned at the bottom of
  the Categories screen **under** the scrolling content, not over it, so it never hides a tile. It
  is **not a second FAB**: the **Add deck button** stays the app's only one.
- **Category options menu**: the **Menu sheet** a custom tile opens, titled with the category's
  name. Holds **Delete category** and nothing else.
- **Delete category**: the destructive item (delete glyph) in the Category options menu. Confirmed
  by an `Alert` titled `Delete category?` with **Cancel** and a destructive **Delete**. Deleting
  **detaches** every deck in the category: each becomes *no category*, in the same step, and its
  cards, statistics and sessions are untouched. The alert says how many decks lose the category
  ([ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md)). Defaults
  cannot be deleted.
- **Category square** (`CategorySquare`, labelled ``Category: {name}``): the small (32-point)
  rounded square in a category's colour with its **Category icon** (about 20 points, tinted
  `colors.background`) centred in it — the category made small enough to sit beside a title. Shown
  at the top left of a **Deck card**, a **Session card** and a **Deck stats card**, inside the **Category field**, and in
  28-point size before the title in the Menu sheet of the **Deck options menu** and the **Session
  options menu**, in 24-point size inside the **Category pill** of the Deck statistics screen's **Deck identity row**, at the left of a **Community deck card** in the **Search results list** (not at the Deck level), and in 28-point size before each category's name in the **Category check rows** of the **Category and deck list** on the **New list and Edit list screens**. It is
  an image for accessibility and has no press behaviour. Not the **Category tile**, which is larger
  and carries the name below it. Do not call it a "badge" (that is the **Review badge**) or a "chip".
- **Name field**: the `Name` text field on the New category screen (a **FormField**), at most 30
  characters — typing stops at the limit. Beneath it a helper line holds the error and a `{n}/30`
  counter. The error appears only **after the user has typed**, never on first render: `Enter a
  name.`, `Use 30 characters or fewer.` or `A category with this name already exists.` (compared
  ignoring case, against defaults and custom categories alike).
- **Colour picker** (`CategoryColorPicker`, labelled `Colour picker`): the grid of swatches, one per
  `categoryPalette` colour followed by the **Custom colour swatch**, six to a row. The boxes are
  square and share the grid's measured width, with **one gap (`spacing.sm`) both between boxes and
  between rows**, so the two are equal at any screen width; a box is at most 56 points, and 48 on
  a 360-point-wide phone. A radio group; each palette swatch is a `radio` labelled ``Colour {n} of
  {total}`` (`total` is the palette's 21, the Custom colour swatch not counted) with its state in
  `accessibilityState.selected`. The selected one has a light ring and a tick (the **Answer icon**
  `tick`), so it is not marked by colour alone. Exactly one swatch is selected: the palette swatch
  whose colour equals the current one (ignoring case), else the Custom colour swatch. It holds its
  measured width and nothing else, and reads neither the store nor navigation: the screen owns the
  colour and whether the **Custom colour dialog** is open.
- **Custom colour swatch**: the last box of the Colour picker, drawn as a rainbow (a hue-spectrum
  gradient, not a colour of its own, and **not in `categoryPalette`**). A `radio` labelled `Custom
  colour`, hint `Opens the colour chooser`. Pressing it opens the **Custom colour dialog**. It is
  selected when the current colour is **not** a palette colour; its tick sits on a light disc,
  since a rainbow has no one ground colour for the palette's dark tick. It does not show the
  chosen colour — the New category screen's tile preview does.
- **Custom colour dialog** (`CustomColorDialog`, titled `Custom colour`): the centred `Modal` the
  Custom colour swatch opens, holding the **Hue slider**, the **Saturation slider**, the
  **Brightness slider**, the **Colour preview**, a **Use colour** button and a **Cancel** button.
  It opens at the current colour every time. **Use colour** hands back one lowercase opaque
  `#rrggbb`; it is **disabled** while that colour's contrast with `colors.background` is below
  4.5:1, and the message `Too dark for the icon. Try a lighter colour.` takes the place of the hex
  beside the Colour preview
  ([ADR-0012](../../docs/architecture/decisions/0012-custom-categories-third-storage-key.md)
  Amendment 3). **Cancel**, the backdrop and the Back button leave the colour unchanged. The
  fourth dialog that is not an `Alert`. Its sliders sit in a scroll view (with **Use colour** and
  **Cancel** outside it, so they stay in view) that does not scroll while a slider is held.
  Aliases: **colour chooser**
- **Hue slider**, **Saturation slider**, **Brightness slider** (`ColorSlider`): the three
  horizontal sliders of the Custom colour dialog, each a gradient track with a light thumb and
  its name and value above (`240°`, `75%`). Built from `View`s and the responder handlers, since
  React Native has no slider. Each is one `adjustable` element labelled `Hue`, `Saturation` or
  `Brightness`, with its value in `accessibilityValue` and `increment` / `decrement` actions
  (15° for hue, 5% for the others). Hue runs 0 to 360 at full saturation and brightness;
  saturation and brightness show the colour's own range at the other two settings.
- **Colour preview**: the 64-point rounded square in the Custom colour dialog showing the colour
  as it stands, labelled ``Colour preview {hex}``. Not the **tile preview** at the top of the New
  category screen, which shows the whole category.
- **Icon picker** (`CategoryIconPicker`, labelled `Icon picker`): every category icon
  (`CATEGORY_ICONS`) in a plain wrapping grid of 48-point cells, six to a row, on a neutral
  `surface` panel, inside the form's scroll — no inner scroll, search or grouping. The default
  categories' icons come first, then the extra icons sorted by label. A radio group; each icon is a
  `radio` labelled by `getCategoryIconLabel` — a default icon with its category's name
  (`Computer science`, `Astronomy`), an extra icon with what it shows (`Anchor`, `Rocket`) — and its
  state in `accessibilityState.selected`. The selected one has a primary border and a `surfaceAlt`
  fill.
- **Save button** (on the New category screen): the `Save` text button at the end of the header,
  labelled `Save category` (not `Save deck`, which is the Edit deck screen's). **Disabled until the
  name is valid.** Saving adds the category and goes back to the Categories screen. A fresh form is
  an empty name, the first palette colour and the fallback icon; leaving it with any change shows
  the **Discard prompt**.
- **Categories tab icon** (`CategoriesIcon`, in `TabIcons.tsx`): a two-by-two grid of outlined
  rounded squares, drawn from `View`s like the other tab icons.

## Statistics screens

- The **Statistics screen** has a **Header toolbar** with the **Search button** (`Search decks`),
  the **Filter button** and the **App menu**, and the same header style as Decks and Learn. Its
  **Search bar** filters the **Deck stats cards** by deck name and the count in the **Decks
  breakdown** heading follows it; the **Aggregated stats** are not filtered by search and stay
  totals across every deck — or, while a deck list is active, across the decks of that list, since
  **the list filters every figure on this screen** (see **Deck lists**) — though they follow the **Timeframe
  chips**. From the top of the content: the **Deck list area** when open, the **Search bar** when
  open, the **Timeframe chips**, then the list. The Deck statistics
  screen has no Search button and no Search bar; it searches cards with its own always-visible
  **Card search field**, and it is never filtered by a deck list.
- **Timeframe chips** (`TimeframeChips`, a `radiogroup` labelled `Timeframe`): the fixed,
  non-scrolling row of **Timeframe chips** at the top of the Statistics screen's content, under the
  **Deck list area** and the **Search bar** when they are open and above the list. Hidden when there
  are no decks, and while the **List empty state** shows. The selection
  is local to the screen, starts at `All time` and is never stored
  ([ADR-0015](../../docs/architecture/decisions/0015-answers-carry-a-timestamp-under-v2-keys.md)).
  It changes the **Mastery ring**, the `Total reviews` and `Sessions` **Stat tiles**, and each **Deck
  stats card**'s **Mastery bar**, `Reviews` and `Sessions`; it does **not** change the `Decks` and
  `Total cards` tiles, a card's `Cards` and `Last`, or the Deck statistics screen. A deck with
  nothing in the window is still listed, not dimmed, and there is no separate empty state: the
  ring shows `--` and the counts are 0. Not the **Search bar**'s filtering, which hides rows.
- **Timeframe chip**: one pill in the Timeframe chips — `All time`, `This month` or `Last 7 days`
  (`TIMEFRAMES`). A `radio` labelled with its text and its state in `accessibilityState.selected`,
  the same pattern as the **Category picker**. Selected is a `colors.primary` fill with
  `colors.background` text; the others a `surfaceAlt` fill with muted text. The pill is about
  36 points high inside a 48-point touch target, and the row wraps rather than scrolls. A chip, not
  a **Button**: no new Button variant. Not the **Category square** (do not call that a chip).
- **Aggregated stats** (`StatsScreen`'s list header): the first section of the Statistics screen —
  the small uppercase muted heading `Aggregated stats`, then one `surface` card holding the **Mastery
  ring** above a two-by-two grid of **Stat tiles**. Shown whenever any deck exists (and the **List
  empty state** is not showing), and never
  filtered by search; it follows the **Timeframe chips** and the **Active list**. It was the **Global summary** (a large success rate, a **Success bar** and a
  row of seven tiles that spelled out `Ok`, `Okeish` and `Not Ok`).
- **Mastery ring** (`MasteryRing`, labelled ``Success rate {rate}. {shares}. Counts: …``): the
  circular gauge at the top of the Aggregated stats card — 60 short bars round a ring, coloured
  green, amber and red in proportion to each answer's share of all reviews (`allocateRingSegments`)
  and grey for the rest, with the success rate (`formatRate`, so `--` when nothing is reviewed) and
  the caption `Success rate` in its centre. The centre is the **Ok-only** rate, not the sum of the
  bars ([ADR-0007](../../docs/architecture/decisions/0007-okeish-third-answer.md)). Under it, a
  **legend** of three rows, each an **Answer icon** (tick, question mark, cross), the percentage
  and the raw count — no text label. The icons are grey while nothing is reviewed. **Follows the
  Timeframe chips**: the bars, rate and counts cover only the answers given in the window, and with
  none it shows `--` and grey, the same as an unreviewed library. It draws no
  panel of its own — the ring and legend sit directly on the Aggregated stats card. Not the
  **Mastery bar**, which is a straight segmented track on a Deck card; same colours and the same
  legend idea, a different shape. Do not call it a "donut" or a "chart".
- **Stat tile**: one of the four in the Aggregated stats grid — a `surfaceAlt` rounded square with
  an optional **Menu icon** (or the **Decks tab**'s `DecksIcon`) beside an uppercase label, a large
  value on one line (shrunk to fit, not truncated), and a muted caption of up to two lines; every
  tile reserves two caption lines, so values line up across a row. In order: `Decks` (`DecksIcon`,
  `In your library`), `Total cards` (`file`, `Across all decks`), `Total reviews` (`tally`, whose
  caption names the timeframe: `Answers recorded`, `Answers this month`, `Answers in the last 7
  days`) and `Sessions` (`clock`, `{n} active`). While a deck list is active the first two captions
  read ``In "{name}"`` and ``Across decks in "{name}"``, since the figures count only that list's
  decks. `Decks` and `Total cards` ignore the **Timeframe
  chips**; `Total reviews` and `Sessions` follow them, and `{n} active` counts the active sessions
  inside the window. A session is in a window when it started in it or has an answer in it.
  `Sessions` counts every such session, **cleared ones included**
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md)). Labelled as one
  element, ``{label}: {value}, {caption}``; not pressable. It was one of seven in the **Global
  summary**'s **Stat grid**, a name that no longer exists.
- **Decks breakdown**: the second section of the Statistics screen — the uppercase muted heading
  `Decks breakdown` with `{n} deck(s)` at its end (the number shown, so it follows search), above
  the **Deck stats cards**.
- **Deck stats card** (`DeckStatsCard`): one deck in the Decks breakdown — a header (the **Category
  square** when the deck has a category, then its name on one truncated line (an **Expanded title**
  after a long press) over the **Deck
  description**, and a right-pointing
  chevron), a **Mastery bar**, and an inset row of four figures: `Cards`, `Sessions`, `Reviews` and
  `Last` (`formatDate`, `Never` when the deck has no session); `Last` is the widest column and the
  four shrink their text to fit rather than truncate it. The **Mastery bar**, `Sessions` and `Reviews`
  follow the **Timeframe chips**; `Cards` and `Last` do not (`Last` is the deck's latest session
  start, all time). Pressable, labelled with the deck
  name and all its figures, with the hint `Opens per-card details`; opens the Deck statistics
  screen. A deck with no category, or one whose category no longer resolves, shows no square and no
  gap ([ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md)
  Amendment 2). It was the **Deck stats row**, a name that no longer exists; the row's success bar
  and `Tap for per-card details` line are gone.
- **Statistics empty state**: `No statistics yet`. While a deck list is active and none of its
  decks exist, the **List empty state** shows instead. The Deck statistics screen's own states are
  under **Deck statistics screen**, next.

## Deck statistics screen

Reached from a **Deck stats card**. One scrolling list, top to bottom: the **Deck identity row**, the
**Overall mastery card**, the **Session history card**, then the **Card performance section**, whose
**Card stats rows** are the list's rows. **Always all time.** The sort, the status and the query are
local to the screen and reset when it is left. The headline is the **Ok-only success rate**
([ADR-0007](../../docs/architecture/decisions/0007-okeish-third-answer.md)): never an ok-plus-okeish
blend, and never captioned "mastery" or "mastered" on screen — `Mastered` belongs to the **Card
status badge** (the **Mastery track** and **Overall mastery card** are names for the code, not
words the user reads).
Like the rest of Statistics it prints no answer words: answers are **Answer icons** with numbers,
and the words appear only in accessibility labels.

- **Deck statistics menu**: the Kebab menu (`plain` variant) at the right of this screen's header,
  labelled ``Options for {deck name} statistics``. Its Menu sheet is titled with the deck's name,
  with no **Category square** (the **Deck identity row** shows it). Holds **Reset statistics** and
  nothing else. Not the **Deck options menu** (Decks screen) and not the **App menu**.
- **Reset statistics**: the destructive item (`delete` glyph) in the Deck statistics menu. Confirmed
  by an `Alert` titled `Reset statistics` — ``Clear all recorded results and sessions for "{deck
  name}"?`` — with **Cancel** and a destructive **Reset**. It zeroes every card counter **and
  deletes every session for that deck**; say both. It was the **Reset statistics button** on the
  **Deck summary**; neither name exists any more.
- **Deck identity row**: the wrapping row of neutral pills under the header (`surfaceAlt` fill,
  `border` outline, 12-point text, **not** tinted — they are facts, not states): the **Card count
  pill**, ``{n} card(s)``, and the **Category pill**, a 24-point **Category square** before the
  category's name on one truncated line, labelled ``Category: {name}``. A deck with no category, or
  one whose category no longer resolves, shows **no Category pill and no gap**
  ([ADR-0014](../../docs/architecture/decisions/0014-deck-belongs-to-one-category.md)). Neither pill
  is pressable. Not the **Deck meta row**.
- **Overall mastery card** (`DeckMasteryCard`, which predates the name): the first `surface` card —
  the **Success rate headline** with the
  **Mastery change chip**, the **Mastery track**, the three **Answer tiles**, and the **Figures
  ribbon**. It has no heading of its own; the headline's caption names it.
- **Success rate headline**: `formatRate` of the deck's success rate at 40 points, weight 800, with
  the muted caption `Success rate` beside it (they wrap together; the chip drops below them when
  the row is too narrow). `--` when the deck has no reviews, not `0%`. Labelled ``Success rate:
  {rate}`` or `Success rate: no reviews yet`, as one element.
- **Mastery change chip**: the pill at the end of the headline row — `+{n} pts since last session`,
  `-{n} pts since last session` or `No change since last session`, tinted success, danger or
  neutral (`surfaceAlt`, muted text) — so the sign and the words, not the colour, carry the
  direction. **Absent** (not empty) when the figure is null, i.e. there is nothing to compare.
  Labelled ``Success rate up {n} points since the last session``, `down` or `unchanged since the
  last session`. It is a difference of two success rates, computed in `src/utils`, never in the
  screen.
- **Answer tiles**: the three equal tiles under the Mastery track, in the order Ok, Okeish, Not ok —
  each a `surfaceAlt` rounded square holding, centred and stacked, an **Answer icon** (20 points,
  its answer's colour, grey with no reviews), the **count** (20 points, weight 700, one line) and
  the **percentage** of all reviews (`formatRate`, 12 points, muted). No answer word is printed.
  Labelled ``{n} ok, {pct}``, ``{n} okeish, {pct}`` or ``{n} not ok, {pct}`` (`no reviews yet`
  in place of the percentage when there are none). Not the **History strip**'s tiles. Not pressable.
- **Figures ribbon**: the inset row at the bottom of the Overall mastery card (`colors.background`
  panel, `border` outline, as the **Mastery bar**'s) of three figures, each a small uppercase muted
  label over a 16-point, weight-700 value: `Reviews` (every recorded answer), `Sessions` (every
  session of the deck, **cleared and active ones included**) and `Last session` (a short date, or
  `Never` when there is no session). `Last session` gets the widest column; labels may wrap to two
  lines, values stay on one.
- **Session history card**: the second `surface` card — the title `Session history`, a muted
  subtitle (``{n} session(s)``, or ``Latest 5 of {n}`` when there are more), the **Chart legend**
  and the **Session history chart**. With no sessions it shows the **Session history empty state**
  in place of the legend and chart.
- **Session history chart** (`SessionHistoryChart`): the smooth stacked area chart of **the latest
  five** sessions (five is the most that fit a 360-point-wide phone at the largest font scale,
  because every session needs a **Session label** under it), **oldest on the left, newest on the
  right**. Active, completed and cleared sessions all count. It is drawn with `react-native-svg`
  and is **a chart, not an icon**: see *Writing UI*. It replaces the five stacked **Session
  columns**, a name that no longer exists. Its parts:
  - **Chart plot**: the SVG and the **Latest session badge** over it, all hidden from
    accessibility (`importantForAccessibility="no-hide-descendants"`). The plot is a fixed 150
    points high and has a fixed
    28-point left gutter for the **Y axis labels** and the rest for the sessions. **Y axis =
    percent of each session's own cards, 0 to 100, not counts**, so a chart never mixes sessions of
    different sizes and never means anything but their own shares (`sessionProgressShares`). **X
    axis = session order, not time**: the dates are in the **Session labels**, and the spacing
    between sessions is the same whatever the days between them. The sessions sit at the centres
    of equal slots across the plot, never narrower than a fifth of its width, so a **Session label**
    always has room.
  - **Answer bands**: three stacked areas, **Ok at the bottom, then Okeish, then Not ok**, each as
    tall as its answer's share of that session's cards, joined between sessions by smooth curves.
    Each is filled with a vertical gradient of its answer's colour from `ANSWER_SEGMENTS` (the
    `Ok` green, the `Okeish` amber, the `Not ok` red — theme tokens, no raw hex), about 0.7 opaque
    at the top fading to about 0.2 at the bottom. Above Not ok sits the **Unanswered band** up to
    100: flat `surfaceAlt` at about 0.6 opacity, with no line and no markers.
  - **Band line**: the smooth line along the top of an answer band, in the answer's colour, with a
    **shadow** that is a wider, darker stroke drawn underneath it (an underlay, **no SVG filters**).
    A band's line is drawn **only if that band's share is above zero at some shown session**; a
    band that is never present has no line, and the bands above it just sit lower.
  - **Chart grid**: dashed horizontal lines at 0, 25, 50, 75 and 100, with the **Y axis labels**
    `0`, `50` and `100` (11 points, muted) in the gutter, and one dashed vertical **Session guide**
    per session, at its marker's x position. The **latest** session's guide is emphasised
    **neutrally** — `colors.text`, heavier — **not green**, which would read as a verdict.
  - **Session marker**: a round marker per session per band, on that band's line, **only where
    that band's share is above zero**. The latest session's markers are larger and filled, with a
    `colors.background` stroke so they lift off the lines.
  - **Latest session badge**: the small badge over the **latest** session's Ok marker — a 12-point
    **Answer icon** `tick` and that session's **Ok count** (`{n}`, 12 points, weight 700), on a
    `surfaceAlt` pill with a `border` outline. It shows the **count**, not the success rate, because
    for an active session the rate is not the Ok share of its cards and the badge sits on the Ok
    marker. It is centred 14 points above that marker and clamped so its centre is never higher
    than 9 points from the top of the plot, so a high Ok marker never pushes it out, and
    it is hidden from accessibility. Statistics prints no answer words, so it has none.
  - **Session label**: the text under each session's guide — its short start date (`formatShortDate`,
    11 points, muted) over its success rate (`formatRate` of its own answers, `--` when it has none;
    12 points, weight 700). The latest session's label is `colors.text` and bold in both lines.
    It is **the one accessible element for its session**, and carries the label the old **Session
    column** carried, unchanged: ``Session on {date}: success rate {rate}, {answered} of {total}
    cards answered — {n} ok, {n} okeish, {n} not ok`` (`no answers yet` in place of the rate when it
    has none). Not pressable. There is no `Session {n}` line.
  - **All chart text is React Native `Text`** with `maxFontSizeMultiplier={1.3}` — the **Y axis
    labels**, the **Session labels** and the badge — **never SVG text**, which ignores the font
    scale.
  - **Single-session bar**: with **one** session there is nothing to join, so the chart is a
    single centred bar, 24 points wide (narrower only if the plot itself is), with the same
    gradient look, the same stacking and **Session markers on its top edges**, and no curve. It
    keeps the **Chart grid**, **Latest session badge** and **Session label**. With two or more
    sessions it is the area chart.
  - **Honesty note**: the curves between sessions are **visual only**. They do not mean the deck
    passed through those states; each session stands on its own shares, and only the markers are
    measurements. Do not add an interpolated value, tooltip or label on a curve.

  Not the **Session results bar** (Learn screen), which is one horizontal bar per session; this is
  the whole deck's history.
- **Chart legend**: the row above the **Session history chart** — three **Answer icons** (tick,
  question mark, cross; 16 points, in their answer colours), a grey swatch with the word
  `Unanswered` **only when some shown session has an unanswered part** (the one word here: nothing
  else says what the grey is), and, at the end, the muted note `% of each session's cards` (12
  points), which names the Y axis. It was the **Session history legend**, a name that no longer
  exists. Hidden from accessibility, since every **Session label** says it in words.
- **Session history empty state**: inline in the card, not a full-screen **Empty state**: `No
  sessions for this deck` over `Start one from the Decks tab and its results will show here.` No
  chart and no legend. No action. Not `No sessions yet`, which is the Learn screen's.
- **Card performance section**: the third area — a header, the **Card search field**, the **Card
  status chips**, then the **Card stats rows** (or one of the empty states below). The header is the
  title `Card performance` (18 points, weight 700, sentence case — not the uppercase muted heading
  the Statistics screen uses, because it hosts a control and a subtitle), the muted subtitle ``{n}
  card(s) · {sort label}``, and the **Sort button** at its end. When the status or the query
  narrows the list the subtitle reads ``{m} of {n} cards · {sort label}`` and is a polite live
  region. With no cards the search field, chips and Sort button are not shown.
- **Sort button**: the icon-only secondary Button (`sort` glyph) at the end of the Card performance
  header, labelled ``Sort cards: {sort label}`` (the current order, so state is not left to the
  subtitle alone). Opens the **Card sort menu**.
- **Card sort menu**: the **Menu sheet** the **Sort button** opens — its only trigger, the
  icon-only secondary Button with the `sort` MenuIcon — titled `Sort cards`, with three
  items in this order, the current one **selected**: **Hardest first** (the default), **Deck order**
  and **Recently reviewed**. None has an icon. Choosing one sorts and closes the sheet.
  - **Hardest first**: lowest success rate first, ties by review count (`sortCardsByDifficulty`),
    never-reviewed cards last. Do not call it "sorted by score". It is the default, not the only
    order.
  - **Deck order**: the cards as the deck stores them — the order of the Edit deck screen and of an
    export. The order **Start session with options** gives with **Shuffle** unchecked.
  - **Recently reviewed**: the most recently answered card first, by its latest `answeredAt`
    in the answer log (`lastAnsweredAtByCard` in `stats.ts`, over the deck's sessions, cleared ones
    included); cards never answered last, in deck order. It does not read `Card.lastReviewedAt`,
    which **Discard session** leaves stale
    ([ADR-0015](../../docs/architecture/decisions/0015-answers-carry-a-timestamp-under-v2-keys.md)
    Amendment 2).
- **Card search field**: the always-visible rounded `surface` field, at least 48 points tall, at
  the top of the Card performance section's controls — the `search` glyph, the text input and,
  only while the query is non-empty, a 40-point clear button (`close` glyph, hit area 48) labelled
  `Clear card search`.
  Placeholder `Search questions and answers`; the input is labelled `Search cards`, with
  auto-correct and auto-capitalise off and a `search` return key, and is **not** auto-focused.
  A card matches when **every typed word appears in the plain text of its question or its answer,
  in any order, case-insensitively** — the rule of the **Search bar**, over both sides. A blank
  query matches everything. Not the **Search bar**: no Search button opens or closes it, and
  it never hides. Not the Statistics screen's **Search input** (`Search text`).
- **Card status chips** (a `radiogroup` labelled `Card status`): the wrapping row under the Card
  search field — **All**, **Needs review**, **Learning**, **Mastered**, **New**, in that order, each
  followed by its count in brackets: `All (56)`, `Needs review (3)`. One is always selected,
  starting at `All`. Same pattern as the **Timeframe chips**: a `radio` per chip (48-point touch
  target, about 36-point pill), `colors.primary` fill when selected, `surfaceAlt` otherwise, wraps
  rather than scrolls. A **Card status chip** is labelled ``{Status}, {n} card(s)`` with its state
  in `accessibilityState` (``Needs review, 3 cards``). **The counts ignore the search** and always
  describe the whole deck. The chips themselves carry no status colour or glyph: that is the
  **Card status badge**'s.
- **Card status**: a card's band, from its success rate through `rateBand` in `stats.ts` (the same
  band function `SuccessBar` keeps for its rate colours): **Mastered** at 70% and above,
  **Learning** from 40% to below 70%, **Needs review** below 40%, and **New** when the card has
  never been reviewed. A card
  that has only okeish answers is 0%, so it is **Needs review**, not New. Derived, never stored.
  This is a statement about the success rate and not a second metric. It is **not** the session
  **review** (error review).
- **Card status badge**: the small pill at the end of a Card stats row's first line — the status's
  word and, in front of it, a 12-point **Answer icon**, in a tint of the status's colour
  (`${token}26` fill, `${token}4d` outline, token-coloured text, 12 points, weight 700, one line):
  **Mastered** `tick` on `colors.success`; **Learning** `question` on `colors.warning`;
  **Needs review** `cross` on `colors.danger`; **New** no glyph, `surfaceAlt` fill, `border` outline,
  `colors.textMuted` text. The word and the glyph carry the status, the colour is a third cue, so
  the amber of Learning is not read by colour alone. The glyph names the **band**, not an answer: a
  Needs review card may have been answered okeish. Hidden from accessibility (the row's label says
  the status).
- **Card stats row**: one card on the Deck statistics screen, a `surface` bordered card, not
  pressable and labelled as one element — ``Question: {question}. Answer: {answer}. {Status},
  success rate {rate}. {n} reviews: {n} ok, {n} okeish, {n} not ok. Reviewed {date}.`` (the last
  two sentences become `Never reviewed.` for a card never reviewed; plain text, HTML removed). From the top: a wrapping line
  of the question (**Rich text**, two lines, 15 points, weight 600) and the **Card status badge**
  (the question takes the whole line and the badge drops under it if less than about 160 points
  remain for the question); the answer (**Rich text**, two lines, 14 points, muted); an 8-point
  **Mastery track**; and a footer line: three **Answer icons** (12 points) each with its percentage
  of the card's reviews (`80%`; **the tick's percentage is the card's success rate**, so it is not
  repeated), and at its end `{n} reviews · Reviewed {short date}` or `Never reviewed`. A card that
  was never reviewed shows an empty track, `--` for each percentage and grey icons. The face shown
  first in a session (**inverted** or not) does not matter here: the question is the question.
- **Deck not found state**: on this screen, the **Empty state** `Deck not found` (message `This
  deck has been deleted.`) with the action `Back`. Unchanged.
- **No cards state**: the **Empty state** `No cards yet` (message `Add cards to this deck to see
  how each one performs.`, no action), shown as the whole Card performance section's body when
  the deck has no cards. The **Overall mastery card** and **Session history card** are still
  shown.
- **Status empty state**: the **Empty state** shown when the selected **Card status chip** has a
  count of zero (taking precedence over the query), with the action **Show all cards**, which
  selects `All`. Titles and messages: `No cards need review` / `No card is below 40% success.`;
  `No cards are learning` / `No card is between 40% and 70% success.`; `No mastered cards yet` / `A
  card is mastered at 70% success or more.`; `No new cards` / `Every card has been reviewed at
  least once.`
- **Search empty state** (on this screen): when the status has cards but the query leaves none:
  `No matches`, ``Nothing matches "{query}".`` — with ``Nothing matches "{query}" with the {Status}
  filter.`` when a status other than `All` is selected — and **Clear search**, which empties the
  query and leaves the **Card search field** where it is.

## Shared components

- **Button** (`Button`): the only button in the app. Five variants: **primary** (filled blue, the
  default), **secondary** (filled `surfaceAlt`, light text — not outlined), **success** (green),
  **danger** (red), **warning** (amber). Handles `disabled` and `loading`, and a loading button
  shows a spinner beside its label. An optional `icon` renders a glyph before the label. With no
  `label` it is **icon-only**: `accessibilityLabel` is then required, there is no visible text, and
  it has a 48-point minimum size; while loading, an icon-only button shows the spinner in place of
  its icon. Icon-only is a mode of Button, not a second component. There is still no text button
  and no separate icon button — if you need one, that is a vocabulary change.
- **Answer icon** (`AnswerIcon`, in `AnswerIcons.tsx`): the glyph on an Answer button, in the
  **Mastery bar**, **Mastery ring** and **Session results bar** legends (so on a **Deck card**, the
  **Aggregated stats**, a **Deck stats card** and the **Session summary**), in the **Session status pill** (tick), and on the
  Deck statistics screen in the **Answer tiles**, the **Chart legend**, the **Latest session badge**,
  a **Card stats row**'s footer and the **Card status badge** —
  `tick`, `cross`, or `question`, drawn from nested `View`s and hidden from
  accessibility. It is separate
  from the **Menu icon** vocabulary; do not add an answer glyph to `MenuIcon` or the reverse.
- **Not ok / Not Ok**: capitalisation differs by place. The Answer button's label is `Not ok`
  (sentence case); the meta rows say
  `not ok` in running text. The **Session summary** and **Review summary** print neither: their
  breakdown is **Answer icons** with counts, and the words appear only in the **Session results
  bar**'s accessibility label. The Statistics screen prints neither: its answer breakdown is **Answer
  icons** with percentages and counts, and the words appear only in accessibility labels. Match the
  place you are in.
- **Success bar** (`SuccessBar`): the horizontal rate bar, used **on the Study screen only** (the
  **Session progress bar**) — not the **Session summary**, which uses the **Session results bar**,
  nor the Decks screen,
  which uses the **Mastery bar**, nor the Learn screen, which uses the **Session results bar**, nor
  the Statistics screen, which uses the **Mastery ring** and the **Mastery bar**, nor the Deck
  statistics screen, which uses the **Mastery track** (both used `SuccessBar` before their
  redesigns). **The component still carries rate colouring, but no screen uses it**: with no `color`
  prop it paints border grey for *no data*, success green at 70% and above, warning amber from
  40%, danger red below (the bands of `rateBand` in `stats.ts`, which also give a **Card status**
  its bands). Grey and 0% are different states and the app distinguishes them. Every caller
  today passes the optional `color` prop, which replaces the rate colour with a fixed one: the
  **Session progress bar** passes white, because it is not a rate. Do not draw a rate with a
  `SuccessBar` on a new screen without choosing it deliberately; the other bars above were
  designed to replace it.
- **Empty state** (`EmptyState`): every list's empty content — a title, a message, and an optional
  action. Each one's title is listed with its screen above; the **Search empty state** is under
  **Search**, and the **List empty state** under **Deck lists**.
- **Check row** (`CheckRow`): one row of a multi-select checklist, used by the **Category check
  rows** and **Deck check rows** of the **Category and deck list**. A `surfaceAlt` rounded row
  (`radius.md`) at least 48
  points high with `spacing.md` side padding, holding a 24-point checkbox, an optional leading
  element (the **Category square**), the label (up to two lines, 16 points; 600 weight when
  emphasised) with an optional description under it (12 points, `colors.textMuted`, at most two
  lines) and an optional muted trailing text (12 points, one line, kept whole). It may be
  **indented** (`spacing.lg` on its left, so it reads as under the row above). The checkbox is the
  **Session options**' look — a 2-point `textDim` outline, filled `colors.primary` with a `tick`
  **Answer icon** in `colors.background` when checked, and in the **mixed state** an unfilled
  `colors.primary` outline with a centred bar — so the state is never colour alone. A `Pressable`
  with `accessibilityRole="checkbox"` and its state in `accessibilityState.checked` (`true`,
  `false` or `'mixed'`), labelled by the screen with the whole sentence it wants read. Pressing it
  asks for the **next** state, which is checked for an unchecked or mixed row.
  Rows are `spacing.xs` apart. Stateless: the screen owns the draft. A checkbox, not a radio: do not
  use the **Category tile**'s `selected` ring for a multi-select. The **Session setup dialog**
  keeps its own older row of the same look.
- **Rich text** (`RichText`): renders a card's HTML. Supports inline formatting, headings, lists,
  `<br>`, `<hr>`, and `<font color>`; **there is no block layout, no images, and no tables**
  ([ADR-0001](../../docs/architecture/decisions/0001-own-the-html-renderer.md)). An `<img>` shows
  its `alt` text, or the placeholder `[image]` (`common.richText.imagePlaceholder`) when it has
  none. Honours `numberOfLines`, which is what the Card stats rows use.
- **Web card face** (`WebCardFace`): one face of the **Flip card** drawn by a sandboxed WebView
  instead of **Rich text**, for a deck that has files only ([ADR-0024](../../docs/architecture/decisions/0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md)).
  It shows the card's images and the deck's CSS, takes no touches (tap and swipe behave as for
  **Rich text**), and is read by a screen reader as the face's plain text. Because it takes no
  touches it cannot zoom: the **Zoom button** and **Image viewer** on the **Flip card** are how an
  image is enlarged. It is on the Study
  screen only; lists and previews keep **Rich text**. It becomes **Rich text** — for the rest of
  the Study screen when the WebView errors or its page cannot be built, and for that one face
  when its page never reports a height. Not a different card: the **Flip card** is the same.
- **Tab icons** (`DecksIcon`, `LearnIcon`, `CategoriesIcon`, `StatsIcon`, in `TabIcons.tsx`): one
  glyph per tab, drawn from `View`s. `DecksIcon` is also on the `Decks` **Stat tile**.

## Writing UI

These are constraints, not suggestions. Each one is load-bearing somewhere.

- **There is no icon library.** Every glyph in the app is composed from nested `View`s with
  borders and radii — `MenuIcons.tsx`, `TabIcons.tsx`, and `AnswerIcons.tsx` are the files of
  them. A design that needs a new icon is asking for one to be drawn. Check `MenuIcon` and
  `AnswerIcon` first — reusing an existing glyph for a related idea is nearly always better than a
  new one. **The one exception is the category pictograms**
  ([ADR-0013](../../docs/architecture/decisions/0013-category-icons-are-android-vector-drawables.md)):
  they are Android vector drawables in `src/assets/category-icons/`, rendered and tinted by
  **Category icon** (`CategoryIcon`), and used for categories only. Do not use one for anything else,
  and do not draw a category pictogram from `View`s.
- **`react-native-svg` is for charts only.** The one dependency that draws ([ADR-0018](../../docs/architecture/decisions/0018-react-native-svg-draws-charts.md)) is used for
  the **Session history chart** and any later chart — areas, lines, grids and markers — and
  nothing else: **icons are still drawn from `View`s**, and category pictograms stay Android
  drawables (ADR-0013). Text inside a chart is React Native `Text` with `maxFontSizeMultiplier`,
  never SVG text, and a chart's plot is hidden from accessibility, so each of its meaningful parts
  carries one accessible label of its own. No SVG filters: a shadow is an underlay stroke.
- **Every token comes from [`src/theme.ts`](../../src/theme.ts).** `colors`, `spacing`, `radius`, and
  `categoryPalette` (the 21 colours offered for a category; a category can also take a **custom
  colour** the user picks, which is data, not a token) — and no second source of styling. A raw hex
  or a magic number in a `StyleSheet` is a finding, with existing exceptions: `mark`'s foreground in
  `RichText`, the FAB's spinner colour and the foreground on a filled `Button` (`FOREGROUND_ON_FILL`),
  all of which need contrast against a fixed background,
  and the **modal backdrop scrim** (`#000000aa`) behind the Menu sheet, the Export sample deck
  dialog, the Session setup dialog, the Category picker, the Custom colour dialog, the Custom
  separator dialog, the Language dialog and the Manage lists dialog — a translucent
  black has to dim whatever is underneath, so
  it cannot be one of the opaque theme colours. Reuse that value for any new modal; do not pick a
  second one. The **Image viewer** is not an exception: its background is `colors.background`.
- **Every control needs an accessibility label on the same element as its press handler**, not on
  the child that draws it. `Button` and the menu items set `accessibilityRole="button"`; a bare
  `Pressable` needs both.
- **The app has no `testID` anywhere.** Controls are found by accessibility label or by text. Keep
  it that way rather than introducing a parallel identification scheme; if a label is too vague to
  find a control by, the label is the thing to fix.
- **UI text comes from the typed catalogue, and the quoted labels in this file are its English
  text** ([ADR-0020](../../docs/architecture/decisions/0020-ui-text-translated-through-typed-catalogue.md)).
  English, in `src/locales/en/`, is the default language and the fallback; the UI follows the
  device's language. A label is a message looked up with `useT()` (or a `Translator` passed to pure
  code), never a literal in a component. Write English in sentence case and keep it short; do not
  add a translation framework without asking.
- **A translated UI renames nothing.** The names in this file stay English identifiers whatever
  language the UI shows, and they are the source of the catalogue's owner segment (see *Naming and
  the catalogue*). User data is never translated: deck names, descriptions, card text and custom
  category names are shown as stored.
- **The app is dark-only.** There is no light scheme and no theme switch. Do not design a surface
  that assumes one.
- **Dates and rates go through `formatDate`, `formatShortDate` and `formatRate`.** The date
  functions take the `Translator` as their last argument and return the catalogue message for
  `Never`; `formatRate` returns `--`. Both no-data cases are deliberately distinct from `0%`. A date
  keeps the device's regional format, whatever language the text is in.
- **A destructive action is confirmed by an `Alert`, and its menu item carries `destructive: true`.**
  Both, every time. There are two documented exceptions, both gestures the owner asked for with no
  confirmation. **Swipe to clear** clears a completed session with no `Alert` because clearing
  deletes nothing
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 3).
  **Swipe to discard** discards an active session with no `Alert` even though that **is** a real
  delete — the session's answers leave every statistic and nothing undoes it
  ([ADR-0008](../../docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 4); the
  reasoning is only that the owner asked and that the swipe is a deliberate, mostly sideways drag
  past a threshold, so do not treat it as a precedent for any other delete. Every menu path —
  **Clear session**, **Discard session**, **Clear completed sessions** and **Discard uncompleted
  sessions** — and every other real delete still confirms.

## Naming and the catalogue

A catalogue key is `<area>.<owner>.<element>`, and **the owner segment is the name of the screen,
area or control that shows the text, in camelCase**: the **Deck card** is `decks.deckCard.*`, the
**Session card** `learn.sessionCard.*`, the **Flip card** `study.flipCard.*`. Where an entry gives a
symbol (`DeckStatsScreen`), the owner is the symbol's camelCase (`deckStatsScreen`), because that
is what the code already uses.

- **Adding a named screen, area or control also names its owner segment**: use its camelCase name
  here, and use the same name in the catalogue.
- **A name change is the Designer's**, as it always is, **and it moves catalogue keys**: every key
  under the old owner changes with it, and so does every other language's catalogue. Say so when
  routing it.
- **An `Alert` is owned by its own name**, the title in camelCase plus `Alert` (`emptyDeckAlert`,
  `removeCardsAlert`, `discardChangesAlert`); the alerts are listed under *Alerts* in **Header and
  menus**. A line that belongs to no named thing (a shared action such as `Cancel`) is in `common`.
