/**
 * @fileoverview HTTP Client Service
 * @description Centralized HTTP client with automatic token management
 *
 * @architecture Clean Architecture - Infrastructure Layer
 * @pattern Single Responsibility Principle (SOLID)
 *
 * @responsibility ONLY HTTP operations with interceptors
 * - Configure Axios instance
 * - Inject authorization tokens
 * - Handle token refresh on 401
 * - Provide typed HTTP methods
 *
 * @rationale
 * - Separation of Concerns: HTTP logic isolated from business/storage
 * - DRY: Token injection/refresh logic in ONE place
 * - Testable: Easy to mock for unit tests
 * - Maintainable: All HTTP config centralized
 *
 * @performance
 * - Automatic token refresh (no manual retry needed)
 * - Request/response interceptors (minimal overhead)
 * - Connection pooling via Axios
 */

import axios, { AxiosInstance, AxiosRequestConfig, AxiosError } from 'axios';
import type { TokenStorageService } from './TokenStorageService';

// =============================================================================
// CONFIGURATION
// =============================================================================

/**
 * @constant API_CONFIG
 * @description Centralized HTTP client configuration
 */
const API_CONFIG = {
  BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1',
  TIMEOUT: 30000, // 30 seconds (OAuth flows can be slow)
  HEADERS: {
    'Content-Type': 'application/json',
  },
} as const;

// =============================================================================
// HTTP CLIENT SERVICE
// =============================================================================

/**
 * @class HttpClient
 * @description Axios wrapper with automatic token management
 * @pattern Single Responsibility Principle (SOLID)
 *
 * @responsibility
 * ONLY handles HTTP operations. Does NOT:
 * - Store tokens (TokenStorageService handles that)
 * - Define API endpoints (Repository handles that)
 * - Transform business data (Repository handles that)
 *
 * @example
 * ```typescript
 * const httpClient = new HttpClient(baseURL, tokenStorage);
 *
 * // GET request
 * const data = await httpClient.get<User>('/auth/me');
 *
 * // POST request
 * const response = await httpClient.post<AuthResponse>('/auth/login', {
 *   email: 'user@example.com',
 *   password: 'password123'
 * });
 * ```
 */
export class HttpClient {
  private readonly client: AxiosInstance;
  private isRefreshing = false;
  private refreshSubscribers: ((token: string) => void)[] = [];

  /**
   * @constructor
   * @param {string} baseURL - API base URL
   * @param {TokenStorageService} tokenStorage - Token storage service
   *
   * @pattern Dependency Injection (SOLID - DIP)
   * @rationale TokenStorageService injected = easy to test/swap
   */
  constructor(
    private readonly baseURL: string,
    private readonly tokenStorage: TokenStorageService
  ) {
    this.client = axios.create({
      baseURL,
      timeout: API_CONFIG.TIMEOUT,
      headers: API_CONFIG.HEADERS,
      withCredentials: true, // REQUIRED: Send cookies with requests
    });

    this.setupInterceptors();
  }

  // ===========================================================================
  // INTERCEPTOR SETUP
  // ===========================================================================

  /**
   * @method setupInterceptors
   * @description Configure request/response interceptors
   * @private
   *
   * @interceptors
   * 1. Request: Inject access token into Authorization header
   * 2. Response: Handle 401 errors with automatic token refresh
   */
  private setupInterceptors(): void {
    // REQUEST INTERCEPTOR: No longer needed - cookies sent automatically
    // (Kept for future use if needed)
    this.client.interceptors.request.use(
      (config) => config,
      (error) => Promise.reject(error)
    );

    // RESPONSE INTERCEPTOR: Handle 401 with token refresh
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

        // If 401 and not already retried
        if (error.response?.status === 401 && !originalRequest._retry) {
          if (this.isRefreshing) {
            // Wait for ongoing refresh to complete
            return new Promise((resolve) => {
              this.refreshSubscribers.push((token: string) => {
                if (originalRequest.headers) {
                  originalRequest.headers.Authorization = `Bearer ${token}`;
                }
                resolve(this.client(originalRequest));
              });
            });
          }

          originalRequest._retry = true;
          this.isRefreshing = true;

          try {
            // Call refresh endpoint (no body needed - uses cookies)
            await axios.post(
              `${this.baseURL}/auth/refresh`,
              {},
              { withCredentials: true } // Send cookies
            );

            // No need to store tokens - they're in httpOnly cookies
            // Notify all waiting requests
            this.refreshSubscribers.forEach((callback) => callback('refreshed'));
            this.refreshSubscribers = [];

            // Retry original request (cookies automatically sent)
            return this.client(originalRequest);
          } catch (refreshError) {
            // Refresh failed - clear tokens
            this.tokenStorage.clearTokens();
            this.refreshSubscribers = [];

            // ✅ DO NOT use window.location.href - violates SRP
            // React Router handles navigation via <Navigate /> in ProtectedRoute
            // AuthStore will set status to IDLE on error, triggering redirect

            return Promise.reject(refreshError);
          } finally {
            this.isRefreshing = false;
          }
        }

        return Promise.reject(error);
      }
    );
  }

  // ===========================================================================
  // HTTP METHODS
  // ===========================================================================

  /**
   * @method get
   * @description Perform GET request
   *
   * @template T - Response data type
   * @param {string} url - Endpoint URL (relative to baseURL)
   * @param {AxiosRequestConfig} config - Optional Axios config
   * @returns {Promise<T>} Response data
   *
   * @example
   * ```typescript
   * const user = await httpClient.get<User>('/auth/me');
   * ```
   */
  async get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.get<T>(url, config);
    return response.data;
  }

  /**
   * @method post
   * @description Perform POST request
   *
   * @template T - Response data type
   * @param {string} url - Endpoint URL
   * @param {any} data - Request body
   * @param {AxiosRequestConfig} config - Optional Axios config
   * @returns {Promise<T>} Response data
   *
   * @example
   * ```typescript
   * const response = await httpClient.post<AuthResponse>('/auth/login', {
   *   email: 'user@example.com',
   *   password: 'password123'
   * });
   * ```
   */
  async post<T>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.post<T>(url, data, config);
    return response.data;
  }

  /**
   * @method put
   * @description Perform PUT request
   *
   * @template T - Response data type
   * @param {string} url - Endpoint URL
   * @param {any} data - Request body
   * @param {AxiosRequestConfig} config - Optional Axios config
   * @returns {Promise<T>} Response data
   */
  async put<T>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.put<T>(url, data, config);
    return response.data;
  }

  /**
   * @method patch
   * @description Perform PATCH request
   *
   * @template T - Response data type
   * @param {string} url - Endpoint URL
   * @param {any} data - Request body
   * @param {AxiosRequestConfig} config - Optional Axios config
   * @returns {Promise<T>} Response data
   */
  async patch<T>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.patch<T>(url, data, config);
    return response.data;
  }

  /**
   * @method delete
   * @description Perform DELETE request
   *
   * @template T - Response data type
   * @param {string} url - Endpoint URL
   * @param {AxiosRequestConfig} config - Optional Axios config
   * @returns {Promise<T>} Response data
   */
  async delete<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    const response = await this.client.delete<T>(url, config);
    return response.data;
  }
}
