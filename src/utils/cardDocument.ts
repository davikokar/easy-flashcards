// The page a WebView shows for the card faces of a deck with files (ADR-0024), built as text.
// Pure on purpose, so Jest can import it: no react, no react-native, no DOM. It receives the deck's
// files as bytes; reading them from disk, making the nonce's random bytes and the WebView itself
// belong to the caller. The page script at the bottom runs only in the WebView and has no Jest test.
import {
  DeckFile,
  MAX_SVG_BYTES,
  extractHtmlReferences,
  folderOf,
  resolveFileReference,
} from './deckPackage';
import { bytesToBase64, utf8Decode } from './zipArchive';

const MEBIBYTE = 1048576;

/** Most `data:` URI characters one payload may carry, counted once per distinct reference text. */
export const MAX_FACE_DATA_URI_CHARS = 8 * MEBIBYTE;

/** Most `data:` URI characters the deck's CSS may carry, counted once per `url(...)` rewritten. */
export const MAX_STYLE_DATA_URI_CHARS = 8 * MEBIBYTE;

export const MIN_TEXT_ZOOM = 50;
export const MAX_TEXT_ZOOM = 300;

/** Elements the page script removes from a card's HTML, lower case. ADR-0024 plus SVG's script-like ones. */
export const SANITISER_REMOVED_TAGS: readonly string[] = [
  'script',
  'style',
  'link',
  'meta',
  'base',
  'title',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'select',
  'option',
  'optgroup',
  'textarea',
  'label',
  'fieldset',
  'audio',
  'video',
  'source',
  'track',
  'foreignobject',
  'animate',
  'set',
];

/** Attributes removed from every element, lower case. Every `on*` attribute is removed as well. */
export const SANITISER_REMOVED_ATTRIBUTES: readonly string[] = ['srcset', 'ping'];

/** What the page's `<img>` and CSS may load: a stored file with one of these extensions. */
const IMAGE_MIME_TYPES: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

/**
 * The tokens of `theme.ts` the page's base CSS needs, as plain values so this module stays free of
 * react-native. Colours are CSS colours; sizes are pixels, which are dp on Android.
 */
export interface CardTheme {
  textColor: string;
  mutedTextColor: string;
  codeBackground: string;
  markBackground: string;
  markTextColor: string;
  fontSize: number;
  lineHeight: number;
}

/** One face as the page receives it: the card's HTML as written, and the images it refers to. */
export interface FacePayload {
  html: string;
  /** The trimmed reference text as written in the HTML -> a `data:` URI. Only files that exist. */
  images: Record<string, string>;
}

export interface FacesPayload {
  faces: FacePayload[];
  /** Which face is shown; the others are `display: none`. */
  active: number;
}

/** A deck's files by path, with the `data:` URI of each image made once. Build one per session. */
export interface DeckFileIndex {
  bytesByPath: Map<string, Uint8Array>;
  dataUriByPath: Map<string, string | null>;
}

export function indexDeckFiles(files: readonly DeckFile[]): DeckFileIndex {
  const bytesByPath = new Map<string, Uint8Array>();
  for (const file of files) {
    if (!bytesByPath.has(file.path)) {
      bytesByPath.set(file.path, file.bytes);
    }
  }
  return { bytesByPath, dataUriByPath: new Map() };
}

/** The MIME type of an image file by its extension, ignoring case, or null for any other file. */
export function imageMimeType(path: string): string | null {
  const dot = path.lastIndexOf('.');
  if (dot < 0) {
    return null;
  }
  return IMAGE_MIME_TYPES[path.slice(dot).toLowerCase()] ?? null;
}

/** The `data:` URI of a stored image, or null when it is missing, not an image or an SVG over the cap. */
function imageDataUri(index: DeckFileIndex, path: string): string | null {
  const cached = index.dataUriByPath.get(path);
  if (cached !== undefined) {
    return cached;
  }
  const bytes = index.bytesByPath.get(path);
  const mime = imageMimeType(path);
  let uri: string | null = null;
  if (bytes !== undefined && mime !== null && !(mime === 'image/svg+xml' && bytes.length > MAX_SVG_BYTES)) {
    uri = `data:${mime};base64,${bytesToBase64(bytes)}`;
  }
  index.dataUriByPath.set(path, uri);
  return uri;
}

// ---------------------------------------------------------------------------------------------
// The deck's CSS

const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi;

function rewriteCss(
  css: string,
  baseFolder: string,
  index: DeckFileIndex,
  budget: { remaining: number },
): string {
  return (
    css
      .replace(/^\uFEFF/, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@import[^;{}]*;?/gi, '')
      .replace(CSS_URL, (_match, doubleQuoted?: string, singleQuoted?: string, bare?: string) => {
        const path = resolveFileReference(doubleQuoted ?? singleQuoted ?? bare ?? '', baseFolder);
        const uri = path === null ? null : imageDataUri(index, path);
        if (uri === null || uri.length > budget.remaining) {
          return 'none';
        }
        budget.remaining -= uri.length;
        return `url("${uri}")`;
      })
      // The text goes inside a <style> element; nothing in it may end the element.
      .replace(/<\/style/gi, '<\\/style')
  );
}

/**
 * Every `.css` file of the deck, in path order (plain code-unit order, never a locale's), joined
 * by a newline. A `url(...)` that resolves to a stored image, against its CSS file's folder,
 * becomes a `data:` URI; every other `url(...)`, comment and `@import` is removed. Build it once
 * per deck and pass it to every `buildCardDocument`.
 */
export function buildDeckStyle(index: DeckFileIndex): string {
  const budget = { remaining: MAX_STYLE_DATA_URI_CHARS };
  const cssPaths = [...index.bytesByPath.keys()].filter(path => path.toLowerCase().endsWith('.css'));
  cssPaths.sort();
  return cssPaths
    .map(path =>
      rewriteCss(utf8Decode(index.bytesByPath.get(path) as Uint8Array), folderOf(path), index, budget),
    )
    .join('\n');
}

// ---------------------------------------------------------------------------------------------
// The faces

/**
 * The payload for `faces` (one, or both sides of a card). Each reference in a face's HTML that
 * resolves to a stored image gets its `data:` URI; the HTML itself is not changed, the page script
 * swaps the sources once it has parsed and cleaned it. An image the budget cannot take is left out,
 * and an `<img>` without a URI is removed by the script.
 */
export function buildFacesPayload(
  faces: readonly string[],
  index: DeckFileIndex,
  active: number = 0,
): FacesPayload {
  let remaining = MAX_FACE_DATA_URI_CHARS;
  const built = faces.map(html => {
    const images: Record<string, string> = {};
    for (const reference of extractHtmlReferences(html)) {
      const key = reference.trim();
      if (Object.prototype.hasOwnProperty.call(images, key)) {
        continue;
      }
      const path = resolveFileReference(key);
      const uri = path === null ? null : imageDataUri(index, path);
      if (uri !== null && uri.length <= remaining) {
        remaining -= uri.length;
        images[key] = uri;
      }
    }
    return { html, images };
  });
  const lastFace = Math.max(0, built.length - 1);
  return { faces: built, active: Number.isInteger(active) ? Math.min(Math.max(active, 0), lastFace) : 0 };
}

/**
 * JSON that is safe to write inside an inline `<script>`: `<`, `>`, `&` and the line separators
 * U+2028 and U+2029 are escaped, so card text can neither close the script nor break a string.
 */
export function serializeForScript(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// ---------------------------------------------------------------------------------------------
// The page

const NONCE_PATTERN = /^[0-9A-Za-z+/_=-]{16,}$/;

/** The policy of ADR-0024: nothing from the network or the file system, scripts only with the nonce. */
export function buildContentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    'img-src data:',
    "style-src 'unsafe-inline'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}

const CSS_TOKEN = /^[#A-Za-z0-9 .,%()-]+$/;

function cssToken(value: string): string {
  if (!CSS_TOKEN.test(value)) {
    throw new RangeError(`Not a usable CSS value: ${value}`);
  }
  return value;
}

function cssPixels(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`Not a usable CSS size: ${value}`);
  }
  return `${value}px`;
}

/** The base CSS from the theme: `RichText`'s card text, a transparent page, images that fit. */
export function buildBaseCss(theme: CardTheme): string {
  return [
    'html, body { margin: 0; padding: 0; background: transparent; }',
    `body { color: ${cssToken(theme.textColor)}; font-family: sans-serif; font-size: ${cssPixels(theme.fontSize)}; line-height: ${cssPixels(theme.lineHeight)}; text-align: center; overflow-wrap: anywhere; }`,
    '#card { display: flow-root; }',
    'img { max-width: 100%; height: auto; }',
    `mark { background-color: ${cssToken(theme.markBackground)}; color: ${cssToken(theme.markTextColor)}; }`,
    `code, pre { font-family: monospace; background-color: ${cssToken(theme.codeBackground)}; }`,
    `blockquote { font-style: italic; color: ${cssToken(theme.mutedTextColor)}; }`,
  ].join('\n');
}

export interface CardDocumentInput {
  /** What the page shows; it is rendered once, as the script starts, and the page takes no later input. */
  payload: FacesPayload;
  /** From `buildDeckStyle`, made once per deck. */
  deckStyle: string;
  theme: CardTheme;
  /** A new, unguessable one for every page. */
  nonce: string;
}

/**
 * The whole page. Order matters: the policy meta comes first, then the base CSS, then the deck's
 * CSS so the deck can override the base. The card's HTML appears only inside the JSON payload
 * (`serializeForScript`), never as markup.
 */
export function buildCardDocument(input: CardDocumentInput): string {
  if (!NONCE_PATTERN.test(input.nonce)) {
    throw new RangeError('The nonce is not usable');
  }
  return [
    '<!DOCTYPE html>',
    '<html><head>',
    `<meta http-equiv="Content-Security-Policy" content="${buildContentSecurityPolicy(input.nonce)}">`,
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<style>${buildBaseCss(input.theme)}</style>`,
    `<style>${input.deckStyle}</style>`,
    '</head><body>',
    '<div id="card"></div>',
    `<script nonce="${input.nonce}">${CARD_PAGE_SCRIPT}(${serializeForScript(input.payload)});</script>`,
    '</body></html>',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------
// The Image viewer (ADR-0024 Amendment 3): a second page with no script, holding only images

/** The most the Image viewer's page lets the user zoom in, as a viewport scale. */
export const IMAGE_VIEWER_MAX_SCALE = 5;

/** The only sources the Image viewer shows: an image of a type `imageMimeType` names, as base64. */
const IMAGE_VIEWER_DATA_URI = /^data:image\/(?:svg\+xml|png|jpeg);base64,[A-Za-z0-9+/]*={0,2}$/;

/** The viewer's policy: a face's, without `script-src`, so `default-src 'none'` blocks every script. */
export const IMAGE_VIEWER_CONTENT_SECURITY_POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

/**
 * The distinct images of one face, as `data:` URIs, in the order the face first refers to them: the
 * ones its page received from `buildFacesPayload`, so a face over the budget, with a missing file
 * or with no image gives an empty list. It is what the Zoom button asks, and what the Image viewer
 * shows. References that only sit in an element the page script removes (`SANITISER_REMOVED_TAGS`)
 * are skipped, as the page never draws them; so are the deck's CSS files, which belong to no face.
 * An element nested inside a removed one is still counted, as the scan does not track nesting.
 */
export function faceImageUris(face: FacePayload | undefined): string[] {
  if (face === undefined) {
    return [];
  }
  const distinct = new Set<string>();
  for (const reference of extractHtmlReferences(face.html, SANITISER_REMOVED_TAGS)) {
    const key = reference.trim();
    const uri = Object.prototype.hasOwnProperty.call(face.images, key) ? face.images[key] : undefined;
    if (uri !== undefined && IMAGE_VIEWER_DATA_URI.test(uri)) {
      distinct.add(uri);
    }
  }
  return [...distinct];
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * The Image viewer's page: `imageUris` stacked top to bottom, each as wide as the page at most,
 * on `backgroundColor` (a CSS colour, checked like the theme's; the caller passes the theme's), with
 * a viewport that lets the user pinch up to `IMAGE_VIEWER_MAX_SCALE`. There is no script, and no
 * card text or CSS. A URI that is not a base64 `data:` image of SVG, PNG or JPEG is dropped, and so
 * is a repeat. Null when no image is left, so there is no page. Throws `RangeError` for a
 * `backgroundColor` that is not a usable CSS value.
 */
export function buildImageViewerDocument(
  imageUris: readonly string[],
  backgroundColor: string,
): string | null {
  const background = cssToken(backgroundColor);
  const images = [...new Set(imageUris)]
    .filter(uri => IMAGE_VIEWER_DATA_URI.test(uri))
    .map(uri => `<img src="${escapeAttribute(uri)}" alt="">`);
  if (images.length === 0) {
    return null;
  }
  return [
    '<!DOCTYPE html>',
    '<html><head>',
    `<meta http-equiv="Content-Security-Policy" content="${IMAGE_VIEWER_CONTENT_SECURITY_POLICY}">`,
    '<meta charset="utf-8">',
    `<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=${IMAGE_VIEWER_MAX_SCALE}, user-scalable=yes">`,
    '<style>',
    `html, body { margin: 0; padding: 0; background: ${background}; }`,
    'img { display: block; margin: 0 auto 16px; max-width: 100%; height: auto; }',
    '</style>',
    '</head><body>',
    ...images,
    '</body></html>',
  ].join('\n');
}

// ---------------------------------------------------------------------------------------------
// What the page tells the app

/** A height the page reported, in CSS pixels, or null for anything that is not a finite positive number. */
export function parseHeightMessage(data: string): number | null {
  if (typeof data !== 'string' || data.trim() === '') {
    return null;
  }
  const height = Number(data);
  return Number.isFinite(height) && height > 0 ? height : null;
}

/** The WebView's `textZoom` percentage for a font scale, so card text follows the system setting. */
export function textZoomForFontScale(fontScale: number): number {
  if (!Number.isFinite(fontScale) || fontScale <= 0) {
    return 100;
  }
  return Math.min(MAX_TEXT_ZOOM, Math.max(MIN_TEXT_ZOOM, Math.round(fontScale * 100)));
}

// ---------------------------------------------------------------------------------------------
// The page script. ES5 on purpose, and no `${` or backtick inside it: it is a raw template string.

/**
 * A function expression that `buildCardDocument` calls with the payload, under the nonce. It parses
 * each face's HTML with `DOMParser` (a document that never runs anything), cleans it, moves it into
 * the page, and reports the height of the shown face as a string through
 * `ReactNativeWebView.postMessage`. It listens for no message and exports nothing: the page takes
 * no input after it starts.
 */
export const CARD_PAGE_SCRIPT: string = String.raw`(function (initial) {
  'use strict';
  var REMOVED_TAGS = ${JSON.stringify(SANITISER_REMOVED_TAGS)};
  var REMOVED_ATTRIBUTES = ${JSON.stringify(SANITISER_REMOVED_ATTRIBUTES)};
  var CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi;
  var card = document.getElementById('card');
  var faceElements = [];
  var active = 0;
  var lastHeight = 0;

  function reportHeight() {
    var height = Math.ceil(card.getBoundingClientRect().height);
    if (height > 0 && height !== lastHeight && window.ReactNativeWebView) {
      lastHeight = height;
      window.ReactNativeWebView.postMessage(String(height));
    }
  }

  function dataUriFor(reference, images) {
    var key = String(reference).trim();
    var uri = Object.prototype.hasOwnProperty.call(images, key) ? images[key] : key;
    return /^data:/i.test(uri) ? uri : null;
  }

  function rewriteStyle(css, images) {
    return css.replace(CSS_URL, function (match, doubleQuoted, singleQuoted, bare) {
      var reference = doubleQuoted !== undefined ? doubleQuoted : singleQuoted !== undefined ? singleQuoted : bare;
      var uri = dataUriFor(reference, images);
      return uri ? 'url("' + uri.replace(/"/g, '%22') + '")' : 'none';
    });
  }

  function cleanAttributes(element, images) {
    var attributes = Array.prototype.slice.call(element.attributes);
    var tag = element.localName.toLowerCase();
    attributes.forEach(function (attribute) {
      var name = attribute.name.toLowerCase();
      if (name.indexOf('on') === 0 || REMOVED_ATTRIBUTES.indexOf(name) !== -1) {
        element.removeAttributeNode(attribute);
      } else if (name === 'style') {
        attribute.value = rewriteStyle(attribute.value, images);
      } else if (name === 'src' || name === 'xlink:href' || (name === 'href' && tag === 'image')) {
        var uri = dataUriFor(attribute.value, images);
        if (uri) {
          attribute.value = uri;
        } else {
          element.removeAttributeNode(attribute);
        }
      } else if (name === 'href') {
        element.removeAttributeNode(attribute);
      }
    });
  }

  function sanitize(root, images) {
    var elements = Array.prototype.slice.call(root.querySelectorAll('*'));
    elements.forEach(function (element) {
      if (!root.contains(element)) {
        return;
      }
      if (REMOVED_TAGS.indexOf(element.localName.toLowerCase()) !== -1) {
        element.parentNode.removeChild(element);
      } else {
        cleanAttributes(element, images);
      }
    });
  }

  function buildFace(face) {
    var element = document.createElement('div');
    element.className = 'face';
    if (face && typeof face.html === 'string') {
      var images = face.images && typeof face.images === 'object' ? face.images : {};
      var body = new DOMParser().parseFromString(face.html, 'text/html').body;
      sanitize(body, images);
      for (var node = body.firstChild; node; node = node.nextSibling) {
        element.appendChild(document.importNode(node, true));
      }
    }
    return element;
  }

  function showActive() {
    faceElements.forEach(function (element, index) {
      element.style.display = index === active ? '' : 'none';
    });
  }

  function renderCard(payload) {
    if (!payload || typeof payload !== 'object') {
      return;
    }
    if (typeof payload.active === 'number') {
      active = payload.active;
    }
    if (Array.isArray(payload.faces)) {
      card.textContent = '';
      faceElements = payload.faces.map(buildFace);
      faceElements.forEach(function (element) {
        card.appendChild(element);
      });
    }
    showActive();
    lastHeight = 0;
    reportHeight();
    setTimeout(reportHeight, 300);
  }

  window.addEventListener('load', reportHeight);
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(reportHeight).observe(card);
  }
  renderCard(initial);
})`;
