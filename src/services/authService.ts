/**
 * VYNTRA Auth Service — Stub
 * Login is disabled. The app opens directly without authentication.
 * This stub keeps type exports intact so no other file needs changing.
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

export class AuthService {
  public static getCurrentUser(): VyntraUser | null { return null; }
  public static getAccessToken(): string | null { return null; }
  public static isAuthenticated(): boolean { return false; }
  public static async restoreSession(): Promise<VyntraUser | null> { return null; }
  public static async refreshAccessToken(): Promise<boolean> { return false; }
  public static async login(
    _email?: string,
    _role?: UserRole,
    _password?: string,
    _adminPasscode?: string
  ): Promise<{ success: boolean; user?: VyntraUser; error?: string }> {
    return { success: false, error: 'Auth is disabled.' };
  }
  public static async register(_data?: {
    name?: string;
    email?: string;
    password?: string;
    organization?: string;
    title?: string;
    role?: UserRole;
  }): Promise<{ success: boolean; user?: VyntraUser; error?: string }> {
    return { success: false, error: 'Auth is disabled.' };
  }
  public static async logout(): Promise<void> {}
  public static async logoutAllDevices(): Promise<void> {}
  public static onAuthSync(_cb: (e: { type: 'LOGOUT' | 'LOGIN'; user?: VyntraUser }) => void): () => void {
    return () => {};
  }
  public static async getActiveSessions(): Promise<ActiveSessionInfo[]> { return []; }
  public static async revokeSession(_id: string): Promise<boolean> { return false; }
  public static async authenticatedFetch(url: string, options: RequestInit = {}): Promise<Response> {
    return fetch(url, options);
  }
}
