import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../utils/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthToken = params.get('oauth_token');
    if (oauthToken) {
      localStorage.setItem('civicpulse_token', oauthToken);
      window.history.replaceState({}, document.title, window.location.pathname);
      api.getMe()
        .then(freshUser => {
          if (freshUser) {
            localStorage.setItem('civicpulse_user', JSON.stringify(freshUser));
            setUser(freshUser);
          }
        })
        .finally(() => setLoading(false));
      return;
    }

    const token = localStorage.getItem('civicpulse_token');
    const storedUser = localStorage.getItem('civicpulse_user');

    if (token && storedUser) {
      try {
        setUser(JSON.parse(storedUser));
        // Verify with server in background
        api.getMe().then(freshUser => {
          if (freshUser) {
            setUser(freshUser);
            localStorage.setItem('civicpulse_user', JSON.stringify(freshUser));
          }
        }).catch(() => {});
      } catch {
        localStorage.removeItem('civicpulse_token');
        localStorage.removeItem('civicpulse_user');
      }
    }
    setLoading(false);
  }, []);

  const login = async (email, password) => {
    const res = await api.login(email, password);
    localStorage.setItem('civicpulse_token', res.token);
    localStorage.setItem('civicpulse_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const register = async (userData) => {
    const res = await api.register(userData);
    localStorage.setItem('civicpulse_token', res.token);
    localStorage.setItem('civicpulse_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const loginWithOtp = async (email, otp) => {
    const res = await api.verifyOtp(email, otp);
    if (res.token && res.user) {
      localStorage.setItem('civicpulse_token', res.token);
      localStorage.setItem('civicpulse_user', JSON.stringify(res.user));
      setUser(res.user);
    }
    return res;
  };

  const loginWithGoogle = async (payload) => {
    const res = await api.loginWithGoogle(payload);
    localStorage.setItem('civicpulse_token', res.token);
    localStorage.setItem('civicpulse_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const loginWithDigiLocker = async (payload) => {
    const res = await api.loginWithDigiLocker(payload);
    localStorage.setItem('civicpulse_token', res.token);
    localStorage.setItem('civicpulse_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    api.logout();
    localStorage.removeItem('civicpulse_token');
    localStorage.removeItem('civicpulse_user');
    setUser(null);
  };

  // Quick switch for demonstration
  const demoLogin = async (role = 'citizen') => {
    if (role === 'admin') {
      return await login('admin@civicpulse.gov', 'Admin@123');
    } else if (role === 'field_worker') {
      return await login('worker.west@civicpulse.gov', 'Worker@123');
    } else {
      return await login('citizen@example.com', 'Citizen@123');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        loginWithOtp,
        loginWithGoogle,
        loginWithDigiLocker,
        logout,
        demoLogin
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
