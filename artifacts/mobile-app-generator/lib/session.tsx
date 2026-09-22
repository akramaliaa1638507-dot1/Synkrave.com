import React, { createContext, useContext, useState } from 'react';
import { api, LoginInput, RegisterInput } from './api';

interface SessionContextType {
  user: any;
  loading: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  loginWithGoogle: (token: string) => Promise<void>;
  logout: () => void;
}

const SessionContext = createContext<SessionContextType | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const login = async (input: LoginInput) => {
    setLoading(true);
    try {
      const data = await api.login(input);
      setUser(data.user);
    } finally {
      setLoading(false);
    }
  };

  const register = async (input: RegisterInput) => {
    setLoading(true);
    try {
      const data = await api.register(input);
      setUser(data.user);
    } finally {
      setLoading(false);
    }
  };

  const loginWithGoogle = async (token: string) => {
    setLoading(true);
    try {
      const data = await api.loginWithGoogle(token);
      setUser(data.user);
    } finally {
      setLoading(false);
    }
  };

  const logout = () => setUser(null);

  return (
    <SessionContext.Provider value={{ user, loading, login, register, loginWithGoogle, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used within SessionProvider');
  return context;
}
