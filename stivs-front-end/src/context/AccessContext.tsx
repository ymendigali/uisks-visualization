import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authStorage } from '../api/client';
import { authApi } from '../api/services';
import type { AccessLevel, AccountView, AuthResponse, Permission } from '../api/types';

interface AccessContextValue {
  account: AccountView | null;
  level: AccessLevel;
  isLoading: boolean;
  can: (permission: Permission) => boolean;
  // Persist a fresh login/registration and load the account.
  signIn: (response: AuthResponse) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AccessContext = createContext<AccessContextValue | null>(null);

// Who is using the site and what they may do. The backend enforces every rule; this context
// only hides or explains what the current account can't use.
export const AccessProvider = ({ children }: { children: ReactNode }) => {
  const [account, setAccount] = useState<AccountView | null>(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(authStorage.getToken()));

  const refresh = useCallback(async () => {
    if (!authStorage.getToken()) {
      setAccount(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const { user } = await authApi.me();
      setAccount(user);
    } catch {
      // Expired or revoked token: continue as a visitor.
      authStorage.clear();
      setAccount(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(
    async (response: AuthResponse) => {
      authApi.persistAuth(response);
      await refresh();
    },
    [refresh],
  );

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setAccount(null);
    }
  }, []);

  const value = useMemo<AccessContextValue>(
    () => ({
      account,
      level: account?.accessLevel ?? 'PREVIEW',
      isLoading,
      can: (permission) => Boolean(account?.permissions.includes(permission)),
      signIn,
      signOut,
      refresh,
    }),
    [account, isLoading, refresh, signIn, signOut],
  );

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAccess = (): AccessContextValue => {
  const context = useContext(AccessContext);
  if (!context) {
    throw new Error('useAccess must be used inside <AccessProvider>');
  }
  return context;
};
