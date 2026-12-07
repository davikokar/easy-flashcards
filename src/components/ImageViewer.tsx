import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';
import MenuIcon from './MenuIcons';
import { useT } from '../i18n/I18nProvider';
import { colors, radius, spacing } from '../theme';
import { buildImageViewerDocument } from '../utils/cardDocument';
import { allowsFaceRequest } from '../utils/cardFaceView';

type Props = {
  /** The `data:` URIs of the images of the face that was on screen, from `faceImageUris`. */
  imageUris: readonly string[];
  /** Called by the Close button, Android Back, and any failure of the WebView. */
  onClose: () => void;
};

const CLOSE_BUTTON_SIZE = 36;
const CLOSE_HIT_SLOP = 6;
const TOP_BAR_HEIGHT = CLOSE_BUTTON_SIZE + 2 * CLOSE_HIT_SLOP;

const renderNothing = () => <View />;

/**
 * Full-screen viewer for the images of one card face (ADR-0024 Amendment 3). Mount it only while it
 * is open. Its WebView runs no script, gets no URL and posts no message; the user pinches and pans
 * through the WebView's built-in zoom. It closes itself when the WebView fails, so it is never blank.
 */
export default function ImageViewer({ imageUris, onClose }: Props) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const hasLoadedRef = useRef(false);
  const page = useMemo(() => buildImageViewerDocument(imageUris, colors.background), [imageUris]);
  const webViewSource = useMemo(() => (page === null ? null : { html: page }), [page]);

  useEffect(() => {
    if (page === null) {
      onClose();
    }
  }, [page, onClose]);

  const handleLoadEnd = useCallback(() => {
    hasLoadedRef.current = true;
  }, []);
  const handleShouldStartLoad = useCallback(
    (request: { url: string }) => allowsFaceRequest(request.url, hasLoadedRef.current),
    [],
  );

  if (webViewSource === null) {
    return null;
  }

  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View
        accessibilityViewIsModal
        accessibilityLabel={t('study.imageViewer.a11yLabel')}
        style={[styles.root, { paddingBottom: insets.bottom }]}>
        <View style={[styles.topBar, { height: TOP_BAR_HEIGHT + insets.top, paddingTop: insets.top }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.actions.close')}
            hitSlop={CLOSE_HIT_SLOP}
            onPress={onClose}
            style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
            <MenuIcon name="close" color={colors.textMuted} />
          </Pressable>
        </View>
        <WebView
          source={webViewSource}
          originWhitelist={['*']}
          onShouldStartLoadWithRequest={handleShouldStartLoad}
          onLoadEnd={handleLoadEnd}
          onError={onClose}
          onHttpError={onClose}
          onRenderProcessGone={onClose}
          renderError={renderNothing}
          javaScriptEnabled={false}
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
          scalesPageToFit
          setBuiltInZoomControls
          setDisplayZoomControls={false}
          style={styles.webView}
          containerStyle={styles.webView}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  closeButton: {
    width: CLOSE_BUTTON_SIZE,
    height: CLOSE_BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: {
    opacity: 0.5,
  },
  webView: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
