import { createContext, useContext, useState } from 'react';
import { login as apiLogin, logout as apiLogout } from '../api/auth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = sessionStorage.getItem('inkora_user');
    return saved ? JSON.parse(saved) : null;
  });

  const login = async (email, password) => {
    const data = await apiLogin(email, password);
    sessionStorage.setItem('inkora_user', JSON.stringify(data.user));
    sessionStorage.setItem('inkora_token', data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    apiLogout(user?.id);
    sessionStorage.removeItem('inkora_user');
    sessionStorage.removeItem('inkora_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
