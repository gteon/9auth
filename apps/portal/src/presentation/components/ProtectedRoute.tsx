/**
 * @fileoverview Composant de protection de routes
 * @description Higher-Order Component pour sécuriser les routes nécessitant authentification
 * 
 * @architecture Clean Architecture - Presentation Layer
 * @pattern Higher-Order Component (HOC)
 * @pattern Guard Pattern (Angular-inspired)
 * 
 * @security
 * - Redirection automatique vers /login si non authentifié
 * - Vérification du status d'authentification
 * - Support du mode invité avec restrictions optionnelles
 * 
 * @author Votre Nom
 * @version 1.0.0
 */

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../app/store/authStore';
import { AuthStatus } from '../../shared/types/auth.types';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * @interface ProtectedRouteProps
 * @description Props du composant ProtectedRoute
 */
interface ProtectedRouteProps {
  children: React.ReactNode;
  requiresFullAccount?: boolean; // Si true, les invités ne peuvent pas accéder
  fallbackPath?: string; // Route de redirection personnalisée
}

// =============================================================================
// COMPOSANT PRINCIPAL
// =============================================================================

/**
 * @component ProtectedRoute
 * @description HOC pour protéger les routes nécessitant authentification
 * 
 * @features
 * - Redirection automatique vers /login si non authentifié
 * - Affichage d'un loader pendant la vérification
 * - Support du mode invité (optionnel)
 * - Préservation de la destination (returnUrl)
 * 
 * @param {ProtectedRouteProps} props - Props du composant
 * @returns {JSX.Element} Enfants rendus ou redirection
 * 
 * @example Usage basique
 * ```typescript
 * <Route
 *   path="/game"
 *   element={
 *     <ProtectedRoute>
 *       <GamePage />
 *     </ProtectedRoute>
 *   }
 * />
 * ```
 * 
 * @example Restriction invités
 * ```typescript
 * <Route
 *   path="/leaderboard"
 *   element={
 *     <ProtectedRoute requiresFullAccount>
 *       <LeaderboardPage />
 *     </ProtectedRoute>
 *   }
 * />
 * ```
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requiresFullAccount = false,
  fallbackPath = '/login',
}) => {
  // ===========================================================================
  // HOOKS
  // ===========================================================================
  
  const location = useLocation();
  const { user, status, isGuest } = useAuth();

  // ===========================================================================
  // LOADING STATE
  // ===========================================================================
  
  /**
   * Pendant la vérification initiale de l'authentification,
   * afficher un loader plutôt qu'une redirection
   * 
   * @rationale
   * Évite le flash de redirection lors du chargement initial
   * Améliore l'UX en affichant un état de chargement
   */
  if (status === AuthStatus.LOADING) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center">
          <div className="inline-block">
            <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          </div>
          <p className="mt-4 text-gray-600 font-medium">Vérification de l'authentification...</p>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // AUTHENTICATION CHECK
  // ===========================================================================
  
  /**
   * Si l'utilisateur n'est pas authentifié,
   * rediriger vers la page de connexion
   * 
   * @security
   * Préservation de l'URL de destination (returnUrl)
   * Permet de revenir à la page demandée après connexion
   */
  if (status !== AuthStatus.AUTHENTICATED || !user) {
    return (
      <Navigate
        to={fallbackPath}
        state={{ from: location }}
        replace
      />
    );
  }

  // ===========================================================================
  // GUEST CHECK
  // ===========================================================================
  
  /**
   * Si la route nécessite un compte complet (requiresFullAccount)
   * et que l'utilisateur est un invité,
   * afficher un message d'upgrade plutôt qu'une redirection
   * 
   * @ux UX Pattern: Progressive Enhancement
   * Encourager la conversion invité → compte permanent
   */
  if (requiresFullAccount && isGuest) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full text-center">
          <div className="mb-6">
            <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-yellow-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">
              Compte complet requis
            </h2>
            <p className="text-gray-600">
              Cette fonctionnalité nécessite un compte permanent. Créez le vôtre pour continuer !
            </p>
          </div>

          <div className="space-y-3">
            <button
              onClick={() => window.location.href = '/upgrade'}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold py-3 px-4 rounded-lg transition-all duration-200"
            >
              Créer mon compte
            </button>
            <button
              onClick={() => window.history.back()}
              className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-3 px-4 rounded-lg transition-all duration-200"
            >
              Retour
            </button>
          </div>

          <div className="mt-6 pt-6 border-t border-gray-200">
            <p className="text-xs text-gray-500">
              Vos données de jeu seront conservées lors de la création du compte
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // RENDER CHILDREN
  // ===========================================================================
  
  /**
   * Si toutes les vérifications passent,
   * rendre les enfants (la route protégée)
   */
  return <>{children}</>;
};

export default ProtectedRoute;