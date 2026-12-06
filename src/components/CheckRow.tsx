import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AnswerIcon } from './AnswerIcons';
import { colors, radius, spacing } from '../theme';

type Props = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Drawn between the box and the label, e.g. a Category square. */
  leading?: React.ReactNode;
  /** A short muted figure at the end of the row, e.g. a card count. */
  trailing?: string;
  /** Defaults to `label`. */
  accessibilityLabel?: string;
};

const TICK_SIZE = 18;

export default function CheckRow({
  label,
  checked,
  onChange,
  leading,
  trailing,
  accessibilityLabel,
}: Props) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.box, checked && styles.boxChecked]}>
        {checked ? <AnswerIcon name="tick" color={colors.background} size={TICK_SIZE} /> : null}
      </View>
      {leading}
      <Text style={styles.label} numberOfLines={2}>
        {label}
      </Text>
      {trailing !== undefined ? (
        <Text style={styles.trailing} numberOfLines={1}>
          {trailing}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  pressed: {
    opacity: 0.75,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  label: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
  },
  trailing: {
    flexShrink: 0,
    color: colors.textMuted,
    fontSize: 12,
  },
});
