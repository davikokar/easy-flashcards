# AGENTS.md

Guidance for AI agents working in this repository.

## Project

**Easy Flashcards** is a React Native flashcards app, built and tested on Android. The user
imports a deck from a local CSV or JSON file, or from a zip package holding a deck JSON with its
images and CSS, studies it card by card, and the app records how well each
card is known. It has no account and no backend of its own: everything the app stores lives
in AsyncStorage on the device, one key per module (see *Storage keys*), except a package's files,
which live in a folder per deck in the app's private files directory
([ADR-0023](docs/architecture/decisions/0023-deck-packages-zip-import-export-and-deck-files.md)).
Its only network calls are the community decks' and packages'
([ADR-0022](docs/architecture/decisions/0022-community-decks-shared-through-github-and-a-worker.md),
[ADR-0025](docs/architecture/decisions/0025-community-deck-packages.md)).
Both sides of a card carry a small subset of HTML, which
the app parses and renders itself, except on the Study screen for a deck with files, whose faces
render in a sandboxed WebView
([ADR-0024](docs/architecture/decisions/0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md)).
Prefer clear, conventional code over clever abstractions, and
explain non-obvious decisions in short commit messages.

## Tech stack

- **Language:** TypeScript, strict via `@react-native/typescript-config`
- **Framework:** React Native with React. **Versions live in
  [package.json](package.json) — read it rather than restating one here.**
- **UI:** plain React Native primitives (`View`, `Text`, `Pressable`, `FlatList`, `Modal`,
  `Animated`). There is **no UI component library and no icon font** — every icon in the app is
  drawn from nested `View`s in [src/components/MenuIcons.tsx](src/components/MenuIcons.tsx),
  [src/components/AnswerIcons.tsx](src/components/AnswerIcons.tsx) and
  [src/navigation/TabIcons.tsx](src/navigation/TabIcons.tsx), **except the category icons**. Those
  are Android XML vector drawables in [src/assets/category-icons/](src/assets/category-icons/),
  rendered with `Image` by [src/components/CategoryIcon.tsx](src/components/CategoryIcon.tsx),
  which holds the only `require` map of them
  ([ADR-0013](docs/architecture/decisions/0013-category-icons-are-android-vector-drawables.md)).
  The exception is for category icons only: any other new icon is still drawn from `View`s, and a
  change to a drawable needs a native rebuild, not a Metro reload.
  **Data charts are the one other exception, and they are not icons:** `react-native-svg` draws
  them — today only the Session history chart in
  [src/components/SessionHistoryChart.tsx](src/components/SessionHistoryChart.tsx), whose geometry
  is pure TypeScript in [src/utils/historyChart.ts](src/utils/historyChart.ts)
  ([ADR-0018](docs/architecture/decisions/0018-react-native-svg-draws-charts.md)). Import it only
  from `src/components/`, and never for an icon, for card HTML, or for anything from an imported
  file. Icons stay drawn from `View`s.
- **Navigation:** React Navigation — one bottom tab navigator, one native stack per tab.
- **State:** one React Context over `useReducer` — the provider in
  [src/state/DecksContext.tsx](src/state/DecksContext.tsx), the reducer in
  [src/state/reducer.ts](src/state/reducer.ts). No Redux, no Zustand, no MobX
  ([ADR-0003](docs/architecture/decisions/0003-single-context-reducer-store.md)).
- **Persistence:** AsyncStorage, one key per module in `src/storage/`, every key written whole on
  every state change. See *Storage keys* below. A deck package's files are the one thing stored
  elsewhere, as plain files on disk (ADR-0023).
- **Dependency injection:** none. Modules import each other directly, and pure logic is kept in
  Android-free files so it can be tested without mocking anything.
- **CSV and JSON files:** PapaParse, wrapped by [src/utils/csv.ts](src/utils/csv.ts) to read CSV
  imports, and used by [src/utils/deckExport.ts](src/utils/deckExport.ts) to write exports. JSON
  is read by [src/utils/deckImport.ts](src/utils/deckImport.ts) and written by `deckExport.ts`
  with the built-in `JSON` object; there is no JSON library
  ([ADR-0016](docs/architecture/decisions/0016-deck-export-file-formats.md),
  [ADR-0017](docs/architecture/decisions/0017-deck-import-reads-exported-formats.md)). Both files
  are format version 2, whose `DECK_FILE_FORMAT` and `DECK_FILE_VERSION` live in
  `deckExport.ts` ([ADR-0019](docs/architecture/decisions/0019-deck-file-format-version-2.md)),
  with a second copy in `src/utils/communityDeck.ts`, which the Worker bundles without PapaParse,
  held equal by a test ([ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) §3,
  [ADR-0025](docs/architecture/decisions/0025-community-deck-packages.md)), and carry the same
  metadata — title, description and category reference — which both importers
  read back; in CSV it is the `# title:`, `# description:` and `# category:` comment lines
  (ADR-0019 Amendment 1).
- **Zip packages:** `fflate` (pure JavaScript) inflates and writes archives, and is imported only by
  [src/utils/zipArchive.ts](src/utils/zipArchive.ts), which reads the central directory itself;
  the archive rules and limits are [src/utils/deckPackage.ts](src/utils/deckPackage.ts) for import
  and export, and [src/utils/communityPackage.ts](src/utils/communityPackage.ts) for shared
  packages, a second copy of the same rules that the Worker bundles too
  ([ADR-0023](docs/architecture/decisions/0023-deck-packages-zip-import-export-and-deck-files.md)
  Amendment 1). A deck's files are read and written only by
  [src/services/deckFiles.ts](src/services/deckFiles.ts), the one module that builds a
  `deck-files` path; the pure path rules are [src/utils/deckFilesPaths.ts](src/utils/deckFilesPaths.ts).
  A deck with files exports only as a zip.
- **File access:** `@react-native-documents/picker` to choose and save files, and
  `@dr.pogodin/react-native-fs` to read the picked `content://` URI. See *Dependency traps* below.
- **In-app purchase:** `react-native-iap` and its peer `react-native-nitro-modules`, both native,
  imported only by [src/services/tipJar.ts](src/services/tipJar.ts) for the Settings screen's
  one-off tip ([ADR-0021](docs/architecture/decisions/0021-settings-screen-language-choice-and-tip-purchase.md)).
  Share, rate, mail and links use React Native's `Share` and `Linking`, no dependency.
- **Community decks:** a public GitHub repository is read with `fetch`, and a Cloudflare Worker in
  [worker/](worker/) is the only writer, holding the GitHub token. The wire format, validation and
  ownership rule are one pure module, [src/utils/communityDeck.ts](src/utils/communityDeck.ts),
  imported by the app and by the Worker, so keep it free of React. The author's secret
  `author_uuid` is sent to the Worker and never stored in the repository — only its SHA-256
  (`author_hash`) is. `react-native-get-random-values` (native) and `uuid` make the UUIDs and are
  imported only by [src/services/identity.ts](src/services/identity.ts)
  ([ADR-0022](docs/architecture/decisions/0022-community-decks-shared-through-github-and-a-worker.md)).
  The Community decks screen groups the listed decks by the category each download would get,
  through the app-only [src/utils/communityGroups.ts](src/utils/communityGroups.ts); the grouping
  is derived, never stored, and changes nothing on the wire or in the Worker
  ([ADR-0014](docs/architecture/decisions/0014-deck-belongs-to-one-category.md) Amendment 9).
  A deck with files is shared as a zip package through the Worker's `POST /package` and stored as
  `packages/<deck_id>.zip` beside a small manifest; the list reads manifests only, and a zip is
  fetched when the user taps Download. The shared caps, the check order and what the owner must
  deploy are [ADR-0025](docs/architecture/decisions/0025-community-deck-packages.md) and its
  Amendment 1.
- **HTML:** parsed and rendered in-repo — [src/utils/html.ts](src/utils/html.ts) and
  [src/components/RichText.tsx](src/components/RichText.tsx)
  ([ADR-0001](docs/architecture/decisions/0001-own-the-html-renderer.md)) — everywhere except the
  Study screen's card faces of a deck with files.
- **WebView:** `react-native-webview` (native) renders those faces, imported only by
  [src/components/WebCardFace.tsx](src/components/WebCardFace.tsx) and, for the one exception,
  [src/components/ImageViewer.tsx](src/components/ImageViewer.tsx). The page — its Content
  Security Policy, the deck's CSS, images as `data:` URIs and the card HTML passed as data — is
  built by the pure [src/utils/cardDocument.ts](src/utils/cardDocument.ts), and the face's
  decisions by [src/utils/cardFaceView.ts](src/utils/cardFaceView.ts). Never import it from
  `src/utils/` or anywhere else, never give it a URL, and never use it outside those faces and the
  one exception below
  ([ADR-0024](docs/architecture/decisions/0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md)).
  The exception is the **Image viewer**, opened by the Flip card's **Zoom button**: a full-screen
  WebView, also built by `cardDocument.ts`, that runs no script and shows only the images of the
  face on screen that come from the deck's files and that the face draws, as the face's own
  payload already holds them, so the user can pinch-zoom them.
  It exists because the faces must stay touch-less for tap-to-flip and the swipes, and nothing
  else in the app can draw a deck's SVG images; it is for the Study screen of a deck with files
  only, and opening it records nothing (ADR-0024 Amendment 3).
- **UI text: an in-repo typed catalogue
  ([ADR-0020](docs/architecture/decisions/0020-ui-text-translated-through-typed-catalogue.md)).**
  Every user-facing text the app has today lives in `src/locales/` (English, the source of the
  keys, in `src/locales/en/`, one file per area), looked up with `useT()` from
  `src/i18n/I18nProvider.tsx` or a `Translator` passed to pure code, in the language the user
  chose on the Settings screen, else the device's, with English as the fallback. The engine is
  [src/utils/i18n.ts](src/utils/i18n.ts); the
  registry of languages is [src/locales/index.ts](src/locales/index.ts). No i18n dependency.
  ADR-0020's *contract for implementers* and its amendment are binding for text you add or change.
- **Build:** Gradle for Android (`android/`), CocoaPods for iOS (`ios/`). SDK levels are in
  [android/build.gradle](android/build.gradle); app config in
  [android/app/build.gradle](android/app/build.gradle).
- **Tests:** Jest with `@react-native/jest-preset`, under [__tests__/](__tests__/): pure logic in
  `src/utils/`, the catalogue in `src/locales/`, the reducer, the storage loaders with
  AsyncStorage mocked, and the Worker's publish logic (`worker/src/publish.ts`,
  `worker/src/publishPackage.ts`) over an in-memory store. Nothing renders, and there are no
  component or end-to-end tests — see *Known gaps*.

## Project layout

```
App.tsx                 # SafeAreaProvider > I18nProvider > DecksProvider > RootNavigator
index.js                # AppRegistry entry point
src/
  types.ts              # Deck, Card, Session, Answer, Category, and the derived stats types
  theme.ts              # colour / spacing / radius tokens and the category palette — the whole design system
  assets/               # category-icons/: Android vector drawables + their licence NOTICE (ADR-0013)
  i18n/                 # I18nProvider + useT() / useLanguage(): the language context (ADR-0020, ADR-0021)
  locales/              # the UI text catalogue: en/ (one file per area), index.ts registers each language
  state/                # DecksContext (provider) + reducer.ts (pure): the single store
  storage/              # AsyncStorage read/write + normalisation, one file per key
  navigation/           # RootNavigator, per-tab stacks, param lists, tab icons
  screens/              # One file per screen
  components/           # Reusable presentational components
  services/             # Device-boundary operations: picking and saving files, reading the device language
  utils/                # Pure TypeScript: csv, html, fileUri, stats, categories, i18n, and more
__tests__/              # Jest unit tests: utils, the catalogue, the reducer, the storage loaders
docs/                   # Architecture, decisions, and the original requirements
samples/                # Example deck files, CSV and JSON (sampleDeck.test.ts checks the sample pair)
worker/                 # The Cloudflare Worker that publishes community decks (ADR-0022); deployed with wrangler, not bundled in the app
```

`src/utils/`, `src/locales/`, `src/types.ts` and `src/state/reducer.ts` import nothing from `react`
or `react-native`. That is deliberate and it is what makes them testable under Jest without a
renderer or a mock. Keep new pure logic there; keep anything that touches a device API in
`src/services/` or `src/storage/`.

**Which files are in which directory is owned by
[docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) §3** — this file deliberately
does not list them, because two copies of a file list drift apart the first time the list grows.

## Documentation

This project carries a fair amount of documentation and it is only useful while it is true. Every
document below has an owner and a maintenance mode, so that keeping it current is somebody's job
rather than nobody's.

| Document | Owner | Mode | Update when |
|---|---|---|---|
| [AGENTS.md](AGENTS.md) | Planner | routed | a convention, dependency, or project fact changes |
| [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) | Planner | routed | the structure it describes changes — see its trigger list |
| [docs/architecture/README.md](docs/architecture/README.md) | Planner | routed | an ADR is added, or one changes status |
| [docs/architecture/decisions/](docs/architecture/decisions/) | Planner | routed | never edited; superseded by a new ADR, or amended in place when only a detail changed |
| [docs/requirements/flashcards_app_requirements.md](docs/requirements/flashcards_app_requirements.md) | — | **frozen** | never. It is the original brief, kept as history — see below |
| [README.md](README.md) | Planner | routed | a user-facing feature, the CSV format, or a setup step changes |
| [.github/instructions/ui-vocabulary.instructions.md](.github/instructions/ui-vocabulary.instructions.md) | Designer | **in-change** | you add, rename, or remove a named screen, tab, area, or control |
| [.github/instructions/tests.instructions.md](.github/instructions/tests.instructions.md) | Planner | routed | a test convention or tool changes |
| [.github/instructions/architecture-docs.instructions.md](.github/instructions/architecture-docs.instructions.md) | Planner | routed | the documentation process itself changes |
| [.github/prompts/docs-audit.prompt.md](.github/prompts/docs-audit.prompt.md) | Planner | routed | the audit's scope or categories change |
| `.github/agents/*.agent.md` | Planner | routed | an agent's role, tools, or required reading changes |
| `/memories/repo/easy-flashcards.md` | anyone | append-only | you learn something that would have saved you time |

**Routed** means the owner edits it. If your work makes one of those documents wrong, say so in
your report and name the section — do not fix it yourself. The Orchestrator assigns the edit.

**In-change** means you update it yourself, in the same change, because waiting would leave it
wrong while someone else works from it. The UI vocabulary is the only one, and only for
*additions*: naming something you just built is yours, but **renaming, removing, or resolving a
collision between existing terms is routed to the Designer**, because those need the whole
vocabulary in view.

**Frozen** means exactly one thing: `docs/requirements/flashcards_app_requirements.md` is the
brief the app was built from, and it is kept **unchanged** as a record of what was asked for. It is
not a description of the app and it is not maintained. Where it and the code disagree, the code
wins and nothing needs fixing. Do not cite it as a current fact, and do not update it; new intent
goes into an ADR or a design document, not into history.

When a project-wide fact changes, **this table is the checklist** — walk every row.
`.github/agents/*.agent.md` is the row most easily missed, and the costliest: an agent definition
is injected before the agent reads anything else, so a stale fact there is believed rather than
discovered. For that reason an agent file states **roles, rules and where to look**, never a count
or a list that grows (how many ADRs, screens or colours, which ADRs exist): point to the index or
the owning document instead, so that adding an ADR or a screen does not touch an agent file.

### Two rules that matter more than the table

- **Do not write a fact that something else already owns.** A dependency version copied from
  `package.json`, a count of screens, a line count — each is a future lie, because nothing checks
  it. Link to the source instead.
- **Record why, not only what.** A decision stripped of its reasoning gets reversed by the next
  person who sees only its cost. If you reverse one, say that you did and why.

## Conventions

- Before introducing a significant architectural choice, read the
  [architecture and design documentation instructions](.github/instructions/architecture-docs.instructions.md)
  and the existing [architecture decisions](docs/architecture/README.md). Every ADR marked
  `Active` is binding.
- The system overview is [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md).
  Read it before changing the store, the navigation shape, or how a screen gets its data. It is
  **maintained, not just read**: if your change adds a screen, a store action, a storage key, a
  `src/utils/` module, or a dependency, update it in the same change. The owner, the trigger list,
  and the timing are defined in the
  [architecture documentation instructions](.github/instructions/architecture-docs.instructions.md).
  An ADR is written *before* the work; the overview is updated *after*, so it describes what
  actually landed.
- For UI work or references to named screens, tabs, and controls, read
  [the UI vocabulary](.github/instructions/ui-vocabulary.instructions.md).
- For tests, follow [the test conventions](.github/instructions/tests.instructions.md).
- **TypeScript, not JavaScript.** `index.js` is the only `.js` file in the source and it exists
  because `AppRegistry` wants it. Everything else is `.ts` or `.tsx`.
- Run `npm run lint` rather than arguing about formatting. ESLint extends `@react-native`, which
  carries Prettier; the repo's settings are in `.eslintrc.js` and `.prettierrc.js`.
- There is no `.gitattributes`. Match the line endings of the file you are editing. If
  `git diff --stat` reports far more changed lines than you touched, your editor converted the
  whole file; check against `git diff --ignore-all-space` before committing.

### State ownership

- **`DecksContext` is the only store.** It holds `decks`, `sessions`, `categories`, `deckLists`,
  `allListVisible`, `activeDeckListId`, `listAreaOpen`, `isLoading` and `error`, and
  it exposes one function per operation. There is no second store and no global singleton; do
  not add one ([ADR-0003](docs/architecture/decisions/0003-single-context-reducer-store.md)). The
  one other provider is ADR-0020's `I18nProvider`: never a store, no reducer, and
  holding only the UI language's translator and the one persisted language choice
  (`@easy-flashcards/settings/v1`, loaded and saved by the provider, not by `DecksContext`). It is
  configuration, not a store, and must not gain app data or any other saved setting
  (ADR-0003 Amendments 8 and 9, ADR-0021).
- **A new operation is a new reducer action** in [src/state/reducer.ts](src/state/reducer.ts), not
  a mutation written by a screen, and it gets a test in `__tests__/reducer.test.ts`. Screens call
  `useDecks()` and invoke an exposed function; they never reach into state and write it back.
- **Derived values are computed, never stored.** Success rates, session progress, orderings,
  difficulty rankings and every timeframe figure all live as pure functions in
  [src/utils/stats.ts](src/utils/stats.ts) (a timeframe's start in
  [src/utils/timeframe.ts](src/utils/timeframe.ts)) and are called from a `useMemo` in the screen.
  Putting a derived number into the stored shape means
  persisting something that can go stale; the counters on a `Card` are the only stored tallies, and
  they are raw — one per `Answer`. A session's `fixedCardIds` is stored too, but it is a list of
  card ids, not a tally; the outstanding count and whether a review is done come from
  `getOutstandingReviewCardIds` / `getReviewState` and are never stored. Okeish is a review that
  earns no credit in a success rate
  ([ADR-0007](docs/architecture/decisions/0007-okeish-third-answer.md)); count answers with the
  three-way helpers in `stats.ts`, never as "Ok, else Not Ok".
- **Session results are the answer log, and the counters must equal it.** Every `SessionResult`
  carries the `answeredAt` of its answer, and the Statistics screen derives every timeframe, All
  time included, from the results through the `*Since` functions in `stats.ts`, skipping answers
  whose card has left its deck. The Decks screen and Hardest first read the counters. The Deck
  statistics screen reads both and is always all time: its headline, Answer tiles, `Reviews`
  figure, card statuses and Card stats row figures read the counters; its session history, each
  card's last-reviewed date, the Recently reviewed order and the Mastery change chip read the
  results (`getSessionHistory`, `lastAnsweredAtByCard`, `rateChangeSinceLastSession`). Nothing
  reads `Card.lastReviewedAt`, which a discard leaves stale (ADR-0015 Amendment 2). For every card
  in a deck, its counters equal its results by answer across the
  deck's sessions, and only the reducer keeps that true: an action that changes a counter or a
  result must change the other in the same dispatch, and the *counters and the answer log* test in
  `__tests__/reducer.test.ts` must still pass
  ([ADR-0015](docs/architecture/decisions/0015-answers-carry-a-timestamp-under-v2-keys.md)).
- **Screens are the stateful half; components are the stateless half.** A `*Screen` calls
  `useDecks()` and `useNavigation()`; a component in `src/components/` takes plain props and
  callbacks and reads neither. Keep that line — it is what would make the components testable the
  day component tests are added.
- **A `Session` snapshots its deck.** It stores `deckId`, a copy of `deckName`, and a frozen
  `cardIds` array, so changing the deck afterwards does not rewrite history
  ([ADR-0002](docs/architecture/decisions/0002-sessions-are-snapshots.md)). A session is **active**
  while `completedAt === null`; nothing else means active.
- **A `Session` snapshots its direction too.** `inverted` is set from the required
  `{ inverted }` argument of `startSession` / `replaySession` when the session is created, and
  nothing changes it afterwards. A session created from an existing one passes the source's
  `inverted` — the Learn screen's **Replay button** and the Session
  summary's **Study the whole deck again**; only the Decks screen chooses one. A review pass uses
  its session's direction. Which face shows first comes only from `cardFaces`
  in [src/utils/cardFaces.ts](src/utils/cardFaces.ts); answers, counters and every `stats.ts`
  function ignore direction
  ([ADR-0010](docs/architecture/decisions/0010-inverted-sessions.md)).
- **Clearing a session hides it; it does not delete it.** A completed session is **cleared** while
  `clearedAt !== null` (`isSessionCleared` in `stats.ts`): it drops off the Learn screen but stays
  in storage and is still counted by every session statistic. Only a completed session can be
  cleared. **Clear session** on a completed session and **Clear completed sessions** call
  `clearSession` / `clearCompletedSessions`, each after a confirmation. A Session card swipes to
  the right through one component, `SessionSwipeRow`, with its rules in
  `src/utils/swipeToClear.ts`, and the swipe has two actions. **Swipe to clear**, on a completed
  card, is a second way to clear one session: past the threshold it calls the same `clearSession`
  **with no confirmation and no undo**
  ([ADR-0008](docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 3).
  **Swipe to discard**, on an active card, calls `deleteSession` the same way, **with no
  confirmation and no undo**, although that is a real delete
  ([ADR-0008](docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 4). Do not
  extend that exception to clearing or discarding many sessions: **Clear completed sessions** and
  **Discard uncompleted sessions** keep their confirmation. The **Replay button** clears its original too, through
  `replaySession`, which starts the new session and clears the source in **one dispatch** — do not
  rebuild it from `startSession` plus `clearSession`
  ([ADR-0008](docs/architecture/decisions/0008-clear-completed-sessions.md) Amendment 1).
  **Discard session** and **Swipe to discard** on an active session, and **Discard uncompleted
  sessions** in the Learn screen's App menu, are the only UI paths that delete one, and each is an
  undo: `deleteSession` for one session and `deleteActiveSessions` for every active one — a single
  dispatch, not `deleteSession` in a loop — withdraw the sessions' answers from their decks' card
  counters in the same dispatch, never below zero, so they leave every statistic
  ([ADR-0008](docs/architecture/decisions/0008-clear-completed-sessions.md) Amendments 2 and 4).
  *Delete deck* and *Reset statistics* still
  remove that deck's sessions, cleared ones included
  ([ADR-0008](docs/architecture/decisions/0008-clear-completed-sessions.md)). `deleteSession`
  refuses a completed session: the reducer returns the state unchanged for one, because deleting
  it would take that session's answers out of the counters and out of every statistic. Keep that
  guard, and do not route a completed session's removal around it.
- **An answer is recorded the moment it is given**, not at the end of a session: `recordAnswer`
  appends `{ cardId, answer, answeredAt }` to `session.results` and bumps the card's counters in
  one dispatch, `answeredAt` being the dispatch's `at`
  ([ADR-0005](docs/architecture/decisions/0005-answers-recorded-immediately.md) Amendment 4). Leaving the Study
  screen mid-session is therefore not a loss of data, and nothing needs an "on exit" save.
- **Reviewing a session's errors is not studying.** The Learn screen's **Review errors button** and
  the Session summary's `Review the missed or unsure cards` **Summary action** open the Study screen with
  `mode: 'review'` on a **completed** session, over its outstanding missed or unsure cards. Each
  review answer goes through `recordReviewAnswer`, also the moment it is given: an Ok adds the card
  to `session.fixedCardIds`, and Okeish or Not ok write nothing. It **never** appends to
  `session.results`, bumps a card's counters, changes `updatedAt` or a deck's `lastStudiedAt`, or
  creates a session, so no statistic moves. Do not route a review answer through `recordAnswer`,
  and do not start a session over a session's missed cards; no path does any more. `fixedCardIds`
  is always `[]` on an active session, and nothing un-fixes a card
  ([ADR-0009](docs/architecture/decisions/0009-error-review-marks-cards-fixed.md)).
- **Editing a deck is one action.** The Edit deck screen keeps its changes in local state and
  commits them once, through `updateDeck` (one reducer case). A card keeps its counters across an
  edit; a removed card takes them with it; the new title is written to every session's `deckName`;
  and removed cards leave the unanswered part of an active session's `cardIds`
  ([ADR-0011](docs/architecture/decisions/0011-deck-editing-is-one-action.md)). A deck's
  `description` is `''` when it has none. *Export to file* writes it — the `description` key in
  JSON, the `# description:` comment line in CSV — and an import of either reads it back, trimmed,
  and `''` when the file has none; the CSV line is also unescaped (`\n`, `\\`). An import names the
  deck after the file's title, from the `title` key or the `# title:` line, or after the file
  itself when that is missing or blank
  ([ADR-0016](docs/architecture/decisions/0016-deck-export-file-formats.md),
  [ADR-0017](docs/architecture/decisions/0017-deck-import-reads-exported-formats.md),
  [ADR-0019](docs/architecture/decisions/0019-deck-file-format-version-2.md) Amendment 1, ADR-0011
  Amendments 3 and 5). The deck's
  category travels in the same edit: `updateDeck` writes `null` for an id that `findCategory` does
  not resolve, and does not touch sessions for it (ADR-0011 Amendment 1).
  **Creating a deck by hand uses the same form**: the New deck screen is `EditDeckScreen` on the
  `NewDeck` route, started blank, and its **Save** commits once through the existing `addDeck` —
  never `updateDeck` — with the input built by `newDeckInputOf` in
  [src/utils/deckEdit.ts](src/utils/deckEdit.ts): title and description trimmed, card text as
  typed. `addDeck` mints new ids on every call, so the screen, not the store, ignores a second
  **Save**; keep that guard (ADR-0011 Amendment 4,
  [ADR-0003](docs/architecture/decisions/0003-single-context-reducer-store.md) Amendment 5).
- **Only custom categories are state.** The built-in categories are `DEFAULT_CATEGORIES` in
  [src/utils/categories.ts](src/utils/categories.ts): constants, never in the store and never
  stored, with permanent `default_<icon key>` ids — never change or reuse one, because decks
  store them and exported deck files carry them. `state.categories` holds the user's own, changed
  only by `addCategory` and `deleteCategory`; `deleteCategory` ignores any id that is not a stored
  custom category.
  `addCategory` trims and mints the id but does **not** validate: call `validateCategoryName` first,
  as the New category screen does.
- **Sharing a deck links it; downloading never replaces.** `Deck.communityId` is the `deck_id` of
  the deck's published copy, absent when never shared, written only by `setDeckCommunityId`, and
  dispatched **before** the request so a retry updates the same file. A download is always a new
  deck through `addDeck`, and carries a `communityId` only when the file's `author_hash` is the
  hash of this device's `author_uuid`
  ([ADR-0022](docs/architecture/decisions/0022-community-decks-shared-through-github-and-a-worker.md)).
  Never write `author_uuid` into a file, a log or a repository. For a package, both the manifest's
  and the deck file's `author_hash` must match, and `setDeckCommunityId` is dispatched only once
  the device's own check of the package passes
  ([ADR-0025](docs/architecture/decisions/0025-community-deck-packages.md) Amendment 1).
- **A deck's files are linked by its id, never by a field.** `Deck` has no marker and the decks key
  keeps its shape; whether a deck has files is asked of the file system when it matters. A zip
  import and a package download both stage the files, add the deck with one `addDeck`, then commit
  the folder, deleting the deck again if the commit fails — applied in one place,
  [src/services/addDeckWithFiles.ts](src/services/addDeckWithFiles.ts). The context's `deleteDeck`
  removes the folder after its dispatch, best effort; the reducer never touches files, and
  *Reset statistics*, `updateDeck` and every session action leave them alone
  ([ADR-0023](docs/architecture/decisions/0023-deck-packages-zip-import-export-and-deck-files.md),
  [ADR-0003](docs/architecture/decisions/0003-single-context-reducer-store.md) Amendment 10).
- **A deck refers to at most one category; a session refers to none.** `Deck.categoryId` is a
  default or custom id, or `null`. A deck file, CSV or JSON, names its category by one string,
  `categoryReference` in [src/utils/categories.ts](src/utils/categories.ts): a built-in's id,
  never its display name, or a custom category's name. A deck imported from either file asks for
  that reference, which the reducer's `addDeck` case resolves with `resolveCategoryReference` — a
  built-in id, then a stored custom id, then a stored custom name ignoring case, never a
  built-in's name — and stores as `null` when it does not resolve. Resolve it there, not in a
  screen or a service, and never create a category from a file
  ([ADR-0019](docs/architecture/decisions/0019-deck-file-format-version-2.md),
  [ADR-0017](docs/architecture/decisions/0017-deck-import-reads-exported-formats.md), ADR-0014
  Amendment 8). A deck created by hand on the New deck screen asks for the category chosen in its
  Category field, resolved by the same `addDeck` case (ADR-0014 Amendment 5). Everywhere else —
  `updateDeck` and every display — resolve a stored id only with
  `findCategory` in [src/utils/categories.ts](src/utils/categories.ts), which matches by id alone:
  an id that matches neither a
  default nor a stored custom category displays as *no category* everywhere, and is not rewritten
  on load. `deleteCategory` sets `categoryId` to `null` on every deck that used the category, in the
  same dispatch; a default or unknown id leaves state unchanged, decks included. A session's
  category is its deck's, looked up at render time — do not add one to `Session`
  ([ADR-0014](docs/architecture/decisions/0014-deck-belongs-to-one-category.md),
  [ADR-0002](docs/architecture/decisions/0002-sessions-are-snapshots.md) Amendment 6).
- **A deck list is saved; which list is active is not.** `deckLists` and `allListVisible` are
  written to `@easy-flashcards/deck-lists/v1`. `activeDeckListId` (`null` for no filter, which is
  what All selects) and `listAreaOpen` are the store's only state that is **never saved**: the save
  effect does not watch them, and `loaded` and `loadFailed` reset them to no filter, area closed,
  so every launch starts unfiltered. They are shared, so choosing a list on the Decks, Learn or
  Statistics screen filters all three. Do not persist them, and do not copy them into a screen's
  local state. The reducer keeps them consistent in the same dispatch: deleting or hiding the
  active list clears it, closing the Deck list area clears it, and `selectDeckList` ignores an
  unknown or hidden list and any list while the area is closed
  ([ADR-0026](docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md),
  [ADR-0003](docs/architecture/decisions/0003-single-context-reducer-store.md) Amendment 11).
  Membership is derived, never stored: a deck is in a list when its id is chosen or its category,
  resolved with `findCategory`, is, through `filterDecksByList` in
  [src/utils/deckLists.ts](src/utils/deckLists.ts), and a session follows its deck
  (`filterSessionsByDecks`); nothing on a `Deck` or `Session` names a list, and `stats.ts` is
  handed the filtered decks and sessions rather than knowing about lists. `addDeckList` and
  `updateDeckList` keep only ids that resolve; `deleteDeck` and `deleteCategory` strip the id from
  every list in the same dispatch. `addDeckList` mints a new id on every call and does not validate:
  call `validateDeckListName` first and guard a second **Save**, as the New list screen does.
  Learn's **Clear completed sessions** and **Discard uncompleted sessions** act on every session
  even under a list, by the owner's choice; do not narrow them to the list without an ADR.

### Storage keys

Each key is owned by exactly one module under `src/storage/`, and that module owns reading,
writing, and normalising it.

| Key | Holds | Module |
|---|---|---|
| `@easy-flashcards/decks/v2` | every `Deck`, each with its `description`, its `categoryId` ([ADR-0014](docs/architecture/decisions/0014-deck-belongs-to-one-category.md)), its `Card[]` and their counters | [src/storage/decksStorage.ts](src/storage/decksStorage.ts) |
| `@easy-flashcards/sessions/v2` | every `Session` — active, completed, and cleared — with the cards fixed in its error review (`fixedCardIds`), its direction (`inverted`), and each result's `answeredAt` ([ADR-0015](docs/architecture/decisions/0015-answers-carry-a-timestamp-under-v2-keys.md)) | [src/storage/sessionsStorage.ts](src/storage/sessionsStorage.ts) |
| `@easy-flashcards/categories/v1` | every custom `Category`; never the built-in ones ([ADR-0012](docs/architecture/decisions/0012-custom-categories-third-storage-key.md)) | [src/storage/categoriesStorage.ts](src/storage/categoriesStorage.ts) |
| `@easy-flashcards/settings/v1` | the language the user chose, `{ language: string \| null }` — a registered language code, or `null` for the device's ([ADR-0021](docs/architecture/decisions/0021-settings-screen-language-choice-and-tip-purchase.md)); loaded and saved by `I18nProvider`, not by `DecksContext` | [src/storage/settingsStorage.ts](src/storage/settingsStorage.ts) |
| `@easy-flashcards/identity/v1` | the secret that proves this device published a community deck, `{ authorUuid: string }` ([ADR-0022](docs/architecture/decisions/0022-community-decks-shared-through-github-and-a-worker.md)); created on the first share by `src/services/identity.ts`, loaded by no provider, never published — losing it loses the right to update what was shared | [src/storage/identityStorage.ts](src/storage/identityStorage.ts) |
| `@easy-flashcards/deck-lists/v1` | one object, `{ allVisible: boolean, lists: DeckList[] }` — whether the All button is shown, and every deck list with its chosen `deckIds` and `categoryIds` and its `visible` flag; never which list is active ([ADR-0026](docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md), [ADR-0004](docs/architecture/decisions/0004-versioned-defensive-storage.md) Amendment 7); loaded and saved by `DecksContext` with the first three keys | [src/storage/deckListsStorage.ts](src/storage/deckListsStorage.ts) |

- **A deck's files are not a key.** Zip packages added no key and changed no stored shape. Their
  files live in `<DocumentDirectoryPath>/deck-files/<deckId>/`, owned by
  [src/services/deckFiles.ts](src/services/deckFiles.ts), not by `src/storage/`. At launch, only
  after every key has loaded successfully, a sweep removes staging folders and any folder whose
  name is not a loaded deck's id; after a failed load nothing is swept
  ([ADR-0023](docs/architecture/decisions/0023-deck-packages-zip-import-export-and-deck-files.md),
  [ADR-0004](docs/architecture/decisions/0004-versioned-defensive-storage.md) Amendment 6).

- **Decks and sessions are on `/v2`; categories stayed on `/v1`.** The `/v1` decks and sessions
  keys are orphaned: nothing reads, converts or deletes them, so upgrading showed an empty library
  and the old data stays on the device. The owner waived the conversion step for this greenfield
  app; it is not a precedent, and the next new key converts its old one again
  ([ADR-0015](docs/architecture/decisions/0015-answers-carry-a-timestamp-under-v2-keys.md),
  [ADR-0004](docs/architecture/decisions/0004-versioned-defensive-storage.md) Amendment 4). Do
  not read or delete the `/v1` keys without an ADR.

- **Reads are defensive and never throw on bad data.** Each loader drops rows it cannot make sense
  of and fills in defaults for missing timestamps, and a corrupt key reads as `[]` — the deck-lists
  key as `{ allVisible: true, lists: [] }` — because the
  alternative is an app that will not start after one corrupt write
  ([ADR-0004](docs/architecture/decisions/0004-versioned-defensive-storage.md)). A result with no
  finite `answeredAt` reads as its session's `startedAt`, so a damaged answer lands at its
  session's start rather than in every timeframe (ADR-0015). The deck-lists loader keeps a deck or
  category id that names nothing, because it reads only its own key; display ignores it, and it
  leaves the list only when that list is next saved (ADR-0026).
- **Nothing is saved after a failed load.** If loading rejects, the store starts empty with `error`
  set, and the save effect stays off for that run so the empty state cannot overwrite the stored
  data ([ADR-0004](docs/architecture/decisions/0004-versioned-defensive-storage.md) Amendment 2).
  Every key is loaded together, so any one failing — the categories and deck-lists keys included — blocks saving
  all of them.
- **The `/v1` suffix is the migration mechanism.** A shape change that the normaliser cannot absorb
  takes a new key, with the old one read once and converted. Do not change what `/v1` means. A new
  field whose default is the *true* value for every older record stays under `/v1`
  ([ADR-0004](docs/architecture/decisions/0004-versioned-defensive-storage.md) Amendment 1) — but
  still needs an ADR and approval, and an older build reading it loses it on its first save.
- Every key `DecksContext` owns is loaded together and written together, whole — an array each, and
  the deck-lists key's one object — by one `useEffect` each in
  `DecksContext`. There is
  no partial write and no write queue, and a failed write is swallowed deliberately so it cannot
  break a running session. Each key is its own `setItem`, so one can fail while another lands,
  which leaves the stored counters and answer log disagreeing until a later save succeeds.
- Adding a key means a new module in `src/storage/`, a row in this table, its load and save in
  `DecksContext`, and an entry in the overview's persistence section. It needs an ADR and approval
  (see *What to ask before doing*). Say so in your report.

### Strings and formatting

- **UI text is a catalogue message
  ([ADR-0020](docs/architecture/decisions/0020-ui-text-translated-through-typed-catalogue.md)).**
  Every user-facing text the app had when the migration landed is in `src/locales/`. Text you add
  or change — labels, alerts, accessibility labels and hints — is a catalogue message looked up
  with `useT()`, or with a `Translator` passed to pure code, never a literal in a component;
  follow ADR-0020's key naming rules. A message goes into the area file of the screen or component
  that shows it, and into `src/locales/en/common.ts` only when several areas show the same words.
  A whole sentence is one message with placeholders; never join translated fragments. User data,
  deck-file keys, file-format names and identifiers are never translated; ADR-0020 lists them. No
  translation library is used; adding one still needs asking.
- **`npm run lint` guards against new literals, with blind spots.** An ESLint
  `no-restricted-syntax` override in [.eslintrc.js](.eslintrc.js), for `src/screens/`,
  `src/components/` and `src/navigation/` only, rejects JSX text with letters, and a string or
  template literal with letters given to a text prop or object key (`title`, `label`, `message`,
  `accessibilityLabel`, `accessibilityHint`, `placeholder` and a few more — the list is in the
  file) or to `Alert.alert`, directly or through up to two levels of `?:` / `&&` / `||` / `??`. It
  does **not** see a string built by concatenation, text built by a helper function, a literal
  passed as a plain function argument, or anything in `src/utils/`, `src/services/` or
  `src/state/`. A clean lint is a net, not proof.
- Dates shown to the user go through `formatDate` in [src/utils/stats.ts](src/utils/stats.ts),
  which takes `t`, uses the device locale and returns the catalogue's *never* text
  (`answers.dates.never`) for a null timestamp; `formatShortDate` is its month-and-day form. Rates
  go through `formatRate`, which returns `'--'` when nothing has been reviewed. Use them rather
  than formatting inline — a bare `0%` and "never reviewed" mean different things and the app
  distinguishes them. Dates and numbers keep the device's regional format even when the text
  falls back to English.
- Timestamps are `Date.now()` numbers everywhere, in state and in storage. Do not store a
  `Date` or an ISO string.

## Definition of done

Before claiming a task is complete:

1. Types check: `npm run typecheck`
2. Lint passes: `npm run lint`
3. Tests pass: `npm test`
4. The Android app **builds**, if your change could affect it: `cd android && ./gradlew assembleDebug`.
   A change confined to `src/utils/` does not need it; anything touching native modules, the
   dependency list, or `android/` does.
5. **Behaviour verified on a device, if one is attached.** `adb devices` settles it. If one is
   listed, run the app and check the behaviour you changed, and say what you observed. If none is,
   say that instead — and never report a UI behaviour as observed when it was only compiled.
6. New logic has at least one test, where it is testable. Pure logic in `src/utils/` always is.
   See *Known gaps* for what currently is not.

Steps 4 and 5 are conditional on purpose. Whether a device is plugged in is a property of the
machine, not of the change, so making them unconditional would leave the definition of done
unsatisfiable half the time — and a gate that cannot be met gets ignored rather than met. Steps 1
to 3 are unconditional, fast, and catch most of what breaks here.

All six are properties of the **change**, not of each agent's turn. Across a multi-agent run the
gate is run **once**, over the integrated change, by whoever the task brief names — and the brief
has to name someone. [.github/agents/orchestrator.agent.md](.github/agents/orchestrator.agent.md)
owns that rule; it is there to stop the suite being run twice for one change, not to let anyone
skip it.

### Running the toolchain

```bash
cd /c/git/easy-flashcards && npm run typecheck && npm run lint && npm test
```

- **Always prefix with `cd /c/git/easy-flashcards &&`.** A leftover `cd` makes the command fail in
  a way a grep-filtered pipeline reports as success. Treat empty output as suspicious, not as a
  pass.
- **`npm install` needs `--legacy-peer-deps` here.** The React Native and React versions in
  `package.json` sit outside some transitive peer ranges, and a plain `npm install` fails on peer
  resolution rather than on anything real.
- Gradle needs the Android SDK path, and **`android/local.properties` is git-ignored** — it exists
  on this machine and does not exist in a fresh clone. A build that reports "SDK location not
  found" is missing that file, not broken; write it with `sdk.dir=C:\\Users\\<user>\\AppData\\Local\\Android\\Sdk`.
- **`adb` is not on `PATH`.** Use `"$HOME/AppData/Local/Android/Sdk/platform-tools/adb.exe"`.
- **A debug APK contains no JS bundle.** Installing one and launching it without Metro, or without
  `adb reverse tcp:8081 tcp:8081`, gives "Unable to load script" — which reads like a build failure
  and is not one. For a standalone install, `cd android && ./gradlew assembleRelease` produces
  `android/app/build/outputs/apk/release/app-release.apk` with the bundle inside. It takes a long
  time. It is signed with the debug keystore, so `adb install -r` upgrades in place and keeps the
  user's decks.

## Dependency traps

These are not preferences. Each one cost a session.

- **`react-native-render-html` does not work on this React version** and must not be reintroduced.
  It sets `defaultProps` on function components, which React 19 ignores, so it fails at render
  rather than at install. The replacement is this repo's own parser and renderer —
  [ADR-0001](docs/architecture/decisions/0001-own-the-html-renderer.md). That parser **drops the
  contents of `<style>`, `<script>`, `<head>` and `<title>`**, and `RichText` shows an `<img>` as
  its `alt` text, else `common.richText.imagePlaceholder` (`[image]`), so a card of a deck with
  files reads differently in a list than on the Study screen (ADR-0001 Amendment 1).
- **`react-native-document-picker` is deprecated.** The successor is
  `@react-native-documents/picker`, which is what `src/services/` uses. Its API is not the old
  one; do not port a snippet across.
- **The picker returns a `content://` URI, not a path.** Reading it needs
  `@dr.pogodin/react-native-fs`, and [src/utils/fileUri.ts](src/utils/fileUri.ts) exists for the
  percent-decoding that step needs. Do not hand a `content://` URI to something expecting a path.
- **`react-native-svg` works, but has four traps**
  ([ADR-0018](docs/architecture/decisions/0018-react-native-svg-draws-charts.md)):
  - **No SVG filters** (`Filter`, `Fe*`). On Android they rasterise through RenderScript,
    deprecated since API 31. A shadow is a wider, translucent underlay stroke.
  - **No SVG `Text` for anything the user reads.** It ignores the system font scale. Labels are
    React Native `Text` positioned from the geometry's coordinates.
  - **Jest cannot load it as configured.** `@react-native/jest-preset`'s `transformIgnorePatterns`
    does not exempt `react-native-svg`, so a future component test that imports a chart needs the
    pattern widened and the package mocked. Nothing imports a component in a test today.
  - **npm will not warn about it on a React Native upgrade.** Its peer ranges are `*`; check its
    supported React Native versions by hand. It is native: installing or upgrading it needs a
    native rebuild, not a Metro reload.
- **`react-native-get-random-values` is native**, so installing it needs a native rebuild, not a
  Metro reload, and it must be imported before `uuid` is called (`src/services/identity.ts` does).
  Do not pass an `AbortController` signal to `fetch`: its type clashes with React Native's, which
  is why `src/services/communityDecks.ts` times out with `Promise.race`.
- **`react-native-iap` is native and cannot be tried from a sideloaded build.** Installing or
  upgrading it (and `react-native-nitro-modules`) needs a native rebuild, not a Metro reload. A
  purchase works only once the `tip_coffee` product exists in the Play Console and the app is
  installed from Play (an internal test track will do); until then `buyCoffee()` resolves
  `'unavailable'`. Only `src/services/tipJar.ts` imports it, so Jest never loads it
  ([ADR-0021](docs/architecture/decisions/0021-settings-screen-language-choice-and-tip-purchase.md)).
- **`react-native-webview` is the 17 line, which is New Architecture only**
  ([ADR-0024](docs/architecture/decisions/0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md)
  Amendment 1). npm's `latest` tag pointed at the older 14 line when it was installed; 17 needs
  React Native 0.80 or later, and its Android build fails with `newArchEnabled` false. Its peer
  ranges are `*`, so npm will not warn on a React Native upgrade: check its supported versions by
  hand. It is native: installing or upgrading it needs a native rebuild, not a Metro reload. Only
  `src/components/WebCardFace.tsx` and `src/components/ImageViewer.tsx` import it — never
  `src/utils/`, which Jest loads — and the page script it runs cannot be tested under Jest.
- **`fflate` resolves to a different build in each place.** Jest loads its Node build, while Metro
  and the Worker's bundler (no `node` condition) take the browser build. Its plain `inflateSync`
  into a fixed buffer drops overflow silently and its `unzipSync` reports no encryption flag, which
  is why `src/utils/zipArchive.ts` reads the central directory itself and inflates with streaming
  `Inflate` (ADR-0023 Amendment 1). Import it only there.
- **Translation has three platform traps**
  ([ADR-0020](docs/architecture/decisions/0020-ui-text-translated-through-typed-catalogue.md)
  and its Amendments 1 and 3):
  - **Hermes has no `Intl.PluralRules`.** That is why each language supplies its own plural rule
    function, and why the mainstream i18n libraries would need a polyfill here. Do not call
    `Intl.PluralRules`; `Intl.DateTimeFormat`, `Intl.NumberFormat` and `localeCompare` do work.
  - **Android's per-app `en-XA` pseudo-locale is ignored by the test phone.** Setting it with
    `adb shell cmd locale set-app-locales <applicationId> --locales en-XA` (the `applicationId` in
    [android/app/build.gradle](android/app/build.gradle)) left the app on `en-US` on the Samsung
    test phone, so the shipped pseudo-language cannot be selected there that
    way. A per-app `de-DE` does reach the app — it is what
    `Intl.DateTimeFormat().resolvedOptions().locale` returns after a relaunch. To see the
    pseudo-language on that phone, build with the pseudo-language's `code` in
    `src/locales/index.ts` temporarily changed to `de`, set the app's locale to `de-DE`, then
    revert the code and restore the app locale with `--locales ""`.
  - **`I18nManager.allowRTL` and `forceRTL` act on the next launch, not this one.** On Android
    they write a preference that React Native reads when it creates the root view, so the first
    launch on a right-to-left device can still be mirrored once, with
    `I18nManager.getConstants().isRTL` cached `true` for that run; do not branch on it. Checking
    the unmirrored layout needs a second cold start, and clearing the app's data resets the
    preference. Only `android:supportsRtl="false"` holds from the first launch, and that needs
    asking.

## Known gaps

Recorded here so they are not rediscovered as surprises. The full list, with reasoning, is in
[docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) §8.

- **No component tests.** `react-test-renderer` is a dev dependency and nothing uses it; there is
  no `@testing-library/react-native`. The suite covers `src/utils/`, the reducer and the storage
  loaders, and nothing renders. A screen, a component, or the wiring in `DecksContext.tsx` can
  therefore break without any test failing. Adding a component-test setup is a dependency change —
  ask first.
- **Some menu entries were placeholders.** *Settings* was one and now opens the Settings screen
  ([ADR-0021](docs/architecture/decisions/0021-settings-screen-language-choice-and-tip-purchase.md));
  its privacy policy and terms links are placeholders in
  [src/utils/appLinks.ts](src/utils/appLinks.ts), and *Buy me a coffee* is unavailable until the
  `tip_coffee` product exists in the Play Console and the app is installed from Play. *Add deck
  manually* was one and now opens the New deck screen
  ([ADR-0011](docs/architecture/decisions/0011-deck-editing-is-one-action.md) Amendment 4). The
  Header toolbar's **Filter button**, a stub on the Decks and Learn screens, was removed rather
  than built ([ADR-0014](docs/architecture/decisions/0014-deck-belongs-to-one-category.md)
  Amendment 7), and is back, built, on the Decks, Learn and Statistics screens, between the Search
  button and the App menu, where it opens the Deck list area (ADR-0014 Amendment 10,
  [ADR-0026](docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)). There is no Import format
  menu: **Import deck from file** opens the picker directly; a zip is recognised by its first
  bytes, and otherwise `detectDeckFormat` chooses CSV or JSON from the file's content
  ([ADR-0017](docs/architecture/decisions/0017-deck-import-reads-exported-formats.md) Amendments 1
  and 5). CSV, JSON and a zip package are the only formats; the XML and JSONL placeholders were
  removed and are not to come back as stubs (ADR-0017).
- **Categories are add-and-delete only, and only the deck form assigns them** — the Category
  field of the Edit deck screen, and of the New deck screen when a deck is created by hand
  (ADR-0014 Amendment 5) — apart
  from an import, CSV or JSON, which keeps the file's category reference when it resolves on this
  device. A custom category cannot be edited. A deck's category shows on its Deck card, its sessions'
  Session cards, the titles of their Deck options menu and Session options menu sheets, the
  Category field of the Edit deck and New deck screens, its Deck stats card on the Statistics
  screen and the Category pill of its Deck identity row on the Deck statistics screen
  (ADR-0014 Amendment 6), and nowhere
  else; the New list and Edit list screens' **Category and deck list** shows every category, each
  that has decks with its deck count and followed by its decks
  ([ADR-0026](docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md)
  Amendment 1). Only the Community decks screen groups by category, and what it groups is the
  community's decks, by the category each download would get, with a deck count on its own tiles
  (ADR-0014 Amendment 9). The user's own decks are filtered by category only through a **deck
  list** that chooses the category, on the Decks, Learn and Statistics screens
  ([ADR-0026](docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md),
  ADR-0014 Amendment 10); a list cannot choose *no category*. A deck count on the Categories tab's
  tiles and a per-category aggregation in Statistics are deliberate follow-ups
  ([ADR-0014](docs/architecture/decisions/0014-deck-belongs-to-one-category.md) *Not decided
  here*, Amendments 1, 2, 9 and 10). An export writes the category reference as the `# category:`
  comment line in CSV and as the `category` string in JSON, never as a CSV column. Both importers
  read it back and the reducer resolves it, a custom category by its id or, ignoring case, its
  name on this device; a built-in is never matched by its display name, and no category is ever
  created from a file (ADR-0014 Amendments 3 and 8,
  [ADR-0016](docs/architecture/decisions/0016-deck-export-file-formats.md),
  [ADR-0017](docs/architecture/decisions/0017-deck-import-reads-exported-formats.md),
  [ADR-0019](docs/architecture/decisions/0019-deck-file-format-version-2.md)). Category icons
  render on Android only. On iOS (never built) the icon would be
  blank but a Category square or tile still paints the category's colour, so a categorised deck
  would show a coloured square with no glyph, not look uncategorised.
- **Translation covers the text, not everything around it**
  ([ADR-0020](docs/architecture/decisions/0020-ui-text-translated-through-typed-catalogue.md)).
  Which languages exist is the registry in [src/locales/index.ts](src/locales/index.ts). **The
  translations are machine-written and not reviewed by native speakers**; Portuguese is Brazilian
  wording registered as `pt`, and French, Spanish, Italian and Portuguese have no CLDR `many` form
  for exact millions, deliberately. **Right-to-left text is shown, but the layout is never
  mirrored** (ADR-0020 Amendment 3): `keepLayoutLeftToRight()` in
  [src/services/deviceLocale.ts](src/services/deviceLocale.ts), called from `index.js`, and
  `direction="ltr"` on the `NavigationContainer` keep it left-to-right — except that **the first
  launch on a right-to-left device can still be laid out right-to-left once**, because React
  Native reads those settings when it creates the root view. Only `android:supportsRtl="false"` in
  the manifest would close that, and it has not been approved. The hand-drawn icons, the Study
  screen's swipe direction and the Learn screen's Session card swipe (**Swipe to clear** and
  **Swipe to discard**) assume left-to-right. The
  language is chosen on the Settings screen,
  stored, and applied at once (ADR-0020 Amendment 4); the device's language is the default,
  read once when `I18nProvider` mounts, so a device-language change made while the app runs is
  followed only after a restart. **The migrated UI has not been seen on a device in any
  language yet**, English, the pseudo-language and every translation included. Still English in
  every language: the error detail native code supplies (storage, the picker, the file system),
  the *Export failed* alert's message when the export error carries one, the sample deck, and the
  Android app name. Dates and numbers keep the device's regional format whatever the text
  language, and percentages are not localised.
- **Zip packages have not been seen running.** No device was attached when they landed: no zip
  was imported, studied, exported, shared or downloaded on a phone, the folder move and the
  import limits are unmeasured there, and the WebView flip technique — a WebView inside each
  face's `Animated.View` — was built without the device spike ADR-0024 asked for, so the owner's
  "flips exactly like every other card" requirement is unconfirmed. The Worker's `POST /package`
  has not been deployed: its CPU time on the Free plan, the `sha` lookup against a live GitHub
  response and React Native's `file://` multipart upload are all unverified
  ([ADR-0023](docs/architecture/decisions/0023-deck-packages-zip-import-export-and-deck-files.md),
  [ADR-0024](docs/architecture/decisions/0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md),
  [ADR-0025](docs/architecture/decisions/0025-community-deck-packages.md), each Amendment 1).
  The Flip card's **Zoom button** and the **Image viewer** it opens landed without a device too:
  pinch zoom with JavaScript off, the button's overlay beside tap-to-flip and the swipes, and a
  screen reader's reach to both buttons are unobserved (ADR-0024 Amendment 3,
  [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) §8).
- **Deck lists have not been seen running, and their wiring is untested.** No device was attached
  when they landed. `src/utils/deckLists.ts`, the reducer's list actions and the loader are
  tested; the Filter button, the Deck list area, the Manage lists dialog, the New list and Edit
  list screens, the filtering of the Decks, Learn and Statistics screens and the key's load and
  save in `DecksContext.tsx` are not. Known, accepted differences: under All the Statistics
  screen's `Sessions` tile still counts a session whose deck is gone, under a list it cannot; Learn's
  bulk actions act on sessions the list hides; and a deck added while a list is active may not
  show on the Decks screen until the filter is removed
  ([ADR-0026](docs/architecture/decisions/0026-deck-lists-filter-decks-learn-statistics.md),
  [ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) §8).

## What to ask before doing

- Adding a new third-party dependency, or upgrading one. This is a small dependency list on
  purpose, and two of the entries on it exist because the obvious library did not work.
- Adding a new Android permission or anything to `AndroidManifest.xml`. **A dependency can do this
  without the source manifest changing**, and approving the dependency is not approving the
  permissions it merges in. Check the merged manifest when a native dependency lands.
- Introducing a new architectural pattern not described above, or contradicting an active ADR —
  adding a second store, a navigation library, a styling system, or an i18n framework all qualify.
  For translation that means a language library and mirroring the layout for right-to-left text,
  which need asking, as do another
  right-to-left language, such as Hebrew or Persian, and setting `android:supportsRtl="false"` in
  the manifest (ADR-0020 Amendment 3). A stored language choice and the in-app picker were
  approved and are ADR-0021's. **Adding a left-to-right language does not**: it is one
  module under `src/locales/`, typed as the full catalogue with its own plural rule, plus its entry
  in `src/locales/index.ts` and its name in `LANGUAGE_NAMES` there (ADR-0020).
  The WebView rendering pattern was approved by the owner and is ADR-0024's, for the Study
  screen's card faces of a deck with files and, as its one exception, the script-free Image viewer
  that zooms the images of the face on screen (Amendment 3); using a WebView anywhere else, or
  letting one load a URL or run script in the Image viewer, still needs asking, as does any
  permission a dependency merges in.
- Changing a storage key, its shape, or what `/v1` means. This is the one class of mistake here
  that the user cannot recover from: it loses their decks and their history rather than failing a
  build.

These do not need approval, but do need to be called out in your report because their blast radius
is wider than the diff looks:

- Changing the `DecksContextValue` shape. Every screen consumes it.
- Changing a `src/utils/stats.ts` signature. Every screen imports it, as do the navigator, some
  components, and the tests — search for its importers before changing one.
- Changing `theme.ts`. Nearly every component and screen imports it, and there is no second source
  of styling. `src/utils/categories.ts` and the categories loader import it too: a default
  category's colour is its position in `categoryPalette`, so reordering the palette recolours the
  defaults.

## Memory

Repository memory lives at `/memories/repo/easy-flashcards.md`. It is a short log of traps this
codebase has already cost someone a session: the React 19 `defaultProps` failure, the document
picker replacement, the SDK and `adb` paths, and the release-build route to a standalone install.
Read it **before** starting, and append a short note when you learn something that would have saved
you time.
