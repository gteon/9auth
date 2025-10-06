/**
 * @fileoverview Authentication Repository - Infrastructure Layer
 * @description Repository pattern implementation for auth API operations
 *
 * @architecture Clean Architecture - Infrastructure Layer
 * @pattern Repository Pattern (Martin Fowler, PoEAA)
 * @pattern Single Responsibility Principle (SOLID) - REFACTORED
 *
 * @refactoring Phase 3: SOLID Compliance
 * BEFORE: AuthRepository had 5 responsibilities (SRP violation)
 * AFTER: Now ONLY handles API calls, delegates to:
 * - TokenStorageService: Token storage operations
 * - HttpClient: HTTP requests with token management
 *
 * @responsibility
 * ONLY API endpoint calls for authentication. Does NOT:
 * - Store tokens (TokenStorageService)
 * - Manage HTTP client (HttpClient)
 * - Handle token refresh (HttpClient)
 * - Inject authorization headers (HttpClient)
 */

import type { HttpClient } from '../../services/HttpClient';
import type { TokenStorageService } from '../../services/TokenStorageService';
import type {
  AuthTokens,
  AuthResponse,
  LoginCredentials,
  RegisterCredentials,
  UpgradeGuestCredentials,
} from '../../shared/types/auth.types';

// =============================================================================
// API ERROR CLASS
// =============================================================================

/**
 * @class ApiError
 * @description Custom error class for API-related errors
 * @extends Error
 *
 * @usage
 * Thrown by repository methods when API calls fail
 * Includes HTTP status code and error details for debugging
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly code?: string,
    public readonly details?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// =============================================================================
// INTERFACE SEGREGATION (SOLID - ISP)
// =============================================================================

/**
 * @interface IAuthenticationService
 * @description Core authentication operations
 * @pattern Interface Segregation Principle (SOLID)
 */
export interface IAuthenticationService {
  login(credentials: LoginCredentials): Promise<AuthResponse>;
  logout(): Promise<void>;
  refreshAccessToken(refreshToken: string): Promise<AuthTokens>;
}

/**
 * @interface IRegistrationService
 * @description User registration operations
 * @pattern Interface Segregation Principle (SOLID)
 */
export interface IRegistrationService {
  register(credentials: RegisterCredentials): Promise<AuthResponse>;
  createGuestSession(): Promise<AuthResponse>;
  upgradeGuestAccount(credentials: UpgradeGuestCredentials): Promise<AuthResponse>;
}

/**
 * @interface IOAuthService
 * @description OAuth provider operations
 * @pattern Interface Segregation Principle (SOLID)
 */
export interface IOAuthService {
  loginWithGoogle(code: string): Promise<AuthResponse>;
  loginWithFacebook(code: string): Promise<AuthResponse>;
}

/**
 * @interface IUserService
 * @description User profile operations
 * @pattern Interface Segregation Principle (SOLID)
 */
export interface IUserService {
  getCurrentUser(): Promise<AuthResponse>;
}

/**
 * @interface IAuthRepository
 * @description Combined interface for backward compatibility
 * @pattern Interface Segregation Principle (SOLID)
 *
 * @rationale
 * Components can depend on smaller interfaces (IAuthenticationService, etc.)
 * or the full interface (IAuthRepository) based on their needs
 */
export interface IAuthRepository
  extends IAuthenticationService,
          IRegistrationService,
          IOAuthService,
          IUserService {}

// =============================================================================
// AUTH REPOSITORY
// =============================================================================

/**
 * @class AuthRepository
 * @description Refactored repository with proper separation of concerns
 * @implements {IAuthRepository}
 *
 * @pattern Dependency Injection (SOLID - DIP)
 * @pattern Single Responsibility Principle (SOLID - SRP)
 *
 * @dependencies
 * - HttpClient: Handles all HTTP operations
 * - TokenStorageService: Handles all token storage
 *
 * @example
 * ```typescript
 * const httpClient = new HttpClient(API_URL, tokenStorage);
 * const authRepository = new AuthRepository(httpClient, tokenStorage);
 *
 * // Login
 * const response = await authRepository.login({
 *   email: 'user@example.com',
 *   password: 'password123'
 * });
 * ```
 */
export class AuthRepository implements IAuthRepository {
  /**
   * @constructor
   * @param {HttpClient} httpClient - HTTP client service
   * @param {TokenStorageService} tokenStorage - Token storage service
   *
   * @pattern Dependency Injection (SOLID - DIP)
   * @rationale Services injected = easy to test, swap implementations
   */
  constructor(
    private readonly httpClient: HttpClient,
    private readonly tokenStorage: TokenStorageService
  ) {}

  // ===========================================================================
  // AUTHENTICATION METHODS
  // ===========================================================================

  /**
   * @method register
   * @description Register new user with email/password
   *
   * @param {RegisterCredentials} credentials - Registration data
   * @returns {Promise<AuthResponse>} User data and tokens
   *
   * @throws {ApiError} If registration fails
   */
  async register(credentials: RegisterCredentials): Promise<AuthResponse> {
    try {
      const response = await this.httpClient.post<AuthResponse>('/auth/register', credentials);

      // Tokens automatically stored in httpOnly cookies by server
      // No client-side storage needed (XSS protection)

      return response;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Registration failed',
        error.response?.status,
        error.response?.data?.code,
        error.response?.data?.details
      );
    }
  }

  /**
   * @method login
   * @description Login with email/password
   *
   * @param {LoginCredentials} credentials - Login data
   * @returns {Promise<AuthResponse>} User data and tokens
   *
   * @throws {ApiError} If login fails
   */
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    try {
      const response = await this.httpClient.post<AuthResponse>('/auth/login', credentials);

      // Tokens automatically stored in httpOnly cookies by server

      return response;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Login failed',
        error.response?.status,
        error.response?.data?.code,
        error.response?.data?.details
      );
    }
  }

  /**
   * @method logout
   * @description Logout current user
   *
   * @returns {Promise<void>}
   *
   * @note
   * - Calls logout endpoint to invalidate server-side session
   * - Clears local tokens even if API call fails
   */
  async logout(): Promise<void> {
    try {
      await this.httpClient.post<void>('/auth/logout');
    } catch (error) {
      // Log error but continue with local logout
      console.error('[AuthRepository] Logout API call failed:', error);
    } finally {
      // Always clear local tokens
      this.tokenStorage.clearTokens();
    }
  }

  /**
   * @method refreshAccessToken
   * @description Refresh access token using refresh token
   *
   * @param {string} refreshToken - Refresh token
   * @returns {Promise<AuthTokens>} New token pair
   *
   * @throws {ApiError} If refresh fails
   *
   * @note This method is rarely called directly - HttpClient handles it automatically
   */
  async refreshAccessToken(_refreshToken: string): Promise<AuthTokens> {
    try {
      await this.httpClient.post<{ message: string }>('/auth/refresh', {});

      // Tokens automatically rotated in httpOnly cookies by server
      // Return empty object (tokens not accessible to client anyway)
      return { accessToken: '', refreshToken: '', expiresIn: 0 } as AuthTokens;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Token refresh failed',
        error.response?.status,
        error.response?.data?.code
      );
    }
  }

  // ===========================================================================
  // OAUTH METHODS
  // ===========================================================================

  /**
   * @method loginWithGoogle
   * @description Authenticate with Google OAuth
   *
   * @param {string} code - Authorization code from Google
   * @returns {Promise<AuthResponse>} User data and tokens
   *
   * @throws {ApiError} If OAuth login fails
   */
  async loginWithGoogle(code: string): Promise<AuthResponse> {
    try {
      const response = await this.httpClient.post<AuthResponse>('/auth/google', { code });

      // Tokens automatically stored in httpOnly cookies by server

      return response;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Google login failed',
        error.response?.status,
        error.response?.data?.code
      );
    }
  }

  /**
   * @method loginWithFacebook
   * @description Authenticate with Facebook OAuth
   *
   * @param {string} code - Authorization code from Facebook
   * @returns {Promise<AuthResponse>} User data and tokens
   *
   * @throws {ApiError} If OAuth login fails
   */
  async loginWithFacebook(code: string): Promise<AuthResponse> {
    try {
      const response = await this.httpClient.post<AuthResponse>('/auth/facebook', { code });

      // Tokens automatically stored in httpOnly cookies by server

      return response;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Facebook login failed',
        error.response?.status,
        error.response?.data?.code
      );
    }
  }

  // ===========================================================================
  // GUEST & USER METHODS
  // ===========================================================================

  /**
   * @method createGuestSession
   * @description Create guest user session
   *
   * @returns {Promise<AuthResponse>} Guest user data and tokens
   *
   * @throws {ApiError} If guest creation fails
   */
  async createGuestSession(): Promise<AuthResponse> {
    try {
      const response = await this.httpClient.post<AuthResponse>('/auth/guest');

      // Tokens automatically stored in httpOnly cookies by server

      return response;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Guest session creation failed',
        error.response?.status,
        error.response?.data?.code
      );
    }
  }

  /**
   * @method upgradeGuestAccount
   * @description Upgrade guest account to permanent account
   *
   * @param {UpgradeGuestCredentials} credentials - Upgrade data (email, password)
   * @returns {Promise<AuthResponse>} Updated user data and tokens
   *
   * @throws {ApiError} If upgrade fails
   */
  async upgradeGuestAccount(credentials: UpgradeGuestCredentials): Promise<AuthResponse> {
    try {
      const response = await this.httpClient.post<AuthResponse>('/auth/upgrade-guest', credentials);

      // Tokens automatically stored in httpOnly cookies by server

      return response;
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Account upgrade failed',
        error.response?.status,
        error.response?.data?.code
      );
    }
  }

  /**
   * @method getCurrentUser
   * @description Get current authenticated user profile
   *
   * @returns {Promise<AuthResponse>} Current user data
   *
   * @throws {ApiError} If request fails (401 if not authenticated)
   *
   * @note Does NOT return tokens (security fix from Phase 1)
   */
  async getCurrentUser(): Promise<AuthResponse> {
    try {
      return await this.httpClient.get<AuthResponse>('/auth/me');
    } catch (error: any) {
      throw new ApiError(
        error.response?.data?.message || 'Failed to fetch user profile',
        error.response?.status,
        error.response?.data?.code
      );
    }
  }
}
