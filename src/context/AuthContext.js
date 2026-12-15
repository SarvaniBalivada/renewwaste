import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

// Global authentication state for the whole app.
//
// The provider is the single source of truth for the session: it hydrates
// from localStorage on load (so a page refresh keeps the user logged in),
// and login/logout update both React state and localStorage together.
// Components consume it via useAuth() instead of reading/writing
// localStorage themselves, so the UI (e.g. Navbar) reacts immediately
// to login/logout without a page reload.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [userId, setUserId] = useState(() => localStorage.getItem('userId'));

  const login = useCallback((newToken, newUserId) => {
    localStorage.setItem('token', newToken);
    localStorage.setItem('userId', newUserId);
    setToken(newToken);
    setUserId(newUserId);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('userId');
    setToken(null);
    setUserId(null);
  }, []);

  const value = useMemo(
    () => ({
      token,
      userId,
      isLoggedIn: !!token,
      login,
      logout,
    }),
    [token, userId, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
