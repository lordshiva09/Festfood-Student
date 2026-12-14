const ENV_API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const DEFAULT_NATIVE_API_BASE = 'https://festpass.onrender.com';
const CUSTOM_API_BASE_KEY = 'festpass_custom_api_base';
const BAKED_API_BASE_KEY = 'festpass_baked_api_base';
const TOKEN_STORAGE_KEY = 'festpass_auth_token';
const USER_STORAGE_KEY = 'festpass_auth_user';

export function isNativeApp() {
  return Boolean(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.());
}

function createNetworkError() {
  const target = getApiBase() || (typeof window !== 'undefined' ? window.location.origin : 'server');
  const err = new Error(
    `Cannot reach server at ${target}. Check your internet connection or Server API URL settings.`
  );
  err.isNetworkError = true;
  return err;
}

function getDefaultApiBase() {
  if (
    isNativeApp() &&
    (!ENV_API_BASE || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(ENV_API_BASE))
  ) {
    return DEFAULT_NATIVE_API_BASE;
  }
  return ENV_API_BASE;
}

export function getApiBase() {
  const defaultBase = getDefaultApiBase();
  try {
    const prevBaked = localStorage.getItem(BAKED_API_BASE_KEY);
    if (defaultBase && prevBaked !== defaultBase) {
      localStorage.removeItem(CUSTOM_API_BASE_KEY);
      localStorage.setItem(BAKED_API_BASE_KEY, defaultBase);
    }
    const custom = localStorage.getItem(CUSTOM_API_BASE_KEY);
    if (custom && custom.trim()) {
      return custom.trim().replace(/\/+$/, '');
    }
  } catch {
    // Ignore storage errors
  }
  return defaultBase;
}

export function setCustomApiBase(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    localStorage.removeItem(CUSTOM_API_BASE_KEY);
  } else {
    localStorage.setItem(CUSTOM_API_BASE_KEY, cleaned);
  }
}

export function resolveUploadUrl(photoPath) {
  if (!photoPath) return null;
  if (photoPath.startsWith('http://') || photoPath.startsWith('https://')) {
    return photoPath;
  }
  return `${getApiBase()}${photoPath}`;
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token, user) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

async function request(path, { method = 'GET', body = null, isFormData = false, auth = false } = {}) {
  const headers = {};
  if (!isFormData && body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${getApiBase()}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body === null ? undefined : isFormData ? body : JSON.stringify(body),
    });
  } catch {
    throw createNetworkError();
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  checkHealth() {
    return request('/api/health');
  },

  submitRegistration(formData) {
    return request('/api/registrations', {
      method: 'POST',
      body: formData,
      isFormData: true,
    });
  },

  verifyPass(token) {
    return request(`/api/verify/${encodeURIComponent(token)}`);
  },

  login(credentials) {
    return request('/api/auth/login', {
      method: 'POST',
      body: credentials,
    });
  },

  getMe() {
    return request('/api/auth/me', { auth: true });
  },

  logout() {
    return request('/api/auth/logout', { method: 'POST', auth: true }).catch(() => {});
  },

  // Admin APIs
  getAdminRegistrations(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/admin/registrations?${qs.toString()}`, { auth: true });
  },

  getAdminRegistrationDetails(id) {
    return request(`/api/admin/registrations/${id}`, { auth: true });
  },

  updateAdminRegistration(id, updates) {
    return request(`/api/admin/registrations/${id}`, {
      method: 'PATCH',
      body: updates,
      auth: true,
    });
  },

  approveRegistration(id) {
    return request(`/api/admin/registrations/${id}/approve`, {
      method: 'POST',
      auth: true,
    });
  },

  resendApprovalEmail(id) {
    return request(`/api/admin/registrations/${id}/resend-email`, {
      method: 'POST',
      auth: true,
    });
  },

  rejectRegistration(id, payload) {
    return request(`/api/admin/registrations/${id}/reject`, {
      method: 'POST',
      body: payload,
      auth: true,
    });
  },

  deleteRegistration(id) {
    return request(`/api/admin/registrations/${id}`, {
      method: 'DELETE',
      auth: true,
    });
  },

  deleteAllRegistrations(status = 'ALL') {
    const qs = new URLSearchParams({ status });
    return request(`/api/admin/registrations?${qs.toString()}`, {
      method: 'DELETE',
      auth: true,
    });
  },

  getAdminScans(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/admin/scans?${qs.toString()}`, { auth: true });
  },

  async downloadScanReport(params = {}, format = 'csv') {
    const qs = new URLSearchParams({ format });
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });

    const token = getStoredToken();
    const res = await fetch(`${getApiBase()}/api/admin/scans/export?${qs.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });

    if (!res.ok) {
      throw new Error('Failed to export scan report.');
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `festpass-scan-report-${dateStamp}.${format === 'xlsx' ? 'xlsx' : 'csv'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  getAdminScanners() {
    return request('/api/admin/scanners', { auth: true });
  },

  createScannerStaff(payload) {
    return request('/api/admin/scanners', {
      method: 'POST',
      body: payload,
      auth: true,
    });
  },

  updateScannerStaff(id, payload) {
    return request(`/api/admin/scanners/${id}`, {
      method: 'PATCH',
      body: payload,
      auth: true,
    });
  },

  getAdminAuditLogs() {
    return request('/api/admin/audit-logs?limit=60', { auth: true });
  },

  getGoogleSheetConfig() {
    return request('/api/admin/google-sheet', { auth: true });
  },

  saveGoogleSheetConfig(payload) {
    return request('/api/admin/google-sheet', {
      method: 'PUT',
      body: payload,
      auth: true,
    });
  },

  syncGoogleSheetNow(sheetUrl) {
    return request('/api/admin/google-sheet/sync', {
      method: 'POST',
      body: sheetUrl ? { sheetUrl } : {},
      auth: true,
    });
  },

  resetSuppressedSheetRows() {
    return request('/api/admin/google-sheet/reset-suppressed', {
      method: 'POST',
      auth: true,
    });
  },

  getEmailSettings() {
    return request('/api/admin/email-settings', { auth: true });
  },

  saveEmailSettings(payload) {
    return request('/api/admin/email-settings', {
      method: 'PUT',
      body: payload,
      auth: true,
    });
  },

  sendTestEmail(to) {
    return request('/api/admin/email-settings/test', {
      method: 'POST',
      body: { to },
      auth: true,
    });
  },

  getAdminFestAccessLogs(params = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/admin/fest-access?${qs.toString()}`, { auth: true });
  },

  async downloadFestAccessReport(params = {}, format = 'csv') {
    const qs = new URLSearchParams({ format });
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });

    const token = getStoredToken();
    const res = await fetch(`${getApiBase()}/api/admin/fest-access/export?${qs.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });

    if (!res.ok) {
      throw new Error('Failed to export Fest Access QR history.');
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `festpass-fest-access-history-${dateStamp}.${format === 'xlsx' ? 'xlsx' : 'csv'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  // Scanner APIs (returns structured payload even on 400/403/404/409 so scanner shows INVALID / LIMIT_REACHED screens)
  async _scannerPost(path, payload) {
    const token = getStoredToken();
    let res;
    try {
      res = await fetch(`${getApiBase()}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
    } catch {
      throw createNetworkError();
    }

    const data = await res.json().catch(() => ({
      outcome: 'INVALID',
      message: 'INVALID QR CODE',
      reason: 'Unexpected scanner response.',
    }));

    if (res.status === 401 || res.status === 403) {
      if (data?.error) {
        const err = new Error(data.error);
        err.status = res.status;
        throw err;
      }
    }

    return data;
  },

  scanFoodQr({ qrToken, deviceInfo, idempotencyKey }) {
    return this._scannerPost('/api/scanner/scan', { qrToken, deviceInfo, idempotencyKey });
  },

  inspectFestAccessQr({ qrToken, deviceInfo }) {
    return this._scannerPost('/api/scanner/fest-access/inspect', { qrToken, deviceInfo });
  },

  grantFestAccessQr({ qrToken, deviceInfo }) {
    return this._scannerPost('/api/scanner/fest-access/grant', { qrToken, deviceInfo });
  },

  getScannerHistory() {
    return request('/api/scanner/history?limit=20', { auth: true });
  },

  getScannerFestAccessHistory() {
    return request('/api/scanner/fest-access/history?limit=20', { auth: true });
  },
};
