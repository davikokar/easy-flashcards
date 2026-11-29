import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AnswerIcon } from '../components/AnswerIcons';
import Button from '../components/Button';
import EmptyState from '../components/EmptyState';
import FlipCard from '../components/FlipCard';
import HistoryStrip from '../components/HistoryStrip';
import MenuIcon from '../components/MenuIcons';
import ReviewErrorsButton from '../components/ReviewErrorsButton';
import SessionResultsBar from '../components/SessionResultsBar';
import SuccessBar from '../components/SuccessBar';
import { WebFaceSource } from '../components/WebCardFace';
import { useT } from '../i18n/I18nProvider';
import { readDeckFiles } from '../services/deckFiles';
import { newRandomUuid } from '../services/identity';
import { useDecks } from '../state/DecksContext';
import { LearnStackParamList } from '../navigation/types';
import { Answer, SessionResult } from '../types';
import { DeckFileIndex, buildDeckStyle, indexDeckFiles } from '../utils/cardDocument';
import { shouldRenderInWebView } from '../utils/cardFaceView';
import { cardFaces } from '../utils/cardFaces';
import {
  formatRate,
  getOutstandingReviewCardIds,
  getSessionTally,
  isSessionActive,
  previousReviewIndex,
  sessionProgressShares,
  successRate,
} from '../utils/stats';
import { colors, radius, spacing } from '../theme';

type Props = NativeStackScreenProps<LearnStackParamList, 'Study'>;

const SWIPE_THRESHOLD = 60;

// A UUID v4 from the cryptographic source identity.ts installs: enough for a one-page CSP nonce.
const newPageNonce = newRandomUuid;

// What a deck with files needs to draw its faces; the deck id says which deck it was read for.
type DeckFaceFiles = { index: DeckFileIndex; deckStyle: string };
type LoadedDeckFaces = { deckId: string; files: DeckFaceFiles | null };

const renderCrossIcon = (color: string) => <AnswerIcon name="cross" color={color} size={32} />;
const renderQuestionIcon = (color: string) => (
  <AnswerIcon name="question" color={color} size={32} />
);
const renderTickIcon = (color: string) => <AnswerIcon name="tick" color={color} size={32} />;
const renderReplayIcon = (color: string) => <MenuIcon name="replay" color={color} />;
const renderBackIcon = (color: string) => <MenuIcon name="back" color={color} />;

// One summary action: the label takes the flexible width and wraps, the button keeps its size.
function SummaryAction({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.summaryAction}>
      {/* The button carries the accessible name, so the label is not read a second time. */}
      <Text
        style={styles.summaryActionLabel}
        accessibilityElementsHidden
        importantForAccessibility="no">
        {label}
      </Text>
      {children}
    </View>
  );
}

export default function StudyScreen({ route, navigation }: Props) {
  const { sessionId, mode } = route.params;
  const t = useT();
  const { getSession, getDeck, startSession, recordAnswer, recordReviewAnswer } = useDecks();
  const session = getSession(sessionId);
  const deck = session ? getDeck(session.deckId) : undefined;
  const isReviewMode = mode === 'review';
  const reviewUnavailable =
    isReviewMode && (!session || !deck || isSessionActive(session));

  // Live, so it also drives the summaries; a review pass copies it once, when the pass starts.
  const outstandingIds = useMemo(
    () => (session ? getOutstandingReviewCardIds(session, deck) : []),
    [session, deck],
  );
  // A review pass is a snapshot of the cards outstanding when it began, shown once each; its answers live here, not in the store.
  const [passIds, setPassIds] = useState<string[]>(() => (isReviewMode ? outstandingIds : []));
  const [passResults, setPassResults] = useState<SessionResult[]>([]);
  const [passNumber, setPassNumber] = useState(0);

  const queue = useMemo(
    () => (isReviewMode ? passIds : session?.cardIds ?? []),
    [isReviewMode, passIds, session?.cardIds],
  );
  const results = useMemo(
    () => (isReviewMode ? passResults : session?.results ?? []),
    [isReviewMode, passResults, session?.results],
  );
  // `index` is the frontier: the first card that has not been answered yet.
  const index = results.length;
  // `viewIndex` is the card on screen, which may be an already answered one.
  const [viewIndex, setViewIndex] = useState(index);
  const [shownSessionId, setShownSessionId] = useState(sessionId);
  const [shownMode, setShownMode] = useState(mode);
  const [flipped, setFlipped] = useState(false);
  // The card whose answer side has been shown; keyed by id so it survives flipping back and swiping away.
  const [revealedCardId, setRevealedCardId] = useState<string | null>(null);

  // The screen can be reused for another session or mode, so follow the new one's progress.
  if (shownSessionId !== sessionId || shownMode !== mode) {
    setShownSessionId(sessionId);
    setShownMode(mode);
    setPassIds(isReviewMode ? outstandingIds : []);
    setPassResults([]);
    setPassNumber(0);
    setViewIndex(isReviewMode ? 0 : session?.results.length ?? 0);
    setFlipped(false);
    setRevealedCardId(null);
  }

  const navStateRef = useRef({ viewIndex: index, frontier: index });
  const translateX = useRef(new Animated.Value(0)).current;
  const windowWidth = Dimensions.get('window').width;

  const cardsById = useMemo(
    () => new Map((deck?.cards ?? []).map(card => [card.id, card])),
    [deck?.cards],
  );

  // A deck with files has its faces drawn by a WebView (ADR-0024); its files are read once per mount.
  const deckId = deck?.id;
  const [loadedFaces, setLoadedFaces] = useState<LoadedDeckFaces | null>(null);
  const [webViewFailed, setWebViewFailed] = useState(false);
  const handleWebViewFailed = useCallback(() => setWebViewFailed(true), []);

  useEffect(() => {
    if (deckId === undefined) {
      return undefined;
    }
    let cancelled = false;
    (async () => {
      let files: DeckFaceFiles | null = null;
      try {
        const deckFiles = await readDeckFiles(deckId);
        if (deckFiles.length > 0) {
          const fileIndex = indexDeckFiles(deckFiles);
          files = { index: fileIndex, deckStyle: buildDeckStyle(fileIndex) };
        }
      } catch {
        // Unreadable files mean plain faces, never a blank card.
      }
      if (!cancelled) {
        setLoadedFaces({ deckId, files });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deckId]);

  // False until the check for files has answered, so a card never appears as plain text and then changes.
  const facesChecked = loadedFaces !== null && loadedFaces.deckId === deckId;
  const deckFaceFiles = facesChecked ? loadedFaces.files : null;
  const webFaces = useMemo<WebFaceSource | null>(
    () =>
      deckFaceFiles !== null &&
      shouldRenderInWebView(deckFaceFiles.index.bytesByPath.size, webViewFailed)
        ? {
            index: deckFaceFiles.index,
            deckStyle: deckFaceFiles.deckStyle,
            createNonce: newPageNonce,
            onFailed: handleWebViewFailed,
          }
        : null,
    [deckFaceFiles, webViewFailed, handleWebViewFailed],
  );

  // An empty review pass is finished at once: there was nothing left to fix.
  const isFinished = (isReviewMode || queue.length > 0) && index >= queue.length;
  const isReviewing = viewIndex < index;
  const currentCard = isFinished ? undefined : cardsById.get(queue[viewIndex]);
  const currentFaces =
    currentCard && session ? cardFaces(currentCard, session.inverted) : undefined;
  const hasSeenAnswer = currentCard !== undefined && currentCard.id === revealedCardId;
  const answersDisabled = isReviewing || !hasSeenAnswer;

  useEffect(() => {
    navStateRef.current = { viewIndex, frontier: index };
  }, [viewIndex, index]);

  useEffect(() => {
    navigation.setOptions({ title: deck?.name ?? t('study.studyScreen.fallbackTitle') });
  }, [navigation, deck?.name, t]);

  const answer = useCallback(
    (value: Answer) => {
      const cardId = queue[index];
      if (!cardId || viewIndex !== index || cardId !== revealedCardId) {
        return;
      }
      if (isReviewMode) {
        recordReviewAnswer(sessionId, cardId, value);
        setPassResults(previous =>
          previous.length > index ? previous : [...previous, { cardId, answer: value, answeredAt: Date.now() }],
        );
      } else {
        recordAnswer(sessionId, cardId, value);
      }
      setFlipped(false);
      setViewIndex(index + 1);
    },
    [
      queue,
      index,
      viewIndex,
      revealedCardId,
      isReviewMode,
      recordAnswer,
      recordReviewAnswer,
      sessionId,
    ],
  );

  const startNextPass = useCallback(() => {
    setPassIds(outstandingIds);
    setPassResults([]);
    setPassNumber(previous => previous + 1);
    setViewIndex(0);
    setFlipped(false);
    setRevealedCardId(null);
    translateX.setValue(0);
  }, [outstandingIds, translateX]);

  // Slides the current card out, swaps it, then slides the new one in from the other side.
  const slideTo = useCallback(
    (target: number, exitOffset: number) => {
      Animated.timing(translateX, {
        toValue: exitOffset,
        duration: 130,
        useNativeDriver: true,
      }).start(() => {
        setViewIndex(target);
        setFlipped(false);
        translateX.setValue(-exitOffset);
        Animated.timing(translateX, {
          toValue: 0,
          duration: 170,
          useNativeDriver: true,
        }).start();
      });
    },
    [translateX],
  );

  const goToAnsweredCard = useCallback(
    (target: number) => {
      const { viewIndex: from, frontier } = navStateRef.current;
      if (target === from || target >= frontier) {
        return;
      }
      slideTo(target, target < from ? windowWidth : -windowWidth);
    },
    [slideTo, windowWidth],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 14 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
        onPanResponderMove: (_event, gesture) => {
          const { viewIndex: from, frontier } = navStateRef.current;
          const blocked =
            (gesture.dx > 0 && previousReviewIndex(from, frontier) === null) ||
            (gesture.dx < 0 && from >= frontier);
          translateX.setValue(blocked ? gesture.dx * 0.15 : gesture.dx);
        },
        onPanResponderRelease: (_event, gesture) => {
          const { viewIndex: from, frontier } = navStateRef.current;
          const previous = previousReviewIndex(from, frontier);
          if (gesture.dx > SWIPE_THRESHOLD && previous !== null) {
            slideTo(previous, windowWidth);
            return;
          }
          if (gesture.dx < -SWIPE_THRESHOLD && from < frontier) {
            slideTo(from + 1, -windowWidth);
            return;
          }
          Animated.spring(translateX, {
            toValue: 0,
            bounciness: 0,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            bounciness: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [slideTo, translateX, windowWidth],
  );

  const startAgain = useCallback(() => {
    if (!deck) {
      return;
    }
    const next = startSession(deck, { inverted: session?.inverted ?? false });
    navigation.replace('Study', { sessionId: next.id });
  }, [deck, navigation, session?.inverted, startSession]);

  if (!session || !deck || reviewUnavailable || (!isReviewMode && queue.length === 0)) {
    return (
      <View style={styles.container}>
        <EmptyState
          title={t('study.studyScreen.unavailableTitle')}
          message={t('study.studyScreen.unavailableMessage')}
          actionLabel={t('study.studyScreen.unavailableAction')}
          onAction={() => navigation.goBack()}
        />
      </View>
    );
  }

  // Tally of what is on screen: the session's results, or the review pass's own.
  const tally = getSessionTally({ ...session, results });
  const { okCount, okeishCount, notOkCount } = tally;
  const shares = sessionProgressShares(tally, queue.length);

  if (isFinished && isReviewMode) {
    return (
      <View style={[styles.container, styles.summaryContainer]}>
        <Text style={styles.summaryTitle}>{t('study.reviewSummary.title')}</Text>
        <View style={styles.summaryCard}>
          {results.length > 0 ? (
            <SessionResultsBar shares={shares} tally={tally} cardCount={queue.length} />
          ) : null}
          {outstandingIds.length > 0 ? (
            <Text style={styles.summaryMeta}>
              {t('study.reviewSummary.stillToFix', { count: outstandingIds.length })}
            </Text>
          ) : (
            <View style={styles.fixedState}>
              <AnswerIcon name="tick" color={colors.success} size={44} />
              <Text style={styles.summaryFixed}>{t('study.reviewSummary.allFixed')}</Text>
            </View>
          )}
        </View>

        <View style={styles.summaryActions}>
          {outstandingIds.length > 0 ? (
            <SummaryAction label={t('study.summaryAction.reviewLabel')}>
              <ReviewErrorsButton
                count={outstandingIds.length}
                accessibilityLabel={t('study.summaryAction.reviewButtonA11yLabel', {
                  count: outstandingIds.length,
                })}
                onPress={startNextPass}
              />
            </SummaryAction>
          ) : null}
          <SummaryAction label={t('study.summaryAction.backLabel')}>
            <Button
              variant="secondary"
              accessibilityLabel={t('study.summaryAction.backButtonA11yLabel')}
              icon={renderBackIcon}
              onPress={() => navigation.goBack()}
            />
          </SummaryAction>
        </View>
      </View>
    );
  }

  if (isFinished) {
    const rate = successRate(okCount, okeishCount, notOkCount);

    return (
      <View style={[styles.container, styles.summaryContainer]}>
        <Text style={styles.summaryTitle}>{t('study.sessionSummary.title')}</Text>
        <View style={styles.summaryCard}>
          <Text
            accessibilityLabel={t('study.sessionSummary.successRateA11yLabel', {
              rate: formatRate(rate),
            })}
            style={styles.summaryRate}>
            {formatRate(rate)}
          </Text>
          <SessionResultsBar shares={shares} tally={tally} cardCount={queue.length} />
          <Text style={styles.summaryMeta}>
            {t('study.sessionSummary.reviewedCount', { count: results.length })}
          </Text>
        </View>

        <View style={styles.summaryActions}>
          {outstandingIds.length > 0 ? (
            <SummaryAction label={t('study.summaryAction.reviewLabel')}>
              <ReviewErrorsButton
                count={outstandingIds.length}
                accessibilityLabel={t('study.summaryAction.reviewButtonA11yLabel', {
                  count: outstandingIds.length,
                })}
                onPress={() => navigation.replace('Study', { sessionId, mode: 'review' })}
              />
            </SummaryAction>
          ) : null}
          <SummaryAction label={t('study.sessionSummary.studyAgainLabel')}>
            <Button
              variant="secondary"
              accessibilityLabel={t('study.sessionSummary.studyAgainButtonA11yLabel')}
              icon={renderReplayIcon}
              onPress={startAgain}
            />
          </SummaryAction>
          <SummaryAction label={t('study.summaryAction.backLabel')}>
            <Button
              variant="secondary"
              accessibilityLabel={t('study.summaryAction.backButtonA11yLabel')}
              icon={renderBackIcon}
              onPress={() => navigation.goBack()}
            />
          </SummaryAction>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.progressHeader}>
        <Text style={styles.progressText}>
          {t('study.progressHeader.position', { current: viewIndex + 1, total: queue.length })}
        </Text>
        {session.inverted ? (
          <View
            accessible
            accessibilityLabel={t('study.invertedPill.a11yLabel')}
            style={styles.invertedPill}>
            <Text style={styles.invertedPillText}>{t('study.invertedPill.text')}</Text>
          </View>
        ) : null}
        <Text style={styles.progressText}>
          {t('study.progressHeader.okCount', { count: okCount })}
        </Text>
      </View>
      <SuccessBar rate={(index / queue.length) * 100} height={6} color={colors.text} />

      <HistoryStrip
        results={results}
        currentIndex={viewIndex}
        total={queue.length}
        onSelect={goToAnsweredCard}
      />

      <Animated.View
        style={[styles.cardArea, { transform: [{ translateX }] }]}
        {...panResponder.panHandlers}>
        {currentCard && currentFaces && facesChecked ? (
          <FlipCard
            // A fresh mount starts face-up; reusing one would show the old card's flip state on the new card.
            key={`${sessionId}-${mode ?? 'session'}-${passNumber}-${viewIndex}`}
            front={currentFaces.front}
            back={currentFaces.back}
            flipped={flipped}
            webFaces={webFaces}
            onFlip={() => {
              setFlipped(previous => !previous);
              setRevealedCardId(currentCard.id);
            }}
          />
        ) : null}
      </Animated.View>

      <Text style={styles.swipeHint}>
        {isReviewing ? t('study.swipeHint.reviewing') : ' '}
      </Text>

      <View style={styles.feedback}>
        <Button
          accessibilityLabel={t('answers.answerLabels.notOk')}
          variant="danger"
          icon={renderCrossIcon}
          disabled={answersDisabled}
          onPress={() => answer('notOk')}
          style={styles.feedbackButton}
        />
        <Button
          accessibilityLabel={t('answers.answerLabels.okeish')}
          variant="warning"
          icon={renderQuestionIcon}
          disabled={answersDisabled}
          onPress={() => answer('okeish')}
          style={styles.feedbackButton}
        />
        <Button
          accessibilityLabel={t('answers.answerLabels.ok')}
          variant="success"
          icon={renderTickIcon}
          disabled={answersDisabled}
          onPress={() => answer('ok')}
          style={styles.feedbackButton}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.md,
    gap: spacing.sm,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  invertedPill: {
    paddingVertical: 2,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  invertedPillText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  progressText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  cardArea: {
    flex: 1,
    marginVertical: spacing.sm,
  },
  swipeHint: {
    color: colors.textDim,
    fontSize: 12,
    textAlign: 'center',
  },
  feedback: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  feedbackButton: {
    flex: 1,
  },
  summaryContainer: {
    justifyContent: 'center',
    gap: spacing.lg,
  },
  summaryTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  summaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  summaryRate: {
    color: colors.success,
    fontSize: 44,
    fontWeight: '800',
    textAlign: 'center',
  },
  summaryMeta: {
    color: colors.textMuted,
    fontSize: 15,
    textAlign: 'center',
  },
  fixedState: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  summaryFixed: {
    color: colors.success,
    fontSize: 24,
    fontWeight: '700',
  },
  summaryActions: {
    gap: spacing.md,
  },
  summaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  summaryActionLabel: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
});
