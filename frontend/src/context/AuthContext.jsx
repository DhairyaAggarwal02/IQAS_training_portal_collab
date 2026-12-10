import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/axios';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [retryVersion, setRetryVersion] = useState(0);
  const retryAuth = useCallback(() => setRetryVersion(value => value + 1), []);

  useEffect(() => {
    localStorage.removeItem('iqas_token');
    setLoading(true);
    setAuthError('');
    let cancelled = false;
    api.get('/v1/auth/me')
      .then(response => {
        if (cancelled) return;
        setUser(response.data.data);
        localStorage.setItem('iqas_user', JSON.stringify(response.data.data));
      })
      .catch(error => {
        if (cancelled) return;
        if ([401, 403].includes(error.response?.status)) {
          setUser(null);
          localStorage.removeItem('iqas_user');
        } else {
          setAuthError('We could not check your session. Your account has not been signed out. Please try again.');
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [retryVersion]);

  const login = (userData) => {
    setAuthError('');
    setUser(userData);
    localStorage.setItem('iqas_user', JSON.stringify(userData));
  };

  const logout = ({ remote = true } = {}) => {
    setAuthError('');
    setUser(null);
    localStorage.removeItem('iqas_user');
    if (remote) return api.post('/v1/auth/logout').catch(() => {});
  };

  const switchWorkspace = async (role) => {
    const response = await api.post('/v1/auth/switch-role', { role });
    const nextUser = response.data.data.user;
    setUser(nextUser);
    localStorage.setItem('iqas_user', JSON.stringify(nextUser));
    return nextUser;
  };

  return (
    <AuthContext.Provider value={{
      user,
      login,
      logout,
      switchWorkspace,
      loading,
      authError,
      retryAuth,
      isAdmin: ['ADMIN', 'SUPER_ADMIN'].includes(user?.role),
      isSuperAdmin: user?.role === 'SUPER_ADMIN',
      isUser: user?.role === 'USER',
      roles: user?.roles || (user?.role ? [user.role] : []),
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
