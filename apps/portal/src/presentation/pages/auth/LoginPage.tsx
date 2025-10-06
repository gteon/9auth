/**
 * @fileoverview Page de connexion complète avec multi-providers
 * @description Interface utilisateur pour l'authentification (Local, OAuth, Guest)
 * 
 * @architecture Clean Architecture - Presentation Layer
 * @pattern Page Component Pattern + Controlled Components Pattern
 * @pattern Progressive Enhancement (Guest → OAuth → Full Account)
 * 
 * @features
 * - Connexion locale (email/password)
 * - OAuth 2.0 (Google, Facebook)
 * - Mode invité (guest)
 * - Validation client-side avec Zod
 * - Gestion d'erreurs UX-friendly
 * - Responsive design (Tailwind CSS)
 * 
 * @author Votre Nom
 * @version 1.0.0
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../../../app/store/authStore';
import { useOAuthFlow } from '../hooks/useOAuthFlow';
import { AuthProvider } from '../../../shared/types/auth.types';

// =============================================================================
// VALIDATION SCHEMAS (ZOD)
// =============================================================================

/**
 * @schema loginSchema
 * @description Schéma de validation Zod pour le formulaire de connexion
 * 
 * @validation
 * - email: Format email valide (RFC 5322)
 * - password: Minimum 8 caractères
 * 
 * @reference Zod Documentation
 * @see https://zod.dev/
 */
const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'L\'email est requis')
    .email('Format email invalide'),
  password: z
    .string()
    .min(8, 'Le mot de passe doit contenir au moins 8 caractères'),
});

type LoginFormData = z.infer<typeof loginSchema>;

// =============================================================================
// COMPOSANTS UI RÉUTILISABLES
// =============================================================================

/**
 * @component OAuthButton
 * @description Bouton stylisé pour OAuth providers
 */
interface OAuthButtonProps {
  provider: 'google' | 'facebook';
  onClick: () => void;
  isLoading?: boolean;
}

const OAuthButton: React.FC<OAuthButtonProps> = ({ provider, onClick, isLoading }) => {
  const configs = {
    google: {
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24">
          <path
            fill="currentColor"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="currentColor"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="currentColor"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="currentColor"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
      ),
      text: 'Continuer avec Google',
      bgColor: 'bg-white hover:bg-gray-50',
      textColor: 'text-gray-700',
      borderColor: 'border-gray-300',
    },
    facebook: {
      icon: (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
      text: 'Continuer avec Facebook',
      bgColor: 'bg-[#1877F2] hover:bg-[#166FE5]',
      textColor: 'text-white',
      borderColor: 'border-transparent',
    },
  };

  const config = configs[provider];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isLoading}
      className={`
        w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg
        border ${config.borderColor} ${config.bgColor} ${config.textColor}
        font-medium transition-all duration-200
        disabled:opacity-50 disabled:cursor-not-allowed
        focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500
      `}
    >
      {isLoading ? (
        <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-600 rounded-full animate-spin" />
      ) : (
        config.icon
      )}
      <span>{config.text}</span>
    </button>
  );
};

/**
 * @component InputField
 * @description Champ de formulaire réutilisable
 */
interface InputFieldProps {
  label: string;
  type: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  placeholder?: string;
}

const InputField: React.FC<InputFieldProps> = ({
  label,
  type,
  name,
  value,
  onChange,
  error,
  placeholder,
}) => {
  return (
    <div className="space-y-1">
      <label htmlFor={name} className="block text-sm font-medium text-gray-700">
        {label}
      </label>
      <input
        id={name}
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`
          w-full px-4 py-3 rounded-lg border
          ${error ? 'border-red-500' : 'border-gray-300'}
          focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
          transition-all duration-200
        `}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
};

// =============================================================================
// COMPOSANT PRINCIPAL: LoginPage
// =============================================================================

/**
 * @component LoginPage
 * @description Page de connexion complète avec tous les providers
 * 
 * @features
 * - Formulaire local (email/password)
 * - Boutons OAuth (Google, Facebook)
 * - Bouton mode invité
 * - Validation côté client
 * - États de chargement
 * - Gestion d'erreurs
 * 
 * @returns {JSX.Element} Interface de connexion complète
 */
export const LoginPage: React.FC = () => {
  // ===========================================================================
  // HOOKS
  // ===========================================================================
  
  const navigate = useNavigate();
  const { login, createGuestSession, isLoading, error: authError } = useAuth();
  const { initiateOAuth, isLoading: oauthLoading, error: oauthError } = useOAuthFlow();

  // ===========================================================================
  // STATE
  // ===========================================================================
  
  const [formData, setFormData] = useState<LoginFormData>({
    email: '',
    password: '',
  });

  const [validationErrors, setValidationErrors] = useState<Partial<LoginFormData>>({});
  const [showPassword, setShowPassword] = useState(false);

  // ===========================================================================
  // HANDLERS
  // ===========================================================================
  
  /**
   * @handler handleInputChange
   * @description Gestion des changements de champs de formulaire
   */
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    
    // Clear validation error for this field
    if (validationErrors[name as keyof LoginFormData]) {
      setValidationErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  /**
   * @handler handleLocalLogin
   * @description Soumission du formulaire de connexion locale
   */
  const handleLocalLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      // Validation côté client avec Zod
      loginSchema.parse(formData);
      setValidationErrors({});

      // Appel de l'action de connexion
      await login(formData);

      // Redirection après succès
      navigate('/game');
    } catch (error) {
      if (error instanceof z.ZodError) {
        // Erreurs de validation Zod
        const errors: Partial<LoginFormData> = {};
        error.errors.forEach((err) => {
          if (err.path[0]) {
            errors[err.path[0] as keyof LoginFormData] = err.message;
          }
        });
        setValidationErrors(errors);
      } else {
        console.error('Erreur de connexion:', error);
      }
    }
  };

  /**
   * @handler handleGuestLogin
   * @description Création d'une session invité
   */
  const handleGuestLogin = async () => {
    try {
      await createGuestSession();
      navigate('/game');
    } catch (error) {
      console.error('Erreur création session invité:', error);
    }
  };

  /**
   * @handler handleOAuthLogin
   * @description Initiation du flux OAuth
   */
  const handleOAuthLogin = (provider: AuthProvider) => {
    initiateOAuth(provider);
  };

  // ===========================================================================
  // COMPUTED VALUES
  // ===========================================================================
  
  const isFormLoading = isLoading || oauthLoading;
  const displayError = authError || oauthError;

  // ===========================================================================
  // RENDER
  // ===========================================================================
  
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        {/* Header */}
        <div className="text-center">
          <h1 className="text-4xl font-extrabold text-gray-900 mb-2">
            Bienvenue !
          </h1>
          <p className="text-gray-600">
            Connectez-vous pour commencer à jouer
          </p>
        </div>

        {/* Carte principale */}
        <div className="bg-white shadow-2xl rounded-2xl p-8 space-y-6">
          {/* Affichage des erreurs */}
          {displayError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="flex items-start">
                <svg
                  className="h-5 w-5 text-red-600 mt-0.5"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                    clipRule="evenodd"
                  />
                </svg>
                <p className="ml-3 text-sm text-red-800">{displayError}</p>
              </div>
            </div>
          )}

          {/* Boutons OAuth */}
          <div className="space-y-3">
            <OAuthButton
              provider="google"
              onClick={() => handleOAuthLogin(AuthProvider.GOOGLE)}
              isLoading={oauthLoading}
            />
            <OAuthButton
              provider="facebook"
              onClick={() => handleOAuthLogin(AuthProvider.FACEBOOK)}
              isLoading={oauthLoading}
            />
          </div>

          {/* Séparateur */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-300" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-white text-gray-500">Ou avec votre email</span>
            </div>
          </div>

          {/* Formulaire local */}
          <form onSubmit={handleLocalLogin} className="space-y-4">
            <InputField
              label="Email"
              type="email"
              name="email"
              value={formData.email}
              onChange={handleInputChange}
              error={validationErrors.email}
              placeholder="votre@email.com"
            />

            <div className="relative">
              <InputField
                label="Mot de passe"
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={formData.password}
                onChange={handleInputChange}
                error={validationErrors.password}
                placeholder="••••••••"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-9 text-gray-500 hover:text-gray-700"
              >
                {showPassword ? '🙈' : '👁️'}
              </button>
            </div>

            <button
              type="submit"
              disabled={isFormLoading}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 px-4 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Connexion...
                </span>
              ) : (
                'Se connecter'
              )}
            </button>
          </form>

          {/* Lien inscription */}
          <div className="text-center text-sm text-gray-600">
            Pas encore de compte ?{' '}
            <button
              onClick={() => navigate('/register')}
              className="text-blue-600 hover:text-blue-700 font-semibold"
            >
              S'inscrire
            </button>
          </div>

          {/* Séparateur invité */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-300" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-white text-gray-500">Ou</span>
            </div>
          </div>

          {/* Bouton invité */}
          <button
            type="button"
            onClick={handleGuestLogin}
            disabled={isFormLoading}
            className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-3 px-4 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500"
          >
            🎮 Jouer en tant qu'invité
          </button>

          <p className="text-xs text-gray-500 text-center">
            En mode invité, vous pourrez créer un compte après votre partie
          </p>
        </div>

        {/* Footer */}
        <div className="text-center text-sm text-gray-500">
          <p>
            En vous connectant, vous acceptez nos{' '}
            <button className="text-blue-600 hover:text-blue-700 underline">
              Conditions d'utilisation
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;