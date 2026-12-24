import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { PressableProps, StyleProp, TextInputProps, TextProps, TextStyle, ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlertIcon, ApprovalsIcon, BackIcon, CheckIcon, ChevronIcon } from './icons';
import { errorText, useT } from '../i18n';
import { useLock } from '../phone/lock';
import { radius, space, TOUCH, useTheme } from '../theme';
import type { Colors } from '../theme';

export * from './icons';
export { BrandMark } from './BrandMark';

const TEXT: Record<string, TextStyle> = {
  title: { fontSize: 24, lineHeight: 32, fontWeight: '700' },
  heading: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  figure: { fontSize: 24, lineHeight: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  money: { fontSize: 16, lineHeight: 23, fontWeight: '600', fontVariant: ['tabular-nums'] },
};

export interface TxtProps {
  children: ReactNode;
  as?: 'title' | 'heading' | 'body' | 'small' | 'figure' | 'money';
  color?: keyof Colors;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

export function Txt({ children, as = 'body', color = 'text', style, numberOfLines }: TxtProps) {
  const { colors } = useTheme();
  const role: TextProps = as === 'title' || as === 'heading' ? { accessibilityRole: 'header' } : {};
  return (
    <Text {...role} {...(numberOfLines ? { numberOfLines } : {})} style={[TEXT[as], { color: colors[color] }, style]}>
      {children}
    </Text>
  );
}

export interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, kind = 'primary', busy = false, disabled = false, icon, style }: ButtonProps) {
  const { colors } = useTheme();
  const look = {
    primary: { bg: colors.primary, fg: colors.primaryForeground, border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
    danger: { bg: colors.danger, fg: colors.dangerForeground, border: colors.danger },
    plain: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
  }[kind];
  const off = busy || disabled;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={off}
      aria-busy={busy}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: look.bg, borderColor: look.border, opacity: off ? 0.55 : pressed ? 0.8 : 1 }, style]}
    >
      {busy ? <ActivityIndicator color={look.fg} /> : icon}
      <Text style={[styles.buttonText, { color: look.fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}>{children}</View>;
}

export function Field({ label, error, hint, ...input }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Txt as="small" style={{ fontWeight: '600' }}>{label}</Txt>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textSubtle}
        {...input}
        style={[
          styles.input,
          { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.borderStrong },
          input.multiline ? { minHeight: 110, textAlignVertical: 'top', paddingTop: space.md } : null,
        ]}
      />
      {error ? <Txt as="small" color="danger">{error}</Txt> : hint ? <Txt as="small" color="textMuted">{hint}</Txt> : null}
    </View>
  );
}

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export function Chip({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const { colors } = useTheme();
  const bg = tone === 'neutral' ? colors.surfaceMuted : colors[`${tone}Subtle`];
  const fg = tone === 'neutral' ? colors.textMuted : colors[tone];
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Text style={{ color: fg, fontSize: 13, lineHeight: 18, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function Notice({ tone, title, children }: { tone: Exclude<Tone, 'neutral'>; title?: string; children: ReactNode }) {
  const { colors } = useTheme();
  const Icon = tone === 'success' ? ApprovalsIcon : AlertIcon;
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, { backgroundColor: colors[`${tone}Subtle`], borderColor: colors[tone] }]}>
      <Icon color={colors[tone]} size={20} />
      <View style={{ flex: 1 }}>
        {title ? <Txt as="small" color={tone} style={{ fontWeight: '700' }}>{title}</Txt> : null}
        <Txt as="small">{children}</Txt>
      </View>
    </View>
  );
}

/** A label on the left and its value on the right; long values wrap. */
export function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <Txt as="small" color={strong ? 'text' : 'textMuted'} style={[{ flexShrink: 0, maxWidth: '50%' }, strong ? { fontWeight: '700' } : null]}>{label}</Txt>
      <Txt as={strong ? 'money' : 'small'} style={{ flex: 1, textAlign: 'right' }}>{value}</Txt>
    </View>
  );
}

export function Segments<K extends string>({ options, value, onChange }: { options: readonly { key: K; label: string }[]; value: K; onChange: (key: K) => void }) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="tablist" style={[styles.segments, { backgroundColor: colors.surfaceMuted }]}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" aria-selected={on} onPress={() => onChange(o.key)} style={[styles.segment, on ? { backgroundColor: colors.surfaceElevated } : null]}>
            <Txt as="small" color={on ? 'text' : 'textMuted'} style={{ fontWeight: '600', textAlign: 'center' }}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Pick one of a few; wraps onto the next line instead of squeezing the words. */
export function Choices<K extends string>({ label, options, value, onChange }: { label: string; options: readonly { key: K; label: string }[]; value: K | null; onChange: (key: K) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <Txt as="small" style={{ fontWeight: '600' }}>{label}</Txt>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key}
              accessibilityRole="radio"
              accessibilityLabel={o.label}
              aria-checked={on}
              onPress={() => onChange(o.key)}
              style={[styles.choice, { backgroundColor: on ? colors.primarySubtle : colors.surface, borderColor: on ? colors.primary : colors.borderStrong }]}
            >
              <Txt as="small" color={on ? 'primary' : 'text'} style={{ fontWeight: '600' }}>{o.label}</Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** A tick box with its sentence. */
export function Tick({ label, checked, disabled = false, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} aria-checked={checked} aria-disabled={disabled} disabled={disabled} onPress={() => onChange(!checked)} style={styles.tick}>
      <View style={[styles.box, { borderColor: checked ? colors.primary : colors.borderStrong, backgroundColor: checked ? colors.primary : colors.surface }]}>
        {checked ? <CheckIcon color={colors.primaryForeground} size={18} /> : null}
      </View>
      <Txt style={{ flex: 1 }}>{label}</Txt>
    </Pressable>
  );
}

/** A tappable list line: title and amount on top, a caption and status below. A screen reader says all of them. */
export function ListRow({ title, amount, caption, chips, onPress }: { title: string; amount?: string; caption?: string; chips?: ReactNode; onPress?: () => void }) {
  const { colors } = useTheme();
  const press: PressableProps = onPress ? { accessibilityRole: 'button', onPress } : {};
  return (
    <Pressable
      {...press}
      style={({ pressed }) => [styles.card, styles.listRow, { backgroundColor: pressed && onPress ? colors.surfaceMuted : colors.surface, borderColor: colors.border }]}
    >
      <View style={{ flex: 1, gap: space.xs }}>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Txt style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>{title}</Txt>
          {amount ? <Txt as="money">{amount}</Txt> : null}
        </View>
        {caption ? <Txt as="small" color="textMuted">{caption}</Txt> : null}
        {chips ? <View style={styles.chips}>{chips}</View> : null}
      </View>
      {onPress ? <ChevronIcon color={colors.textSubtle} size={18} /> : null}
    </Pressable>
  );
}

export function Loading() {
  const { colors } = useTheme();
  const { t } = useT();
  return (
    <View style={styles.centre} accessibilityLabel={t('state.loading')}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function Failed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useT();
  return (
    <View style={styles.centre}>
      <Txt style={{ textAlign: 'center' }}>{errorText(error)}</Txt>
      <Button kind="secondary" label={t('actions.retry')} onPress={onRetry} />
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <View style={styles.centre}>
      <Txt color="textMuted" style={{ textAlign: 'center' }}>{children}</Txt>
    </View>
  );
}

export interface ScreenProps {
  title: ReactNode;
  subtitle?: string;
  /** A small button beside the title, such as the bell. */
  action?: ReactNode;
  children: ReactNode;
  onBack?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Stays in view under the scrolling part (Approve / Send back). */
  footer?: ReactNode;
  /** Tab screens sit above the tab bar, which already clears the phone's bottom edge. */
  inTabs?: boolean;
}

export function Screen({ title, subtitle, action, children, onBack, onRefresh, refreshing = false, footer, inTabs = false }: ScreenProps) {
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const bottom = inTabs ? 0 : insets.bottom;
  // Lists also load again by themselves. The turning wheel is only for the person who pulled.
  const [pulled, setPulled] = useState(false);
  useEffect(() => {
    if (!refreshing) setPulled(false);
  }, [refreshing]);
  const pull = () => {
    setPulled(true);
    onRefresh?.();
  };
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.header}>
          {onBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t('actions.back')} onPress={onBack} style={styles.back}>
              <BackIcon color={colors.text} />
            </Pressable>
          ) : null}
          <View style={{ flex: 1 }}>
            {typeof title === 'string' ? <Txt as="title" numberOfLines={2}>{title}</Txt> : title}
            {subtitle ? <Txt as="small" color="textMuted" numberOfLines={2}>{subtitle}</Txt> : null}
          </View>
          {action}
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.content, { paddingBottom: space.xl + (footer ? 0 : bottom) }]}
          {...(onRefresh ? { refreshControl: <RefreshControl refreshing={pulled && refreshing} onRefresh={pull} tintColor={colors.primary} colors={[colors.primary]} /> } : {})}
        >
          {children}
        </ScrollView>
        {footer ? (
          <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: space.md + bottom }]}>{footer}</View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** A panel from the bottom for a question that needs an answer. It cannot be dismissed while the answer is being sent. */
export function Sheet({ open, title, busy = false, onClose, children }: { open: boolean; title: string; busy?: boolean; onClose: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  const { t } = useT();
  const insets = useSafeAreaInsets();
  // A panel floats above the lock screen, so it waits until the app is unlocked.
  const locked = useLock((s) => s.locked);
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal visible={open && !locked} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable accessibilityLabel={t('actions.close')} onPress={close} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.surfaceElevated, paddingBottom: space.lg + insets.bottom }]}>
          <Txt as="heading" style={{ fontSize: 20, lineHeight: 28 }}>{title}</Txt>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: TOUCH, borderRadius: radius, borderWidth: 1, paddingHorizontal: space.lg, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  card: { borderWidth: 1, borderRadius: radius + 4, padding: space.lg, gap: space.sm },
  input: { minHeight: TOUCH, borderWidth: 1, borderRadius: radius, paddingHorizontal: space.md, fontSize: 16 },
  chip: { maxWidth: '100%', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2, marginTop: 2 },
  notice: { flexDirection: 'row', gap: space.sm, borderWidth: 1, borderRadius: radius, padding: space.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: 3 },
  segments: { flexDirection: 'row', borderRadius: radius + 2, padding: 4 },
  segment: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: radius, paddingHorizontal: space.sm },
  choice: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: radius, paddingHorizontal: space.md },
  tick: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH },
  box: { width: 26, height: 26, borderWidth: 2, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center' },
  centre: { alignItems: 'center', justifyContent: 'center', gap: space.lg, paddingVertical: 48, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm },
  back: { width: TOUCH, height: TOUCH, marginLeft: -space.md, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md, flexGrow: 1 },
  footer: { borderTopWidth: 1, padding: space.md, paddingHorizontal: space.lg, flexDirection: 'row', gap: space.md },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space.xl, gap: space.lg },
});
