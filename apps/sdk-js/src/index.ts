/**
 * @fileoverview 9Auth SDK - JavaScript/TypeScript Client
 * @description Universal authentication SDK for all applications
 * @organization Khalak
 * @version 1.0.0
 */

import axios, { AxiosInstance, AxiosError } from 'axios';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

export interface AuthConfig {
  apiUrl: string;
  applicationId: string;
  apiKey?: string;
  storage?: Storage;
  autoRefresh?: boolean;
  onAuthChange?: (user: User | null) => void;
}

export interface User {
  id: string;
  email?: string;
  username: string;
  firstName?: string;
  lastName?: string;
  displayName?: string;
  avatarUrl?: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  provider: AuthProvider;
  roles?: string[];
  permissions?: string[];
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  id: string;
  userId: string;
  applicationId: string;
  expiresAt: string;
  lastActivityAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterCredentials {
  email: string;
  username: string;
  password: string;
  firstName?: string;
  lastName?: string;
}

export interface OAuthOptions {
  provider: 'google' | 'facebook' | 'github' | 'microsoft' | 'apple';
  redirectUrl?: string;
  scopes?: string[];
}

export interface SSOExchangeRequest {
  token: string;
  targetApplicationId?: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  errors?: Array<{ field: string; message: string }>;
}

export enum AuthProvider {
  LOCAL = 'LOCAL',
  GOOGLE = 'GOOGLE',
  FACEBOOK = 'FACEBOOK',
  GITHUB = 'GITHUB',
  MICROSOFT = 'MICROSOFT',
  APPLE = 'APPLE',
  GUEST = 'GUEST',
}

// =============================================================================
// MAIN SDK CLASS
// =============================================================================

export class Auth {
  private config: AuthConfig;
  private client: AxiosInstance;
  private storage: Storage;
  private currentUser: User | null = null;
  private refreshTimer?: NodeJS.Timeout;
  private wsConnection?: WebSocket;

  constructor(config: AuthConfig) {
    this.config = {
      autoRefresh: true,
      ...config,
    };

    this.storage = config.storage || (typeof window !== 'undefined' ? window.localStorage : null) || new MemoryStorage();

    // Initialize HTTP client
    this.client = axios.create({
      baseURL: `${config.apiUrl}/api/v1`,
      headers: {
        'Content-Type': 'application/json',
        'X-Application-Id': config.applicationId,
        ...(config.apiKey && { 'X-API-Key': config.apiKey }),
      },
      withCredentials: true, // Send cookies
    });

    // Setup interceptors
    this.setupInterceptors();

    // Initialize user from storage
    this.initializeUser();
  }

  /**
   * Setup axios interceptors
   */
  private setupInterceptors(): void {
    // Request interceptor - add token
    this.client.interceptors.request.use(
      (config) => {
        const token = this.getAccessToken();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor - handle token refresh
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const originalRequest = error.config as any;

        if (error.response?.status === 401 && !originalRequest._retry) {
          originalRequest._retry = true;

          try {
            await this.refreshToken();
            return this.client(originalRequest);
          } catch (refreshError) {
            this.logout();
            throw refreshError;
          }
        }

        return Promise.reject(error);
      }
    );
  }

  /**
   * Initialize user from storage
   */
  private async initializeUser(): Promise<void> {
    const token = this.getAccessToken();
    if (token) {
      try {
        const user = await this.getMe();
        this.setCurrentUser(user);
      } catch {
        this.clearAuth();
      }
    }
  }

  // ===========================================================================
  // AUTHENTICATION METHODS
  // ===========================================================================

  /**
   * Login with email and password
   */
  async login(credentials: LoginCredentials): Promise<User> {
    const response = await this.client.post<ApiResponse<{ user: User; tokens: AuthTokens }>>(
      '/auth/login',
      credentials
    );

    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'Login failed');
    }

    const { user, tokens } = response.data.data;
    this.handleAuthSuccess(user, tokens);
    return user;
  }

  /**
   * Register new user
   */
  async register(credentials: RegisterCredentials): Promise<User> {
    const response = await this.client.post<ApiResponse<{ user: User; tokens: AuthTokens }>>(
      '/auth/register',
      credentials
    );

    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'Registration failed');
    }

    const { user, tokens } = response.data.data;
    this.handleAuthSuccess(user, tokens);
    return user;
  }

  /**
   * Logout
   */
  async logout(): Promise<void> {
    try {
      await this.client.post('/auth/logout');
    } catch {
      // Ignore errors
    } finally {
      this.clearAuth();
    }
  }

  /**
   * Create guest session
   */
  async loginAsGuest(): Promise<User> {
    const response = await this.client.post<ApiResponse<{ user: User; tokens: AuthTokens }>>(
      '/auth/guest'
    );

    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'Guest login failed');
    }

    const { user, tokens } = response.data.data;
    this.handleAuthSuccess(user, tokens);
    return user;
  }

  /**
   * Upgrade guest to permanent account
   */
  async upgradeGuest(credentials: RegisterCredentials): Promise<User> {
    const response = await this.client.post<ApiResponse<{ user: User; tokens: AuthTokens }>>(
      '/auth/upgrade-guest',
      credentials
    );

    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'Upgrade failed');
    }

    const { user, tokens } = response.data.data;
    this.handleAuthSuccess(user, tokens);
    return user;
  }

  /**
   * Refresh access token
   */
  async refreshToken(): Promise<void> {
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const response = await this.client.post<ApiResponse<{ tokens: AuthTokens }>>(
      '/auth/refresh',
      { refreshToken }
    );

    if (!response.data.success || !response.data.data) {
      throw new Error('Token refresh failed');
    }

    const { tokens } = response.data.data;
    this.storeTokens(tokens);
    this.scheduleTokenRefresh(tokens.expiresIn);
  }

  // ===========================================================================
  // OAUTH METHODS
  // ===========================================================================

  /**
   * Get OAuth authorization URL
   */
  getOAuthUrl(options: OAuthOptions): string {
    const params = new URLSearchParams({
      applicationId: this.config.applicationId,
      redirectUrl: options.redirectUrl || window.location.origin + '/auth/callback',
      ...(options.scopes && { scopes: options.scopes.join(',') }),
    });

    return `${this.config.apiUrl}/api/v1/auth/oauth/${options.provider}?${params}`;
  }

  /**
   * Handle OAuth callback
   */
  async handleOAuthCallback(code: string, provider: string): Promise<User> {
    const response = await this.client.post<ApiResponse<{ user: User; tokens: AuthTokens }>>(
      `/auth/oauth/${provider}/callback`,
      { code }
    );

    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'OAuth authentication failed');
    }

    const { user, tokens } = response.data.data;
    this.handleAuthSuccess(user, tokens);
    return user;
  }

  // ===========================================================================
  // SSO METHODS
  // ===========================================================================

  /**
   * Exchange SSO token for application-specific token
   */
  async exchangeSSOToken(request: SSOExchangeRequest): Promise<User> {
    const response = await this.client.post<ApiResponse<{ user: User; tokens: AuthTokens }>>(
      '/sso/exchange',
      request
    );

    if (!response.data.success || !response.data.data) {
      throw new Error(response.data.message || 'SSO exchange failed');
    }

    const { user, tokens } = response.data.data;
    this.handleAuthSuccess(user, tokens);
    return user;
  }

  /**
   * Get SSO token for current session
   */
  async getSSOToken(): Promise<string> {
    const response = await this.client.get<ApiResponse<{ token: string }>>('/sso/token');

    if (!response.data.success || !response.data.data) {
      throw new Error('Failed to get SSO token');
    }

    return response.data.data.token;
  }

  // ===========================================================================
  // USER METHODS
  // ===========================================================================

  /**
   * Get current user
   */
  async getMe(): Promise<User> {
    const response = await this.client.get<ApiResponse<{ user: User }>>('/auth/me');

    if (!response.data.success || !response.data.data) {
      throw new Error('Failed to get user');
    }

    return response.data.data.user;
  }

  /**
   * Update user profile
   */
  async updateProfile(updates: Partial<User>): Promise<User> {
    const response = await this.client.patch<ApiResponse<{ user: User }>>('/users/profile', updates);

    if (!response.data.success || !response.data.data) {
      throw new Error('Failed to update profile');
    }

    const user = response.data.data.user;
    this.setCurrentUser(user);
    return user;
  }

  /**
   * Change password
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const response = await this.client.post<ApiResponse>('/users/change-password', {
      currentPassword,
      newPassword,
    });

    if (!response.data.success) {
      throw new Error(response.data.message || 'Failed to change password');
    }
  }

  /**
   * Request password reset
   */
  async requestPasswordReset(email: string): Promise<void> {
    const response = await this.client.post<ApiResponse>('/auth/forgot-password', { email });

    if (!response.data.success) {
      throw new Error(response.data.message || 'Failed to request password reset');
    }
  }

  /**
   * Reset password with token
   */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    const response = await this.client.post<ApiResponse>('/auth/reset-password', {
      token,
      newPassword,
    });

    if (!response.data.success) {
      throw new Error(response.data.message || 'Failed to reset password');
    }
  }

  // ===========================================================================
  // SESSION METHODS
  // ===========================================================================

  /**
   * Get active sessions
   */
  async getSessions(): Promise<Session[]> {
    const response = await this.client.get<ApiResponse<{ sessions: Session[] }>>('/sessions');

    if (!response.data.success || !response.data.data) {
      throw new Error('Failed to get sessions');
    }

    return response.data.data.sessions;
  }

  /**
   * Revoke session
   */
  async revokeSession(sessionId: string): Promise<void> {
    const response = await this.client.delete<ApiResponse>(`/sessions/${sessionId}`);

    if (!response.data.success) {
      throw new Error('Failed to revoke session');
    }
  }

  /**
   * Revoke all sessions except current
   */
  async revokeAllSessions(): Promise<void> {
    const response = await this.client.post<ApiResponse>('/sessions/revoke-all');

    if (!response.data.success) {
      throw new Error('Failed to revoke sessions');
    }
  }

  // ===========================================================================
  // WEBSOCKET METHODS
  // ===========================================================================

  /**
   * Connect to WebSocket for real-time events
   */
  connectWebSocket(): void {
    if (this.wsConnection) return;

    const token = this.getAccessToken();
    if (!token) {
      throw new Error('Authentication required for WebSocket connection');
    }

    const wsUrl = this.config.apiUrl.replace(/^http/, 'ws');
    this.wsConnection = new WebSocket(`${wsUrl}/ws/auth?token=${token}`);

    this.wsConnection.onopen = () => {
      console.log('9Auth WebSocket connected');
    };

    this.wsConnection.onmessage = (event) => {
      const data = JSON.parse(event.data);
      this.handleWebSocketMessage(data);
    };

    this.wsConnection.onerror = (error) => {
      console.error('9Auth WebSocket error:', error);
    };

    this.wsConnection.onclose = () => {
      console.log('9Auth WebSocket disconnected');
      this.wsConnection = undefined;
    };
  }

  /**
   * Disconnect WebSocket
   */
  disconnectWebSocket(): void {
    if (this.wsConnection) {
      this.wsConnection.close();
      this.wsConnection = undefined;
    }
  }

  /**
   * Handle WebSocket message
   */
  private handleWebSocketMessage(message: any): void {
    switch (message.type) {
      case 'user:updated':
        if (message.userId === this.currentUser?.id) {
          this.getMe().then(user => this.setCurrentUser(user));
        }
        break;
      case 'session:expired':
      case 'session:revoked':
        this.clearAuth();
        break;
      case 'security:alert':
        console.warn('Security alert:', message);
        break;
    }
  }

  // ===========================================================================
  // HELPER METHODS
  // ===========================================================================

  /**
   * Handle successful authentication
   */
  private handleAuthSuccess(user: User, tokens: AuthTokens): void {
    this.storeTokens(tokens);
    this.setCurrentUser(user);

    if (this.config.autoRefresh) {
      this.scheduleTokenRefresh(tokens.expiresIn);
    }

    // Connect WebSocket if available
    if (typeof WebSocket !== 'undefined') {
      this.connectWebSocket();
    }
  }

  /**
   * Store tokens
   */
  private storeTokens(tokens: AuthTokens): void {
    this.storage.setItem('auth_access_token', tokens.accessToken);
    this.storage.setItem('auth_refresh_token', tokens.refreshToken);
    this.storage.setItem('auth_token_expires', String(Date.now() + tokens.expiresIn * 1000));
  }

  /**
   * Get access token
   */
  getAccessToken(): string | null {
    return this.storage.getItem('auth_access_token');
  }

  /**
   * Get refresh token
   */
  private getRefreshToken(): string | null {
    return this.storage.getItem('auth_refresh_token');
  }

  /**
   * Set current user
   */
  private setCurrentUser(user: User | null): void {
    this.currentUser = user;
    if (user) {
      this.storage.setItem('auth_user', JSON.stringify(user));
    } else {
      this.storage.removeItem('auth_user');
    }

    // Notify listeners
    if (this.config.onAuthChange) {
      this.config.onAuthChange(user);
    }
  }

  /**
   * Clear authentication
   */
  private clearAuth(): void {
    this.currentUser = null;
    this.storage.removeItem('auth_access_token');
    this.storage.removeItem('auth_refresh_token');
    this.storage.removeItem('auth_token_expires');
    this.storage.removeItem('auth_user');

    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
      this.refreshTimer = undefined;
    }

    this.disconnectWebSocket();

    // Notify listeners
    if (this.config.onAuthChange) {
      this.config.onAuthChange(null);
    }
  }

  /**
   * Schedule token refresh
   */
  private scheduleTokenRefresh(expiresIn: number): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }

    // Refresh 5 minutes before expiration
    const refreshTime = (expiresIn - 300) * 1000;
    this.refreshTimer = setTimeout(() => {
      this.refreshToken().catch(() => this.clearAuth());
    }, refreshTime);
  }

  // ===========================================================================
  // PUBLIC PROPERTIES
  // ===========================================================================

  /**
   * Get current user
   */
  get user(): User | null {
    return this.currentUser;
  }

  /**
   * Check if authenticated
   */
  get isAuthenticated(): boolean {
    return !!this.currentUser;
  }

  /**
   * Check if guest
   */
  get isGuest(): boolean {
    return this.currentUser?.provider === AuthProvider.GUEST;
  }
}

// =============================================================================
// MEMORY STORAGE FOR NODE.JS
// =============================================================================

class MemoryStorage implements Storage {
  private data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) || null;
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] || null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

// =============================================================================
// EXPORTS
// =============================================================================

export default Auth;