/**
 * @fileoverview Page de callback OAuth 2.0
 * @description Page de redirection après authentification OAuth (Google/Facebook)
 * 
 * @architecture Clean Architecture - Presentation Layer
 * @pattern Page Component Pattern (React)
 * 
 * @flow OAuth 2.0 Callback Flow
 * 1. Provider OAuth (Google/Facebook) redirige vers cette page
 * 2. Extraction des query parameters (code, state, error)
 * 3. Envoi des données au parent via postMessage
 * 4. Fermeture automatique de la popup
 * 
 * @routes
 * - /auth/callback/google
 * - /auth/callback/facebook
 * 
 * @security
 * - Validation du state CSRF (effectuée côté parent)
 * - postMessage avec targetOrigin spécifique
 * - Pas de stockage local des credentials
 * 
 * @author Votre Nom
 * @version 1.0.0
 */

import { useEffect, useState } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { AuthProvider } from '../../../shared/types/auth.types';

// =============================================================================
// TYPES
// =============================================================================

/**
 * @interface CallbackParams
 * @description Paramètres de la route callback
 */
type CallbackParams = {
  provider?: string; // 'google' ou 'facebook'
}

/**
 * @interface QueryParams
 * @description Query parameters reçus du provider OAuth
 */
interface QueryParams {
  code?: string;      // Authorization code
  state?: string;     // State CSRF
  error?: string;     // Erreur éventuelle du provider
  error_description?: string; // Description de l'erreur
}

// =============================================================================
// COMPOSANT PRINCIPAL
// =============================================================================

/**
 * @component OAuthCallback
 * @description Page de callback pour les flux OAuth 2.0
 * 
 * @algorithm
 * 1. Extraction des query parameters de l'URL
 * 2. Validation du provider (google ou facebook)
 * 3. Envoi des données au parent via postMessage
 * 4. Fermeture automatique de la fenêtre popup
 * 
 * @returns {JSX.Element} Interface de callback avec loading/error states
 * 
 * @example URL de callback
 * ```
 * http://localhost:5173/auth/callback/google?code=xxx&state=yyy
 * http://localhost:5173/auth/callback/facebook?code=xxx&state=yyy
 * ```
 */
export const OAuthCallback: React.FC = () => {
  // ===========================================================================
  // HOOKS
  // ===========================================================================
  
  const navigate = useNavigate();
  const location = useLocation();
  const { provider } = useParams<CallbackParams>();
  
  const [status, setStatus] = useState<'processing' | 'success' | 'error'>('processing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // ===========================================================================
  // EXTRACTION DES QUERY PARAMETERS
  // ===========================================================================
  
  /**
   * @function extractQueryParams
   * @description Extraction et parsing des query parameters
   * 
   * @returns {QueryParams} Paramètres extraits
   * 
   * @rationale
   * Utilisation de URLSearchParams pour parsing sécurisé
   * Alternative plus robuste que le parsing manuel de location.search
   */
  const extractQueryParams = (): QueryParams => {
    const searchParams = new URLSearchParams(location.search);
    
    return {
      code: searchParams.get('code') || undefined,
      state: searchParams.get('state') || undefined,
      error: searchParams.get('error') || undefined,
      error_description: searchParams.get('error_description') || undefined,
    };
  };

  // ===========================================================================
  // VALIDATION DU PROVIDER
  // ===========================================================================
  
  /**
   * @function mapProviderToEnum
   * @description Conversion string → AuthProvider enum
   * 
   * @param {string | undefined} providerString - String du provider ('google', 'facebook')
   * @returns {AuthProvider | null} Enum correspondant ou null si invalide
   */
  const mapProviderToEnum = (providerString: string | undefined): AuthProvider | null => {
    switch (providerString?.toLowerCase()) {
      case 'google':
        return AuthProvider.GOOGLE;
      case 'facebook':
        return AuthProvider.FACEBOOK;
      default:
        return null;
    }
  };

  // ===========================================================================
  // EFFET PRINCIPAL: TRAITEMENT DU CALLBACK
  // ===========================================================================
  
  /**
   * @effect handleCallback
   * @description Traitement du callback OAuth
   * 
   * @algorithm
   * 1. Extraction des query parameters
   * 2. Validation du provider
   * 3. Gestion des erreurs OAuth
   * 4. Envoi au parent via postMessage
   * 5. Fermeture de la popup
   * 
   * @security
   * - postMessage avec targetOrigin = window.opener.origin
   * - Validation stricte du provider
   * - Gestion explicite des erreurs OAuth
   */
  useEffect(() => {
    const handleCallback = async () => {
      try {
        // Extraction des query parameters
        const params = extractQueryParams();
        
        // Validation du provider
        const providerEnum = mapProviderToEnum(provider);
        if (!providerEnum) {
          throw new Error(`Provider OAuth invalide: ${provider}`);
        }

        // Vérification de l'existence de window.opener
        if (!window.opener) {
          throw new Error('Fenêtre parent introuvable');
        }

        // Gestion des erreurs OAuth retournées par le provider
        if (params.error) {
          const errorMsg = params.error_description || params.error;
          throw new Error(`Erreur OAuth: ${errorMsg}`);
        }

        // Validation du code d'autorisation
        if (!params.code) {
          throw new Error('Code d\'autorisation manquant');
        }

        // Envoi des données au parent via postMessage
        window.opener.postMessage(
          {
            code: params.code,
            state: params.state,
            provider: providerEnum,
            error: null,
          },
          window.opener.origin // targetOrigin sécurisé
        );

        setStatus('success');

        // Fermeture automatique de la popup après 1 seconde
        setTimeout(() => {
          window.close();
        }, 1000);

      } catch (error: any) {
        console.error('[OAuth Callback] Erreur:', error);
        
        setStatus('error');
        setErrorMessage(error.message || 'Erreur lors du traitement du callback OAuth');

        // Envoi de l'erreur au parent si disponible
        if (window.opener) {
          window.opener.postMessage(
            {
              code: null,
              state: null,
              provider: null,
              error: error.message,
            },
            window.opener.origin
          );
        }

        // Fermeture automatique après 3 secondes en cas d'erreur
        setTimeout(() => {
          window.close();
        }, 3000);
      }
    };

    handleCallback();
  }, [location.search, provider, navigate]);

  // ===========================================================================
  // RENDER
  // ===========================================================================
  
  /**
   * @render
   * @description Interface utilisateur du callback
   * 
   * @states
   * - processing: Traitement en cours
   * - success: Succès, fermeture imminente
   * - error: Erreur, affichage du message
   */
  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50">
      <div className="max-w-md w-full bg-white shadow-lg rounded-lg p-8">
        {/* État: Processing */}
        {status === 'processing' && (
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <h2 className="text-xl font-semibold text-gray-800 mb-2">
              Authentification en cours...
            </h2>
            <p className="text-gray-600">
              Veuillez patienter pendant que nous finalisons votre connexion.
            </p>
          </div>
        )}

        {/* État: Success */}
        {status === 'success' && (
          <div className="text-center">
            <div className="mb-4">
              <svg
                className="mx-auto h-12 w-12 text-green-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-800 mb-2">
              Authentification réussie !
            </h2>
            <p className="text-gray-600 mb-4">
              Cette fenêtre va se fermer automatiquement...
            </p>
            <button
              onClick={() => window.close()}
              className="text-blue-600 hover:text-blue-700 underline text-sm"
            >
              Fermer manuellement
            </button>
          </div>
        )}

        {/* État: Error */}
        {status === 'error' && (
          <div className="text-center">
            <div className="mb-4">
              <svg
                className="mx-auto h-12 w-12 text-red-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-800 mb-2">
              Erreur d'authentification
            </h2>
            <p className="text-gray-600 mb-4">
              {errorMessage || 'Une erreur est survenue'}
            </p>
            <button
              onClick={() => window.close()}
              className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
            >
              Fermer
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 pt-6 border-t border-gray-200 text-center">
          <p className="text-xs text-gray-500">
            Authentification sécurisée via OAuth 2.0
          </p>
        </div>
      </div>
    </div>
  );
};

export default OAuthCallback;