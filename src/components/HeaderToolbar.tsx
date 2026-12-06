import React, { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo, HostInstance, Pressable, StyleSheet, View } from 'react-native';
import AppMenu from './AppMenu';
import MenuIcon from './MenuIcons';
import type { MenuItem } from './MenuSheet';
import { colors, radius, spacing } from '../theme';

type Props = {
  onSearch: () => void;
  searchLabel: string;
  /** True while the Search bar is open; tints the Search button and sets it expanded. */
  searchActive?: boolean;
  /** Passed to the App menu as its extra items. */
  menuItems?: MenuItem[];
  onOpenSettings: () => void;
  /** Shows the Filter button between Search and the App menu; without it none is drawn. */
  onFilter?: () => void;
  filterLabel?: string;
  /** True while the Deck list area is open; the button is not drawn then. */
  filterHidden?: boolean;
  /** Moves screen-reader focus to the Filter button once it has been laid out. */
  focusFilter?: boolean;
  /** Called once focus has been sent, so the screen can clear its flag. */
  onFocusSent?: () => void;
};

export default function HeaderToolbar({
  onSearch,
  searchLabel,
  searchActive = false,
  menuItems,
  onOpenSettings,
  onFilter,
  filterLabel,
  filterHidden = false,
  focusFilter = false,
  onFocusSent,
}: Props) {
  const filterRef = useRef<HostInstance>(null);
  const focusSent = useRef(false);
  // The toolbar outlives the button, so each reappearance needs a fresh guard.
  useEffect(() => {
    if (filterHidden) {
      focusSent.current = false;
    }
  }, [filterHidden]);
  const focusOnLayout = useCallback(() => {
    if (focusFilter && !focusSent.current && filterRef.current) {
      focusSent.current = true;
      AccessibilityInfo.sendAccessibilityEvent(filterRef.current, 'focus');
      onFocusSent?.();
    }
  }, [focusFilter, onFocusSent]);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={searchLabel}
        accessibilityState={{ expanded: searchActive }}
        hitSlop={6}
        onPress={onSearch}
        style={({ pressed }) => [
          styles.button,
          searchActive && styles.buttonActive,
          pressed && styles.pressed,
        ]}>
        <MenuIcon name="search" color={searchActive ? colors.primary : colors.textMuted} />
      </Pressable>
      {onFilter && !filterHidden ? (
        <Pressable
          ref={filterRef}
          accessibilityRole="button"
          accessibilityLabel={filterLabel}
          accessibilityState={{ expanded: false }}
          hitSlop={6}
          onLayout={focusOnLayout}
          onPress={onFilter}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <MenuIcon name="filter" color={colors.textMuted} />
        </Pressable>
      ) : null}
      <AppMenu variant="boxed" extraItems={menuItems} onOpenSettings={onOpenSettings} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  button: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  buttonActive: {
    borderColor: colors.primary,
  },
  pressed: {
    opacity: 0.5,
  },
});
