export const getUser   = () => { try { return JSON.parse(localStorage.getItem('iqas_user')); } catch { return null; } };
export const clearAuth = () => { localStorage.removeItem('iqas_user'); };
