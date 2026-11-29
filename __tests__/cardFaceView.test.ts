import {
  MAX_FACE_HEIGHT,
  MIN_FACE_HEIGHT,
  allowsFaceRequest,
  faceHeightFromMessage,
  shouldRenderInWebView,
} from '../src/utils/cardFaceView';

describe('shouldRenderInWebView', () => {
  it('is true for a deck whose files were read', () => {
    expect(shouldRenderInWebView(3, false)).toBe(true);
  });

  it('is false for a deck without readable files', () => {
    expect(shouldRenderInWebView(0, false)).toBe(false);
  });

  it('is false once the WebView has failed, whatever the deck has', () => {
    expect(shouldRenderInWebView(3, true)).toBe(false);
  });
});

describe('faceHeightFromMessage', () => {
  it('reads a whole number of pixels', () => {
    expect(faceHeightFromMessage('240')).toBe(240);
  });

  it('rounds a fraction up so the last line is not clipped', () => {
    expect(faceHeightFromMessage('240.2')).toBe(241);
  });

  it('keeps a tiny height at the minimum', () => {
    expect(faceHeightFromMessage('0.2')).toBe(MIN_FACE_HEIGHT);
  });

  it('caps an absurd height', () => {
    expect(faceHeightFromMessage('99999999')).toBe(MAX_FACE_HEIGHT);
  });

  it('ignores a message that is not a finite positive number', () => {
    expect(faceHeightFromMessage('')).toBeNull();
    expect(faceHeightFromMessage('   ')).toBeNull();
    expect(faceHeightFromMessage('tall')).toBeNull();
    expect(faceHeightFromMessage('0')).toBeNull();
    expect(faceHeightFromMessage('-40')).toBeNull();
    expect(faceHeightFromMessage('Infinity')).toBeNull();
    expect(faceHeightFromMessage('NaN')).toBeNull();
  });

  it('ignores a message that is not text', () => {
    expect(faceHeightFromMessage(undefined as unknown as string)).toBeNull();
    expect(faceHeightFromMessage(120 as unknown as string)).toBeNull();
  });
});

describe('allowsFaceRequest', () => {
  it('allows the first document before it has loaded', () => {
    expect(allowsFaceRequest('about:blank', false)).toBe(true);
  });

  it('refuses every request once the first load has ended', () => {
    expect(allowsFaceRequest('about:blank', true)).toBe(false);
  });

  it('refuses a navigation to any other address, loaded or not', () => {
    expect(allowsFaceRequest('https://example.com/', false)).toBe(false);
    expect(allowsFaceRequest('file:///data/user/0/app/files/x.html', false)).toBe(false);
    expect(allowsFaceRequest('data:text/html,<p>x</p>', false)).toBe(false);
    expect(allowsFaceRequest('intent://x#Intent;end', true)).toBe(false);
  });
});
