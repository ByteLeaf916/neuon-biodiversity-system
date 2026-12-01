import { ReactNode, useEffect, useState } from 'react';
import { Session, sessionStore } from '@/lib/api';
import { SessionContext } from '@/context/session-context';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => { void sessionStore.load().then(setSession).finally(() => setIsLoading(false)); }, []);
  const signIn = async (next: Session) => { await sessionStore.save(next); setSession(next); };
  const signOut = async () => { await sessionStore.clear(); setSession(null); };
  return <SessionContext.Provider value={{ session, isLoading, signIn, signOut }}>{children}</SessionContext.Provider>;
}
