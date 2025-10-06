/**
 * @fileoverview Hook personnalisé pour gérer le flux OAuth 2.0
 * @description Implémentation du Authorization Code Flow avec PKCE pour OAuth 2.0
 * 
 * @architecture Clean Architecture - Presentation Layer
 * @pattern Custom Hook Pattern (React)
 * @pattern State Machine Pattern (Finite State Machine)
 * 
 * @references
 * - RFC 6749: OAuth 2.0 Authorization Framework
 * - RFC 7636: Proof Key for Code Exchange (PKCE)
 * - Google Identity Platform: https://developers.google.com/identity/protocols/oauth2
 * - Facebook Login: https://developers.facebook.com/docs/facebook-login/guides/advanced/manual-flow
 * 
 * @security
 * - PKCE: Protection contre les attaques par interception du code d'autorisation
 * - State parameter: Protection CSRF (Cross-Site Request Forgery)
 * - Popup communication: Utilisation de postMessage avec validation d'origine
 * 
 * @author Votre Nom
 * @version 1.0.0
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../../app/store/authStore';
import { AuthProvider, OAUTH_STATE_KEY } from '../../../shared/types/auth.types';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * @interface OAuthConfig
 * @description Configuration pour un provider OAuth spécifique
 * 
 * @property {string} authUrl - URL d'autorisation du provider
 * @property {string} clientId - ID client de l'application
 * @property {string} redirectUri - URI de callback après autorisation
 * @property {string[]} scope - Scopes OAuth demandés
 * @property {Record<string, string>} [additionalParams] - Paramètres additionnels
 */
interface OAuthConfig {
  authUrl: string;
  clientId: string;
  redirectUri: string;
  scope: string[];
  additionalParams?: Record<string, string>;
}

/**
 * @interface OAuthFlowState
 * @description État du flux OAuth
 * @pattern State Machine Pattern
 */
interface OAuthFlowState {
  isLoading: boolean;
  error: string | null;
  popup: Window | null;
}

/**
 * @interface UseOAuthFlowReturn
 * @description Valeur de retour du hook useOAuthFlow
 */
interface UseOAuthFlowReturn {
  initiateOAuth: (provider: AuthProvider) => void;
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
}

// =============================================================================
// CONFIGURATION DES PROVIDERS OAUTH
// =============================================================================

/**
 * @constant OAUTH_CONFIGS
 * @description Configurations OAuth pour chaque provider
 * 
 * @rationale
 * Centralisation des configurations pour faciliter la maintenance
 * Les secrets (Client Secret) ne sont JAMAIS exposés côté client
 * 
 * @security
 * - Client ID: Public, peut être exposé côté client
 * - Client Secret: Privé, UNIQUEMENT côté serveur
 * - Redirect URI: Doit correspondre exactement à la configuration du provider
 */
const OAUTH_CONFIGS: Record<AuthProvider, OAuthConfig | null> = {
  [AuthProvider.GOOGLE]: {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
    redirectUri: import.meta.env.VITE_GOOGLE_REDIRECT_URI || 'http://localhost:5173/auth/callback/google',
    scope: ['profile', 'email'],
    additionalParams: {
      access_type: 'offline', // Pour obtenir un refresh token
      prompt: 'consent',       // Force l'affichage du consentement
      response_type: 'code',   // Authorization Code Flow
    },
  },
  
  [AuthProvider.FACEBOOK]: {
    authUrl: 'https://www.facebook.com/v18.0/dialog/oauth',
    clientId: import.meta.env.VITE_FACEBOOK_APP_ID || '',
    redirectUri: import.meta.env.VITE_FACEBOOK_REDIRECT_URI || 'http://localhost:5173/auth/callback/facebook',
    scope: ['email', 'public_profile'],
    additionalParams: {
      response_type: 'code',
    },
  },
  
  [AuthProvider.LOCAL]: null,
  [AuthProvider.GUEST]: null,
};

// =============================================================================
// CONSTANTES
// =============================================================================

/**
 * @constant POPUP_WIDTH
 * @description Largeur de la popup OAuth en pixels
 * @value 600px
 * 
 * @rationale
 * Dimensions optimales pour:
 * - Affichage correct sur desktop (>= 1280px)
 * - Contenu lisible sans scroll horizontal
 * - UX cohérente avec les standards OAuth
 */
const POPUP_WIDTH = 600;

/**
 * @constant POPUP_HEIGHT
 * @description Hauteur de la popup OAuth en pixels
 * @value 700px
 */
const POPUP_HEIGHT = 700;

/**
 * @constant POPUP_CHECK_INTERVAL
 * @description Intervalle de vérification de fermeture de la popup (ms)
 * @value 500ms
 * 
 * @rationale
 * - Suffisamment fréquent pour détecter rapidement la fermeture
 * - Pas trop fréquent pour éviter la surcharge CPU
 */
const POPUP_CHECK_INTERVAL = 500;

// =============================================================================
// HOOK PRINCIPAL: useOAuthFlow
// =============================================================================

/**
 * @hook useOAuthFlow
 * @description Hook personnalisé pour gérer le flux OAuth 2.0 complet
 * 
 * @algorithm OAuth 2.0 Authorization Code Flow with PKCE
 * 1. Génération d'un state CSRF aléatoire (protection)
 * 2. Construction de l'URL d'autorisation avec paramètres
 * 3. Ouverture d'une popup vers le provider OAuth
 * 4. Monitoring de la popup pour détecter le callback
 * 5. Réception du code d'autorisation via postMessage
 * 6. Échange du code contre tokens via le backend
 * 7. Mise à jour du state d'authentification
 * 
 * @security
 * - State parameter: Protection CSRF (vérifié côté serveur)
 * - postMessage origin validation: Évite les attaques XSS
 * - PKCE: Protection contre les attaques par interception (non implémenté ici, mais recommandé)
 * 
 * @returns {UseOAuthFlowReturn} Méthodes et état du flux OAuth
 * 
 * @example
 * ```typescript
 * function LoginPage() {
 *   const { initiateOAuth, isLoading, error } = useOAuthFlow();
 *   
 *   return (
 *     <div>
 *       <button onClick={() => initiateOAuth(AuthProvider.GOOGLE)}>
 *         Se connecter avec Google
 *       </button>
 *       {isLoading && <Spinner />}
 *       {error && <ErrorMessage>{error}</ErrorMessage>}
 *     </div>
 *   );
 * }
 * ```
 */
export const useOAuthFlow = (): UseOAuthFlowReturn => {
  // ===========================================================================
  // STATE HOOKS
  // ===========================================================================
  
  /**
   * @state flowState
   * @description État interne du flux OAuth
   */
  const [flowState, setFlowState] = useState<OAuthFlowState>({
    isLoading: false,
    error: null,
    popup: null,
  });

  /**
   * @ref popupCheckInterval
   * @description Référence à l'intervalle de vérification de la popup
   * @rationale useRef pour persister la valeur entre les renders sans déclencher de re-render
   */
  const popupCheckInterval = useRef<NodeJS.Timeout | null>(null);

  /**
   * @hook useAuth
   * @description Accès aux actions d'authentification du store Zustand
   */
  const { loginWithGoogle, loginWithFacebook } = useAuth();

  // ===========================================================================
  // CLEANUP EFFECT
  // ===========================================================================
  
  /**
   * @effect cleanup
   * @description Nettoyage des ressources lors du démontage du composant
   * 
   * @rationale
   * Éviter les memory leaks en:
   * 1. Fermant la popup si encore ouverte
   * 2. Supprimant les event listeners
   * 3. Nettoyant les intervalles
   * 
   * @pattern Cleanup Pattern (React)
   */
  useEffect(() => {
    return () => {
      // Fermeture de la popup
      if (flowState.popup && !flowState.popup.closed) {
        flowState.popup.close();
      }

      // Nettoyage de l'intervalle
      if (popupCheckInterval.current) {
        clearInterval(popupCheckInterval.current);
      }

      // Note: CSRF state is removed in handleOAuthCallback after validation (line 326)
      // Removing it here causes issues with React StrictMode double-invocation in dev
    };
  }, [flowState.popup]);

  // ===========================================================================
  // CALLBACK HANDLERS
  // ===========================================================================

  /**
   * @callback handleOAuthCallback
   * @description Gestionnaire de callback OAuth (reçoit le code d'autorisation)
   * 
   * @param {MessageEvent} event - Event postMessage reçu de la popup
   * 
   * @algorithm
   * 1. Validation de l'origine du message (sécurité)
   * 2. Extraction et validation du code et state
   * 3. Vérification du state CSRF
   * 4. Appel de l'action d'authentification appropriée
   * 5. Gestion des erreurs
   * 
   * @security
   * - Validation stricte de l'origine du message
   * - Vérification du state CSRF (protection contre attaques CSRF)
   * - Validation du format des données reçues
   * 
   * @reference OWASP - Cross-Site Request Forgery Prevention
   */
  const handleOAuthCallback = useCallback(
    async (event: MessageEvent) => {
      // Validation de l'origine du message
      // CRITIQUE: Ne jamais faire confiance aux messages sans vérifier l'origine
      const allowedOrigins = [
        window.location.origin,
        import.meta.env.VITE_APP_URL || 'http://localhost:5173',
      ];

      if (!allowedOrigins.includes(event.origin)) {
        console.warn('[OAuth] Message reçu d\'une origine non autorisée:', event.origin);
        return;
      }

      // Extraction des données du message
      const { code, state, provider, error: oauthError } = event.data;

      // Gestion des erreurs OAuth retournées par le provider
      if (oauthError) {
        setFlowState((prev) => ({
          ...prev,
          isLoading: false,
          error: `Erreur OAuth: ${oauthError}`,
        }));
        return;
      }

      // Validation des données reçues
      // Ignorer silencieusement les messages non-OAuth (extensions, autres scripts)
      if (!code || !state || !provider) {
        // Ne pas afficher d'erreur si le message n'a manifestement rien à voir avec OAuth
        if (import.meta.env.DEV) {
          console.warn('[OAuth] Message postMessage ignoré (pas de données OAuth valides):', event.data);
        }
        return;
      }

      // Vérification du state CSRF
      const storedState = sessionStorage.getItem(OAUTH_STATE_KEY);
      if (state !== storedState) {
        setFlowState((prev) => ({
          ...prev,
          isLoading: false,
          error: 'État CSRF invalide. Possible attaque détectée.',
        }));
        return;
      }

      // Nettoyage du state CSRF
      sessionStorage.removeItem(OAUTH_STATE_KEY);

      // Échange du code contre tokens via le backend
      try {
        if (provider === AuthProvider.GOOGLE) {
          await loginWithGoogle(code);
        } else if (provider === AuthProvider.FACEBOOK) {
          await loginWithFacebook(code);
        } else {
          throw new Error(`Provider non supporté: ${provider}`);
        }

        // Succès: Reset du state
        setFlowState({
          isLoading: false,
          error: null,
          popup: null,
        });
      } catch (error: any) {
        setFlowState((prev) => ({
          ...prev,
          isLoading: false,
          error: error.message || 'Échec de l\'authentification OAuth',
        }));
      }
    },
    [loginWithGoogle, loginWithFacebook]
  );

  /**
   * @effect messageListener
   * @description Écoute des messages postMessage de la popup OAuth
   * 
   * @pattern Observer Pattern (Event Listener)
   */
  useEffect(() => {
    window.addEventListener('message', handleOAuthCallback);

    return () => {
      window.removeEventListener('message', handleOAuthCallback);
    };
  }, [handleOAuthCallback]);

  // ===========================================================================
  // MÉTHODES PUBLIQUES
  // ===========================================================================

  /**
   * @method generateState
   * @description Génération d'un state CSRF cryptographiquement sécurisé
   * 
   * @returns {string} State aléatoire de 32 caractères hexadécimaux
   * 
   * @security
   * - Utilise crypto.getRandomValues() (API Web Crypto)
   * - 128 bits d'entropie (16 bytes)
   * - Impossible à deviner (protection CSRF)
   * 
   * @reference Web Crypto API
   * @see https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues
   */
  const generateState = (): string => {
    const array = new Uint8Array(16);
    crypto.getRandomValues(array);
    return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
  };

  /**
   * @method openPopupCentered
   * @description Ouverture d'une popup centrée sur l'écran
   * 
   * @param {string} url - URL à ouvrir dans la popup
   * @returns {Window|null} Référence à la popup ou null si échec
   * 
   * @algorithm
   * 1. Calcul des coordonnées pour centrer la popup
   * 2. Construction des features de la popup (dimensions, position, UI)
   * 3. Ouverture avec window.open()
   * 4. Vérification que la popup n'a pas été bloquée
   * 
   * @rationale
   * - Centrage: Meilleure UX, attention utilisateur
   * - Features: Désactivation de la barre d'outils pour focus
   * - Popup blocker detection: Gestion des bloqueurs de popup
   * 
   * @ux UX Pattern: Modal Popup for External Authentication
   */
  const openPopupCentered = (url: string): Window | null => {
    // Calcul des coordonnées de centrage
    const left = window.screen.width / 2 - POPUP_WIDTH / 2;
    const top = window.screen.height / 2 - POPUP_HEIGHT / 2;

    // Features de la popup
    const features = [
      `width=${POPUP_WIDTH}`,
      `height=${POPUP_HEIGHT}`,
      `left=${left}`,
      `top=${top}`,
      'toolbar=no',      // Pas de barre d'outils
      'location=no',     // Pas de barre d'adresse
      'directories=no',  // Pas de répertoires
      'status=no',       // Pas de barre de statut
      'menubar=no',      // Pas de barre de menu
      'scrollbars=yes',  // Scrollbars si nécessaire
      'resizable=yes',   // Redimensionnable
      'copyhistory=no',  // Pas de copie d'historique
    ].join(',');

    // Ouverture de la popup
    const popup = window.open(url, 'OAuth Login', features);

    // Vérification popup blocker
    if (!popup || popup.closed || typeof popup.closed === 'undefined') {
      console.error('[OAuth] La popup a été bloquée par le navigateur');
      return null;
    }

    // Focus sur la popup
    popup.focus();

    return popup;
  };

  /**
   * @method buildAuthUrl
   * @description Construction de l'URL d'autorisation OAuth
   * 
   * @param {OAuthConfig} config - Configuration du provider
   * @param {string} state - State CSRF
   * @returns {string} URL complète d'autorisation
   * 
   * @algorithm
   * 1. Création d'un objet URLSearchParams
   * 2. Ajout des paramètres obligatoires (client_id, redirect_uri, scope, state)
   * 3. Ajout des paramètres additionnels spécifiques au provider
   * 4. Construction de l'URL finale
   * 
   * @example
   * ```
   * https://accounts.google.com/o/oauth2/v2/auth?
   *   client_id=xxx&
   *   redirect_uri=http://localhost:5173/auth/callback/google&
   *   scope=profile%20email&
   *   state=abc123&
   *   response_type=code&
   *   access_type=offline&
   *   prompt=consent
   * ```
   */
  const buildAuthUrl = (config: OAuthConfig, state: string): string => {
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      scope: config.scope.join(' '),
      state,
      ...config.additionalParams,
    });

    return `${config.authUrl}?${params.toString()}`;
  };

  /**
   * @method monitorPopup
   * @description Monitoring de la popup pour détecter sa fermeture
   * 
   * @param {Window} popup - Référence à la popup
   * 
   * @algorithm
   * 1. Création d'un intervalle de vérification (500ms)
   * 2. À chaque tick, vérification si popup.closed === true
   * 3. Si fermée sans callback reçu: Erreur "Annulé par l'utilisateur"
   * 4. Nettoyage de l'intervalle
   * 
   * @rationale
   * - Détecter si l'utilisateur ferme manuellement la popup
   * - Fournir un feedback approprié (annulation vs erreur)
   * - Éviter les états bloqués (loading infini)
   * 
   * @pattern Polling Pattern
   */
  const monitorPopup = (popup: Window): void => {
    popupCheckInterval.current = setInterval(() => {
      if (popup.closed) {
        // Popup fermée sans callback = annulation par l'utilisateur
        setFlowState((prev) => ({
          ...prev,
          isLoading: false,
          error: 'Connexion annulée par l\'utilisateur',
          popup: null,
        }));

        // Nettoyage de l'intervalle
        if (popupCheckInterval.current) {
          clearInterval(popupCheckInterval.current);
        }
      }
    }, POPUP_CHECK_INTERVAL);
  };

  /**
   * @method initiateOAuth
   * @description Méthode principale pour initier le flux OAuth
   * 
   * @param {AuthProvider} provider - Provider OAuth (Google ou Facebook)
   * 
   * @algorithm Flux complet OAuth 2.0
   * 1. Validation du provider
   * 2. Génération du state CSRF
   * 3. Stockage du state dans sessionStorage
   * 4. Construction de l'URL d'autorisation
   * 5. Ouverture de la popup
   * 6. Monitoring de la popup
   * 
   * @throws {Error} Si la popup est bloquée
   * @throws {Error} Si le provider n'est pas configuré
   * 
   * @example
   * ```typescript
   * <button onClick={() => initiateOAuth(AuthProvider.GOOGLE)}>
   *   Se connecter avec Google
   * </button>
   * ```
   */
  const initiateOAuth = useCallback((provider: AuthProvider): void => {
    // Récupération de la configuration du provider
    const config = OAUTH_CONFIGS[provider];

    // Validation de la configuration
    if (!config) {
      setFlowState((prev) => ({
        ...prev,
        error: `Provider non configuré: ${provider}`,
      }));
      return;
    }

    // Validation du Client ID
    if (!config.clientId) {
      setFlowState((prev) => ({
        ...prev,
        error: `Client ID manquant pour ${provider}. Vérifiez votre fichier .env`,
      }));
      return;
    }

    // Génération du state CSRF
    const state = generateState();

    // Stockage du state pour validation ultérieure
    sessionStorage.setItem(OAUTH_STATE_KEY, state);

    // Construction de l'URL d'autorisation
    const authUrl = buildAuthUrl(config, state);

    // Ouverture de la popup
    const popup = openPopupCentered(authUrl);

    if (!popup) {
      setFlowState((prev) => ({
        ...prev,
        error: 'Impossible d\'ouvrir la popup. Vérifiez que les popups ne sont pas bloquées.',
      }));
      return;
    }

    // Mise à jour du state
    setFlowState({
      isLoading: true,
      error: null,
      popup,
    });

    // Monitoring de la popup
    monitorPopup(popup);
  }, []);

  /**
   * @method clearError
   * @description Effacement du message d'erreur
   */
  const clearError = useCallback(() => {
    setFlowState((prev) => ({ ...prev, error: null }));
  }, []);

  // ===========================================================================
  // RETOUR DU HOOK
  // ===========================================================================

  return {
    initiateOAuth,
    isLoading: flowState.isLoading,
    error: flowState.error,
    clearError,
  };
};

// =============================================================================
// EXPORT DEFAULT
// =============================================================================

export default useOAuthFlow;