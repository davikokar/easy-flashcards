# ADR-0023: A deck can be imported from a zip package, its supporting files are kept per deck in the app's private files directory, and such a deck is exported back as a zip

- Status: Active
- Date: 2026-11-28
- Decision makers: Project owner (approved zip import and its limits, private file storage, zip-only
  export for a deck with files, and `fflate`), Planner
- Recorded ahead of the work it governs.

## Context

The owner asked for a deck to be importable from a **zip file** holding the deck's JSON file — the
same structure as the version 2 JSON the app already reads — together with **supporting files**:
SVG, PNG and JPEG images and CSS, so that cards can use richer HTML than the app's own renderer
shows. The example the owner supplied, `flags.zip`, is one JSON file (271 cards, each answer an
`<img src='images/<flag>.svg' width='90%' />`) beside 271 SVG files in an `images/` folder, about
2 MB of SVG in all, the largest about 180 KB. Its JSON carries `deck_id`, `author_hash`, `title`,
`description`, `category` and `cards`, and **no `format` or `version`**.

What the app does today, and why none of it is enough:

- **Import reads text.** The service copies the picked `content://` file to the cache, reads it as
  UTF-8, and `detectDeckFormat` chooses CSV or JSON from its first character
  ([ADR-0017](0017-deck-import-reads-exported-formats.md) Amendment 1). A zip is binary.
- **Nothing in the dependency list unzips.** `@dr.pogodin/react-native-fs` reads, writes, moves,
  lists and downloads files, but has no archive support.
- **Nothing persisted holds a file.** Everything the app stores is in AsyncStorage, one key per
  module, each written **whole on every state change**
  ([ADR-0004](0004-versioned-defensive-storage.md)). Two megabytes of SVG inside the decks key
  would be rewritten on every answer the user gives, and Android's AsyncStorage is a small SQLite
  database not meant for it. Supporting files therefore need a **new persisted location**, and
  anything that changes what is persisted, or where, needs a record here.
- **The JSON file has a strict reader.** `parseDeckJson` requires `format` and `version`
  ([ADR-0016](0016-deck-export-file-formats.md), ADR-0017), and refuses the example as it is.
- **A zip is untrusted input in a sharper way than a CSV is.** Entry names can climb out of the
  target directory (`../`, absolute paths — "zip slip"), declared sizes can lie, a small archive
  can inflate to gigabytes, and entries can be encrypted or use compression methods nothing here
  reads. All of it arrives on a phone, inflated in the JavaScript heap.
- **Export must not strand the files.** [ADR-0016](0016-deck-export-file-formats.md) exports a
  deck to CSV or JSON; either would drop the files and leave image references pointing nowhere.

How a deck with files is *shown* is a separate decision,
[ADR-0024](0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md); how such a deck is
shared through the community is [ADR-0025](0025-community-deck-packages.md).

## Decision

### Terms

- A **deck package** is a zip file holding one deck file and its supporting files.
- A deck's **deck files** are the supporting files stored for it on the device.
- A **deck with files** is a deck whose deck-files folder exists and holds at least one file. Every
  other deck — including one imported from a zip that held nothing but its JSON — is a deck
  without files, and behaves exactly as decks do today.

In this record **1 MB is 1,048,576 bytes**.

### Picking and recognising a zip

- **Import deck from file** stays the one entry point, from the Add deck menu on the Decks screen.
  The picker's MIME list gains `application/zip` (and `application/x-zip-compressed`, which some
  providers report); the trailing `*/*` stays.
- **A zip is recognised by its first four bytes**, before any text is read: `50 4B 03 04` (a local
  file header), or `50 4B 05 06` (an empty archive, which then fails for having no deck file). The
  file name and MIME type are not consulted, for ADR-0017 Amendment 1's reasons. Any other file
  goes on to `detectDeckFormat` and the CSV and JSON paths, unchanged.
- **The picked file must be at most 25 MB**, checked on the cached copy before it is read.

### Archive rules

Checked by one pure module, `src/utils/deckPackage.ts`, from the archive's central directory
**before anything is inflated**, then again on what inflating actually produces. A rule that fails
rejects the whole file, and nothing is stored.

| Limit | Value |
|---|---|
| The zip file | 25 MB |
| Entries in the central directory, directories and ignored entries included | 2,000 |
| Uncompressed total of the entries extracted | 50 MB |
| Any one extracted entry, uncompressed | 10 MB |
| The deck JSON, uncompressed | 5 MB |
| Any one SVG, uncompressed | 1 MB |

In order:

1. **Unsafe paths reject the file.** Every entry name — ignored ones included — is checked as
   written, with no normalisation first. It is unsafe when it is empty, starts with `/`, has a
   drive prefix such as `C:`, contains `\`, a NUL or another control character, has a segment that
   is exactly `.` or `..`, or has an empty segment (`a//b`; a directory entry's trailing `/` is
   allowed). Two entries with the same path are unsafe too.
2. **Encrypted entries reject the file** (bit 0 of an entry's general-purpose flag), and so does a
   compression method other than stored (0) or deflate (8), which is reported as corrupt.
3. **Ignored entries are skipped without being inflated**: directory entries, any entry with a path
   segment starting with `.` (such as `.DS_Store`), and anything under a first segment
   `__MACOSX`. Archives made by the operating systems' own "compress" commands carry these.
4. **One top-level folder is stripped.** If every remaining entry sits under the same first
   segment, that segment is removed from every path, once. A zip of a folder therefore imports
   like a zip of its contents.
5. **Allowed file types**, by extension, ignoring case: `.json`, `.css`, `.svg`, `.png`, `.jpg`,
   `.jpeg`. **An entry of any other type is skipped and not stored** — no fonts, no GIF, no WebP.
   It does not reject the file; a card that references it counts it as missing (below).
6. **Exactly one deck file.** Of the remaining entries, exactly one may be a `.json`, and it must
   be at the root (no `/` in its path). None at the root is *no deck file*; more than one `.json`
   anywhere is *several deck files*.
7. **Sizes.** The declared sizes are checked against the table first, so a bomb is refused before
   it is inflated; an entry whose inflated size differs from its declared size is corrupt.

Every extracted entry is written as a **regular file**. No symbolic link, permission bit or
timestamp from the archive is honoured.

### The deck file inside

- **It is read by `parseDeckJson`, unchanged**: UTF-8, BOM stripped, `format` and `version`
  required, version 1 or 2 read and a greater one refused — every rule of ADR-0017 and
  [ADR-0019](0019-deck-file-format-version-2.md). The app writes version 2. **The example
  `flags.zip` must gain `format` and `version` to import**; disk import does not become tolerant.
- **`deck_id` and `author_hash` may be present and are ignored**, as every unknown key already is.
  They are what a shared package carries (ADR-0025); a deck imported from disk takes no identity
  from them.
- The deck's name, description and category reference come from the file exactly as for a JSON
  import, and the name falls back to the zip's file name. `sourceFileName` is the zip's name.

### References and missing files

- **A reference** is the `src` of an `<img>` in a card's question or answer, or a `url(…)` in a
  stored CSS file, that is relative: no scheme, not starting with `/` or `#`, and not a `data:`
  URI. A card's reference is resolved against the package root, a CSS reference against its CSS
  file's folder; a query or fragment is dropped, percent-escapes are decoded, and `.` and `..`
  segments are resolved. A reference that climbs above the root resolves to nothing.
- **A missing file does not stop the import.** The deck is added with every file that was present,
  and the success message says how many distinct referenced files were missing — referenced files
  that were absent, of a skipped type, or out of the root. The count is computed once, at import,
  by the pure module.
- Card text is stored exactly as the file has it ([ADR-0001](0001-own-the-html-renderer.md),
  ADR-0017's trim aside). References are not rewritten, so the text stays valid inside the package
  it came from.

### Where the files live

- **`<DocumentDirectoryPath>/deck-files/<deckId>/`**, the app's private files directory on Android,
  holding each stored file at its path in the archive (after the top-level folder rule). It is not
  the cache, which the system may clear, and not shared storage, which needs permissions and is
  visible to other apps. It is cleared with the app's data, like AsyncStorage, and, with
  `android:allowBackup="false"`, is not backed up.
- **One module owns the directory**, `src/storage/deckFilesStorage.ts`, as one module owns each
  AsyncStorage key: staging, committing, reading, listing, removing and sweeping. Nothing else
  builds a `deck-files` path. A deck id is used as a folder name only if it matches
  `^[A-Za-z0-9_-]+$`; ids the app mints always do, and a deck whose stored id does not cannot own
  files.
- **The link is the deck id. `Deck` gains no field, and `@easy-flashcards/decks/v2` keeps its
  shape.** Whether a deck has files is a question asked of the file system, by the deck's id, at
  the moment it matters: when the Study screen loads a deck's faces (which has to read the files
  anyway — ADR-0024), when **Export to file** is chosen, and when **Share to community** is.
  Nothing renders differently in a list. A stored marker was considered and rejected below.
- **Import stages, then commits.**
  1. The archive is checked and inflated, and its files are written to
     `deck-files/pending-<random>/`.
  2. The deck is created by **one `addDeck` dispatch**, as any import is, which returns the deck
     and its minted id.
  3. The staging folder is moved to `deck-files/<deckId>/`.
  4. **If the move fails, the deck is deleted again** with `deleteDeck`, the staging folder is
     removed, and the import fails with *files not saved*. The user never keeps a deck whose files
     silently vanished.
  A zip whose only extracted entry is the deck file stages nothing and creates a deck without
  files.
- **Deleting a deck removes its folder.** The context's `deleteDeck` dispatches as today and then
  removes `deck-files/<deckId>/`, best effort; a failure is swallowed, and the launch sweep removes
  it later. *Reset statistics*, `updateDeck` and every session action leave the files alone.
- **The launch sweep is the backstop.** After **all** keys have loaded successfully, and **before**
  `loaded` is dispatched, the folder is listed and every child is removed that is a `pending-*`
  folder, a plain file, or a folder whose name is not the id of a loaded deck. It runs only after a
  successful load: after a failed one the store starts empty
  ([ADR-0004](0004-versioned-defensive-storage.md) Amendment 2), and sweeping against an empty
  list would delete every deck's files. A sweep that fails is swallowed and never turns into a
  failed load; the next launch tries again. Nothing can be importing while it runs, because
  nothing renders before `loaded`.
- **Editing does not touch the files.** A deck with files is edited on the Edit deck screen like
  any deck; card HTML may be changed, and the files stay as imported, referenced or not. The New
  deck screen never creates files
  ([ADR-0011](0011-deck-editing-is-one-action.md) Amendment 6).

### Export

- **A deck with files exports only as a zip.** **Export to file** on such a deck offers no CSV or
  JSON choice and goes straight to the save dialog, because either text format would drop the
  files. A deck without files exports CSV or JSON exactly as ADR-0016 says.
- **The zip holds `deck.json`** — `serializeDeckJson`'s output, version 2, with no progress and no
  identity (ADR-0016) — **and every file in the deck's folder at its stored path**, CSS included,
  referenced or not. PNG and JPEG entries are stored, everything else deflated. No `deck_id` or
  `author_hash` is written; a package for the community is ADR-0025's.
- **It re-imports in this app**, by every rule above: one JSON at the root, allowed types only,
  safe paths. A Jest test builds a package and reads it back.
- It is saved through ADR-0016's mechanism — a fixed cache name, `easy-flashcards-export.zip`,
  `saveDocuments` with `application/zip` and the title made safe plus `.zip`, then the cache file
  deleted (ADR-0016 Amendment 1).

### Errors

Each failure is a `DeckImportError` code with a catalogue message
([ADR-0020](0020-ui-text-translated-through-typed-catalogue.md),
ADR-0017 Amendment 4): `zipCorrupt` (unreadable archive, unsupported method, size mismatch),
`zipEncrypted`, `zipTooLarge` (any limit in the table, with the limit named only in the English
diagnostic `message`), `zipNoDeckFile`, `zipSeveralDeckFiles`, `zipUnsafePath`, and
`filesNotSaved` (staging or committing failed). A deck file inside that fails `parseDeckJson` uses
that parser's existing codes. The success message gains a whole-sentence plural for the missing
count.

### Code and dependency

- **`fflate`** (MIT, no dependencies, pure JavaScript), approved by the owner, reads and writes the
  archives: `unzipSync` with a `filter` that sees each entry's name and sizes before inflating, and
  `zipSync`. It is imported only by `src/utils/deckPackage.ts`, which imports nothing from `react`
  or `react-native`, so the archive rules, the path rules, reference resolution, the missing count
  and the export builder are all tested in Jest. The Worker imports the same module (ADR-0025).
- The device steps — reading the picked file as bytes, writing staged files, moving, listing,
  deleting, building the export — use `@dr.pogodin/react-native-fs`, already a dependency.
- **Nothing in AsyncStorage changes**: no key, no shape, no new store action, and
  `DecksContextValue` keeps its shape. No Android permission is added.

## Alternatives Considered

- **Embed each file into the card HTML as a `data:` URI at import, and store no files.** No new
  persisted location. Rejected: the decks key is written whole on every change, so every answer
  would rewrite megabytes, and AsyncStorage on Android is a small database not meant for it.
- **Store the files in AsyncStorage under a new key.** Rejected for the same size reasons, and it
  would put binary data through base64 and JSON on every load.
- **A `hasFiles` (or `filesVersion`) field on `Deck`, absorbed by the `decks/v2` normaliser.**
  It would let a list know synchronously which decks have files. Rejected: nothing in a list needs
  to know, and every place that does must read the files anyway. Worse, it can disagree with the
  disk — a downgraded build drops the field on its first save, a delete or a failed move leaves
  one without the other — and a sweep keyed on the field would then delete files of a deck that
  still exists. The deck id is already the one link both sides share. If a later feature needs the
  knowledge synchronously, it can be derived at launch from the sweep's listing without storing
  anything.
- **A native unzip library** (`react-native-zip-archive` and the like). Rejected: another native
  dependency, path handling that is not ours to check, and limits enforced after extraction rather
  than before. `fflate` lets every rule run in tested TypeScript.
- **Keep the zip and inflate entries on demand.** Rejected: every Study screen would re-read and
  re-inflate the archive, and the rules would have to run on every read.
- **Reject the whole zip for any disallowed or system entry.** Rejected: archives made by macOS
  and others routinely carry `__MACOSX/` and `.DS_Store`, and a stray `README.txt` harms nothing
  once skipped. Unsafe paths and encryption still reject the file, because they are the dangerous
  cases.
- **Accept a deck JSON without `format` and `version` inside a zip**, so the example imports as
  is. Rejected by the owner: disk import keeps one strict reader. Community files are read
  tolerantly instead (ADR-0025).
- **Offer CSV or JSON export for a deck with files**, dropping the files. Rejected by the owner: a
  file that silently loses the images is worse than no choice.
- **Store files in the cache directory.** Rejected: the system may clear it.

## Consequences

### Positive

- A deck can carry images and styles, and moves between devices whole, as one zip that this app
  writes and reads.
- Every rule that decides what is safe to extract is pure TypeScript with tests, and the same code
  checks packages in the Worker.
- AsyncStorage is untouched: no key, no shape, no migration, and nothing a user can lose from the
  decks they already have.
- A deck without files behaves exactly as before, everywhere.

### Negative

- **A second persisted location.** The decks key and the deck-files folder can disagree. A save
  that fails after a delete brings a deck back without its files; an app killed in the instant
  between `addDeck` and the move keeps the deck and sweeps its staged files. Either way the deck is
  shown as a deck without files. A corrupt decks key, which reads as `[]` (ADR-0004), now costs the
  files too, at the next launch's sweep.
- **Inflating happens in the JavaScript heap.** A package at the limits means tens of megabytes of
  strings and byte arrays on Hermes and seconds of work with the UI waiting. The limits are a
  guess until measured on a device (*Not decided here*).
- **Importing the same zip twice stores its files twice**, as two decks.
- **The owner's example does not import as supplied**; its JSON needs `format` and `version`.
- **Deck files are invisible to the user**: no screen lists them, and space is reclaimed only by
  deleting the deck.
- **A downgraded build ignores the folder.** It shows a deck with files with no images and may
  print a `<style>`'s text; deleting the deck there leaves the folder until a newer build sweeps
  it.
- CRC checksums are not verified; a damaged entry that inflates to its declared size is stored and
  fails only when shown.

### Not decided here

- **Whether the limits hold on a real device.** The import of a package near 25 MB / 50 MB must be
  timed and its memory watched on the test phone. If it is too slow or runs out of memory, the
  limits are lowered by an amendment, not by a silent change in code.
- **Whether `@dr.pogodin/react-native-fs` can move a directory** on Android. If it cannot, the
  implementer reports it before choosing another commit step; the stage-then-commit order and the
  failure rule above stay.
- Showing which decks have files, listing or cleaning deck files, and progress UI during a long
  import — not asked for.
- iOS, which is not built.

## Amendment 1 — 2026-11-29

Recorded after the work landed, from the code. The decision stands; these details differ from the
text above, or settle what it left open.

- **The archive is read by the app's own code; `fflate` only inflates and writes.** `unzipSync`
  with a `filter` (*Code and dependency*) was not used: its reader reports no encryption flag, and
  `inflateSync` into a fixed buffer drops whatever overflows it without saying so.
  `src/utils/zipArchive.ts` therefore parses the end record and the central directory itself
  (`listZipEntries`: each entry's name as written, declared sizes, method and encryption flag;
  zip64 and multi-disk archives are refused as corrupt; a name that is not valid UTF-8 and lacks
  the UTF-8 flag is read as Latin-1), and inflates only the kept entries with `fflate`'s streaming
  `Inflate`, in 8 KB slices, into a buffer of the declared size, failing as corrupt the moment the
  output would outgrow it or when it ends short (`inflateZipEntries`). It also writes archives
  (`writeZip`, over `zipSync`: PNG and JPEG stored, everything else deflated, a fixed modification
  date) and carries its own UTF-8 and base64 codecs, so it needs no `Buffer`, `TextEncoder` or
  `TextDecoder`. **It is the only file in `src/` that imports `fflate`.** `src/utils/deckPackage.ts`
  holds this record's rules on top of it and imports `zipArchive.ts`, not `fflate`.
- **The rules run as decided, with one addition:** an entry named `Thumbs.db` (any case, in any
  folder) is ignored like `.DS_Store`.
- **The Worker does not import `deckPackage.ts`** (*Code and dependency*). It checks packages with
  `src/utils/communityPackage.ts`, a second implementation of the same archive rules written for
  ADR-0025, so the rules exist twice and already differ in two small ways: `communityPackage.ts`
  also refuses C1 control characters (U+0080 to U+009F) in a name, and does not ignore `Thumbs.db`.
  The app reads a downloaded package with `deckPackage.ts`, under the shared caps
  ([ADR-0025](0025-community-deck-packages.md) Amendment 1).
- **The error codes are the ones named under *Errors*:** `zipCorrupt`, `zipEncrypted`,
  `zipTooLarge`, `zipNoDeckFile`, `zipSeveralDeckFiles`, `zipUnsafePath` and `filesNotSaved`, each
  with a catalogue message under `importExport.importErrors`; the success message's plural is
  `importExport.importAlert.missingFiles`.
- **The deck-files folder is owned by two modules, not by `src/storage/deckFilesStorage.ts`.**
  `src/storage/` is the AsyncStorage boundary, one module per key, and this folder is no key. The
  decisions are pure and tested in `src/utils/deckFilesPaths.ts`: the folder name, the deck-id rule
  (`^[A-Za-z0-9_-]+$`, and never starting with `pending-`, so a deck id cannot name a staging
  folder), the staging folder's name, a stored file's path (an unsafe path names none), and which
  children the sweep removes. The file system work is in `src/services/deckFiles.ts` — stage,
  commit, discard, list, read, delete and sweep — the only module that builds a `deck-files` path.
  `src/services/addDeckWithFiles.ts` is the one place the import order is applied — one `addDeck`,
  then the commit, and `deleteDeck` with *files not saved* when the commit fails — for a picked
  zip and a community download alike.
- **The move is `moveFile` from `@dr.pogodin/react-native-fs`** (*Not decided here*). Its Android
  source calls `File.renameTo`, which renames a folder within one volume, and only when that
  returns `false` falls back to a copy written for a single file. That was read from the library's
  source, not run on a device. An existing folder at the target is removed before the move.
- **Files are written and read as base64 text**, because the library takes and returns bytes only
  that way; the codecs are `zipArchive.ts`'s.
- **The picked zip's size is checked with `stat`** on the cached copy before it is read, and the
  cached copy of a zip is deleted after the read, success or not.
- **Export** is `exportDeckPackage` in `src/services/exportDeck.ts`. The Decks screen asks
  `hasDeckFiles` when **Export to file** is pressed and, for a deck with files, skips the Export
  format menu and goes straight to the save dialog, as decided.
- **Nothing of this record has been observed on a device.** No device was attached when the work
  landed: no zip was picked, imported, studied, exported or deleted on a phone, the move above has
  not run, and the limits are still unmeasured there (*Not decided here*). The gate that ran was
  typecheck, lint, the Jest suite and a debug and release build. The gate run also reported a
  host-side check of the owner's `flags.zip`: with `format` and `version` added to its JSON it read
  as 271 cards and 271 files with none missing, and unmodified it was refused as not a deck file;
  that check is recorded here as reported, not repeated.

## References

- [ADR-0024](0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md) — how a deck with
  files is shown
- [ADR-0025](0025-community-deck-packages.md) — sharing and downloading packages
- [ADR-0001](0001-own-the-html-renderer.md) — card text is HTML (Amendment 1)
- [ADR-0003](0003-single-context-reducer-store.md) — `deleteDeck` and the load sequence
  (Amendment 10)
- [ADR-0004](0004-versioned-defensive-storage.md) — the second persisted location (Amendment 6)
- [ADR-0011](0011-deck-editing-is-one-action.md) — editing a deck with files (Amendment 6)
- [ADR-0016](0016-deck-export-file-formats.md) — export; zip-only for a deck with files
  (Amendment 6)
- [ADR-0017](0017-deck-import-reads-exported-formats.md) — import; zip recognition and the new
  error codes (Amendment 5)
- [ADR-0019](0019-deck-file-format-version-2.md) — the deck file inside a package (Amendment 2)
- [ADR-0020](0020-ui-text-translated-through-typed-catalogue.md) — error and success messages
- [`src/services/importDeck.ts`](../../../src/services/importDeck.ts),
  [`src/services/exportDeck.ts`](../../../src/services/exportDeck.ts),
  [`src/utils/deckImport.ts`](../../../src/utils/deckImport.ts),
  [`src/utils/deckExport.ts`](../../../src/utils/deckExport.ts),
  [`src/state/DecksContext.tsx`](../../../src/state/DecksContext.tsx)
- `src/utils/deckPackage.ts`, `src/storage/deckFilesStorage.ts` — created by the work this record
  governs; the second was built as
  [`src/utils/deckFilesPaths.ts`](../../../src/utils/deckFilesPaths.ts) and
  [`src/services/deckFiles.ts`](../../../src/services/deckFiles.ts) instead (Amendment 1)
- [`src/utils/zipArchive.ts`](../../../src/utils/zipArchive.ts),
  [`src/utils/deckPackage.ts`](../../../src/utils/deckPackage.ts),
  [`src/services/addDeckWithFiles.ts`](../../../src/services/addDeckWithFiles.ts) — the work as it
  landed (Amendment 1)
- [fflate](https://github.com/101arrowz/fflate) — `unzipSync` with `filter`, `zipSync`; as built,
  streaming `Inflate` and `zipSync` (Amendment 1)
- [ARCHITECTURE.md](../ARCHITECTURE.md) — describes the work since it landed (§1, §2, §3, §5, §7,
  §8)
