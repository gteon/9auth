/**
 * @fileoverview Dependency Injection Container
 * @description Centralized service instantiation and wiring
 *
 * @pattern Dependency Injection Container
 * @pattern Singleton Pattern
 *
 * @rationale
 * - Single source of truth for all service instances
 * - Easy to mock entire stack in tests
 * - Clear dependency graph visualization
 * - Prevents circular dependencies
 *
 * @usage
 * ```typescript
 * import { authRepository, tokenStorage, httpClient } from '@/infrastructure/api';
 *
 * // Use in components/stores
 * const user = await authRepository.getCurrentUser();
 * ```
 */

import { tokenStorage } from '../../services/TokenStorageService';
import { HttpClient } from '../../services/HttpClient';
import { AuthRepository } from './AuthRepository';

// =============================================================================
// CONFIGURATION
// =============================================================================

/**
 * @constant API_BASE_URL
 * @description API base URL from environment or default
 */
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api/v1';

// =============================================================================
// SERVICE INSTANCES (SINGLETONS)
// =============================================================================

/**
 * @description Service initialization order (respects dependencies)
 *
 * 1. TokenStorageService (no dependencies)
 * 2. HttpClient (depends on TokenStorageService)
 * 3. AuthRepository (depends on HttpClient + TokenStorageService)
 */

/**
 * @constant httpClient
 * @description Singleton HTTP client instance
 * @pattern Singleton Pattern
 */
export const httpClient = new HttpClient(API_BASE_URL, tokenStorage);

/**
 * @constant authRepository
 * @description Singleton auth repository instance
 * @pattern Singleton Pattern
 */
export const authRepository = new AuthRepository(httpClient, tokenStorage);

// =============================================================================
// RE-EXPORTS
// =============================================================================

/**
 * Re-export services for direct access if needed
 */
export { tokenStorage } from '../../services/TokenStorageService';
export { HttpClient } from '../../services/HttpClient';
export { AuthRepository, ApiError } from './AuthRepository';
export type {
  IAuthRepository,
  IAuthenticationService,
  IRegistrationService,
  IOAuthService,
  IUserService,
} from './AuthRepository';

// Export types for testing/mocking
export type { TokenStorageService } from '../../services/TokenStorageService';
