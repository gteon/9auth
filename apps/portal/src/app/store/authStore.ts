/**
 * @fileoverview Store Zustand pour la gestion de l'état d'authentification
 * @description State management centralisé avec Zustand (alternative légère à Redux)
 * 
 * @architecture Clean Architecture - Application Layer
 * @pattern State Management Pattern (Flux/Redux Architecture)
 * @pattern Observer Pattern (GoF Design Patterns)
 * 
 * @references
 * - Zustand Documentation: https://github.com/pmndrs/zustand
 * - Redux Style Guide: https://redux.js.org/style-guide/
 * - Clean Architecture (Robert C. Martin, 2017)
 * 
 * @rationale Pourquoi Zustand plutôt que Redux ?
 * 1. Boilerplate minimal (pas d'actions/reducers séparés)
 * 2. TypeScript first-class support
 * 3. Bundle size: ~1KB (vs ~8KB pour Redux + Redux Toolkit)
 * 4. API simple et intuitive
 * 5. DevTools intégrés pour debugging
 * 6. Pas de Provider wrapper nécessaire
 * 
 * @performance
 * Zustand utilise React.useSyncExternalStore (React 18+)
 * pour des updates optimales et prévenir les tearing issues
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import type {
  AuthState,
  LoginCredentials,
  RegisterCredentials,
  UpgradeGuestCredentials,
} from '../../shared/types/auth.types';
import { AuthStatus } from '../../shared/types/auth.types';
import { authRepository } from '../../infrastructure/api';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * @interface AuthStore
 * @description Interface complète du store d'authentification
 * @extends AuthState État immuable
 * @extends AuthActions Actions mutables
 * 
 * @pattern Command Pattern (GoF) - Les actions sont des commandes encapsulées
 */
interface AuthStore extends AuthState {
  // Actions d'authentification
  actions: {
    // Authentification locale
    register: (credentials: RegisterCredentials) => Promise<void>;
    login: (credentials: LoginCredentials) => Promise<void>;
    
    // OAuth 2.0
    loginWithGoogle: (code: string) => Promise<void>;
    loginWithFacebook: (code: string) => Promise<void>;
    
    // Mode invité
    createGuestSession: () => Promise<void>;
    upgradeGuestAccount: (credentials: UpgradeGuestCredentials) => Promise<void>;
    
    // Gestion de session
    logout: () => Promise<void>;
    refreshToken: () => Promise<void>;
    initializeAuth: () => Promise<void>;
    
    // Gestion d'erreurs
    clearError: () => void;
  };
}

// =============================================================================
// STORE ZUSTAND
// =============================================================================

/**
 * @constant useAuthStore
 * @description Hook Zustand pour accéder au store d'authentification
 * 
 * @pattern Hook Pattern (React)
 * @pattern Singleton Pattern (Une seule instance du store)
 * 
 * @middleware
 * 1. devtools: Intégration Redux DevTools pour debugging
 * 2. persist: Persistance de l'état dans localStorage
 * 
 * @algorithm State Machine (Automate Fini)
 * États possibles: IDLE → LOADING → AUTHENTICATED|ERROR → IDLE
 * Transitions valides selon le diagramme d'états
 * 
 * @example
 * ```typescript
 * // Dans un composant React
 * const { user, status, actions } = useAuthStore();
 * 
 * // Sélecteur optimisé (évite re-render inutiles)
 * const isAuthenticated = useAuthStore(state => state.status === AuthStatus.AUTHENTICATED);
 * 
 * // Appel d'action
 * await actions.login({ email, password });
 * ```
 */
const useAuthStoreBase = create<AuthStore>()(
  devtools(
    persist(
      (set, get) => ({
        // =====================================================================
        // ÉTAT INITIAL
        // =====================================================================
        
        /**
         * @property {User|null} user - Utilisateur courant
         * @default null (non authentifié)
         */
        user: null,
        
        /**
         * @property {AuthTokens|null} tokens - Tokens JWT
         * @default null (non authentifié)
         * 
         * @security
         * Les tokens sont aussi stockés dans localStorage via le middleware persist
         * En production, préférer httpOnly cookies pour le refresh token
         */
        tokens: null,
        
        /**
         * @property {AuthStatus} status - État de l'authentification
         * @default AuthStatus.IDLE
         * 
         * @pattern Finite State Machine (FSM)
         */
        status: AuthStatus.IDLE,
        
        /**
         * @property {string|null} error - Message d'erreur
         * @default null (pas d'erreur)
         */
        error: null,

        // =====================================================================
        // ACTIONS
        // =====================================================================
        
        actions: {
          /**
           * @method register
           * @description Enregistrement d'un nouvel utilisateur
           * 
           * @algorithm
           * 1. Transition vers état LOADING
           * 2. Appel API via repository
           * 3. Si succès: Mise à jour du state → AUTHENTICATED
           * 4. Si échec: Capture de l'erreur → ERROR
           * 
           * @throws {ApiError} Si l'email existe déjà ou données invalides
           * 
           * @sideEffects
           * - Stockage des tokens dans localStorage (via repository)
           * - Persistance du user dans localStorage (via middleware persist)
           */
          register: async (credentials: RegisterCredentials) => {
            try {
              // Transition: IDLE → LOADING
              set({ status: AuthStatus.LOADING, error: null });

              // Appel API
              const response = await authRepository.register(credentials);

              // Transition: LOADING → AUTHENTICATED
              set({
                user: response.user,
                tokens: response.tokens,
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              // Log pour debugging (mode développement uniquement)
              if (import.meta.env.DEV) {
                console.log('[Auth] Utilisateur enregistré:', response.user);
              }
            } catch (error: any) {
              // Transition: LOADING → ERROR
              set({
                status: AuthStatus.ERROR,
                error: error.message || 'Échec de l\'inscription',
              });

              // Re-throw pour permettre la gestion dans les composants
              throw error;
            }
          },

          /**
           * @method login
           * @description Connexion avec email/password
           * 
           * @algorithm Similaire à register()
           * @pattern Try-Catch-Finally Pattern pour gestion d'erreurs robuste
           */
          login: async (credentials: LoginCredentials) => {
            try {
              set({ status: AuthStatus.LOADING, error: null });

              const response = await authRepository.login(credentials);

              set({
                user: response.user,
                tokens: response.tokens,
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Utilisateur connecté:', response.user);
              }
            } catch (error: any) {
              set({
                status: AuthStatus.ERROR,
                error: error.message || 'Email ou mot de passe incorrect',
              });
              throw error;
            }
          },

          /**
           * @method loginWithGoogle
           * @description Authentification via Google OAuth 2.0
           * 
           * @param {string} code - Authorization code reçu du callback Google
           * 
           * @flow OAuth 2.0 Authorization Code Flow
           * 1. Popup/redirection vers Google (géré par composant UI)
           * 2. Utilisateur autorise
           * 3. Callback avec code
           * 4. Cette méthode échange le code contre tokens JWT
           * 
           * @reference Google Identity Platform
           */
          loginWithGoogle: async (code: string) => {
            try {
              set({ status: AuthStatus.LOADING, error: null });

              const response = await authRepository.loginWithGoogle(code);

              set({
                user: response.user,
                tokens: response.tokens,
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Connexion Google réussie:', response.user);
              }
            } catch (error: any) {
              set({
                status: AuthStatus.ERROR,
                error: error.message || 'Échec de la connexion Google',
              });
              throw error;
            }
          },

          /**
           * @method loginWithFacebook
           * @description Authentification via Facebook OAuth 2.0
           * 
           * @param {string} code - Authorization code reçu du callback Facebook
           * @flow Similaire à loginWithGoogle()
           */
          loginWithFacebook: async (code: string) => {
            try {
              set({ status: AuthStatus.LOADING, error: null });

              const response = await authRepository.loginWithFacebook(code);

              set({
                user: response.user,
                tokens: response.tokens,
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Connexion Facebook réussie:', response.user);
              }
            } catch (error: any) {
              set({
                status: AuthStatus.ERROR,
                error: error.message || 'Échec de la connexion Facebook',
              });
              throw error;
            }
          },

          /**
           * @method createGuestSession
           * @description Création d'une session invité temporaire
           * 
           * @rationale
           * Permet de jouer sans inscription pour:
           * 1. Réduire la friction d'entrée
           * 2. Augmenter le taux de conversion
           * 3. Tester le jeu avant engagement
           * 
           * @ux UX Pattern: Progressive Engagement
           * L'utilisateur peut s'engager progressivement (invité → compte permanent)
           */
          createGuestSession: async () => {
            try {
              set({ status: AuthStatus.LOADING, error: null });

              const response = await authRepository.createGuestSession();

              set({
                user: response.user,
                tokens: response.tokens,
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Session invité créée:', response.user);
              }
            } catch (error: any) {
              set({
                status: AuthStatus.ERROR,
                error: error.message || 'Échec de la création de session invité',
              });
              throw error;
            }
          },

          /**
           * @method upgradeGuestAccount
           * @description Conversion d'un compte invité en compte permanent
           * 
           * @algorithm
           * 1. Vérification que l'utilisateur courant est un invité
           * 2. Appel API pour mise à jour
           * 3. Mise à jour du state avec nouveau user (isGuest=false)
           * 
           * @throws {Error} Si l'utilisateur n'est pas un invité
           * 
           * @ux UX Pattern: Account Upgrade Flow
           * Transformation fluide invité → permanent sans perte de données
           */
          upgradeGuestAccount: async (credentials: UpgradeGuestCredentials) => {
            const { user } = get();

            // Validation pré-requis: utilisateur doit être un invité
            if (!user || !user.isGuest) {
              throw new Error('Impossible de mettre à niveau: utilisateur invalide');
            }

            try {
              set({ status: AuthStatus.LOADING, error: null });

              const response = await authRepository.upgradeGuestAccount(credentials);

              set({
                user: response.user,
                tokens: response.tokens,
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Compte invité mis à niveau:', response.user);
              }
            } catch (error: any) {
              set({
                status: AuthStatus.ERROR,
                error: error.message || 'Échec de la mise à niveau du compte',
              });
              throw error;
            }
          },

          /**
           * @method logout
           * @description Déconnexion de l'utilisateur
           * 
           * @algorithm
           * 1. Appel API pour invalider le refresh token côté serveur
           * 2. Reset complet du state local
           * 3. Suppression des tokens du localStorage
           * 
           * @sideEffects
           * - Invalidation du refresh token en base de données
           * - Suppression des tokens du localStorage
           * - Reset du state Zustand
           * 
           * @security
           * Même si l'appel API échoue, le state local est nettoyé
           * pour éviter les incohérences
           */
          logout: async () => {
            try {
              await authRepository.logout();
            } catch (error) {
              console.error('[Auth] Erreur lors de la déconnexion:', error);
              // On continue quand même pour nettoyer le state local
            } finally {
              // Reset complet du state
              set({
                user: null,
                tokens: null,
                status: AuthStatus.IDLE,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Utilisateur déconnecté');
              }
            }
          },

          /**
           * @method refreshToken
           * @description Renouvellement de l'access token
           * 
           * @rationale
           * Appelé automatiquement par l'intercepteur Axios sur erreur 401
           * Peut aussi être appelé manuellement avant expiration
           * 
           * @algorithm
           * 1. Récupération du refresh token du state
           * 2. Appel API pour obtenir nouveaux tokens
           * 3. Mise à jour du state avec nouveaux tokens
           * 
           * @throws {Error} Si pas de refresh token ou refresh échoue
           * 
           * @pattern Refresh Token Rotation (OAuth 2.0 Best Practices)
           */
          refreshToken: async () => {
            const { tokens } = get();

            if (!tokens?.refreshToken) {
              throw new Error('Pas de refresh token disponible');
            }

            try {
              const newTokens = await authRepository.refreshAccessToken(tokens.refreshToken);

              set({
                tokens: newTokens,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Tokens rafraîchis avec succès');
              }
            } catch (error: any) {
              // Échec du refresh → Déconnexion forcée
              set({
                user: null,
                tokens: null,
                status: AuthStatus.IDLE,
                error: 'Session expirée. Veuillez vous reconnecter.',
              });
              throw error;
            }
          },

          /**
           * @method initializeAuth
           * @description Initialisation de l'authentification au démarrage de l'app
           * 
           * @algorithm
           * 1. Vérification de la présence de tokens dans localStorage
           * 2. Si tokens présents: validation via appel API /auth/me
           * 3. Si tokens valides: restauration de la session
           * 4. Si tokens invalides: nettoyage du state
           * 
           * @usage
           * Appelé dans App.tsx lors du montage du composant racine
           * 
           * @pattern Application Initialization Pattern
           * 
           * @example
           * ```typescript
           * // Dans App.tsx
           * useEffect(() => {
           *   authStore.actions.initializeAuth();
           * }, []);
           * ```
           */
          initializeAuth: async () => {
            try {
              // Tentative de récupération de l'utilisateur courant
              const response = await authRepository.getCurrentUser();

              // ✅ /auth/me no longer returns tokens
              // Tokens are managed by the interceptor and stored in localStorage
              // Keep existing tokens from store or read from localStorage
              const { tokens: currentTokens } = get();

              set({
                user: response.user,
                tokens: currentTokens, // ✅ Preserve existing tokens
                status: AuthStatus.AUTHENTICATED,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Session restaurée:', response.user);
              }
            } catch (error) {
              // Pas de session valide → Reset du state
              set({
                user: null,
                tokens: null,
                status: AuthStatus.IDLE,
                error: null,
              });

              if (import.meta.env.DEV) {
                console.log('[Auth] Aucune session active');
              }
            }
          },

          /**
           * @method clearError
           * @description Effacement du message d'erreur
           * 
           * @usage
           * Appelé après affichage du message d'erreur ou lors de fermeture
           * d'un toast/notification
           * 
           * @pattern Error Handling Pattern
           */
          clearError: () => {
            set({ error: null });
          },
        },
      }),
      {
        name: 'auth-storage', // Clé localStorage
        
        /**
         * @config partialize
         * @description Sélection des champs à persister
         * 
         * @rationale
         * On ne persiste que user et tokens, pas status ni error
         * car ces derniers sont éphémères et doivent être recalculés
         */
        partialize: (state) => ({
          user: state.user,
          tokens: state.tokens,
        }),
      }
    ),
    {
      name: 'AuthStore', // Nom dans Redux DevTools
      enabled: import.meta.env.DEV, // DevTools uniquement en développement
    }
  )
);

// =============================================================================
// HOOKS UTILITAIRES
// =============================================================================

/**
 * @hook useAuth
 * @description Hook simplifié pour accéder à l'état et aux actions d'auth
 * 
 * @pattern Custom Hook Pattern (React)
 * @returns {Object} État d'authentification et actions
 * 
 * @example
 * ```typescript
 * function LoginPage() {
 *   const { user, isAuthenticated, login, logout } = useAuth();
 *   
 *   if (isAuthenticated) {
 *     return <div>Bonjour {user?.username}</div>;
 *   }
 *   
 *   return <LoginForm onSubmit={login} />;
 * }
 * ```
 */
export const useAuth = () => {
  const { user, tokens, status, error, actions } = useAuthStore();

  return {
    // État
    user,
    tokens,
    status,
    error,
    
    // Computed properties
    isAuthenticated: status === AuthStatus.AUTHENTICATED,
    isLoading: status === AuthStatus.LOADING,
    isGuest: user?.isGuest ?? false,
    
    // Actions
    ...actions,
  };
};

/**
 * @hook useAuthStatus
 * @description Hook optimisé pour récupérer uniquement le status
 * 
 * @rationale
 * Évite les re-renders inutiles si le composant n'a besoin que du status
 * 
 * @pattern Selector Pattern (Redux)
 * 
 * @example
 * ```typescript
 * function LoadingIndicator() {
 *   const isLoading = useAuthStatus();
 *   return isLoading ? <Spinner /> : null;
 * }
 * ```
 */
export const useAuthStatus = () => {
  return useAuthStore((state) => state.status === AuthStatus.LOADING);
};

/**
 * @hook useAuthUser
 * @description Hook optimisé pour récupérer uniquement l'utilisateur
 * 
 * @example
 * ```typescript
 * function UserAvatar() {
 *   const user = useAuthUser();
 *   return <img src={user?.avatarUrl} alt={user?.username} />;
 * }
 * ```
 */
export const useAuthUser = () => {
  return useAuthStore((state) => state.user);
};
// Export both the store and the hook for backward compatibility
export const useAuthStore = useAuthStoreBase;

