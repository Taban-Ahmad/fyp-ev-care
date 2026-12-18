export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';
export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

const ACCESS_KEY = 'ev_care_token';
const REFRESH_KEY = 'ev_care_refresh';
const USER_KEY = 'ev_care_user';
const EXPIRES_KEY = 'ev_care_expires_at';

function readAny(key) {
  return sessionStorage.getItem(key) ?? localStorage.getItem(key);
}

export function getAccessToken() {
  return readAny(ACCESS_KEY);
}

export function getRefreshToken() {
  return readAny(REFRESH_KEY);
}

export function isRemembered() {
  return localStorage.getItem(REFRESH_KEY) !== null || localStorage.getItem(ACCESS_KEY) !== null;
}

export function getStoredUser() {
  const raw = readAny(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    clearSession();
    return null;
  }
}

function activeStore() {
  return isRemembered() ? localStorage : sessionStorage;
}

export function saveSession(data, rememberMe = false) {
  clearSession();
  const store = rememberMe ? localStorage : sessionStorage;
  const token = data.access_token || data.token;
  if (token) store.setItem(ACCESS_KEY, token);
  if (data.refresh_token) store.setItem(REFRESH_KEY, data.refresh_token);
  if (data.expires_at) store.setItem(EXPIRES_KEY, data.expires_at);
  if (data.user) store.setItem(USER_KEY, JSON.stringify(data.user));
}

export function updateTokens(data) {
  const store = activeStore();
  const token = data.access_token || data.token;
  if (token) store.setItem(ACCESS_KEY, token);
  if (data.refresh_token) store.setItem(REFRESH_KEY, data.refresh_token);
  if (data.expires_at) store.setItem(EXPIRES_KEY, data.expires_at);
  if (data.user) store.setItem(USER_KEY, JSON.stringify(data.user));
}

export function clearSession() {
  for (const store of [localStorage, sessionStorage]) {
    for (const key of [ACCESS_KEY, REFRESH_KEY, USER_KEY, EXPIRES_KEY]) {
      store.removeItem(key);
    }
  }
}

let refreshPromise = null;

export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) return false;
      try {
        const res = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken })
        });
        if (!res.ok) return false;
        const data = await res.json();
        updateTokens(data);
        return true;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function apiFetch(path, { method = 'GET', body, auth = true, headers = {}, _retried = false } = {}) {
  const finalHeaders = { 'Content-Type': 'application/json', ...headers };
  if (auth) {
    const token = getAccessToken();
    if (token) finalHeaders.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: finalHeaders,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined
  });

  if (res.status === 401 && auth && !_retried) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch(path, { method, body, auth, headers, _retried: true });
    }
    clearSession();
    window.dispatchEvent(new Event('ev-care-session-expired'));
  }

  return res;
}
