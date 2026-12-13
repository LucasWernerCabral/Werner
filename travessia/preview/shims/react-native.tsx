/**
 * Camada de compatibilidade mínima de React Native para a PRÉVIA WEB publicada como artifact.
 * Implementa só o subconjunto usado pelo app (View, Text, Pressable, ScrollView, TextInput, Modal…),
 * com a semântica de layout do RN (flex em coluna, sem margens padrão, números = px).
 * No projeto real, o Expo usa react-native-web; este arquivo existe só para a prévia sem npm.
 */
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyStyle = any;

// ───────────── CSS base ─────────────
const BASE_CSS = `
.rn-v{display:flex;flex-direction:column;position:relative;box-sizing:border-box;min-width:0;min-height:0;flex-shrink:0;align-items:stretch;border:0 solid #000;margin:0;padding:0;z-index:0}
.rn-t{display:block;box-sizing:border-box;margin:0;padding:0;border:0 solid #000;white-space:pre-wrap;overflow-wrap:break-word;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif;font-size:14px;color:#000;text-decoration:none}
.rn-t .rn-t{display:inline}
.rn-p{cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;outline:none}
.rn-p[aria-disabled="true"]{cursor:default}
.rn-p:focus-visible{box-shadow:0 0 0 3px rgba(36,86,240,.35)!important}
.rn-s{overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.rn-s-hide{scrollbar-width:none}
.rn-s-hide::-webkit-scrollbar{display:none}
.rn-bn{pointer-events:none}.rn-bn>*{pointer-events:auto}
.rn-in{border:0;outline:none;background:transparent;margin:0;padding:0;min-width:0;box-sizing:border-box;font-family:"Plus Jakarta Sans",system-ui,sans-serif;-webkit-appearance:none;appearance:none}
.rn-in::placeholder{color:var(--ph,#9aa4b2);opacity:1}
.rn-svg{display:block;flex-shrink:0}
@keyframes rn-spin{to{transform:rotate(360deg)}}
@keyframes rn-fade{from{opacity:0}to{opacity:1}}
@keyframes rn-up{from{transform:translateY(32px);opacity:.6}to{transform:none;opacity:1}}
.rn-modal{position:fixed;inset:0;z-index:1000;display:flex;flex-direction:column;animation:rn-fade .16s ease-out}
.rn-modal-slide>.rn-v>.rn-v:last-child{animation:rn-up .22s cubic-bezier(.2,.8,.2,1)}
`;
if (typeof document !== 'undefined' && !document.getElementById('rn-base-css')) {
  const el = document.createElement('style');
  el.id = 'rn-base-css';
  el.textContent = BASE_CSS;
  document.head.appendChild(el);
}

// ───────────── Estilos ─────────────
function flatten(style: AnyStyle): Record<string, any> {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
  if (typeof style === 'object') return style;
  return {};
}

export const StyleSheet = {
  create<T>(styles: T): T {
    return styles;
  },
  flatten,
  compose: (a: AnyStyle, b: AnyStyle) => [a, b],
  hairlineWidth: 1,
  absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const,
  absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } as const,
};

const UNITLESS = new Set(['flexGrow', 'flexShrink', 'opacity', 'zIndex', 'fontWeight', 'aspectRatio', 'flexBasisless']);

function hexToRgba(color: string, alpha: number): string {
  const hex = color.replace('#', '');
  if (!/^[0-9a-f]{3,8}$/i.test(hex)) return color;
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex.slice(0, 6);
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const px = (v: any) => (typeof v === 'number' ? `${v}px` : v);

function transformToCss(list: any[]): string {
  return list
    .map((t) => {
      const [k, v] = Object.entries(t)[0] ?? [];
      if (!k) return '';
      if (k.startsWith('translate')) return `${k}(${px(v)})`;
      if (k === 'scale' || k === 'scaleX' || k === 'scaleY') return `${k}(${v})`;
      return `${k}(${v})`;
    })
    .join(' ');
}

const FONT_RE = /PlusJakartaSans_(\d{3})/;

export function toCss(style: AnyStyle): CSSProperties {
  const s = flatten(style);
  const out: Record<string, any> = {};
  let shadow: { color?: string; opacity?: number; radius?: number; offset?: { width: number; height: number } } | null = null;
  for (const [k, v] of Object.entries(s)) {
    if (v === undefined || v === null) continue;
    switch (k) {
      case 'paddingHorizontal':
        out.paddingLeft = px(v);
        out.paddingRight = px(v);
        break;
      case 'paddingVertical':
        out.paddingTop = px(v);
        out.paddingBottom = px(v);
        break;
      case 'marginHorizontal':
        out.marginLeft = px(v);
        out.marginRight = px(v);
        break;
      case 'marginVertical':
        out.marginTop = px(v);
        out.marginBottom = px(v);
        break;
      case 'flex':
        if (typeof v === 'number') {
          if (v > 0) {
            out.flexGrow = v;
            out.flexShrink = 1;
            out.flexBasis = '0%';
          } else if (v === 0) {
            out.flexGrow = 0;
            out.flexShrink = 0;
            out.flexBasis = 'auto';
          } else {
            out.flexGrow = 0;
            out.flexShrink = 1;
            out.flexBasis = 'auto';
          }
        }
        break;
      case 'shadowColor':
        shadow = { ...(shadow ?? {}), color: v };
        break;
      case 'shadowOpacity':
        shadow = { ...(shadow ?? {}), opacity: v };
        break;
      case 'shadowRadius':
        shadow = { ...(shadow ?? {}), radius: v };
        break;
      case 'shadowOffset':
        shadow = { ...(shadow ?? {}), offset: v };
        break;
      case 'transform':
        out.transform = Array.isArray(v) ? transformToCss(v) : v;
        break;
      case 'fontFamily': {
        const m = FONT_RE.exec(String(v));
        out.fontFamily = '"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif';
        if (m) out.fontWeight = Number(m[1]);
        break;
      }
      case 'elevation':
      case 'textAlignVertical':
      case 'includeFontPadding':
      case 'resizeMode':
      case 'tintColor':
      case 'borderCurve':
        break;
      default:
        out[k] = typeof v === 'number' && !UNITLESS.has(k) ? `${v}px` : v;
    }
  }
  if (shadow && (shadow.opacity ?? 0) > 0) {
    const o = shadow.offset ?? { width: 0, height: 0 };
    out.boxShadow = `${o.width}px ${o.height}px ${shadow.radius ?? 0}px ${hexToRgba(shadow.color ?? '#000', shadow.opacity ?? 0)}`;
  }
  return out as CSSProperties;
}

// ───────────── Acessibilidade ─────────────
const ROLE: Record<string, string | undefined> = {
  button: 'button',
  header: 'heading',
  link: 'link',
  alert: 'alert',
  progressbar: 'progressbar',
  tablist: 'tablist',
  tab: 'tab',
  checkbox: 'checkbox',
  radio: 'radio',
  text: undefined,
  image: 'img',
};

function a11y(p: any) {
  const out: Record<string, any> = {};
  if (p.accessibilityRole) out.role = ROLE[p.accessibilityRole];
  if (p.accessibilityRole === 'header') out['aria-level'] = 2;
  if (p.accessibilityLabel) out['aria-label'] = p.accessibilityLabel;
  if (p.accessibilityHint) out['aria-description'] = p.accessibilityHint;
  const st = p.accessibilityState;
  if (st) {
    if (st.selected !== undefined) out[p.accessibilityRole === 'tab' ? 'aria-selected' : 'aria-pressed'] = !!st.selected;
    if (st.checked !== undefined) out['aria-checked'] = !!st.checked;
    if (st.disabled) out['aria-disabled'] = true;
    if (st.busy) out['aria-busy'] = true;
    if (st.expanded !== undefined) out['aria-expanded'] = !!st.expanded;
  }
  if (p.accessibilityRole === 'radio' && st?.selected !== undefined) {
    delete out['aria-pressed'];
    out['aria-checked'] = !!st.selected;
  }
  const v = p.accessibilityValue;
  if (v) {
    if (v.min !== undefined) out['aria-valuemin'] = v.min;
    if (v.max !== undefined) out['aria-valuemax'] = v.max;
    if (v.now !== undefined) out['aria-valuenow'] = v.now;
  }
  if (p.accessibilityLiveRegion && p.accessibilityLiveRegion !== 'none') out['aria-live'] = p.accessibilityLiveRegion;
  if (p.testID) out['data-testid'] = p.testID;
  if (p.nativeID) out.id = p.nativeID;
  return out;
}

function pointerClass(pe?: string) {
  if (pe === 'none') return { style: { pointerEvents: 'none' as const }, cls: '' };
  if (pe === 'box-none') return { style: {}, cls: ' rn-bn' };
  return { style: {}, cls: '' };
}

// ───────────── Componentes ─────────────
export const View = forwardRef<HTMLDivElement, any>(function View({ style, children, pointerEvents, ...rest }, ref) {
  const pe = pointerClass(pointerEvents);
  return (
    <div ref={ref} className={`rn-v${pe.cls}`} style={{ ...toCss(style), ...pe.style }} {...a11y(rest)}>
      {children}
    </div>
  );
});

const TextAncestor = createContext(false);

export function Text({ style, children, numberOfLines, selectable, onPress, ...rest }: any) {
  const nested = useContext(TextAncestor);
  const css: Record<string, any> = toCss(style);
  if (numberOfLines === 1) {
    Object.assign(css, { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' });
  } else if (numberOfLines && numberOfLines > 1) {
    Object.assign(css, { display: '-webkit-box', WebkitLineClamp: numberOfLines, WebkitBoxOrient: 'vertical', overflow: 'hidden' });
  }
  if (selectable) css.userSelect = 'text';
  const Tag = nested ? 'span' : 'div';
  return (
    <TextAncestor.Provider value>
      <Tag className="rn-t" style={css} onClick={onPress} {...a11y(rest)}>
        {children}
      </Tag>
    </TextAncestor.Provider>
  );
}

export interface PressableState {
  pressed: boolean;
  hovered: boolean;
}
type StyleValue = Record<string, unknown> | readonly unknown[] | null | undefined | false;
export interface PressableProps {
  style?: StyleValue | ((state: PressableState) => StyleValue);
  children?: ReactNode | ((state: PressableState) => ReactNode);
  onPress?: (e?: any) => void;
  onPressIn?: (e?: any) => void;
  onPressOut?: (e?: any) => void;
  onLongPress?: (e?: any) => void;
  disabled?: boolean | null;
  hitSlop?: number | object;
  [key: string]: any;
}

export function Pressable({ style, children, onPress, onPressIn, onPressOut, onLongPress, disabled, hitSlop: _h, ...rest }: PressableProps) {
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const state = { pressed, hovered };
  const resolved = typeof style === 'function' ? style(state) : style;
  const content = typeof children === 'function' ? children(state) : children;
  const fire = (e: any) => {
    e.stopPropagation();
    if (!disabled) onPress?.(e);
  };
  return (
    <div
      className="rn-v rn-p"
      tabIndex={disabled ? -1 : 0}
      style={toCss(resolved)}
      {...a11y({ accessibilityRole: 'button', ...rest })}
      aria-disabled={disabled ? true : undefined}
      onClick={fire}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fire(e);
        }
      }}
      onPointerDown={(e) => {
        if (disabled) return;
        setPressed(true);
        onPressIn?.(e);
      }}
      onPointerUp={(e) => {
        setPressed(false);
        onPressOut?.(e);
      }}
      onPointerLeave={() => {
        setPressed(false);
        setHovered(false);
      }}
      onPointerEnter={() => setHovered(true)}
      onContextMenu={onLongPress ? (e) => (e.preventDefault(), onLongPress(e)) : undefined}
    >
      {content}
    </div>
  );
}

export function TouchableOpacity({ style, activeOpacity = 0.6, ...rest }: any) {
  return <Pressable {...rest} style={({ pressed }: { pressed: boolean }) => [style, pressed && { opacity: activeOpacity }]} />;
}

export const ScrollView = forwardRef<any, any>(function ScrollView(
  { style, contentContainerStyle, horizontal, children, showsHorizontalScrollIndicator, showsVerticalScrollIndicator, keyboardShouldPersistTaps: _k, onLayout, ...rest },
  ref,
) {
  const el = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const box = el.current?.getBoundingClientRect();
    onLayout?.({ nativeEvent: { layout: { x: box?.x ?? 0, y: box?.y ?? 0, width: box?.width ?? 0, height: box?.height ?? 0 } } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useImperativeHandle(ref, () => ({
    scrollTo: ({ x = 0, y = 0, animated = true }: { x?: number; y?: number; animated?: boolean } = {}) =>
      el.current?.scrollTo({ left: x, top: y, behavior: animated ? 'smooth' : 'auto' }),
    scrollToEnd: (o?: { animated?: boolean }) => el.current?.scrollTo({ left: el.current.scrollWidth, top: el.current.scrollHeight, behavior: o?.animated ? 'smooth' : 'auto' }),
  }));
  const hide = horizontal ? showsHorizontalScrollIndicator === false : showsVerticalScrollIndicator === false;
  const outer: Record<string, any> = { ...toCss(style) };
  if (horizontal) {
    outer.overflowX = 'auto';
    outer.overflowY = 'hidden';
  } else {
    outer.overflowY = 'auto';
    outer.overflowX = 'hidden';
  }
  const inner: Record<string, any> = { ...toCss(contentContainerStyle) };
  if (horizontal) {
    inner.flexDirection = 'row';
    inner.width = 'max-content';
    inner.minWidth = '100%';
  }
  return (
    <div ref={el} className={`rn-v rn-s${hide ? ' rn-s-hide' : ''}`} style={outer} {...a11y(rest)}>
      <div className="rn-v" style={inner}>
        {children}
      </div>
    </div>
  );
});

export function FlatList({ data, renderItem, keyExtractor, ListEmptyComponent, ListHeaderComponent, ItemSeparatorComponent, ...rest }: any) {
  const items = (data ?? []) as any[];
  return (
    <ScrollView {...rest}>
      {ListHeaderComponent ?? null}
      {items.length === 0 && ListEmptyComponent ? ListEmptyComponent : null}
      {items.map((item, index) => (
        <div className="rn-v" key={keyExtractor ? keyExtractor(item, index) : index}>
          {index > 0 && ItemSeparatorComponent ? <ItemSeparatorComponent /> : null}
          {renderItem({ item, index })}
        </div>
      ))}
    </ScrollView>
  );
}

const INPUT_MODE: Record<string, { type?: string; inputMode?: string }> = {
  'email-address': { inputMode: 'email' },
  'phone-pad': { type: 'tel', inputMode: 'tel' },
  numeric: { inputMode: 'numeric' },
  'number-pad': { inputMode: 'numeric' },
  'decimal-pad': { inputMode: 'decimal' },
};

export const TextInput = forwardRef<HTMLInputElement, any>(function TextInput(
  {
    style,
    value,
    onChangeText,
    onChange,
    placeholder,
    placeholderTextColor,
    secureTextEntry,
    keyboardType,
    autoCapitalize,
    autoComplete,
    autoCorrect,
    editable = true,
    maxLength,
    onSubmitEditing,
    onFocus,
    onBlur,
    multiline,
    ...rest
  },
  ref,
) {
  const mode = INPUT_MODE[keyboardType ?? ''] ?? {};
  const css: Record<string, any> = { ...toCss(style) };
  if (placeholderTextColor) css['--ph'] = placeholderTextColor;
  const common = {
    className: 'rn-in',
    style: css,
    value: value ?? '',
    placeholder,
    readOnly: !editable,
    maxLength,
    autoCapitalize: autoCapitalize === 'none' ? 'off' : autoCapitalize,
    autoComplete: autoComplete === 'off' ? 'off' : autoComplete,
    autoCorrect: autoCorrect === false ? 'off' : undefined,
    spellCheck: autoCorrect === false ? false : undefined,
    inputMode: mode.inputMode,
    onChange: (e: any) => {
      onChange?.(e);
      onChangeText?.(e.target.value);
    },
    onFocus,
    onBlur,
    onKeyDown: (e: any) => {
      if (e.key === 'Enter' && !multiline) onSubmitEditing?.(e);
    },
    ...a11y(rest),
  };
  if (multiline) return <textarea ref={ref as any} {...(common as any)} />;
  return <input ref={ref} type={secureTextEntry ? 'password' : mode.type ?? 'text'} {...(common as any)} />;
});

export function Image({ source, style, resizeMode = 'cover', accessibilityLabel }: any) {
  const uri = typeof source === 'object' ? source?.uri : source;
  return <img src={uri} alt={accessibilityLabel ?? ''} style={{ ...toCss(style), objectFit: resizeMode === 'stretch' ? 'fill' : resizeMode }} />;
}

export function ActivityIndicator({ color = '#2456F0', size = 'small', style }: any) {
  const d = size === 'large' ? 36 : 20;
  return (
    <div className="rn-v" style={{ ...toCss(style), alignItems: 'center', justifyContent: 'center' }} role="progressbar" aria-label="Carregando">
      <div
        style={{
          width: d,
          height: d,
          borderRadius: '50%',
          border: `${size === 'large' ? 3 : 2.5}px solid ${hexToRgba(color, 0.2)}`,
          borderTopColor: color,
          animation: 'rn-spin .8s linear infinite',
          boxSizing: 'border-box',
        }}
      />
    </div>
  );
}

export function Modal({ visible, children, transparent, animationType, onRequestClose }: any) {
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onRequestClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, onRequestClose]);
  if (!visible) return null;
  return createPortal(
    <div className={`rn-modal${animationType === 'slide' ? ' rn-modal-slide' : ''}`} style={{ background: transparent ? 'transparent' : '#fff' }} role="dialog" aria-modal="true">
      {children}
    </div>,
    document.getElementById('root') ?? document.body,
  );
}

export function KeyboardAvoidingView({ behavior: _b, keyboardVerticalOffset: _o, ...rest }: any) {
  return <View {...rest} />;
}

export const SafeAreaView = View;

export function Switch({ value, onValueChange, disabled }: any) {
  return (
    <div
      role="switch"
      aria-checked={!!value}
      className="rn-p"
      onClick={() => !disabled && onValueChange?.(!value)}
      style={{ width: 44, height: 26, borderRadius: 13, background: value ? '#2456F0' : '#C9D2DF', position: 'relative', transition: 'background .15s' }}
    >
      <div style={{ position: 'absolute', top: 3, left: value ? 21 : 3, width: 20, height: 20, borderRadius: 10, background: '#fff', transition: 'left .15s' }} />
    </div>
  );
}

// ───────────── APIs ─────────────
export const Platform = {
  OS: 'web' as 'web' | 'ios' | 'android',
  Version: 0,
  select<T>(spec: { web?: T; default?: T; ios?: T; android?: T; native?: T }): T | undefined {
    return 'web' in spec ? spec.web : spec.default;
  },
};

function windowSize() {
  return { width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio || 1, fontScale: 1 };
}

export const Dimensions = {
  get: (_: 'window' | 'screen') => windowSize(),
  addEventListener: (_: string, fn: () => void) => {
    window.addEventListener('resize', fn);
    return { remove: () => window.removeEventListener('resize', fn) };
  },
};

let sizeCache = typeof window !== 'undefined' ? windowSize() : { width: 390, height: 844, scale: 1, fontScale: 1 };
const sizeSubscribe = (cb: () => void) => {
  const fn = () => {
    sizeCache = windowSize();
    cb();
  };
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
};
export function useWindowDimensions() {
  return useSyncExternalStore(sizeSubscribe, () => sizeCache);
}

export const Linking = {
  openURL: async (url: string) => {
    window.open(url, '_blank', 'noopener');
  },
  canOpenURL: async () => true,
};

export const Alert = {
  alert: (title: string, message?: string) => window.alert(message ? `${title}\n\n${message}` : title),
};

export const Keyboard = { dismiss: () => (document.activeElement as HTMLElement | null)?.blur?.() };

export const AccessibilityInfo = {
  announceForAccessibility: (_: string) => undefined,
  isReduceMotionEnabled: async () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
};

export function useColorScheme() {
  return 'light' as const;
}

// Tipos usados nas assinaturas do app (só para o build da prévia).
export type ViewStyle = Record<string, any>;
export type TextStyle = Record<string, any>;
export type StyleProp<T> = T | T[] | null | undefined | false | any;
export type KeyboardTypeOptions = string;
export type ViewProps = Record<string, any>;

/** Tipo da instância (ref) do ScrollView, como no React Native. */
export type ScrollView = { scrollTo: (o?: { x?: number; y?: number; animated?: boolean }) => void; scrollToEnd: (o?: { animated?: boolean }) => void };
