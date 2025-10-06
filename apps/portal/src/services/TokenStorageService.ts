/**
 * @fileoverview Token Storage Service
 * @description Manages JWT token storage operations
 *
 * @architecture Clean Architecture - Infrastructure Layer
 * @pattern Single Responsibility Principle (SOLID)
 *
 * @responsibility ONLY token storage/retrieval operations
 * - Store access and refresh tokens
 * - Retrieve tokens from storage
 * - Clear tokens on logout
 * - Check token existence
 *
 * @rationale
 * - Separation of Concerns: Storage logic isolated from HTTP/business logic
 * - Easy to test: Mock localStorage in unit tests
 * - Easy to swap: Change from localStorage → sessionStorage/IndexedDB/cookies
 * - Security: Centralized place to add encryption/secure storage
 *
 * @performance Fast O(1) operations via localStorage
 */

import type { AuthTokens } from '../shared/types/auth.types';

// =============================================================================
// CONSTANTS
// =============================================================================

/**
 * @constant STORAGE_KEYS
 * @description Centralized storage key names to avoid typos
 * @pattern Constants Pattern (avoid magic strings)
 */
const STORAGE_KEYS = {
  ACCESS_TOKEN: 'auth_access_token',
  REFRESH_TOKEN: 'auth_refresh_token',
} as const;

// =============================================================================
// TOKEN STORAGE SERVICE
// =============================================================================

/**
 * @class TokenStorageService
 * @description Service for managing JWT token storage
 * @pattern Single Responsibility Principle (SOLID)
 *
 * @responsibility
 * ONLY handles token storage operations. Does NOT:
 * - Make HTTP requests
 * - Validate tokens
 * - Refresh tokens
 * - Handle authentication logic
 *
 * @example
 * ```typescript
 * const tokenStorage = new TokenStorageService();
 *
 * // Store tokens after login
 * tokenStorage.setTokens({
 *   accessToken: 'jwt...',
 *   refreshToken: 'jwt...',
 *   expiresIn: 1234567890
 * });
 *
 * // Retrieve access token for API calls
 * const token = tokenStorage.getAccessToken();
 *
 * // Clear on logout
 * tokenStorage.clearTokens();
 * ```
 */
export class TokenStorageService {
  /**
   * @method setTokens
   * @description Store both access and refresh tokens (DEPRECATED)
   *
   * @param {AuthTokens} tokens - Token pair to store
   *
   * @performance O(1) - Two localStorage writes
   * @sideEffects Writes to localStorage
   *
   * @deprecated Tokens are now stored in httpOnly cookies (Phase 5 completed)
   * @note This method is kept for backward compatibility only
   */
  setTokens(tokens: AuthTokens): void {
    try {
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
      localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    } catch (error) {
      // Storage quota exceeded or localStorage disabled
      console.error('[TokenStorage] Failed to store tokens:', error);
      // Fail silently - app will prompt for re-login
    }
  }

  /**
   * @method getAccessToken
   * @description Retrieve the access token
   *
   * @returns {string | null} Access token or null if not found
   *
   * @performance O(1) - Single localStorage read
   *
   * @usage
   * Used by HttpClient to inject Authorization header
   */
  getAccessToken(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    } catch (error) {
      console.error('[TokenStorage] Failed to read access token:', error);
      return null;
    }
  }

  /**
   * @method getRefreshToken
   * @description Retrieve the refresh token
   *
   * @returns {string | null} Refresh token or null if not found
   *
   * @performance O(1) - Single localStorage read
   *
   * @usage
   * Used by HttpClient when access token expires (401 response)
   */
  getRefreshToken(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    } catch (error) {
      console.error('[TokenStorage] Failed to read refresh token:', error);
      return null;
    }
  }

  /**
   * @method clearTokens
   * @description Remove all stored tokens (legacy localStorage cleanup)
   *
   * @performance O(1) - Two localStorage deletes
   * @sideEffects Removes items from localStorage
   *
   * @usage
   * Called on logout to clear any legacy tokens from localStorage
   * (Tokens are now in httpOnly cookies as of Phase 5)
   */
  clearTokens(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
      localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    } catch (error) {
      console.error('[TokenStorage] Failed to clear tokens:', error);
      // Continue anyway - user initiated logout
    }
  }

  /**
   * @method hasTokens
   * @description Check if both tokens exist in storage
   *
   * @returns {boolean} True if both tokens exist, false otherwise
   *
   * @performance O(1) - Two localStorage reads
   *
   * @usage
   * Quick check for authentication status before making API calls
   *
   * @note Does NOT validate token expiration - only checks existence
   */
  hasTokens(): boolean {
    return !!(this.getAccessToken() && this.getRefreshToken());
  }

  /**
   * @method setAccessToken
   * @description Update only the access token (used after refresh)
   *
   * @param {string} accessToken - New access token
   *
   * @performance O(1) - Single localStorage write
   *
   * @usage
   * Called by HttpClient after successful token refresh
   */
  setAccessToken(accessToken: string): void {
    try {
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
    } catch (error) {
      console.error('[TokenStorage] Failed to update access token:', error);
    }
  }
}

// =============================================================================
// SINGLETON EXPORT
// =============================================================================

/**
 * @constant tokenStorage
 * @description Singleton instance for application-wide use
 * @pattern Singleton Pattern
 *
 * @rationale
 * - Single source of truth for token storage
 * - Shared across entire application
 * - Easy to mock in tests
 */
export const tokenStorage = new TokenStorageService();
