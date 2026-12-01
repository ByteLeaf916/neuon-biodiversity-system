import { createContext } from 'react';
import { Session } from '@/lib/api';

export type SessionContextValue = { session: Session | null; isLoading: boolean; signIn: (session: Session) => Promise<void>; signOut: () => Promise<void> };
export const SessionContext = createContext<SessionContextValue | null>(null);
