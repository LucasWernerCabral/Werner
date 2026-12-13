import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { router, usePathname } from 'expo-router';
import type { Catalog, UserProfile } from '@travessia/shared';
import { repo } from '../data';

interface SessionValue {
  ready: boolean;
  user: UserProfile | null;
  catalog: Catalog | null;
  setUser: (user: UserProfile | null) => void;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      await repo.init();
      const [current, snapshot] = await Promise.all([repo.auth.current(), repo.catalogSnapshot()]);
      if (!alive) return;
      setUser(current);
      setCatalog(snapshot);
      setReady(true);
    })().catch(() => setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  const signOut = useCallback(async () => {
    await repo.auth.signOut();
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    setUser(await repo.auth.current());
  }, []);

  const value = useMemo(() => ({ ready, user, catalog, setUser, signOut, refresh }), [ready, user, catalog, signOut, refresh]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession fora do SessionProvider');
  return ctx;
}

/** Catálogo já carregado (as telas só renderizam depois que a sessão fica pronta). */
export function useCatalog(): Catalog {
  const { catalog } = useSession();
  if (!catalog) throw new Error('Catálogo ainda não carregado');
  return catalog;
}

/** Leva ao login (com retorno) quando a tela exige conta. */
export function useRequireAuth(): UserProfile | null {
  const { ready, user } = useSession();
  const pathname = usePathname();
  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [ready, user, pathname]);
  return user;
}

export function loginHref(next: string) {
  return `/login?next=${encodeURIComponent(next)}`;
}
