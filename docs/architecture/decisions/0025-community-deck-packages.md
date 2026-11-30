# ADR-0025: Community deck packages — shared zips under `packages/`, a second Worker endpoint, and a size cap chosen to fit the Workers Free plan

- Status: Active
- Date: 2026-11-28
- Decision makers: Project owner (approved `fflate` in the Worker, the `POST /package` endpoint
  and the `packages/` layout, and ruled out a paid Workers plan), Planner
- Recorded ahead of the work it governs.

## Context

[ADR-0022](0022-community-decks-shared-through-github-and-a-worker.md) shares a deck as one JSON
file, `decks/<deck_id>.json`, in a public GitHub repository, written only by a Cloudflare Worker
that holds the token. [ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md) adds
decks with files, which only a zip can carry. The owner wants those shared and downloadable too.

The forces:

- **The Worker is on the Workers Free plan, and the owner will not upgrade it.** Free gives each
  request about **10 ms of CPU time** (time spent waiting on GitHub does not count) and 128 MB of
  memory. Inflating, parsing, base64-encoding and JSON-encoding all cost CPU, and a multi-megabyte
  body costs it in proportion. Exceeding the budget fails the request.
- **GitHub's contents API** returns a file's content in full only up to 1 MB; between 1 and 100 MB
  only through the raw or object media types. A directory listing returns at most 1,000 entries.
  A write (`PUT`) sends the whole file base64-encoded in a JSON body.
- **The app's listing downloads every listed file** (ADR-0022 §7). A zip in that path would make
  the list cost megabytes per deck.
- **Old apps exist.** They list `decks/` only and POST to the Worker's root URL, and they must keep
  working unchanged.
- **Community files are not all alike.** Files written by the first Worker, files edited by hand in
  the repository, and the owner's own `flags.json` carry no `format` or `version`; the app's
  community reader has never required them.

## Decision

### Layout

- **A shared package is two files**: `packages/<deck_id>.zip`, the package, and
  `packages/<deck_id>.json`, its **manifest**. `decks/` is unchanged and keeps holding decks
  without files.
- **The manifest** is small, public, and what the list reads:

  ```json
  {
    "format": "easy-flashcards-package",
    "version": 1,
    "deck_id": "…",
    "author_hash": "…",
    "title": "Flags of the world",
    "description": "",
    "category": "default_geography",
    "card_count": 271,
    "size": 1987654
  }
  ```

  `category` is a category reference ([ADR-0019](0019-deck-file-format-version-2.md)); `size` is
  the zip's length in bytes. The Worker writes it from the package; the app never sends one.
- **The package** is the zip the app builds for export (ADR-0023: one deck file at the root, the
  files at their stored paths), except that its deck file also carries `deck_id` and
  `author_hash` — the hash, computed on the device; **never `author_uuid`** — and its cards are
  those `buildCommunityPayload` keeps (both sides non-blank). It stays a valid package for disk
  import, which ignores both keys.

### `format` and `version`: written always, required by no community reader

- **Written.** Every file the Worker writes from now on carries them: `decks/*.json` gains
  `"format": "easy-flashcards-deck", "version": 2`, which also makes it an importable deck file;
  a package's deck file carries the same, written by the app; a manifest carries
  `"format": "easy-flashcards-package", "version": 1`.
- **Never required by a community reader.** The app's listing, its download, and the Worker's
  reading of an existing file or a package's deck file all **tolerate** a missing or unknown
  `format` or `version`. A file without them — an old file, a hand-edited one, `flags.json` — must
  never make a listing or a download fail. A reader that does check them may refuse only a
  `format` it recognises with a `version` greater than it reads.
- **Disk import stays strict.** A JSON picked from the device, alone or inside a zip, still needs
  both, as `parseDeckJson` requires ([ADR-0017](0017-deck-import-reads-exported-formats.md),
  ADR-0023). The asymmetry is deliberate: a file on disk is checked by the one parser that defines
  the format, while community data is already checked by the Worker, has history the app does not
  control, and is read by a parser whose job is to show what is there.

### `POST /package`

A second endpoint on the same Worker, at the same address, for decks with files.

- **Request:** `multipart/form-data` with two parts: `meta`, a JSON object
  `{ "deck_id": "…", "author_uuid": "…" }`, and `package`, the zip.
- **Caps:** the package at most **3 MB** (3,145,728 bytes) and its deck file at most **400,000
  bytes** uncompressed, the same figure as the legacy body limit. A request whose declared length
  exceeds the cap plus a small multipart allowance is refused before it is read.
- **Minimal work, in order:**
  1. Read the central directory and apply ADR-0023's archive rules from it — paths, types, entry
     count, declared sizes, one deck file at the root, no encryption — with the shared pure
     module, `src/utils/deckPackage.ts`. Nothing but the deck file is inflated, and **no SVG or CSS
     is inspected on the server**; the app sanitises at render time
     ([ADR-0024](0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md)).
  2. Inflate the deck file only, parse it, and validate it with `communityDeck.ts`'s content rules
     (title, description, category, cards and their limits), tolerating `format` and `version`. If
     it carries `deck_id` or `author_hash`, they must equal `meta`'s `deck_id` and the hash of
     `meta`'s `author_uuid`. **If it carries `author_uuid`, the request is refused**: the secret
     must never reach a public file.
  3. **Ownership across both folders.** If `packages/<deck_id>.json` exists, its `author_hash`
     must match, else `403 not_owner`. If instead `decks/<deck_id>.json` exists, the answer is
     **`409 kind_mismatch`**: one `deck_id` is either a deck or a package, never both.
  4. Write the zip, then the manifest. Base64 for GitHub is made with the runtime's native `Buffer`
     (the Worker gains the `nodejs_compat` compatibility flag), never with a JavaScript loop. The
     existing zip is never downloaded or parsed (see *Not decided here* for how its `sha` is
     found).
- **Responses** follow the legacy endpoint's: `200 { ok, created }`, `400` with a problem code,
  `403 not_owner`, `409` (`conflict`, `existing_file_unreadable`, `kind_mismatch`), `413
  too_large`, `502 github_unavailable`.
- **Writing the zip first** means a manifest never points at a zip that was not written. A zip
  whose manifest write failed is invisible to the list and is replaced on retry; a package with no
  manifest is unclaimed, which costs nothing because `deck_id`s are random version 4 UUIDs.
- **`fflate`** is bundled into the Worker from the repository's dependencies, as
  `communityDeck.ts` already is.

### The legacy endpoint

`POST` to any other path, the root included, is ADR-0022's publish with its request and responses
unchanged, so old apps keep working. Two things change behind it: the file it writes carries
`format` and `version`, and it answers **`409 kind_mismatch`** when `packages/<deck_id>.json`
exists.

### Sharing from the app

- **Share to community on a deck with files** builds the package and POSTs it to `/package`; on a
  deck without files it POSTs the JSON payload as today. `setDeckCommunityId` is still dispatched
  before the request (ADR-0022 §5).
- **Too large is said before anything is sent**: if the package exceeds 3 MB or its deck file
  400,000 bytes, Share to community shows a *too large* message and makes no request. A `413` from
  the Worker shows the same message. `kind_mismatch` gets its own message. Both are
  `CommunityError` codes with catalogue messages
  ([ADR-0020](0020-ui-text-translated-through-typed-catalogue.md)).
- The shared cap is the community's alone. **Importing from disk keeps ADR-0023's larger limits**,
  and exporting a deck to a file has no cap.

### Listing and downloading

- **The list reads two folders**, `decks/` and `packages/`, through the contents API. A folder that
  does not exist yet is empty, not an error. For `packages/` it fetches **manifests only**, and
  lists a manifest only when the same listing has its `<deck_id>.zip`. **No zip is downloaded to
  build the list.** ADR-0022's cap on listed decks applies to the two folders together.
- **A package is downloaded when the user taps Download**: the zip is fetched to the cache with
  `@dr.pogodin/react-native-fs` and goes through **the same import pipeline as a picked zip**,
  under the local import limits — staged files, one `addDeck`, then the commit (ADR-0023).
- **`communityId` is kept only when the manifest's `author_hash` is this device's**, as ADR-0022
  §6 rules for a deck file. Any `deck_id` or `author_hash` inside the zip is ignored on download as
  on disk import.
- Community packages are grouped by category on the Community decks screen exactly as decks are
  ([ADR-0014](0014-deck-belongs-to-one-category.md) Amendment 9), from the manifest's `category`.

### Deployment

**The owner deploys the Worker with `wrangler` before releasing the app that uses it.** Old apps
never see `packages/`, keep using the root endpoint, and read `decks/` files that now carry two
extra keys they already ignore.

## Alternatives Considered

- **Upgrade to Workers Paid** for up to 30 s of CPU, and allow large packages. Ruled out by the
  owner.
- **Inline the files into `decks/<deck_id>.json` as `data:` URIs.** Rejected: one file over 1 MB
  leaves the contents API's normal path, every listing would download every image, and the Worker
  would parse megabytes of JSON on every publish.
- **The Worker unpacks the zip and commits each file.** Rejected: inflating everything costs the
  CPU the Free plan does not have, and a package would become hundreds of commits.
- **The app writes to GitHub directly.** Rejected for ADR-0022's reason: the token would ship in
  the app.
- **Store packages in Cloudflare R2 or elsewhere.** Rejected: a second storage service, account and
  failure mode, where the repository already works and keeps history.
- **One folder for both kinds, told apart by extension.** Rejected: old apps list `decks/` and
  would trip over files that are not decks, and the two-folder layout lets them never see
  packages at all.
- **Sanitise SVG and CSS on the server.** Rejected: CPU the Free plan does not have, and the app
  has to defend itself at render time anyway, because a repository file can be edited without the
  Worker.
- **Require `format` and `version` from community files.** Rejected: existing files lack them, and
  a list that empties because of one missing key helps nobody.

## Consequences

### Positive

- Decks with files are shared and downloaded with the same no-account model and ownership rule as
  decks without.
- Old apps are unaffected, and the list stays cheap: manifests are small, zips are fetched one at a
  time, on demand.
- A package is checked by the same pure rules on the Worker and in the app.
- `decks/*.json` files become importable deck files in their own right.

### Negative

- **The CPU budget is a risk, not a guarantee.** Multipart parsing, the central directory, one
  inflate, one parse and one base64 of up to 3 MB may or may not fit 10 ms. If they do not, the
  publish fails with a server error.
- **3 MB is small.** The owner's 2 MB example fits; a deck with photographs will not, and its
  author learns that only when sharing.
- **The repository grows with every update of a package**, since Git keeps every version of the
  zip. At 3 MB per update it is bounded but not free, and pruning history is manual.
- Listing costs one more request (the second folder) and one request per listed manifest.
- A `deck_id` cannot change kind: a deck shared without files whose files appear later, or the
  reverse, gets `kind_mismatch`.
- The Worker gains a dependency, a compatibility flag and an endpoint to keep working, and its
  GitHub and routing code is still untested (only `publish.ts` is).

### Not decided here

- **The measured CPU cost on Free.** Publish a package at the cap — the owner's example, padded if
  needed — and read the CPU time per request from the Worker's metrics or `wrangler tail`. If it
  does not fit, **the fallback is a smaller cap** (for example 1.5 MB and 200,000 bytes), recorded
  by an amendment; the plan stays Free.
- **How the Worker finds the existing zip's `sha`** for an update without downloading or parsing
  the zip — GitHub's GraphQL object id, the object media type, or the folder listing. Chosen by
  measurement; the rule that the zip is never parsed stands.
- An index file for the list, deleting a shared deck from the app, and abuse limits — still open
  from ADR-0022.

## Amendment 1 — 2026-11-29

Recorded after the work landed, from the code. The decision stands; these details differ from the
text above, or settle what it left open. **None of it has been observed running**: no device was
attached, and this change did not deploy the Worker.

- **`POST /package`, as built** (`worker/src/index.ts`, `worker/src/publishPackage.ts`). The
  request is `multipart/form-data` with **two text fields, `deck_id` and `author_uuid`, and a file
  part, `package`**, which is what the app sends; the `meta` part of the Decision, a JSON object with
  the same two keys, is still accepted and wins when present. A body that is not multipart, cannot
  be parsed, or has no file part is `400 invalid_request`. A declared `Content-Length` over the cap
  plus 64 KB is `413 too_large` before anything is read, and the body is counted as it streams, so
  a chunked upload over that is refused too.
- **The order of the checks.** The two ids must be UUIDs (`400 badDeckId`, `400 badAuthorUuid`);
  then the package passes `validateSharedPackage` — the archive rules from the central directory,
  the deck file inflated alone, parsed and checked — or fails with `413 too_large` for the zip or
  the deck file over its cap and `400` with the problem's name otherwise. Then, unlike the order
  written above, **`decks/<deck_id>.json` is checked before ownership**: if it exists the answer is
  `409 kind_mismatch`, whoever asks. Then an unreadable existing manifest is
  `409 existing_file_unreadable` and another author's is `403 not_owner`. The zip is written, then
  the manifest; a write conflict is `409 conflict`, and a GitHub failure `502 github_unavailable`.
- **The shared rules are `src/utils/communityPackage.ts`, not `src/utils/deckPackage.ts`.** The
  Worker imports `communityPackage.ts`, which implements ADR-0023's archive rules a second time;
  the two copies already differ in small ways
  ([ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md) Amendment 1). Its caps are
  `MAX_SHARED_PACKAGE_BYTES`, 3 MB (3,145,728 bytes), and `MAX_SHARED_DECK_FILE_BYTES`, 400,000
  bytes; every other entry limit is ADR-0023's.
- **How the existing zip's `sha` is found** (*Not decided here*): `sha()` in `worker/src/github.ts`
  asks the contents API with the object media type (`application/vnd.github.object+json`) and cuts
  the sha out of the response text with a regular expression rather than parsing the JSON, so the
  base64 content of a file under 1 MB is never decoded. That the first `"sha"` in that response is
  always the file's own has **not been checked against a live GitHub response**. The zip's bytes
  are base64-encoded with `Buffer` from `node:buffer`, which the `nodejs_compat` compatibility flag
  in `worker/wrangler.toml` provides; the file has no `[limits]` block, which is for paid plans.
- **The legacy endpoint** answers `409 kind_mismatch` when `packages/<deck_id>.json` exists, asked
  before the deck file is read; the deck files it writes carry `format` and `version`.
- **Sharing from the app** (`src/services/shareDeck.ts`). The deck's files are read; with none,
  the JSON payload is posted as before. With files, the package is built — `deck.json` carrying
  `format`, `version`, `deck_id` and `author_hash`, never `author_uuid`, and the files at their
  paths — and **checked on the device by the Worker's own `validateSharedPackage`** before anything
  is sent: over a cap is *too large*, anything else the Worker would refuse is *invalid*.
  `setDeckCommunityId` is dispatched before the request, as decided, but only once that check
  passes, so a deck too large to share is never linked. The zip is written to the cache and sent as
  a `file://` part of a `FormData` (`src/services/communityPackages.ts`), so React Native's network
  layer reads it from disk; the upload times out after **90 seconds**, where every other community
  request keeps 20. That React Native sends such a part correctly to the Worker **has not been
  run**. `FormData` is cast to the request body type, because the Workers types in this project's
  `tsconfig.json` declare a `FormData` that `fetch`'s body type does not accept.
- **Error codes.** `CommunityError` gained `tooLarge`, `kindMismatch` and `packageMismatch`, the
  last for a download that is not what its listing said: a different size, a `deck_id` inside the
  zip that is not the manifest's, or a zip no longer there. The class moved to
  `src/utils/communityTransfer.ts` with `publishErrorCode`, which maps the Worker's answers, so they
  are tested.
- **The listing** reads `decks/` and `packages/` in parallel; one folder failing leaves the
  other's items, and only both failing is an error. ADR-0022's cap of 100 applies to the two
  together, `decks/` first, so packages fill only what room the deck files leave. When one
  `deck_id` is in both folders, which only a hand-edited repository can produce, the package is
  listed.
- **Downloading, a change from the Decision:** a package is read **under the shared caps, not the
  local import limits** — a zip over 3 MB or a deck file over 400,000 bytes is refused — because
  the Worker never accepted anything larger, so a larger one was not written through it. The zip is
  streamed to the cache with `downloadFile` and stopped as soon as it passes the cap or the
  manifest's `size` (15-second connection and 30-second read timeouts), then read by
  `deckPackage.ts`'s `extractDeckPackage` with those caps, `format` and `version` tolerated. It
  then goes through the import pipeline as decided: staged files, one `addDeck`, the commit
  (`addDeckWithFiles`).
- **`communityId` is kept only when both the manifest's and the deck file's `author_hash` are this
  device's** — stricter than the Decision, which names the manifest alone. The new deck's category
  is requested from the manifest's `category`, the reference the Community decks screen grouped it
  by; its name is the deck file's title, else the manifest's.
- **On the Community decks screen** a package's Community deck card shows its size from the
  manifest; while one downloads, its Download button shows a spinner and every Download button is
  disabled. **Share to community** asks for confirmation with a message of its own for a deck with
  files.
- **Still unmeasured and unverified:** the Worker's CPU time per package request on the Free plan
  (*Not decided here*), and everything above on a device or against the deployed Worker.
  `worker/src/index.ts` and `worker/src/github.ts` are still untested; `publishPackage.ts` is tested
  with an in-memory store in `__tests__/communityPackageWorker.test.ts`.

## Amendment 2 — 2026-11-29

Recorded from a Reviewer's findings, each checked against `worker/src/` and the app's code. The
decision stands. None of it has been observed against a deployed Worker.

- **The Worker stores the uploaded zip byte for byte.** `publishPackage` writes exactly the bytes
  it received once `validateSharedPackage` passes. That check, like ADR-0023's import, skips
  directories, dot-files, `__MACOSX/` and files of other types rather than refusing them, so such
  entries are published in the public `packages/<deck_id>.zip` although the app ignores them on
  download. *The package is the zip the app builds for export* holds for what the app sends, not
  for what the Worker accepts.
- **An orphaned zip is claimable, not free.** The zip is written before the manifest, as decided.
  If the manifest write then fails, the zip stays in the public `packages/` folder with no
  manifest, and the next request for that `deck_id` from any author passes the ownership check,
  which reads only the manifest, and replaces it. The `deck_id` of such a zip is unguessable but
  not secret: it is its file name in a public repository. The Decision's "costs nothing" assumed
  it could not be found.
- **The ids.** `publishPackage` lower-cases `deck_id` before building either path, so the stored
  names are lower case whatever the case of the request.
- **Routing.** `/package` is matched after trailing slashes are removed, so `/package/` is the
  package endpoint too; every other path, the root included, is the legacy endpoint. Before
  either, a method other than `POST` is `405 method_not_allowed` and a Worker without its GitHub
  settings is `500 not_configured`.
- **A chunked upload over the cap may answer `400`, not `413`.** The body is counted as it
  streams and the stream fails with the Worker's own `TooLargeError`; the handler answers `413`
  only when that error reaches it. Whether `Response.formData()` passes it through or replaces it
  with its own parsing error, which the handler answers with `400 invalid_request`, is
  **unverified**. A declared `Content-Length` over the cap is `413` either way.
- **The `FormData` cast in the app, corrected.** Amendment 1 says the cast is needed because the
  Workers types in `tsconfig.json` declare a `FormData` that `fetch` does not accept. The comment at
  the cast in `src/services/communityPackages.ts` now gives the established cause: the type
  checker sees `new FormData()` as undici's, from `@types/node`, which Jest's types pull in, not
  React Native's `FormData` that its `BodyInit_` expects.

## References

- [ADR-0022](0022-community-decks-shared-through-github-and-a-worker.md) — the community model this
  extends (Amendment 1)
- [ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md) — packages, archive rules,
  the import pipeline
- [ADR-0024](0024-sandboxed-webview-renders-card-faces-of-decks-with-files.md) — rendering, where
  untrusted SVG and CSS are contained
- [ADR-0019](0019-deck-file-format-version-2.md) — the deck file and the category reference
  (Amendment 2)
- [ADR-0014](0014-deck-belongs-to-one-category.md) — community grouping (Amendment 9)
- [`src/utils/communityDeck.ts`](../../../src/utils/communityDeck.ts),
  [`src/services/communityDecks.ts`](../../../src/services/communityDecks.ts),
  [`src/services/shareDeck.ts`](../../../src/services/shareDeck.ts),
  [`worker/src/index.ts`](../../../worker/src/index.ts),
  [`worker/src/publish.ts`](../../../worker/src/publish.ts),
  [`worker/src/github.ts`](../../../worker/src/github.ts),
  [`worker/wrangler.toml`](../../../worker/wrangler.toml)
- Cloudflare Workers limits (CPU time per plan); GitHub REST contents API (file size and media
  types)
- [ARCHITECTURE.md](../ARCHITECTURE.md) — not yet updated for this record; it will be when the work
  lands
