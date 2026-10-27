'use client';
import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null);
  const [token,   setToken]   = useState(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const t = localStorage.getItem('nb_token');
    const u = localStorage.getItem('nb_user');
    if (t && u) { setToken(t); setUser(JSON.parse(u)); }
    setLoading(false);
  }, []);

  const login = useCallback(async (email, password) => {
    const res  = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message);
    localStorage.setItem('nb_token', data.data.token);
    localStorage.setItem('nb_user',  JSON.stringify(data.data.user));
    setToken(data.data.token);
    setUser(data.data.user);
    return data.data.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('nb_token');
    localStorage.removeItem('nb_user');
    setToken(null);
    setUser(null);
    router.push('/auth/login');
  }, [router]);

  const apiFetch = useCallback(async (url, options = {}) => {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${token}`,
        ...options.headers,
      },
    });
    if (res.status === 401) { logout(); return null; }
    const text = await res.text();
    if (!text) return null;
    const data = JSON.parse(text);
    return data;
  }, [token, logout]);

  return (
    <AuthCtx.Provider value={{ user, token, loading, login, logout, apiFetch }}>
      {children}
    </AuthCtx.Provider>
  );
}

export function useAuth()     { return useContext(AuthCtx); }
export function useApiFetch() { return useContext(AuthCtx).apiFetch; }
