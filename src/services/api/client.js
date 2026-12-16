/**
 * Supabase REST API Client
 *
 * Centralized API client for all dashboard operations.
 * Handles authentication, error handling, and request/response transformation.
 */

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Is there a Supabase project to talk to? (No .env: the app shell only.) */
export const isApiConfigured = () => Boolean(supabaseUrl && supabaseKey);

// Session holder - will be set by useAuth composable
let currentSession = null;

/**
 * Set the current session for authenticated requests
 * @param {Object} session - Supabase session object
 */
export function setSession(session) {
  currentSession = session;
}

/* Renews the session after a 401 (registered by useAuth, OPENBRAIN-77); kept
   as an injected function so this module doesn't import the auth layer. */
let sessionRefresher = null;
export function setSessionRefresher(fn) {
  sessionRefresher = typeof fn === "function" ? fn : null;
}

/**
 * Get the current session
 * @returns {Object|null} Current session
 */
export function getSession() {
  return currentSession;
}

/**
 * Make a REST API request to Supabase
 * @param {string} endpoint - API endpoint (without base URL)
 * @param {Object} options - Fetch options
 * @returns {Promise<any>} Response data
 */
export async function apiRequest(endpoint, options = {}) {
  const {
    headers: optionHeaders,
    requireAuth = false,
    _retried = false,
    ...restOptions
  } = options;
  const accessToken = currentSession?.access_token;

  // Opt-in auth guard (matches the inline copies that threw before a write
  // when no session was present). Off by default for public/read fetches.
  if (
    requireAuth &&
    !accessToken &&
    options.method &&
    options.method !== "GET"
  ) {
    throw new Error("No access token available");
  }

  const response = await fetch(`${supabaseUrl}/rest/v1/${endpoint}`, {
    ...restOptions,
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${accessToken || supabaseKey}`,
      "Content-Type": "application/json",
      ...optionHeaders,
    },
  });

  // An expired token: renew the session once and repeat the request.
  if (response.status === 401 && accessToken && sessionRefresher && !_retried) {
    const next = await sessionRefresher().catch(() => null);
    if (next?.access_token && next.access_token !== accessToken) {
      currentSession = next;
      return apiRequest(endpoint, { ...options, _retried: true });
    }
  }

  if (!response.ok) {
    const errorText = await response.text();
    const error = new Error(`API Error ${response.status}: ${errorText}`);
    error.status = response.status;
    error.response = errorText;
    throw error;
  }

  // Read the body as text so an empty 200 (e.g. a write with no representation)
  // doesn't throw on response.json(). Non-empty bodies are JSON-parsed; empty
  // bodies resolve to a success indicator. (Superset of all inline variants.)
  const text = await response.text();
  if (!text) return { success: true };
  return JSON.parse(text);
}

/**
 * Like apiRequest, but fails fast on a non-GET write when there's no session
 * (matches the guard the inline supabaseRest copies had). Drop-in replacement
 * for those `supabaseRest(endpoint, options)` call sites.
 * @param {string} endpoint - API endpoint
 * @param {Object} options - Fetch options
 * @returns {Promise<any>} Response data
 */
// Asks the professor-mail Edge Function to send any queued professor
// decision emails (OPENBRAIN-76). Fire and forget: the database queues the
// mail whatever happens here, and the function retries earlier failures.
// Resolves to the HTTP status: 200 sent, 503 email not configured, 0 offline.
export function nudgeProfessorMail() {
  if (!isApiConfigured()) return Promise.resolve(0);
  return fetch(`${supabaseUrl}/functions/v1/professor-mail`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: supabaseKey },
    body: "{}",
  })
    .then((res) => res.status)
    .catch(() => 0);
}

export async function authedRequest(endpoint, options = {}) {
  return apiRequest(endpoint, { requireAuth: true, ...options });
}

/**
 * GET request helper
 * @param {string} endpoint - API endpoint
 * @param {Object} options - Additional fetch options
 * @returns {Promise<any>} Response data
 */
export async function get(endpoint, options = {}) {
  return apiRequest(endpoint, { method: "GET", ...options });
}

/**
 * POST request helper
 * @param {string} endpoint - API endpoint
 * @param {Object} data - Request body
 * @param {Object} options - Additional fetch options
 * @returns {Promise<any>} Response data
 */
export async function post(endpoint, data, options = {}) {
  return apiRequest(endpoint, {
    method: "POST",
    body: JSON.stringify(data),
    headers: { Prefer: "return=representation" },
    ...options,
  });
}

/**
 * PATCH request helper
 * @param {string} endpoint - API endpoint
 * @param {Object} data - Request body
 * @param {Object} options - Additional fetch options
 * @returns {Promise<any>} Response data
 */
export async function patch(endpoint, data, options = {}) {
  return apiRequest(endpoint, {
    method: "PATCH",
    body: JSON.stringify(data),
    headers: { Prefer: "return=minimal" },
    ...options,
  });
}

/**
 * DELETE request helper
 * @param {string} endpoint - API endpoint
 * @param {Object} options - Additional fetch options
 * @returns {Promise<any>} Response data
 */
export async function del(endpoint, options = {}) {
  return apiRequest(endpoint, { method: "DELETE", ...options });
}

/**
 * Build query string for filtering/sorting
 * @param {Object} params - Query parameters
 * @returns {string} Query string
 */
export function buildQuery(params) {
  const parts = [];

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      parts.push(`${key}=${encodeURIComponent(value)}`);
    }
  }

  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/**
 * Build PostgREST filter string for "in" queries
 * @param {string[]} ids - Array of IDs
 * @returns {string} Filter string like (id1,id2,id3)
 */
export function buildInFilter(ids) {
  return `(${ids.map((id) => `"${id}"`).join(",")})`;
}

export default {
  isApiConfigured,
  setSession,
  getSession,
  apiRequest,
  get,
  post,
  patch,
  del,
  buildQuery,
  buildInFilter,
};
