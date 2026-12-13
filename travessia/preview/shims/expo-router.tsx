/**
 * Roteador mínimo compatível com a API do Expo Router usada pelo app, para a PRÉVIA WEB.
 * Lê as mesmas rotas de arquivo de apps/app/app (grupos, [parâmetros], _layout) e navega por hash (#/rota),
 * o que funciona dentro de um iframe sem servidor.
 */
import { useSafeAreaInsets } from './misc';
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Pressable, Text, View } from './react-native';

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface RouteModule {
  file: string;
  module: { default?: ComponentType<any> };
}

interface Leaf {
  file: string;
  dir: string;
  segments: string[];
  Component: ComponentType<any>;
  layouts: { dir: string; Component: ComponentType<any> }[];
}

interface Location {
  pathname: string;
  query: Record<string, string>;
}

// ───────────── Estado de navegação ─────────────
function parseHref(href: string): Location {
  const [path = '/', search = ''] = href.split('?');
  const query: Record<string, string> = {};
  new URLSearchParams(search).forEach((v, k) => {
    query[k] = v;
  });
  const pathname = `/${path.split('/').filter(Boolean).join('/')}`;
  return { pathname, query };
}

function toHref(loc: Location) {
  const qs = new URLSearchParams(loc.query).toString();
  return `${loc.pathname}${qs ? `?${qs}` : ''}`;
}

const listeners = new Set<() => void>();
let stack: Location[] = [parseHref(typeof location !== 'undefined' && location.hash.length > 1 ? location.hash.slice(1) : '/')];
let snapshot = { stack, current: stack[stack.length - 1] as Location };

function emit(syncHash = true) {
  snapshot = { stack, current: stack[stack.length - 1] as Location };
  if (syncHash && typeof location !== 'undefined') {
    const target = `#${toHref(snapshot.current)}`;
    if (location.hash !== target) {
      try {
        history.replaceState(null, '', target);
      } catch {
        /* iframe sem permissão de history: segue só em memória */
      }
    }
  }
  if (typeof window !== 'undefined') window.scrollTo?.(0, 0);
  listeners.forEach((l) => l());
}

function resolveHref(href: string | { pathname: string; params?: Record<string, string> }): Location {
  if (typeof href === 'string') return parseHref(href);
  let pathname = href.pathname;
  const query: Record<string, string> = {};
  for (const [k, v] of Object.entries(href.params ?? {})) {
    if (pathname.includes(`[${k}]`)) pathname = pathname.replace(`[${k}]`, encodeURIComponent(v));
    else query[k] = v;
  }
  return { pathname, query };
}

export const router = {
  push(href: any) {
    stack = [...stack, resolveHref(href)];
    emit();
  },
  navigate(href: any) {
    const loc = resolveHref(href);
    const idx = stack.findIndex((l) => l.pathname === loc.pathname);
    stack = idx >= 0 ? [...stack.slice(0, idx), loc] : [...stack, loc];
    emit();
  },
  replace(href: any) {
    stack = [...stack.slice(0, -1), resolveHref(href)];
    emit();
  },
  back() {
    if (stack.length > 1) {
      stack = stack.slice(0, -1);
      emit();
    }
  },
  canGoBack() {
    return stack.length > 1;
  },
  dismissAll() {
    stack = [stack[0] as Location];
    emit();
  },
  setParams(params: Record<string, string | undefined>) {
    const cur = stack[stack.length - 1] as Location;
    const query = { ...cur.query };
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) delete query[k];
      else query[k] = String(v);
    }
    stack = [...stack.slice(0, -1), { ...cur, query }];
    snapshot = { stack, current: stack[stack.length - 1] as Location };
    try {
      history.replaceState(null, '', `#${toHref(snapshot.current)}`);
    } catch {
      /* ignora */
    }
    listeners.forEach((l) => l());
  },
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const useNav = () => useSyncExternalStore(subscribe, () => snapshot);

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const loc = parseHref(location.hash.slice(1) || '/');
    if (toHref(loc) === toHref(snapshot.current)) return;
    const prev = stack[stack.length - 2];
    stack = prev && toHref(prev) === toHref(loc) ? stack.slice(0, -1) : [...stack, loc];
    emit(false);
  });
}

export const useRouter = () => router;

// ───────────── Tabela de rotas ─────────────
const isGroup = (seg: string) => /^\(.*\)$/.test(seg);

function buildLeaves(routes: RouteModule[]): Leaf[] {
  const layouts = new Map<string, ComponentType<any>>();
  for (const r of routes) {
    if (r.file.endsWith('_layout.tsx') && r.module.default) layouts.set(r.file.replace(/\/?_layout\.tsx$/, ''), r.module.default);
  }
  const leaves: Leaf[] = [];
  for (const r of routes) {
    if (r.file.endsWith('_layout.tsx') || r.file.startsWith('+') || !r.module.default) continue;
    const parts = r.file.replace(/\.tsx$/, '').split('/');
    const name = parts.pop() as string;
    const dir = parts.join('/');
    const segments = [...parts.filter((p) => !isGroup(p)), ...(name === 'index' ? [] : [name])];
    const chain: Leaf['layouts'] = [];
    const root = layouts.get('');
    if (root) chain.push({ dir: '', Component: root });
    for (let i = 1; i <= parts.length; i++) {
      const d = parts.slice(0, i).join('/');
      const l = layouts.get(d);
      if (l) chain.push({ dir: d, Component: l });
    }
    leaves.push({ file: r.file, dir, segments, Component: r.module.default, layouts: chain });
  }
  // Rotas estáticas antes das dinâmicas
  return leaves.sort((a, b) => a.segments.filter((s) => s.startsWith('[')).length - b.segments.filter((s) => s.startsWith('[')).length);
}

function match(leaves: Leaf[], pathname: string): { leaf: Leaf; params: Record<string, string> } | null {
  const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  for (const leaf of leaves) {
    if (leaf.segments.length !== parts.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    leaf.segments.forEach((seg, i) => {
      const value = parts[i] as string;
      if (seg.startsWith('[')) params[seg.slice(1, -1)] = value;
      else if (seg !== value) ok = false;
    });
    if (ok) return { leaf, params };
  }
  return null;
}

// ───────────── Renderização ─────────────
interface RouteCtx {
  leaf: Leaf;
  depth: number;
  params: Record<string, string>;
  pathname: string;
}
const RouteContext = createContext<RouteCtx | null>(null);

function renderFrom(ctx: RouteCtx): ReactNode {
  const layout = ctx.leaf.layouts[ctx.depth];
  if (layout) {
    const Layout = layout.Component;
    return (
      <RouteContext.Provider value={ctx}>
        <Layout />
      </RouteContext.Provider>
    );
  }
  const Screen = ctx.leaf.Component;
  return (
    <RouteContext.Provider value={ctx}>
      <div key={ctx.pathname} className="rn-v" style={{ flex: '1 1 0%', animation: 'rn-fade .18s ease-out' }}>
        <Screen />
      </div>
    </RouteContext.Provider>
  );
}

function useOutlet(): ReactNode {
  const ctx = useContext(RouteContext);
  if (!ctx) return null;
  return renderFrom({ ...ctx, depth: ctx.depth + 1 });
}

export function Slot() {
  return <>{useOutlet()}</>;
}

function StackComponent(_: { screenOptions?: unknown; children?: ReactNode }) {
  return <View style={{ flex: 1 }}>{useOutlet()}</View>;
}
StackComponent.Screen = function StackScreen(_: { name?: string; options?: unknown }) {
  return null;
};
export const Stack = StackComponent;

interface TabsScreenProps {
  name: string;
  options?: { title?: string; tabBarIcon?: (p: { color: string; focused: boolean; size: number }) => ReactNode; href?: string | null };
}

function TabsComponent({ screenOptions = {}, children }: { screenOptions?: any; children?: ReactNode }) {
  const ctx = useContext(RouteContext);
  const insets = useSafeAreaInsets();
  const outlet = useOutlet();
  if (!ctx) return null;
  const layoutDir = ctx.leaf.layouts[ctx.depth]?.dir ?? '';
  const relative = ctx.leaf.file.replace(/\.tsx$/, '').slice(layoutDir ? layoutDir.length + 1 : 0);
  const active = relative.split('/')[0];
  const base = layoutDir.split('/').filter((p) => p && !isGroup(p));
  const screens = (Children.toArray(children).filter(isValidElement) as ReactElement<TabsScreenProps>[]).filter((s) => s.props.options?.href !== null);
  const active_ = screenOptions.tabBarActiveTintColor ?? '#2456F0';
  const inactive = screenOptions.tabBarInactiveTintColor ?? '#8492A5';
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{outlet}</View>
      <View
        accessibilityRole="tablist"
        style={{
          flexDirection: 'row',
          borderTopWidth: 1,
          borderTopColor: screenOptions.tabBarStyle?.borderTopColor ?? '#E3E8F0',
          backgroundColor: '#FFFFFF',
          justifyContent: 'center',
          paddingBottom: insets.bottom,
        }}
      >
        <View style={{ flexDirection: 'row', width: '100%', maxWidth: 560 }}>
          {screens.map((s) => {
            const focused = s.props.name === active;
            const color = focused ? active_ : inactive;
            const href = `/${[...base, s.props.name === 'index' ? '' : s.props.name].filter(Boolean).join('/')}`;
            return (
              <Pressable
                key={s.props.name}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={s.props.options?.title}
                onPress={() => (focused ? undefined : router.replace(href))}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 8, gap: 3 }}
              >
                {s.props.options?.tabBarIcon?.({ color, focused, size: 22 })}
                <Text numberOfLines={1} style={{ ...(screenOptions.tabBarLabelStyle ?? {}), marginBottom: 0, color }}>
                  {s.props.options?.title ?? s.props.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
TabsComponent.Screen = function TabsScreen(_: TabsScreenProps) {
  return null;
};
export const Tabs = TabsComponent;

export function RouterRoot({ routes }: { routes: RouteModule[] }) {
  const nav = useNav();
  const leaves = useLeaves(routes);
  const found = match(leaves, nav.current.pathname);
  if (!found) {
    const NotFound = routes.find((r) => r.file === '+not-found.tsx')?.module.default;
    return NotFound ? <NotFound /> : <Text>Página não encontrada</Text>;
  }
  return <>{renderFrom({ leaf: found.leaf, depth: 0, params: { ...nav.current.query, ...found.params }, pathname: nav.current.pathname })}</>;
}

let leavesCache: { routes: RouteModule[]; leaves: Leaf[] } | null = null;
function useLeaves(routes: RouteModule[]) {
  if (!leavesCache || leavesCache.routes !== routes) leavesCache = { routes, leaves: buildLeaves(routes) };
  return leavesCache.leaves;
}

// ───────────── Hooks públicos ─────────────
export function useLocalSearchParams<T = Record<string, string>>(): T {
  const ctx = useContext(RouteContext);
  const nav = useNav();
  return { ...nav.current.query, ...(ctx?.params ?? {}) } as T;
}
export const useGlobalSearchParams = useLocalSearchParams;

export function usePathname(): string {
  return useNav().current.pathname;
}

export function useSegments(): string[] {
  return useNav().current.pathname.split('/').filter(Boolean);
}

export function useFocusEffect(effect: () => void | (() => void)) {
  useEffect(() => effect(), [effect]);
}

export function Redirect({ href }: { href: string }) {
  useEffect(() => {
    router.replace(href);
  }, [href]);
  return null;
}

export function Link({ href, children, asChild: _a, ...rest }: { href: string; children: ReactNode; asChild?: boolean }) {
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(href)} {...rest}>
      {children}
    </Pressable>
  );
}
