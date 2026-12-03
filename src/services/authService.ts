/**
 * VYNTRA Enterprise Authentication Client Service
 * ==============================================
 * Communicates with the VYNTRA Auth Server (/api/auth/*).
 * - Access tokens are kept strictly in memory (never in localStorage/sessionStorage).
 * - Refresh tokens are managed via HttpOnly, SameSite cookies on the backend.
 * - Supports automatic token refresh on 401 with concurrent request deduplication.
 * - Synchronizes sign-out/sign-in events across browser tabs via BroadcastChannel.
 */

export type UserRole = 'admin' | 'client';

export interface VyntraUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization: string;
  title: string;
  badge: string;
  avatarInitials: string;
  joinedAt: string;
}

export interface ActiveSessionInfo {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  organization: string;
  createdAt: string;
  lastActivity: string;
  expiresAt: string;
  ip: string;
  device: string;
  isCurrent?: boolean;
}

const API_BASE = '/api/auth';
const AUTH_CHANNEL_NAME = 'vyntra_auth_sync';

// In-memory only — never persisted to localStorage or sessionStorage
let inMemoryAccessToken: string | null = null;
let inMemoryUser: VyntraUser | null = null;
let refreshPromise: Promise<boolean> | null = null;

const authChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_CHANNEL_NAME) : null;

export class AuthService {
  /**
   * Subscribe to cross-tab authentication state changes (e.g., logout in another tab).
   */
  public static onAuthSync(callback: (event: { type: 'LOGOUT' | 'LOGIN'; user?: VyntraUser }) => void): () => void {
    if (!authChannel) return () => {};
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'LOGOUT') {
        inMemoryAccessToken = null;
        inMemoryUser = null;
        callback({ type: 'LOGOUT' });
      } else if (e.data?.type === 'LOGIN' && e.data.user) {
        inMemoryUser = e.data.user;
        callback({ type: 'LOGIN', user: e.data.user });
      }
    };
    authChannel.addEventListener('message', handler);
    return () => authChannel.removeEventListener('message', handler);
  }

  public static getCurrentUser(): VyntraUser | null {
    return inMemoryUser;
  }

  public static getAccessToken(): string | null {
    return inMemoryAccessToken;
  }

  public static isAuthenticated(): boolean {
    return inMemoryUser !== null && inMemoryAccessToken !== null;
  }

  /**
   * Restores session on page load using the HttpOnly refresh cookie.
   */
  public static async restoreSession(): Promise<VyntraUser | null> {
    const refreshed = await this.refreshAccessToken();
    if (!refreshed) {
      inMemoryAccessToken = null;
      inMemoryUser = null;
      return null;
    }
    return inMemoryUser;
  }

  /**
   * Deduplicated token refresh using HttpOnly refresh cookie.
   */
  public static async refreshAccessToken(): Promise<boolean> {
    if (refreshPromise) {
      return refreshPromise;
    }

    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });

        if (!res.ok) {
          inMemoryAccessToken = null;
          inMemoryUser = null;
          return false;
        }

        const data = await res.json();
        inMemoryAccessToken = data.accessToken || null;
        inMemoryUser = data.user || null;
        return Boolean(inMemoryAccessToken && inMemoryUser);
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();

    return refreshPromise;
  }

  /**
   * Authenticated fetch wrapper that automatically refreshes expired access tokens once.
   */
  public static async authenticatedFetch(url: string, options: RequestInit = {}): Promise<Response> {
    const makeRequest = (token: string | null) => {
      const headers = new Headers(options.headers || {});
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(url, {
        ...options,
        headers,
        credentials: 'include',
      });
    };

    let response = await makeRequest(inMemoryAccessToken);
    if (response.status === 401) {
      const refreshed = await this.refreshAccessToken();
      if (refreshed) {
        response = await makeRequest(inMemoryAccessToken);
      }
    }
    return response;
  }

  /**
   * Authenticates user against the backend auth server.
   */
  public static async login(
    email: string,
    role: UserRole,
    password: string,
    adminPasscode?: string
  ): Promise<{ success: boolean; user?: VyntraUser; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, role, adminPasscode }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: data.error || 'Authentication failed.' };
      }

      inMemoryAccessToken = data.accessToken || null;
      inMemoryUser = data.user || null;
      if (data.user) {
        authChannel?.postMessage({ type: 'LOGIN', user: data.user });
      }

      return { success: true, user: data.user };
    } catch {
      return { success: false, error: 'Unable to reach authentication server. Ensure backend is running.' };
    }
  }

  /**
   * Registers a new Enterprise Client account on the backend.
   */
  public static async register(data: {
    name: string;
    email: string;
    password: string;
    organization: string;
    title: string;
    role: UserRole;
  }): Promise<{ success: boolean; user?: VyntraUser; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/register`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, error: payload.error || 'Registration failed.' };
      }

      inMemoryAccessToken = payload.accessToken || null;
      inMemoryUser = payload.user || null;
      if (payload.user) {
        authChannel?.postMessage({ type: 'LOGIN', user: payload.user });
      }

      return { success: true, user: payload.user };
    } catch {
      return { success: false, error: 'Unable to reach authentication server. Ensure backend is running.' };
    }
  }

  /**
   * Logs out current session on backend and clears in-memory state.
   */
  public static async logout(): Promise<void> {
    try {
      await fetch(`${API_BASE}/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: inMemoryAccessToken ? { Authorization: `Bearer ${inMemoryAccessToken}` } : {},
      });
    } catch {
      // Proceed with local cleanup even if network fails
    } finally {
      inMemoryAccessToken = null;
      inMemoryUser = null;
      authChannel?.postMessage({ type: 'LOGOUT' });
    }
  }

  /**
   * Logs out from all active devices.
   */
  public static async logoutAllDevices(): Promise<void> {
    try {
      await this.authenticatedFetch(`${API_BASE}/logout-all`, { method: 'POST' });
    } finally {
      inMemoryAccessToken = null;
      inMemoryUser = null;
      authChannel?.postMessage({ type: 'LOGOUT' });
    }
  }

  /**
   * Lists active sessions for the current user.
   */
  public static async getActiveSessions(): Promise<ActiveSessionInfo[]> {
    const res = await this.authenticatedFetch(`${API_BASE}/sessions`);
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    return data.sessions || [];
  }

  /**
   * Revokes a specific session by ID.
   */
  public static async revokeSession(sessionId: string): Promise<boolean> {
    const res = await this.authenticatedFetch(`${API_BASE}/sessions/${sessionId}`, {
      method: 'DELETE',
    });
    return res.ok;
  }
}
