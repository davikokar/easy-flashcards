import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  AccessibilityInfo,
  HostInstance,
  LayoutRectangle,
  NativeScrollEvent,
  NativeSyntheticEvent,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import MenuIcon, { type MenuIconName } from './MenuIcons';
import { useT } from '../i18n/I18nProvider';
import { colors, radius, spacing } from '../theme';

type Props = {
  /** The visible lists only, in stored order. */
  lists: { id: string; name: string }[];
  /** False when All is hidden. */
  showAll: boolean;
  /** The selected list's id; null selects All. */
  activeId: string | null;
  /** Called with null when All is chosen. */
  onSelect: (id: string | null) => void;
  onManage: () => void;
  /** The screen also clears the filter and closes the area. */
  onClose: () => void;
  /** Moves screen-reader focus into the area once it has been laid out. */
  focusOnMount?: boolean;
  /** Called once focus has been sent, so the screen can clear its flag. */
  onFocusSent?: () => void;
};

type Entry = { key: string; id: string | null; label: string };

const ALL_KEY = 'all';
const MAX_PILL_WIDTH = 160;
// The icon buttons copy the Header toolbar's buttons (36-point box, 6-point hit slop, 8-point gap),
// and the content's end padding copies the header's 16-point end inset, so they line up above them.
const ICON_BUTTON_ICON_SIZE = 20;
const ICON_BUTTON_HIT_SLOP = 6;
// Where the list buttons start inside the scroll content; item layouts are relative to their group.
const CONTENT_PADDING = spacing.md;

type ListButtonProps = {
  itemKey: string;
  label: string;
  selected: boolean;
  buttonRef?: React.Ref<HostInstance>;
  onPress: () => void;
  onItemLayout: (key: string, layout: LayoutRectangle) => void;
  onFirstLayout?: () => void;
};

function ListButton({
  itemKey,
  label,
  selected,
  buttonRef,
  onPress,
  onItemLayout,
  onFirstLayout,
}: ListButtonProps) {
  const handleLayout = (event: LayoutChangeEvent) => {
    onItemLayout(itemKey, event.nativeEvent.layout);
    onFirstLayout?.();
  };
  return (
    // The Pressable is the 48-point touch target; the pill inside it is the visible button.
    <Pressable
      ref={buttonRef}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, selected }}
      onLayout={handleLayout}
      onPress={onPress}
      style={styles.target}>
      {({ pressed }) => (
        <View style={[styles.pill, selected && styles.pillSelected, pressed && styles.pressed]}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
            style={[styles.pillLabel, selected && styles.pillLabelSelected]}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

type IconButtonProps = {
  icon: MenuIconName;
  label: string;
  hint: string;
  buttonRef?: React.Ref<HostInstance>;
  onPress: () => void;
  onLayout?: () => void;
};

function IconButton({ icon, label, hint, buttonRef, onPress, onLayout }: IconButtonProps) {
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={ICON_BUTTON_HIT_SLOP}
      onLayout={onLayout}
      onPress={onPress}
      style={({ pressed }) => [styles.square, pressed && styles.pressed]}>
      <MenuIcon name={icon} color={colors.textMuted} size={ICON_BUTTON_ICON_SIZE} />
    </Pressable>
  );
}

export default function DeckListArea({
  lists,
  showAll,
  activeId,
  onSelect,
  onManage,
  onClose,
  focusOnMount = false,
  onFocusSent,
}: Props) {
  const t = useT();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const firstRef = useRef<HostInstance>(null);
  const manageRef = useRef<HostInstance>(null);
  const layouts = useRef<Record<string, LayoutRectangle>>({});
  const scrollX = useRef(0);
  const viewportWidth = useRef(0);
  const selectedKeyRef = useRef<string | null>(null);
  const focusSent = useRef(false);

  const allLabel = t('deckLists.deckListArea.allButton');
  const entries = useMemo<Entry[]>(() => {
    const listEntries = lists.map(list => ({
      key: `list:${list.id}`,
      id: list.id,
      label: list.name,
    }));
    return showAll ? [{ key: ALL_KEY, id: null, label: allLabel }, ...listEntries] : listEntries;
  }, [lists, showAll, allLabel]);

  let selectedKey: string | null = null;
  if (activeId !== null) {
    selectedKey = `list:${activeId}`;
  } else if (showAll) {
    selectedKey = ALL_KEY;
  }

  const revealSelected = useCallback(() => {
    const key = selectedKeyRef.current;
    const layout = key === null ? undefined : layouts.current[key];
    if (!layout || viewportWidth.current === 0) {
      return;
    }
    const left = scrollX.current;
    const right = left + viewportWidth.current;
    if (layout.x < left) {
      scrollRef.current?.scrollTo({ x: Math.max(0, layout.x - spacing.sm), animated: true });
    } else if (layout.x + layout.width > right) {
      scrollRef.current?.scrollTo({
        x: layout.x + layout.width - viewportWidth.current + spacing.sm,
        animated: true,
      });
    }
  }, []);

  useEffect(() => {
    selectedKeyRef.current = selectedKey;
    revealSelected();
  }, [selectedKey, revealSelected]);

  const handleItemLayout = useCallback(
    (key: string, layout: LayoutRectangle) => {
      layouts.current[key] = { ...layout, x: layout.x + CONTENT_PADDING };
      if (key === selectedKeyRef.current) {
        revealSelected();
      }
    },
    [revealSelected],
  );

  const focusOnce = useCallback(
    (target: React.RefObject<HostInstance | null>) => {
      if (focusOnMount && !focusSent.current && target.current) {
        focusSent.current = true;
        AccessibilityInfo.sendAccessibilityEvent(target.current, 'focus');
        onFocusSent?.();
      }
    },
    [focusOnMount, onFocusSent],
  );
  const focusFirst = useCallback(() => focusOnce(firstRef), [focusOnce]);
  const focusManage = useCallback(() => focusOnce(manageRef), [focusOnce]);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollX.current = event.nativeEvent.contentOffset.x;
  }, []);
  const handleViewportLayout = useCallback((event: LayoutChangeEvent) => {
    viewportWidth.current = event.nativeEvent.layout.width;
  }, []);

  return (
    <View style={styles.area}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onLayout={handleViewportLayout}
        contentContainerStyle={styles.content}>
        {/* importantForAccessibility keeps the label's node in the tree; a bare container can be pruned. */}
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('deckLists.deckListArea.groupA11yLabel')}
          importantForAccessibility="yes"
          style={styles.group}>
          {entries.map((entry, index) => (
            <ListButton
              key={entry.key}
              itemKey={entry.key}
              label={entry.label}
              selected={entry.key === selectedKey}
              buttonRef={index === 0 ? firstRef : undefined}
              onPress={() => {
                if (entry.key !== selectedKey) {
                  onSelect(entry.id);
                }
              }}
              onItemLayout={handleItemLayout}
              onFirstLayout={index === 0 ? focusFirst : undefined}
            />
          ))}
        </View>
        <IconButton
          icon="settings"
          label={t('deckLists.deckListArea.manageButtonA11yLabel')}
          hint={t('deckLists.deckListArea.manageButtonA11yHint')}
          buttonRef={manageRef}
          onPress={onManage}
          onLayout={entries.length === 0 ? focusManage : undefined}
        />
        <IconButton
          icon="close"
          label={t('deckLists.deckListArea.closeButtonA11yLabel')}
          hint={t('deckLists.deckListArea.closeButtonA11yHint')}
          onPress={onClose}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  area: {
    minHeight: 48,
    paddingTop: spacing.xs,
    backgroundColor: colors.background,
  },
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    columnGap: spacing.sm,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    columnGap: spacing.sm,
    paddingHorizontal: CONTENT_PADDING,
  },
  target: {
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    minHeight: 36,
    maxWidth: MAX_PILL_WIDTH,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  pillSelected: {
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.75,
  },
  pillLabel: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  pillLabelSelected: {
    color: colors.background,
  },
  square: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
