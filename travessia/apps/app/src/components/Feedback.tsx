import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, shadow, space } from '../theme';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

// ───────────── Selos ─────────────
type Tone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger';
const TONES: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: colors.surfaceAlt, fg: colors.textMuted },
  primary: { bg: colors.primarySoft, fg: colors.primary },
  accent: { bg: colors.accentSoft, fg: colors.accentStrong },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
};

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Icon name={icon} size={12} color={t.fg} strokeWidth={2.2} /> : null}
      <Text variant="caption" color={t.fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Identifica valores fictícios em toda tela que mostra preço, taxa ou proposta. */
export function DemoBadge({ label = 'Dados demonstrativos' }: { label?: string }) {
  return <Badge label={label} tone="warning" icon="info" />;
}

// ───────────── Avisos ─────────────
export function Notice({
  tone = 'primary',
  icon = 'info',
  title,
  children,
  action,
}: {
  tone?: Tone;
  icon?: IconName;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const t = TONES[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }]} accessibilityRole="alert">
      <Icon name={icon} size={18} color={t.fg} strokeWidth={2} />
      <View style={{ flex: 1, gap: 4 }}>
        {title ? (
          <Text variant="smallStrong" color={t.fg === colors.textMuted ? colors.text : t.fg}>
            {title}
          </Text>
        ) : null}
        {typeof children === 'string' ? (
          <Text variant="small" color={colors.text}>
            {children}
          </Text>
        ) : (
          children
        )}
        {action}
      </View>
    </View>
  );
}

// ───────────── Estados de tela ─────────────
export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.primary} />
      <Text variant="small" color={colors.textMuted}>
        {label}
      </Text>
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', radius: r = 8 }: { height?: number; width?: number | `${number}%`; radius?: number }) {
  return <View style={{ height, width, borderRadius: r, backgroundColor: colors.surfaceAlt }} />;
}

export function SkeletonList({ count = 3, height = 96 }: { count?: number; height?: number }) {
  return (
    <View style={{ gap: space.md }} accessibilityLabel="Carregando">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} height={height} radius={radius.lg} />
      ))}
    </View>
  );
}

export function EmptyState({
  icon = 'compass',
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={26} color={colors.primary} />
      </View>
      <Text variant="h3" align="center">
        {title}
      </Text>
      {message ? (
        <Text variant="small" color={colors.textMuted} align="center" style={{ maxWidth: 320 }}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} variant="secondary" style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.dangerSoft }]}>
        <Icon name="alert" size={26} color={colors.danger} />
      </View>
      <Text variant="h3" align="center">
        Não foi possível carregar
      </Text>
      <Text variant="small" color={colors.textMuted} align="center">
        {message}
      </Text>
      {onRetry ? <Button label="Tentar novamente" icon="refresh" variant="outline" onPress={onRetry} /> : null}
    </View>
  );
}

// ───────────── Toast ─────────────
interface ToastItem {
  id: number;
  message: string;
  tone: 'success' | 'danger' | 'neutral';
}
const ToastContext = createContext<(message: string, tone?: ToastItem['tone']) => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((message: string, tone: ToastItem['tone'] = 'neutral') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), message, tone });
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const icon: IconName = toast?.tone === 'success' ? 'checkCircle' : toast?.tone === 'danger' ? 'alert' : 'info';
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? (
        <View pointerEvents="box-none" style={styles.toastWrap}>
          <Pressable onPress={() => setToast(null)} style={[styles.toast, shadow.raised]} accessibilityLiveRegion="polite" accessibilityRole="alert">
            <Icon name={icon} size={18} color={toast.tone === 'danger' ? '#FFB4B4' : toast.tone === 'success' ? '#7EE2C4' : colors.white} strokeWidth={2.2} />
            <Text variant="smallStrong" color={colors.white} style={{ flex: 1 }}>
              {toast.message}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

// ───────────── Confirmação ─────────────
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  danger,
  loading,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.dialogWrap}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Cancelar" />
        <View style={[styles.dialog, shadow.raised]} accessibilityRole="alert">
          <Text variant="h3">{title}</Text>
          <Text variant="body" color={colors.textMuted}>
            {message}
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
            <Button label="Cancelar" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
            <Button label={confirmLabel} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} loading={loading} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  notice: { flexDirection: 'row', gap: space.md, padding: space.md, borderRadius: radius.md, alignItems: 'flex-start' },
  center: { padding: space.huge, alignItems: 'center', justifyContent: 'center', gap: space.md },
  empty: { paddingVertical: space.huge, paddingHorizontal: space.xl, alignItems: 'center', gap: space.sm },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xs,
  },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center', paddingHorizontal: space.lg },
  toast: {
    maxWidth: 520,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: '#14233A',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.md,
  },
  dialogWrap: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  dialog: { width: '100%', maxWidth: 400, backgroundColor: colors.white, borderRadius: radius.xl, padding: space.xxl, gap: space.md },
});
