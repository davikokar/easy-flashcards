// Decisions the WebView card face makes (ADR-0024), kept pure so Jest can test them. The component
// that uses them imports `react-native-webview`; nothing here may.
import { parseHeightMessage } from './cardDocument';

export const MIN_FACE_HEIGHT = 1;

/** Tallest a face is made, in dp: a page cannot make a view absurdly tall, whatever it reports. */
export const MAX_FACE_HEIGHT = 20000;

/** How long a face may take to report its first height before the in-repo renderer takes over. */
export const FACE_READY_TIMEOUT_MS = 5000;

/** The only request the sandbox allows: the page the face was given, before its first load ends. */
const INITIAL_DOCUMENT_URL = 'about:blank';

/** True when the deck's files were read and the WebView has not failed on this screen. */
export function shouldRenderInWebView(fileCount: number, webViewFailed: boolean): boolean {
  return fileCount > 0 && !webViewFailed;
}

/**
 * The face's height in dp from a message the page posted, or null for anything that is not a
 * finite positive number. Rounded up so the last line is never clipped, then kept in range.
 */
export function faceHeightFromMessage(data: string): number | null {
  const height = parseHeightMessage(data);
  if (height === null) {
    return null;
  }
  return Math.min(MAX_FACE_HEIGHT, Math.max(MIN_FACE_HEIGHT, Math.ceil(height)));
}

/** Whether the WebView may start loading `url`: only its own first document, never a second load. */
export function allowsFaceRequest(url: string, hasLoaded: boolean): boolean {
  return !hasLoaded && url === INITIAL_DOCUMENT_URL;
}
