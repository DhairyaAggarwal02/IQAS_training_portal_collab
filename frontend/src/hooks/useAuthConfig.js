import { useEffect, useState } from 'react';
import api from '../api/axios';

export default function useAuthConfig() {
  const [config, setConfig] = useState({ turnstileSiteKey: null });
  useEffect(() => {
    api.get('/v1/auth/config').then(response => setConfig(response.data.data)).catch(() => {});
  }, []);
  return config;
}
