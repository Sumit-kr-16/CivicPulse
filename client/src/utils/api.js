const API_BASE = '/api';

export function getAuthHeaders() {
  const token = localStorage.getItem('civicpulse_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

let refreshPromise = null;

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include'
    })
      .then(async res => {
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.token) {
          localStorage.setItem('civicpulse_token', data.token);
          if (data.user) {
            localStorage.setItem('civicpulse_user', JSON.stringify(data.user));
          }
          return data.token;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function authFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {})
    }
  });

  // Only refresh on 401 (expired/invalid access token), never on 403 (RBAC denial)
  if (res.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return fetch(url, {
        ...options,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(options.headers || {}),
          Authorization: `Bearer ${newToken}`
        }
      });
    }
  }
  return res;
}

export const api = {
  // Auth
  async login(email, password) {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Login failed');
    return data;
  },

  async register(userData) {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Registration failed');
    return data;
  },

  async refreshToken() {
    return refreshAccessToken();
  },

  async logout() {
    await fetch(`${API_BASE}/auth/logout`, {
      method: 'POST',
      credentials: 'include'
    }).catch(() => {});
  },

  async sendOtp(email, purpose = 'verification') {
    const res = await fetch(`${API_BASE}/auth/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, purpose })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to send OTP');
    return data;
  },

  async verifyOtp(email, otp) {
    const res = await fetch(`${API_BASE}/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Invalid OTP');
    return data;
  },

  async resetPassword({ email, otp, newPassword }) {
    const res = await fetch(`${API_BASE}/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, otp, newPassword })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Password reset failed');
    return data;
  },

  async getMe() {
    const res = await authFetch(`${API_BASE}/auth/me`);
    if (!res.ok) return null;
    return (await res.json()).user;
  },

  async getAuthProviders() {
    const res = await fetch(`${API_BASE}/auth/providers`);
    if (!res.ok) return { demoMode: true, email: { mode: 'live' }, google: { mode: 'sandbox' }, digilocker: { mode: 'sandbox' } };
    return await res.json();
  },

  async loginWithGoogle(payload) {
    const res = await fetch(`${API_BASE}/auth/oauth/google`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Google sign-in failed');
    return data;
  },

  async loginWithDigiLocker(payload) {
    const res = await fetch(`${API_BASE}/auth/oauth/digilocker`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'DigiLocker sign-in failed');
    return data;
  },

  // DPDP Act 2023 Self-Service
  async exportMyData() {
    const res = await authFetch(`${API_BASE}/me/data-export`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to export personal data');
    return data;
  },

  async deleteMyAccount() {
    const res = await authFetch(`${API_BASE}/me/account`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete account');
    return data;
  },

  async getMyNotifications() {
    const res = await authFetch(`${API_BASE}/me/notifications`);
    if (!res.ok) return { notifications: [], unreadCount: 0 };
    return await res.json();
  },

  async markMyNotificationRead(id) {
    const res = await authFetch(`${API_BASE}/me/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    return res.ok ? await res.json() : { ok: false };
  },

  async markAllMyNotificationsRead() {
    const res = await authFetch(`${API_BASE}/me/notifications/read-all`, { method: 'POST' });
    return res.ok ? await res.json() : { ok: false };
  },

  async getPublicTrack(id) {
    const res = await fetch(`${API_BASE}/public/track/${encodeURIComponent(id)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ticket not found');
    return data;
  },

  async verifyChain(shard = '') {
    const q = shard ? `?shard=${encodeURIComponent(shard)}` : '';
    const res = await fetch(`${API_BASE}/public/verify-chain${q}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to verify blockchain ledger');
    return data;
  },

  async getTicketProof(id) {
    const res = await fetch(`${API_BASE}/public/track/${encodeURIComponent(id)}/proof`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load blockchain proof');
    return data;
  },

  async getLedgerBlocks({ shard = '', limit = 50, offset = 0 } = {}) {
    const params = new URLSearchParams();
    if (shard) params.set('shard', shard);
    params.set('limit', String(limit));
    params.set('offset', String(offset));
    const res = await fetch(`${API_BASE}/public/ledger?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load ledger blocks');
    return data;
  },

  // Organizations & Regions & Issues
  async getOrganizations() {
    const res = await fetch(`${API_BASE}/organizations`);
    if (!res.ok) return { organizations: [] };
    return await res.json();
  },

  async getIssues() {
    const res = await fetch(`${API_BASE}/issues`);
    if (!res.ok) throw new Error('Failed to load issues catalog');
    return await res.json();
  },

  async getRegions() {
    const res = await fetch(`${API_BASE}/regions`);
    if (!res.ok) throw new Error('Failed to load regions');
    return await res.json();
  },

  async uploadImage(base64Image, filename, options = {}) {
    const res = await fetch(`${API_BASE}/upload`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64Image,
        filename,
        isAfterProof: Boolean(options.isAfterProof),
        issueId: options.issueId || '',
        issueTitle: options.issueTitle || '',
        category: options.category || ''
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data;
  },

  async detectCivicIssue(base64Image, issueTitle = '', category = '', issueId = '') {
    const res = await authFetch(`${API_BASE}/ai/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64Image, issueId, issueTitle, category })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'AI detection failed');
    return data;
  },

  async verifyRepairPhoto(base64Image, issueTitle = '', category = '') {
    const res = await authFetch(`${API_BASE}/ai/verify-repair`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64Image, issueTitle, category })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'AI repair verification failed');
    return data;
  },

  // Complaints
  async getComplaints(params = {}) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'All') {
        query.append(k, v);
      }
    });
    const res = await authFetch(`${API_BASE}/complaints?${query.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch complaints');
    return await res.json();
  },

  async getComplaint(id) {
    const res = await fetch(`${API_BASE}/complaints/${id}`);
    if (!res.ok) throw new Error('Complaint not found');
    return await res.json();
  },

  async createComplaint(payload) {
    const res = await authFetch(`${API_BASE}/complaints`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || 'Failed to submit grievance');
      err.status = res.status;
      err.duplicateDetected = data.duplicateDetected;
      err.isOwnReport = data.isOwnReport;
      err.matchingComplaint = data.matchingComplaint || null;
      throw err;
    }
    return data;
  },

  async supportComplaint(id, payload = {}) {
    const res = await authFetch(`${API_BASE}/complaints/${encodeURIComponent(id)}/support`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to confirm existing issue');
    return data;
  },

  async updateComplaintStatus(id, updateData) {
    const res = await authFetch(`${API_BASE}/complaints/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(updateData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update status');
    return data;
  },

  async resolveComplaint(id, payload) {
    const res = await authFetch(`${API_BASE}/complaints/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to resolve grievance');
    return data;
  },

  async getStats() {
    const res = await fetch(`${API_BASE}/stats`);
    if (!res.ok) throw new Error('Failed to fetch statistics');
    return await res.json();
  },

  async getAdminUsers(shardId) {
    const q = shardId ? `?shardId=${encodeURIComponent(shardId)}` : '';
    const res = await authFetch(`${API_BASE}/admin/users${q}`);
    if (!res.ok) throw new Error('Failed to fetch registered users');
    return await res.json();
  },

  async getAdminWorkers(shardId) {
    const q = shardId ? `?shardId=${encodeURIComponent(shardId)}` : '';
    const res = await authFetch(`${API_BASE}/admin/workers${q}`);
    if (!res.ok) throw new Error('Failed to fetch field workers');
    return await res.json();
  },

  async getAdminAnalytics(shardId) {
    const q = shardId ? `?shardId=${encodeURIComponent(shardId)}` : '';
    const res = await authFetch(`${API_BASE}/admin/analytics${q}`);
    if (!res.ok) throw new Error('Failed to fetch analytics');
    return await res.json();
  },

  async exportAdminCsv(shardId) {
    const q = shardId ? `?shardId=${encodeURIComponent(shardId)}` : '';
    const res = await authFetch(`${API_BASE}/admin/export-csv${q}`);
    if (!res.ok) throw new Error('Failed to export CSV report');
    return await res.blob();
  },

  async assignWorker(complaintId, workerId) {
    const res = await authFetch(`${API_BASE}/complaints/${encodeURIComponent(complaintId)}/assign`, {
      method: 'POST',
      body: JSON.stringify({ workerId })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to assign worker');
    return data;
  },

  async updateWorkerStatus(complaintId, status = 'In Progress', comment = '') {
    const res = await authFetch(`${API_BASE}/complaints/${encodeURIComponent(complaintId)}/worker-status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, comment })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update job status');
    return data;
  },

  async submitWorkerResolution(complaintId, payload) {
    const res = await authFetch(`${API_BASE}/complaints/${encodeURIComponent(complaintId)}/worker-resolve`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit geofenced proof');
    return data;
  },

  async citizenVerifyComplaint(complaintId, { action, reason = '' }) {
    const res = await authFetch(`${API_BASE}/complaints/${encodeURIComponent(complaintId)}/citizen-verify`, {
      method: 'POST',
      body: JSON.stringify({ action, reason })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to submit verification');
    return data;
  },

  async normalizeVoiceDescription({ transcript, languageCode, languageName, issueTitle }) {
    const res = await authFetch(`${API_BASE}/complaints/voice-nlp`, {
      method: 'POST',
      body: JSON.stringify({ transcript, languageCode, languageName, issueTitle })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to process voice input');
    return data;
  },

  async getOfficeNotifications(shardId) {
    const q = shardId ? `?shardId=${encodeURIComponent(shardId)}` : '';
    const res = await authFetch(`${API_BASE}/admin/notifications${q}`);
    if (!res.ok) throw new Error('Failed to fetch area office notifications');
    return await res.json();
  },

  async markNotificationRead(id) {
    const res = await authFetch(`${API_BASE}/admin/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH'
    });
    if (!res.ok) throw new Error('Failed to mark notification read');
    return await res.json();
  },

  async markAllNotificationsRead(shardId) {
    const res = await authFetch(`${API_BASE}/admin/notifications/read-all`, {
      method: 'POST',
      body: JSON.stringify({ shardId })
    });
    if (!res.ok) throw new Error('Failed to mark all notifications read');
    return await res.json();
  },

  async getVerificationLogs(limit = 50) {
    const res = await authFetch(`${API_BASE}/admin/verification-logs?limit=${limit}`);
    if (!res.ok) throw new Error('Failed to fetch verification logs');
    return await res.json();
  },

  async getSystemMetrics() {
    const res = await authFetch(`${API_BASE}/admin/system-metrics`);
    if (!res.ok) throw new Error('Failed to fetch system metrics');
    return await res.json();
  }
};
