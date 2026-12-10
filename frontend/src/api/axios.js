import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 30000,
});

// Handle 401 globally
api.interceptors.response.use(
  (res) => {
    if (['post', 'put', 'patch', 'delete'].includes(res.config.method)) window.dispatchEvent(new CustomEvent('iqas:data-changed', { detail: { url: res.config.url } }));
    return res;
  },
  (err) => {
    const authUrl = String(err.config?.url || '');
    const isAssessorAccountRequest = authUrl.includes('/assessor-programme/')
      && !authUrl.includes('/assessor-programme/trainer/');
    const isLoginRequest = authUrl.includes('/v1/auth/login')
      || authUrl.includes('/v1/auth/totp/')
      || authUrl.includes('/v1/auth/me')
      || authUrl.includes('/v1/auth/email/')
      || authUrl.includes('/v1/auth/email-otp/')
      || authUrl.includes('/v1/auth/support/')
      || authUrl.includes('/v1/managed-accounts')
      || isAssessorAccountRequest;
    if (err.response?.status === 401 && !isLoginRequest) {
      let portal = 'user';
      try {
        const storedUser = JSON.parse(localStorage.getItem('iqas_user') || 'null');
        if (['ADMIN', 'SUPER_ADMIN'].includes(storedUser?.role)) portal = 'admin';
        else if (storedUser?.role === 'TRAINER') portal = 'trainer';
      } catch {
        // A malformed local value is cleared below.
      }
      sessionStorage.setItem(
        'iqas_auth_notice',
        err.response?.data?.message || 'Your session ended. Please sign in again.'
      );
      localStorage.removeItem('iqas_user');
      window.location.href = `/login/${portal}`;
    }
    return Promise.reject(err);
  }
);

export default api;
