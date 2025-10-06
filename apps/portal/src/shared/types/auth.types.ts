/**
 * @fileoverview Types partagés pour le module d'authentification
 * @description Définitions TypeScript strictes pour garantir la type-safety
 * 
 * @architecture Domain-Driven Design - Shared Kernel
 * @pattern Value Objects (DDD) - Types immuables représentant des concepts métier
 * 
 * @reference TypeScript Handbook - Advanced Types
 * @reference Domain-Driven Design (Eric Evans, 2003)
 */

// =============================================================================
// ENUMS & CONSTANTS
// =============================================================================

/**
 * @enum AuthProvider
 * @description Énumération des fournisseurs d'authentification supportés
 * @immutable Utilisation d'enum TypeScript (structure immuable au runtime)
 * 
 * @rationale
 * Les enums TypeScript sont transpilés en objets JavaScript immuables
 * garantissant la cohérence des valeurs à travers l'application
 */
export enum AuthProvider {
    LOCAL = 'local',
    GOOGLE = 'google',
    FACEBOOK = 'facebook',
    GUEST = 'guest',
  }
  
  /**
   * @enum AuthStatus
   * @description États possibles du processus d'authentification
   * @pattern Finite State Machine (FSM)
   * 
   * @rationale
   * Implémente un automate fini pour gérer les transitions d'état
   * - IDLE: État initial, aucune authentification en cours
   * - LOADING: Authentification en cours (appel API)
   * - AUTHENTICATED: Utilisateur authentifié avec succès
   * - ERROR: Erreur lors de l'authentification
   */
  export enum AuthStatus {
    IDLE = 'idle',
    LOADING = 'loading',
    AUTHENTICATED = 'authenticated',
    ERROR = 'error',
  }
  
  // =============================================================================
  // ENTITÉS MÉTIER (Domain Entities)
  // =============================================================================
  
  /**
   * @interface User
   * @description Entité représentant un utilisateur authentifié
   * @pattern Entity Pattern (DDD)
   * 
   * @property {string} id - Identifiant unique (UUID v4 recommandé)
   * @property {string|null} email - Email de l'utilisateur (nullable pour invités)
   * @property {string} username - Nom d'affichage
   * @property {AuthProvider} provider - Méthode d'authentification utilisée
   * @property {boolean} isGuest - Flag indiquant un compte temporaire
   * @property {string|null} avatarUrl - URL de l'avatar (nullable)
   * @property {Date} createdAt - Timestamp de création (ISO 8601)
   * @property {Date} updatedAt - Timestamp de dernière mise à jour
   * 
   * @immutability
   * Cette interface représente un snapshot immuable de l'état utilisateur
   * Toute modification doit créer une nouvelle instance (immutable update pattern)
   */
  export interface User {
    readonly id: string;
    readonly email: string | null;
    readonly username: string;
    readonly provider: AuthProvider;
    readonly isGuest: boolean;
    readonly avatarUrl: string | null;
    readonly createdAt: Date;
    readonly updatedAt: Date;
  }
  
  // =============================================================================
  // VALUE OBJECTS (DDD)
  // =============================================================================
  
  /**
   * @interface AuthTokens
   * @description Value Object contenant les tokens JWT
   * @pattern Value Object (DDD)
   * 
   * @security
   * Les tokens doivent être stockés de manière sécurisée:
   * - Access Token: En mémoire (volatile) ou sessionStorage
   * - Refresh Token: httpOnly cookie (recommandé) ou localStorage
   * 
   * @reference RFC 7519 - JSON Web Token (JWT)
   * @reference OWASP - Token-Based Authentication
   */
  export interface AuthTokens {
    readonly accessToken: string;
    readonly refreshToken: string;
    readonly expiresIn: number; // Unix timestamp (seconds since epoch)
  }
  
  /**
   * @interface AuthState
   * @description Value Object représentant l'état complet de l'authentification
   * @pattern State Pattern (GoF Design Patterns)
   * 
   * @property {User|null} user - Utilisateur courant (null si non authentifié)
   * @property {AuthTokens|null} tokens - Tokens JWT (null si non authentifié)
   * @property {AuthStatus} status - État actuel de l'authentification
   * @property {string|null} error - Message d'erreur (null si pas d'erreur)
   * 
   * @immutability
   * L'état est immuable et ne peut être modifié que via des actions Redux/Zustand
   */
  export interface AuthState {
    readonly user: User | null;
    readonly tokens: AuthTokens | null;
    readonly status: AuthStatus;
    readonly error: string | null;
  }
  
  // =============================================================================
  // DATA TRANSFER OBJECTS (DTOs)
  // =============================================================================
  
  /**
   * @interface LoginCredentials
   * @description DTO pour les credentials de connexion locale
   * @pattern Data Transfer Object (Fowler, PoEAA)
   * 
   * @validation
   * Doit être validé avec Zod avant envoi au serveur:
   * - email: format email valide (RFC 5322)
   * - password: minimum 8 caractères, complexité requise
   */
  export interface LoginCredentials {
    email: string;
    password: string;
  }
  
  /**
   * @interface RegisterCredentials
   * @description DTO pour l'inscription d'un nouvel utilisateur
   *
   * @validation Zod Schema
   * - email: email valide
   * - password: min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special char
   * - username: 3-20 chars, alphanumerique + underscore (optionnel)
   */
  export interface RegisterCredentials {
    email: string;
    password: string;
    username?: string;
  }
  
  /**
   * @interface UpgradeGuestCredentials
   * @description DTO pour la conversion invité → compte permanent
   */
  export interface UpgradeGuestCredentials {
    email: string;
    password: string;
  }
  
  /**
   * @interface OAuthCallbackData
   * @description DTO contenant les données du callback OAuth
   * 
   * @flow OAuth 2.0 Authorization Code Flow
   * 1. Utilisateur redirigé vers provider (Google/Facebook)
   * 2. Provider redirige vers callback URL avec code
   * 3. Client échange le code contre un access_token via le serveur
   * 
   * @property {string} code - Authorization code reçu du provider
   * @property {AuthProvider} provider - Provider concerné (google ou facebook)
   * @property {string|null} state - CSRF protection token (optionnel mais recommandé)
   * @property {string|null} error - Erreur retournée par le provider (cas d'échec)
   */
  export interface OAuthCallbackData {
    code: string;
    provider: AuthProvider;
    state?: string | null;
    error?: string | null;
  }
  
  // =============================================================================
  // RESPONSE TYPES (API)
  // =============================================================================
  
  /**
   * @interface AuthResponse
   * @description Réponse standardisée du serveur lors d'une authentification
   * @pattern Response DTO Pattern
   * 
   * @property {User} user - Données utilisateur
   * @property {AuthTokens} tokens - Tokens JWT
   * 
   * @example
   * ```typescript
   * const response: AuthResponse = {
   *   user: {
   *     id: 'uuid-v4',
   *     email: 'user@example.com',
   *     username: 'JohnDoe',
   *     provider: AuthProvider.LOCAL,
   *     isGuest: false,
   *     avatarUrl: null,
   *     createdAt: new Date(),
   *     updatedAt: new Date(),
   *   },
   *   tokens: {
   *     accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
   *     refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
   *     expiresIn: 1704067200, // Unix timestamp
   *   },
   * };
   * ```
   */
  export interface AuthResponse {
    user: User;
    tokens: AuthTokens;
  }
  
  /**
   * @interface ApiError
   * @description Structure d'erreur standardisée de l'API
   * @pattern Error Object Pattern (OWASP Error Handling)
   * 
   * @property {string} message - Message d'erreur lisible par l'utilisateur
   * @property {string} code - Code d'erreur machine (ex: 'AUTH_INVALID_CREDENTIALS')
   * @property {number} statusCode - Code HTTP (400, 401, 403, 500, etc.)
   * @property {Record<string, string[]>} [details] - Erreurs de validation détaillées
   * 
   * @security
   * Les messages d'erreur ne doivent JAMAIS révéler d'informations sensibles:
   * - ❌ "L'utilisateur john@example.com n'existe pas"
   * - ✅ "Email ou mot de passe incorrect"
   */
  export interface ApiError {
    message: string;
    code: string;
    statusCode: number;
    details?: Record<string, string[]>;
  }
  
  // =============================================================================
  // UTILITY TYPES
  // =============================================================================
  
  /**
   * @type AuthAction
   * @description Type union de toutes les actions d'authentification possibles
   * @pattern Action Pattern (Redux/Flux Architecture)
   * 
   * @rationale
   * Utilisation d'une union discriminée (discriminated union) TypeScript
   * pour garantir la type-safety dans les reducers et le state management
   */
  export type AuthAction =
    | { type: 'AUTH_LOADING' }
    | { type: 'AUTH_SUCCESS'; payload: AuthResponse }
    | { type: 'AUTH_ERROR'; payload: string }
    | { type: 'AUTH_LOGOUT' }
    | { type: 'AUTH_REFRESH_TOKEN'; payload: AuthTokens };
  
  /**
   * @type OAuthWindow
   * @description Type pour la fenêtre popup OAuth
   * @pattern Window Proxy Pattern
   * 
   * @usage
   * Utilisé pour gérer les popups OAuth (Google, Facebook)
   * et communiquer entre la fenêtre parent et la popup
   */
  export type OAuthWindow = Window | null;
  
  // =============================================================================
  // TYPE GUARDS
  // =============================================================================
  
  /**
   * @function isAuthError
   * @description Type guard pour vérifier si un objet est une ApiError
   * @pattern Type Guard Pattern (TypeScript)
   * 
   * @param {unknown} error - Objet à vérifier
   * @returns {boolean} true si l'objet est une ApiError
   * 
   * @example
   * ```typescript
   * try {
   *   await authService.login(email, password);
   * } catch (error) {
   *   if (isAuthError(error)) {
   *     console.error(error.message, error.code);
   *   }
   * }
   * ```
   */
  export function isAuthError(error: unknown): error is ApiError {
    return (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      'code' in error &&
      'statusCode' in error
    );
  }
  
  /**
   * @function isAuthenticated
   * @description Type guard pour vérifier si un état est authentifié
   * 
   * @param {AuthState} state - État d'authentification
   * @returns {boolean} true si l'utilisateur est authentifié
   */
  export function isAuthenticated(state: AuthState): state is AuthState & {
    user: User;
    tokens: AuthTokens;
  } {
    return (
      state.status === AuthStatus.AUTHENTICATED &&
      state.user !== null &&
      state.tokens !== null
    );
  }
  
  /**
   * @function isGuestUser
   * @description Vérifie si un utilisateur est en mode invité
   * 
   * @param {User} user - Utilisateur à vérifier
   * @returns {boolean} true si l'utilisateur est un invité
   */
  export function isGuestUser(user: User): boolean {
    return user.isGuest && user.provider === AuthProvider.GUEST;
  }
  
  // =============================================================================
  // CONSTANTS
  // =============================================================================
  
  /**
   * @constant AUTH_TOKEN_KEY
   * @description Clé pour stocker les tokens dans le localStorage
   * @security Préférer sessionStorage ou httpOnly cookies en production
   */
  export const AUTH_TOKEN_KEY = 'auth_tokens' as const;
  
  /**
   * @constant AUTH_USER_KEY
   * @description Clé pour stocker l'utilisateur dans le localStorage
   */
  export const AUTH_USER_KEY = 'auth_user' as const;
  
  /**
   * @constant OAUTH_STATE_KEY
   * @description Clé pour stocker le state CSRF dans le sessionStorage
   * @security Protection contre les attaques CSRF (Cross-Site Request Forgery)
   */
  export const OAUTH_STATE_KEY = 'oauth_state' as const;