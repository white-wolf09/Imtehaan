// Single place that talks to the API. Adds the sign-in token and turns errors into readable messages.
function normalizeApiBase(raw) {
  if (!raw || !raw.trim()) return '/api';
  const cleaned = raw.trim().replace(/\/+$/, '');
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
}

const BASE = normalizeApiBase(import.meta.env?.VITE_API_URL);

export async function request(method, path, body) {
  const token = sessionStorage.getItem('inkora_token');
  const headers = {};
  const isFormData = body instanceof FormData;
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Session expired: send the user back to sign in
    if (res.status === 401 && token && !path.startsWith('/auth/')) {
      sessionStorage.removeItem('inkora_user');
      sessionStorage.removeItem('inkora_token');
      window.location.assign('/login');
    }
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.errors = data.errors;
    throw err;
  }
  return data;
}
