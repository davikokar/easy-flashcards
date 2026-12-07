import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import ImageViewer from './ImageViewer';
import MenuIcon from './MenuIcons';
import RichText from './RichText';
import WebCardFace, { WebFaceSource } from './WebCardFace';
import { useT } from '../i18n/I18nProvider';
import { colors, radius, spacing } from '../theme';
import { CardTheme, buildFacesPayload, faceImageUris } from '../utils/cardDocument';

const CARD_FONT_SIZE = 20;
const CARD_LINE_HEIGHT = 28;

// The page's base CSS, so a WebView face reads like a RichText one.
const WEB_FACE_THEME: CardTheme = {
  textColor: colors.text,
  mutedTextColor: colors.textMuted,
  codeBackground: colors.surfaceAlt,
  markBackground: colors.warning,
  markTextColor: colors.background,
  fontSize: CARD_FONT_SIZE,
  lineHeight: CARD_LINE_HEIGHT,
};

type Props = {
  /** What is shown first. The labels are roles, not fields: in an inverted session this is the card's answer. */
  front: string;
  /** What is revealed by flipping. */
  back: string;
  flipped: boolean;
  onFlip: () => void;
  /** Set for a deck with files: its faces are drawn by a sandboxed WebView instead of RichText (ADR-0024). */
  webFaces?: WebFaceSource | null;
};

const ZOOM_BUTTON_SIZE = 36;
const ZOOM_BUTTON_HIT_SLOP = 6;
const ZOOM_BUTTON_INSET = spacing.sm;

// The image viewer shows the images of one face, as the face's own WebView page received them.
function imagesOfFace(html: string, webFaces: WebFaceSource | null | undefined): string[] {
  return webFaces ? faceImageUris(buildFacesPayload([html], webFaces.index).faces[0]) : [];
}

// Both faces mount with the card, so a WebView face is already loaded when flipped to and the swap stays native.
export default function FlipCard({ front, back, flipped, onFlip, webFaces }: Props) {
  const t = useT();
  const progress = useRef(new Animated.Value(0)).current;
  // The images the open Image viewer shows, fixed when it opened; null while it is closed.
  const [viewerImages, setViewerImages] = useState<string[] | null>(null);
  const frontImages = useMemo(() => imagesOfFace(front, webFaces), [front, webFaces]);
  const backImages = useMemo(() => imagesOfFace(back, webFaces), [back, webFaces]);
  const zoomImages = flipped ? backImages : frontImages;
  const openViewer = useCallback(() => setViewerImages(zoomImages), [zoomImages]);
  const closeViewer = useCallback(() => setViewerImages(null), []);
  const renderFace = (html: string) =>
    webFaces ? (
      <WebCardFace html={html} source={webFaces} theme={WEB_FACE_THEME} textStyle={styles.cardText} />
    ) : (
      <RichText html={html} style={styles.cardText} />
    );

  useEffect(() => {
    Animated.timing(progress, {
      toValue: flipped ? 1 : 0,
      duration: 280,
      useNativeDriver: true,
    }).start();
  }, [flipped, progress]);

  const frontStyle = {
    transform: [
      {
        rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }),
      },
    ],
    opacity: progress.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [1, 1, 0, 0] }),
  };

  const backStyle = {
    transform: [
      {
        rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }),
      },
    ],
    opacity: progress.interpolate({ inputRange: [0, 0.4999, 0.5, 1], outputRange: [0, 0, 1, 1] }),
  };

  return (
    <View style={styles.root}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          flipped
            ? t('study.flipCard.showQuestionA11yLabel')
            : t('study.flipCard.showAnswerA11yLabel')
        }
        onPress={onFlip}
        style={styles.pressable}>
        <Animated.View style={[styles.card, styles.absoluteFill, frontStyle]}>
          <Text style={styles.sideLabel}>{t('study.flipCard.questionLabel')}</Text>
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {renderFace(front)}
          </ScrollView>
          <Text style={styles.hint}>{t('study.flipCard.revealHint')}</Text>
        </Animated.View>

        <Animated.View style={[styles.card, styles.absoluteFill, styles.cardBack, backStyle]}>
          <Text style={styles.sideLabel}>{t('study.flipCard.answerLabel')}</Text>
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {renderFace(back)}
          </ScrollView>
          <Text style={styles.hint}>{t('study.flipCard.backHint')}</Text>
        </Animated.View>

        {/* Keeps the pressable sized while both faces are absolutely positioned. */}
        <View style={styles.spacer} />
      </Pressable>
      {/* A sibling of the tap-to-flip Pressable, so pressing it never flips the card. */}
      {zoomImages.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('study.zoomButton.a11yLabel')}
          accessibilityHint={t('study.zoomButton.a11yHint')}
          hitSlop={ZOOM_BUTTON_HIT_SLOP}
          onPress={openViewer}
          style={({ pressed }) => [styles.zoomButton, pressed && styles.zoomButtonPressed]}>
          <MenuIcon name="zoomIn" color={colors.textMuted} />
        </Pressable>
      ) : null}
      {viewerImages !== null ? <ImageViewer imageUris={viewerImages} onClose={closeViewer} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  pressable: {
    flex: 1,
  },
  zoomButton: {
    position: 'absolute',
    top: ZOOM_BUTTON_INSET,
    right: ZOOM_BUTTON_INSET,
    width: ZOOM_BUTTON_SIZE,
    height: ZOOM_BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  zoomButtonPressed: {
    opacity: 0.5,
  },
  spacer: {
    flex: 1,
  },
  absoluteFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backfaceVisibility: 'hidden',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    justifyContent: 'space-between',
  },
  cardBack: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.primaryDark,
  },
  sideLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  cardText: {
    color: colors.text,
    fontSize: CARD_FONT_SIZE,
    lineHeight: CARD_LINE_HEIGHT,
    textAlign: 'center',
  },
  hint: {
    color: colors.textDim,
    fontSize: 12,
    textAlign: 'center',
  },
});
