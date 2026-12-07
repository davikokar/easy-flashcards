# ADR-0024: The card faces of a deck with files are rendered in a sandboxed WebView

- Status: Active
- Date: 2026-11-28
- Decision makers: Project owner (approved `react-native-webview` and the new rendering pattern,
  and set the flip-animation requirement), Planner
- Recorded ahead of the work it governs.

## Context

[ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md) lets a deck carry SVG, PNG and
JPEG images and CSS, and its cards reference them (`<img src='images/fr.svg' width='90%' />`). The
point of the feature is that those cards are **shown** with their images and styles.

Nothing in the app can show them:

- **The in-repo renderer is nested `Text`** ([ADR-0001](0001-own-the-html-renderer.md)). It has no
  `<img>`, no block layout and no CSS, by design: the single-`Text` model is what gives a whole
  card `numberOfLines` and one scrolling block.
- **React Native's `Image` cannot show SVG**, and GIF and WebP need extra native modules.
- **`react-native-svg` must not draw imported content** ([ADR-0018](0018-react-native-svg-draws-charts.md)),
  and the in-repo parser lower-cases tags and attributes, which breaks SVG (`viewBox`,
  `clipPath`).
- **Arbitrary HTML with CSS and SVG needs a browser engine.** On Android that is the system
  WebView, through `react-native-webview`, which the owner approved for this.

A WebView is a browser, and what it is given here is untrusted: card HTML, CSS and SVG from a file
someone else made, possibly downloaded from the community. Left at its defaults it runs
JavaScript, follows links, loads from the network, keeps cookies, DOM storage and a cache, and
takes the touches meant for the card.

The Study screen's card is a `FlipCard`: two absolutely positioned faces, each an `Animated.View`,
rotated about the Y axis over 280 ms on the native driver with the faces swapped at the midpoint;
the user taps it to flip and swipes it to move between cards. **The owner requires that a card of
a deck with files flips exactly as every other card does** — the whole card rotating — and does
not mind how.

## Decision

### Scope

- **Only the Study screen's card faces of a deck with files** — the `FlipCard` question and answer,
  in a study session and in an error review — are rendered in a WebView.
- **Everything else keeps the in-repo parser and `RichText`**: every deck without files, and for
  every deck the Decks, Learn and Statistics lists, search, the Deck statistics screen's card
  previews, the Edit deck and New deck screens, and any other preview. There `<img>` shows its
  `alt` text, or a placeholder when it has none, and `<style>`, `<script>`, `<head>` and `<title>`
  contribute no text (ADR-0001 Amendment 1).
- **`react-native-webview` is imported only from `src/components/`**, by one card-face component.
  No screen, `src/utils/`, `src/state/`, `src/storage/`, `src/services/` or test imports it, so Jest
  never loads it.
- **It is not for charts**, which stay ADR-0018's; ADR-0018 is unchanged. It is never given a URL.

### The page

The page for a face is built by a **pure function in `src/utils/`**, tested in Jest, from the
face's HTML, the deck's CSS, the files the face references, and the theme. In order:

1. **A Content Security Policy `<meta>`** first in `<head>`: nothing from the network or the file
   system, scripts only with a per-page nonce, images only as `data:` URIs, inline styles allowed,
   no frames, fonts, forms, objects, media or base URL. In CSP terms: `default-src 'none'`,
   `script-src 'nonce-…'`, `img-src data:`, `style-src 'unsafe-inline'`, `base-uri 'none'`,
   `form-action 'none'`.
2. **The theme's base CSS**, from `theme.ts` tokens, matching `RichText`'s card text — colour,
   size, line height, centred, transparent background so the card's own surface shows — and
   `img { max-width: 100%; height: auto }`.
3. **The deck's CSS**: every stored `.css` file, in path order, after the base so the deck can
   override it. Each `url(…)` that resolves to a stored image (ADR-0023's resolution, against the
   CSS file's folder) becomes a `data:` URI; any other `url(…)` and every `@import` is removed.
4. **The card HTML is passed as data, never as markup.** It travels as a JSON string literal
   inside the nonce script, escaped so it cannot close the script. The script parses it with
   `DOMParser` — a document that parses but never executes — **sanitises** the result and only then
   moves it into the page's body. The page's own HTML parser never sees card text.
5. **Referenced images are passed as `data:` URIs**: each `<img src>` that resolves to a stored
   file is replaced by that file's `data:` URI, with the MIME type from its extension. Only files
   the face references are read and passed.

**Sanitising** removes `script`, `style`, `link`, `meta`, `base`, `title`, `iframe`, `frame`,
`object`, `embed`, `form` and its controls, `audio`, `video` and `source`; every `on*` attribute;
`srcset`; every `href` (links cannot be followed); and every `src` or `xlink:href` that is not a
`data:` URI after the rewriting above. Styles come from the deck's CSS files and `style`
attributes, not from a `<style>` in a card. The CSP blocks anything the list misses; the list is
there so the CSP is the second line, not the only one. The lists live in `src/utils/` as
constants the page script embeds, so they are tested even though the script itself runs only on a
device.

### The WebView

- **JavaScript on, for the page's own nonce script only**; everything a card brings is blocked by
  the CSP and removed by the sanitiser.
- **File access, DOM storage, the cache and geolocation off**: `allowFileAccess`,
  `allowFileAccessFromFileURLs` and `allowUniversalAccessFromFileURLs` false,
  `domStorageEnabled` false, `cacheEnabled` false with `cacheMode` `LOAD_NO_CACHE`,
  `geolocationEnabled` false; no third-party cookies, mixed content never, media never autoplay.
  `setSupportMultipleWindows` stays at its default `true`: the library's documentation says
  `false` exposes a known iframe escape, and frames are removed and blocked anyway.
- **No navigation.** `onShouldStartLoadWithRequest` allows the initial document and refuses every
  other load.
- **Touches are ignored.** The WebView sits under `pointerEvents="none"` and scrolls nothing
  itself, so tap-to-flip, swipes and the face's `ScrollView` behave as they do for `RichText`.
- **The page reports its height** through `postMessage` after load and whenever its layout
  changes; the face sizes the WebView to it inside its `ScrollView`, so a long face scrolls like a
  `RichText` one. A message that is not a finite positive number is ignored.
- **Text follows the system font scale** through `textZoom`, from the device's font scale.
- **Accessibility.** The WebView is hidden from accessibility; the face carries its text as the
  plain text of its HTML (`htmlToPlainText`, with `alt` text for images), so a screen reader reads
  the same words either way.
- **Fallback.** When the render process is gone (`onRenderProcessGone`), or the deck's files
  cannot be read, the face falls back to `RichText` for the rest of the Study screen's life. A card
  is never blank because the WebView failed.

### The flip

- **Requirement:** a card of a deck with files flips **exactly as every other card**: the whole
  card, chrome and content, rotates about the Y axis with `FlipCard`'s timing, the faces swap at
  the midpoint, and no face is blank, flickers or shows its content late during the flip or when
  moving to the next card.
- **How is decided on a device, by the implementer, after a spike.** The first approach to try is a
  WebView inside each face's `Animated.View`, as `RichText` is today. **The fallback is one
  persistent WebView** kept alive for the Study screen and given each card's content as it comes,
  which may then draw the rotation itself if a rotated native WebView cannot meet the requirement.
  The spike compares screen recordings of a deck with files and a deck without, frame by frame.
  Whatever is chosen is recorded in an amendment.

### Dependency

- `react-native-webview`, approved by the owner. It is native, so installing it needs a native
  rebuild, not a Metro reload. Its peer ranges are `*`, so npm will not warn on a React Native
  upgrade; check its supported versions by hand, as for `react-native-svg`.
- **It must add no Android permission.** Approving the dependency does not approve what it merges;
  the gate checks the merged manifest of the built APK and reports any permission, provider or
  query the library adds to the owner before release.

## Alternatives Considered

- **Extend `RichText` with `Image`.** Rejected: no SVG, no CSS, and it breaks the single-`Text`
  model ADR-0001 rests on.
- **Draw SVG images with `react-native-svg`'s `SvgXml`.** Rejected: ADR-0018 forbids giving it
  imported content, the in-repo parser cannot carry SVG's mixed-case names, and CSS would still not
  apply.
- **`react-native-render-html` or another HTML library.** Rejected: banned by ADR-0001 for React 19,
  and none renders CSS and SVG as a browser does.
- **A WebView for every deck's card faces.** Rejected by the owner: it changes how every existing
  card looks and costs a browser per face where `RichText` already works.
- **A WebView in lists and previews too.** Rejected: dozens of browsers in a scrolling list, and
  `numberOfLines` would no longer apply.
- **Rasterise SVG to PNG at import.** Rejected: needs a native rasteriser, and CSS would still not
  apply.
- **Load the files by `file://` URL with file access on.** Rejected: it opens the app's private
  files to whatever a card does; `data:` URIs give the page exactly the bytes it needs and nothing
  else.
- **Put the card HTML straight into the page source.** Rejected: the page's parser would then see
  untrusted markup before anything sanitised it; passing it as data keeps the CSP and the sanitiser
  both in front of it.

## Consequences

### Positive

- Cards of a deck with files show their images and styles as their author intended, with CSS
  and SVG rendered by the system browser engine.
- Untrusted content is contained twice — a CSP that blocks scripts and every load, and a
  sanitiser in front of it — and the WebView has no file access, storage, cache or navigation.
- Every deck without files, and every list and preview, is unchanged.
- The page builder, CSS rewriting, reference resolution and the sanitiser's lists are pure and
  tested.

### Negative

- **A new native dependency and a new rendering pattern.** "How is a card shown?" now has two
  answers, and which one applies depends on whether the deck has files.
- **The flip technique is not known yet**, and the requirement may cost a persistent WebView and
  more code than a component swap.
- **A WebView per face is heavy.** Mounting, building data URIs and reading files take time and
  memory on every card; a face may appear a moment later than a `RichText` one.
- **The page script cannot be tested in Jest**, which has no `DOMParser`; the sanitiser and the
  height reporting are verified only on a device.
- **Two renderers can disagree.** A card's preview in a list shows alt text where Study shows the
  image, and HTML `RichText` does not support looks different in each.
- `setSupportMultipleWindows` keeps its default; links in cards cannot be followed.
- The system WebView is updated by the Play Store, not by this app, so rendering can change under
  it.

### Not decided here

- **The flip technique** (spike, above), and whether faces are pre-rendered before they are
  needed.
- Caching data URIs between cards of one session; a per-deck CSS cache.
- iOS, which is not built.

## Amendment 1 — 2026-11-29

Recorded after the work landed, from the code and the build. The decision stands. **The flip
spike was not run**: no device was attached, so nothing below has been observed on a phone, and
the technique recorded here is the first approach the Decision names, built and compiled, not
chosen by comparing recordings.

- **The package is `react-native-webview` 17.1.0.** npm's `latest` dist-tag pointed at 14.0.1,
  the older line built for the old architecture; the 17 line (tagged `next` when it was installed)
  supports the New Architecture only and React Native 0.80 or later, and its Android build refuses
  to run with `newArchEnabled` false, which is `true` here. Its peer ranges are `*`, as expected.
- **The merged manifest of the built APK adds no permission from it.** It adds three `<queries>`
  intents — `org.chromium.intent.action.PAY`, `IS_READY_TO_PAY` and `UPDATE_PAYMENT_DETAILS` — and
  a FileProvider, `${applicationId}.fileprovider`, that is not exported. That is this record's
  report to the owner under *Dependency*. The same manifest also carries
  `android.permission.ACCESS_NETWORK_STATE`, which traces to `react-native-iap`'s Google Play
  Billing dependency chain, not to this library.
- **Where the code is.** `src/components/WebCardFace.tsx` is the only importer. The page is built
  by `src/utils/cardDocument.ts` — the CSP, the base CSS from a `CardTheme` of plain values that
  `FlipCard` fills from `theme.ts`, the deck's CSS (`buildDeckStyle`), each face's payload of HTML
  and image `data:` URIs (`buildFacesPayload`), the script-safe JSON, the nonce check, the height
  message and `textZoomForFontScale` — and the face's decisions by `src/utils/cardFaceView.ts`:
  whether to use the WebView, the height clamped to 1–20,000 dp, the five-second wait for a first
  height, and the one load allowed, `about:blank` before the first load ends. Both are tested; the
  page script inside `cardDocument.ts` runs only in the WebView and is not.
- **The sanitiser removes more than the Decision lists**: also `frameset`, `applet`, `track`, and
  SVG's `foreignObject`, `animate` and `set`, and the `ping` attribute; the form controls it names
  are `input`, `button`, `select`, `option`, `optgroup`, `textarea`, `label` and `fieldset`.
- **Data URI budgets.** One face's images may add at most 8 MiB of `data:` URI text, and the
  deck's CSS at most 8 MiB; an image over the budget is left out and its `<img>` removed, and a CSS
  `url(…)` over it becomes `none`. An SVG over 1 MB is never passed. Each image's URI is built once
  per Study screen and reused across its cards — the per-session cache *Not decided here* left
  open — and the deck's CSS is built once per Study screen.
- **The nonce** is a UUID version 4 from `newCommunityDeckId()` in `src/services/identity.ts`,
  whose random source is `react-native-get-random-values`; a new one per face.
  `nonceFromBytes` in `cardDocument.ts` has no caller.
- **The flip as implemented.** Each face is a `WebCardFace` inside its own `Animated.View` and
  `ScrollView`, exactly where `RichText` is for any other deck; `FlipCard`'s whole-card rotation,
  its timing and the midpoint swap are unchanged. **Both faces mount with the card**, so the back
  face's WebView is loaded before the card is flipped to it. `FlipCard` is keyed per card, so every
  card mounts two new WebViews and a face never shows the previous card's page. The Study screen
  reads the deck's files once per mount with `readDeckFiles`, and withholds the `FlipCard` until
  that read has answered, so a card never appears as `RichText` and then changes. A face is blank
  until its page reports a height.
- **Fallback, at two levels.** The whole Study screen falls back to `RichText` for the rest of its
  life when a WebView reports an error (`onError`), its render process is gone, or a page cannot
  be built; a deck whose files cannot be read is shown with `RichText` from the start. One face
  alone falls back when its page has not reported a height within five seconds.
- **Not built: the persistent WebView** the Decision names as the fallback technique.
  `buildRenderCall`, which would feed a kept-alive page, exists and is tested, and has no caller.
- **Assumptions only a device can confirm**, none of them observed:
  - that a native WebView inside an `Animated.View` turns with it under `rotateY`, hides with
    `backfaceVisibility`, and neither flickers nor lags the rotation — the owner's requirement;
  - that the WebView's transparent background shows the card's surface behind the page;
  - that a page reports its height before the user flips, so the back face is not blank;
  - that the initial page loads under `about:blank` on Android, which is the one URL
    `onShouldStartLoadWithRequest` allows — if it loads under another, every face stays blank and
    falls back to `RichText` after five seconds;
  - that `pointerEvents="none"` on the face's wrapper lets taps and swipes reach the card;
  - that `textZoom` follows the system font scale as `RichText` does, and that a screen reader
    reads the wrapper's label, the face's plain text with its images' `alt` text.

## Amendment 2 — 2026-11-29

Recorded from a Reviewer's findings on the design as built, each checked against the code. The
decision stands; this records where the build falls short of it. Nothing here was observed on a
device.

- **A card of a deck with files does not arrive like every other card.** `StudyScreen` keys
  `FlipCard` per card, and `FlipCard` renders both faces, so each new card mounts two new
  `WebCardFace`s. Each is `MIN_FACE_HEIGHT` (1 dp) tall and blank until its page posts a height,
  then jumps to that height. A face whose page has not reported within `FACE_READY_TIMEOUT_MS`
  (five seconds) is replaced by `RichText`. A user who flips before the back face has reported sees
  a blank back face.
- **That does not meet the Decision.** *The flip* requires that no face is blank, flickers or shows
  its content late when moving to the next card. As built, that requirement is not met. **This is
  release-blocking** until the device spike runs and shows otherwise, or the persistent-WebView
  fallback is built.
- **Decision item 5 is not what the code does.** It says only the files a face references are
  read. The Study screen instead reads **every** file of the deck once per mount with
  `readDeckFiles` and indexes them; only the images a face references are then passed to its page,
  as `data:` URIs (`buildFacesPayload`). The cost of reading a whole deck, up to ADR-0023's 50 MB
  extracted limit, is unmeasured.
- **"Any CSS" is not fully honoured.** In the deck's CSS, `buildDeckStyle` turns every `url(…)`
  that does not resolve to a stored image into `none`, `url(#fragment)` included, because
  `resolveFileReference` refuses a reference starting with `#`; the page script does the same to a
  `style` attribute. The sanitiser removes `href` from every element but `<image>`, and an
  `xlink:href` that is not a `data:` URI, so a `<use>` loses its reference. Inline-SVG filters,
  masks and `<use>` that depend on those references therefore do not work. An SVG shown through
  `<img>` is not sanitised and is unaffected; the example `flags.zip`, whose cards use only
  `<img>` of SVG files, `<br>` and `<i>`, and which has no CSS, is unaffected.
- **The unbuilt fallback's helpers were removed.** `buildRenderCall`, `nonceFromBytes` and the page
  script's message listeners, with `window.renderCard`, had no caller and were taken out of
  `src/utils/cardDocument.ts`. The page script now renders the payload it is built with once, and
  a test checks that it listens for no message. Amendment 1's lines on `buildRenderCall` and
  `nonceFromBytes` no longer hold. If the persistent-WebView fallback is built, that code is
  re-added with it.
- **The nonce** comes from `newRandomUuid()` in `src/services/identity.ts`, not
  `newCommunityDeckId()` as Amendment 1 says; both draw on the same random source.

## Amendment 3 — 2026-12-07

Recorded **ahead** of the work it governs. It widens *Scope* by one exception, approved by the
owner: a second, script-free WebView that lets the user zoom into the images of the card face on
screen. The decision stands — card faces of a deck with files are still rendered as the Decision
and Amendments 1 and 2 describe, and nothing about them changes.

### Why an exception

- **The faces cannot zoom.** They sit under `pointerEvents="none"` so that tap-to-flip and the
  swipes between cards keep working (*The WebView*, "Touches are ignored"). A pinch inside a face
  would compete with those gestures, so the faces stay touch-less.
- **Nothing else in the app can show the images.** React Native's `Image` cannot show SVG,
  `react-native-svg` must not draw imported content
  ([ADR-0018](0018-react-native-svg-draws-charts.md)), and `RichText` shows an `<img>` as its `alt`
  text (ADR-0001 Amendment 1). The images are the deck's own SVG, PNG and JPEG files, so the only
  renderer able to show every one of them is the system WebView this record already admits.
- **The owner approved it** as Option A of the plan: a **Zoom button** on the Study screen's Flip
  card opening a full-screen **Image viewer**, a second sandboxed WebView in a `Modal`, showing
  only the images of the face on screen, not its text.

### Scope, as amended

- **`react-native-webview` has exactly two importers**, both in `src/components/`:
  `WebCardFace.tsx`, the card face, and **`ImageViewer.tsx`**, the Image viewer. No other file may
  import it; the rest of *Scope* holds — no screen, `src/utils/`, `src/state/`, `src/storage/`,
  `src/services/` or test imports it, it is not for charts, and it is never given a URL.
- **The Image viewer is the only WebView outside a card face**, and it is for the Study screen of
  a deck with files only. Using a WebView anywhere else still needs asking.

### The viewer's sandbox

Stricter than a face's: it runs no script at all.

- **The page is built by a pure function in `src/utils/`, tested in Jest**, as a face's is. It
  holds the images and nothing else — no card HTML, no card text, no deck CSS — as `<img>`
  elements whose `src` is a `data:` URI, plus the viewer's own fixed CSS.
- **Content Security Policy**: the face's, minus `script-src` — `default-src 'none'`,
  `img-src data:`, `style-src 'unsafe-inline'`, `base-uri 'none'`, `form-action 'none'`. With no
  `script-src`, `default-src 'none'` blocks every script.
- **Only these sources**: `data:image/svg+xml;base64,…`, `data:image/png;base64,…` and
  `data:image/jpeg;base64,…`. The builder drops anything else. An SVG shown through `<img>` runs
  no script and loads nothing, whatever it contains.
- **Only the images the face on screen already resolved**: the `data:` URIs of that face's
  payload as `buildFacesPayload` built them (Amendment 1), so the viewer stays inside the face's
  data URI budget and reads no file of its own. De-duplicated by URI — two references to one file
  show once — and in the order the face first refers to them. Since the payload also resolves a
  `url(…)` in a card's `style` attribute and an SVG `<image>`'s reference, those images are
  offered too.
- **The WebView**: `javaScriptEnabled` false; `allowFileAccess`, `allowFileAccessFromFileURLs` and
  `allowUniversalAccessFromFileURLs` false; `domStorageEnabled` false; `cacheEnabled` false with
  `cacheMode` `LOAD_NO_CACHE`; `geolocationEnabled` false; no third-party cookies; mixed content
  never; `setSupportMultipleWindows` at its default, as for a face.
- **No navigation**: `onShouldStartLoadWithRequest` reuses `allowsFaceRequest` from
  `src/utils/cardFaceView.ts` — the initial document only, never a second load.
- **No messages**: no `onMessage`, so the page gets no `window.ReactNativeWebView` bridge and the
  app reads nothing from it. The viewer needs no height: it fills the `Modal`.
- **Touches and zoom are on only here.** The viewer's WebView takes touches, and the user pinches
  and pans through the WebView's built-in zoom (`setBuiltInZoomControls` and `scalesPageToFit`,
  both `true` by default in the library's reference, `setDisplayZoomControls` `false`). The card
  faces stay touch-less, exactly as before.

### The Zoom button

- **A sibling overlay of the card, outside its `Pressable`**, so tapping it never flips the card
  and the card's tap and swipes never reach it.
- **Shown only when** the Study screen is rendering its faces in WebViews (`shouldRenderInWebView`,
  so not after the screen has fallen back to `RichText`) **and** the face on screen has at least
  one image in its payload. A face with none shows no button.
- **Only the face on screen is offered.** On the question side the viewer shows only the
  question's images, so it never shows the answer side's images before the card is flipped.
- **Opening the viewer records nothing.** It dispatches no action: no answer, no counter, no
  `fixedCardIds`, no session change. It does not flip the card or reveal the answer, so it does not
  enable the answer buttons, and closing it returns to the same card and face. This holds in a
  study session and in an error review alike.
- Its label and hint are catalogue messages ([ADR-0020](0020-ui-text-translated-through-typed-catalogue.md)).
  Its icon is the Designer's choice, drawn from `View`s like every other non-category icon.

### Failure

- **An error or a lost render process closes the viewer** (`onError`, `onRenderProcessGone`). The
  viewer's failure is its own: it does not switch the Study screen's faces to `RichText`, because
  their own WebViews report their own failures (Amendment 1).

### Accepted limitations

- **Inline `<svg>` drawings are not zoomable**: they are markup in the card, not an image file, and
  the viewer shows no card markup. Nor are **background images from the deck's CSS files**, which
  belong to no face's payload.
- **A second copy of the images' data is in memory** while the viewer is open: the page text
  holding the same `data:` URIs as the face's page, up to the face's budget.
- **Nothing here has been observed on a device**, on the same unverified foundation as
  Amendments 1 and 2: that pinch zoom and panning work with JavaScript off, that the initial page
  loads under the one URL `allowsFaceRequest` allows (the library's reference says Android does not
  call `onShouldStartLoadWithRequest` for the first load), that the button's overlay does not
  disturb the flip or the swipes, and that a screen reader reaches the button and the viewer's
  close control.
- Amendment 2's release-blocking finding — faces arriving blank — is unchanged by this amendment.

### Corrections after review — 2026-12-07

Made the same day, after the review of the work as it landed. The decision is unchanged; two
details above were wrong, and two limitations were missing.

- **The background is the theme's, not the page's own.** "The viewer's own fixed CSS" above is its
  layout only: the page builder takes the background colour from its caller, refusing a value that
  is not a safe CSS token, and `ImageViewer.tsx` passes the theme's `colors.background`, so the
  viewer holds no raw colour.
- **Only images the face draws are offered.** The bullet above implied every image in the face's
  payload is offered. It is not: a reference that sits in an element the page script removes
  (`SANITISER_REMOVED_TAGS` — a `<style>` body, a `<link>`, the `src` of a video, audio, source,
  iframe, embed, input or script element, and the rest of that list) is resolved into the payload
  but never drawn, so the viewer skips it. A `style` attribute's `url(…)` and an SVG `<image>`'s
  reference are still offered. The payload itself, the order and the de-duplication are unchanged.
- **Accepted, in addition to the limitations above:**
  - **An image written into the card HTML as a `data:` URI is drawn but cannot be zoomed.** It is
    not a deck file, so it is not among the payload's images; a face whose only images are such
    shows no Zoom button.
  - **An image nested inside a removed element is still offered** — `<video><img src="…"></video>`,
    say — because the reference scan is flat and does not track nesting, so the viewer can show an
    image the face does not draw.

## References

- [ADR-0001](0001-own-the-html-renderer.md) — the in-repo renderer; scope narrowed (Amendment 1)
- [ADR-0018](0018-react-native-svg-draws-charts.md) — unchanged; SVG never draws imported content
- [ADR-0023](0023-deck-packages-zip-import-export-and-deck-files.md) — decks with files, reference
  resolution
- [ADR-0020](0020-ui-text-translated-through-typed-catalogue.md) — the image placeholder is a
  catalogue message
- [`src/components/FlipCard.tsx`](../../../src/components/FlipCard.tsx),
  [`src/components/RichText.tsx`](../../../src/components/RichText.tsx),
  [`src/utils/html.ts`](../../../src/utils/html.ts)
- [react-native-webview](https://github.com/react-native-webview/react-native-webview) — props
  reference (`textZoom`, `onRenderProcessGone`, `setSupportMultipleWindows`, `cacheMode`)
- [`src/components/WebCardFace.tsx`](../../../src/components/WebCardFace.tsx),
  [`src/utils/cardDocument.ts`](../../../src/utils/cardDocument.ts),
  [`src/utils/cardFaceView.ts`](../../../src/utils/cardFaceView.ts),
  [`src/screens/StudyScreen.tsx`](../../../src/screens/StudyScreen.tsx) — the work as it landed
  (Amendment 1)
- [ARCHITECTURE.md](../ARCHITECTURE.md) — describes the work since it landed (§1, §3, §6, §7, §8)
