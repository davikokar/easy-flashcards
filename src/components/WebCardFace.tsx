import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleProp, StyleSheet, TextStyle, useWindowDimensions, View } from 'react-native';
import WebView, { WebViewMessageEvent } from 'react-native-webview';
import RichText from './RichText';
import {
  CardTheme,
  DeckFileIndex,
  buildCardDocument,
  buildFacesPayload,
  textZoomForFontScale,
} from '../utils/cardDocument';
import {
  FACE_READY_TIMEOUT_MS,
  MIN_FACE_HEIGHT,
  allowsFaceRequest,
  faceHeightFromMessage,
} from '../utils/cardFaceView';
import { htmlToPlainText } from '../utils/html';

/** What the Study screen reads once per mount for a deck with files, and the callbacks the face needs. */
export type WebFaceSource = {
  index: DeckFileIndex;
  deckStyle: string;
  /** A new, unguessable string for every page: the CSP nonce. */
  createNonce: () => string;
  /** Called when the WebView cannot be trusted to draw; the caller then stops passing a source. */
  onFailed: () => void;
};

type Props = {
  html: string;
  source: WebFaceSource;
  theme: CardTheme;
  /** The text style the in-repo renderer uses when this face falls back to it. */
  textStyle: StyleProp<TextStyle>;
};

const renderNothing = () => <View />;

/**
 * One card face of a deck with files, drawn by a sandboxed WebView (ADR-0024). It is a drop-in for
 * `RichText` inside a face's `ScrollView`: it takes no touches, grows to the height the page
 * reports, and becomes `RichText` if the page never reports or the WebView fails.
 * A page that has not reported yet is blank, never the previous card's content: a card's FlipCard
 * is mounted fresh, so this WebView is new too.
 */
export default function WebCardFace({ html, source, theme, textStyle }: Props) {
  const { index, deckStyle, createNonce, onFailed } = source;
  const { fontScale } = useWindowDimensions();
  const [height, setHeight] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const hasLoadedRef = useRef(false);

  // The page is built once per face; a throw means the theme or nonce is unusable, which is a bug, so fall back.
  const page = useMemo(() => {
    try {
      return buildCardDocument({
        payload: buildFacesPayload([html], index),
        deckStyle,
        theme,
        nonce: createNonce(),
      });
    } catch {
      return null;
    }
  }, [html, index, deckStyle, theme, createNonce]);
  const webViewSource = useMemo(() => (page === null ? null : { html: page }), [page]);
  const plainText = useMemo(() => htmlToPlainText(html), [html]);

  useEffect(() => {
    if (page === null) {
      onFailed();
    }
  }, [page, onFailed]);

  const isReady = height !== null;
  useEffect(() => {
    if (isReady) {
      return undefined;
    }
    const timer = setTimeout(() => setTimedOut(true), FACE_READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isReady]);

  const handleMessage = useCallback((event: WebViewMessageEvent) => {
    const next = faceHeightFromMessage(event.nativeEvent.data);
    if (next !== null) {
      setHeight(next);
    }
  }, []);
  const handleLoadEnd = useCallback(() => {
    hasLoadedRef.current = true;
  }, []);
  const handleShouldStartLoad = useCallback(
    (request: { url: string }) => allowsFaceRequest(request.url, hasLoadedRef.current),
    [],
  );

  if (webViewSource === null || timedOut) {
    return <RichText html={html} style={textStyle} />;
  }

  return (
    // No touches reach the page: tap-to-flip, swipes and the face's ScrollView behave as for RichText.
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={plainText}
      style={[styles.face, { height: height ?? MIN_FACE_HEIGHT }]}>
      <WebView
        source={webViewSource}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={handleShouldStartLoad}
        onLoadEnd={handleLoadEnd}
        onMessage={handleMessage}
        onError={onFailed}
        onRenderProcessGone={onFailed}
        renderError={renderNothing}
        javaScriptEnabled
        domStorageEnabled={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        cacheEnabled={false}
        cacheMode="LOAD_NO_CACHE"
        geolocationEnabled={false}
        thirdPartyCookiesEnabled={false}
        mixedContentMode="never"
        javaScriptCanOpenWindowsAutomatically={false}
        mediaPlaybackRequiresUserAction
        saveFormDataDisabled
        scalesPageToFit={false}
        setBuiltInZoomControls={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        textZoom={textZoomForFontScale(fontScale)}
        style={styles.webView}
        containerStyle={styles.webView}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
      />
    </View>
  );
}

const styles = StyleSheet.create({
  face: {
    alignSelf: 'stretch',
  },
  webView: {
    backgroundColor: 'transparent',
  },
});
