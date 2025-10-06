/**
 * @fileoverview Modal pour upgrade d'un compte invité vers compte permanent
 * @description Composant permettant la conversion progressive (Guest → Full Account)
 * 
 * @architecture Clean Architecture - Presentation Layer
 * @pattern Modal Pattern + Progressive Enhancement UX Pattern
 * 
 * @ux Conversion Invité → Permanent
 * Ce pattern augmente significativement le taux de conversion:
 * - L'utilisateur teste le jeu sans friction (guest)
 * - Après engagement, on propose la création de compte
 * - Conservation de toutes les données de jeu (scores, progression)
 * 
 * @author Votre Nom
 * @version 1.0.0
 */

import React, { useState } from 'react';
import { z } from 'zod';
import { useAuth } from '../../app/store/authStore';

// =============================================================================
// VALIDATION SCHEMA
// =============================================================================

/**
 * @schema upgradeSchema
 * @description Schéma de validation pour l'upgrade de compte
 * 
 * @rules
 * - Email: Format valide RFC 5322
 * - Password: Min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special
 * - Confirm Password: Doit correspondre au password
 */
const upgradeSchema = z.object({
  email: z
    .string()
    .min(1, 'L\'email est requis')
    .email('Format email invalide'),
  password: z
    .string()
    .min(8, 'Minimum 8 caractères')
    .regex(/[A-Z]/, 'Au moins 1 majuscule')
    .regex(/[a-z]/, 'Au moins 1 minuscule')
    .regex(/[0-9]/, 'Au moins 1 chiffre')
    .regex(/[^A-Za-z0-9]/, 'Au moins 1 caractère spécial'),
  confirmPassword: z.string(),
}).refine(data => data.password === data.confirmPassword, {
  message: 'Les mots de passe ne correspondent pas',
  path: ['confirmPassword'],
});

type UpgradeFormData = z.infer<typeof upgradeSchema>;

// =============================================================================
// PROPS INTERFACE
// =============================================================================

interface UpgradeGuestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

// =============================================================================
// COMPOSANT PRINCIPAL
// =============================================================================

/**
 * @component UpgradeGuestModal
 * @description Modal de conversion compte invité → compte permanent
 * 
 * @features
 * - Formulaire de création de compte
 * - Validation stricte du password
 * - Indicateur de force du password
 * - Conservation des données de jeu existantes
 * - Feedback visuel de progression
 * 
 * @param {UpgradeGuestModalProps} props - Props du composant
 * @returns {JSX.Element | null} Modal ou null si fermé
 */
export const UpgradeGuestModal: React.FC<UpgradeGuestModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  // ===========================================================================
  // HOOKS
  // ===========================================================================
  
  const { upgradeGuestAccount, isLoading, error, user } = useAuth();

  // ===========================================================================
  // STATE
  // ===========================================================================
  
  const [formData, setFormData] = useState<UpgradeFormData>({
    email: '',
    password: '',
    confirmPassword: '',
  });

  const [validationErrors, setValidationErrors] = useState<Partial<Record<keyof UpgradeFormData, string>>>({});
  const [showPassword, setShowPassword] = useState(false);

  // ===========================================================================
  // PASSWORD STRENGTH CALCULATOR
  // ===========================================================================
  
  /**
   * @function calculatePasswordStrength
   * @description Calcul de la force du mot de passe
   * 
   * @param {string} password - Mot de passe à évaluer
   * @returns {Object} Score et label de force
   */
  const calculatePasswordStrength = (password: string) => {
    let strength = 0;
    
    if (password.length >= 8) strength += 1;
    if (password.length >= 12) strength += 1;
    if (/[a-z]/.test(password)) strength += 1;
    if (/[A-Z]/.test(password)) strength += 1;
    if (/[0-9]/.test(password)) strength += 1;
    if (/[^A-Za-z0-9]/.test(password)) strength += 1;

    const levels = [
      { score: 0, label: 'Très faible', color: 'bg-red-500', textColor: 'text-red-700' },
      { score: 2, label: 'Faible', color: 'bg-orange-500', textColor: 'text-orange-700' },
      { score: 4, label: 'Moyen', color: 'bg-yellow-500', textColor: 'text-yellow-700' },
      { score: 5, label: 'Fort', color: 'bg-green-500', textColor: 'text-green-700' },
      { score: 6, label: 'Très fort', color: 'bg-green-600', textColor: 'text-green-800' },
    ];

    const level = levels.reverse().find(l => strength >= l.score) || levels[0];
    
    return { strength, ...level };
  };

  const passwordStrength = calculatePasswordStrength(formData.password);

  // ===========================================================================
  // HANDLERS
  // ===========================================================================
  
  /**
   * @handler handleInputChange
   * @description Gestion des changements de champs
   */
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    
    // Clear validation error
    if (validationErrors[name as keyof UpgradeFormData]) {
      setValidationErrors(prev => ({ ...prev, [name]: undefined }));
    }
  };

  /**
   * @handler handleSubmit
   * @description Soumission du formulaire d'upgrade
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      // Validation Zod
      upgradeSchema.parse(formData);
      setValidationErrors({});

      // Appel API
      await upgradeGuestAccount({
        email: formData.email,
        password: formData.password,
      });

      // Succès
      onSuccess?.();
      onClose();
    } catch (error) {
      if (error instanceof z.ZodError) {
        const errors: Partial<Record<keyof UpgradeFormData, string>> = {};
        error.errors.forEach(err => {
          if (err.path[0]) {
            errors[err.path[0] as keyof UpgradeFormData] = err.message;
          }
        });
        setValidationErrors(errors);
      } else {
        console.error('Erreur upgrade:', error);
      }
    }
  };

  /**
   * @handler handleClose
   * @description Fermeture du modal avec reset du formulaire
   */
  const handleClose = () => {
    setFormData({ email: '', password: '', confirmPassword: '' });
    setValidationErrors({});
    onClose();
  };

  // ===========================================================================
  // RENDER
  // ===========================================================================
  
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black bg-opacity-50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 rounded-t-2xl">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-white">
                Sauvegarder votre progression
              </h2>
              <p className="text-blue-100 text-sm mt-1">
                Créez un compte pour ne rien perdre !
              </p>
            </div>
            <button
              onClick={handleClose}
              className="text-white hover:text-gray-200 transition-colors"
              disabled={isLoading}
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6">
          {/* Benefits */}
          <div className="bg-blue-50 rounded-lg p-4 mb-6">
            <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <span className="text-xl">✨</span>
              Avantages d'un compte permanent
            </h3>
            <ul className="space-y-2 text-sm text-gray-700">
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>Conservation de tous vos scores et statistiques</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>Accès depuis n'importe quel appareil</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>Classement global et achievements</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-green-500 mt-0.5">✓</span>
                <span>Rejoindre et créer des équipes</span>
              </li>
            </ul>
          </div>

          {/* Current Guest Info */}
          {user && (
            <div className="bg-gray-50 rounded-lg p-4 mb-6">
              <p className="text-sm text-gray-600">
                Compte invité actuel: <strong className="text-gray-900">{user.username}</strong>
              </p>
            </div>
          )}

          {/* Error Display */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-red-800 flex items-start gap-2">
                <svg className="w-5 h-5 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
                {error}
              </p>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email Field */}
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
                Adresse email
              </label>
              <input
                id="email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                placeholder="votre@email.com"
                className={`
                  w-full px-4 py-3 rounded-lg border
                  ${validationErrors.email ? 'border-red-500' : 'border-gray-300'}
                  focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                  transition-all duration-200
                `}
              />
              {validationErrors.email && (
                <p className="text-sm text-red-600 mt-1">{validationErrors.email}</p>
              )}
            </div>

            {/* Password Field */}
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
                Mot de passe
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleInputChange}
                  placeholder="••••••••"
                  className={`
                    w-full px-4 py-3 rounded-lg border
                    ${validationErrors.password ? 'border-red-500' : 'border-gray-300'}
                    focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                    transition-all duration-200
                  `}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
              {validationErrors.password && (
                <p className="text-sm text-red-600 mt-1">{validationErrors.password}</p>
              )}

              {/* Password Strength Indicator */}
              {formData.password && (
                <div className="mt-2">
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs font-medium ${passwordStrength.textColor}`}>
                      {passwordStrength.label}
                    </span>
                    <span className="text-xs text-gray-500">
                      {passwordStrength.strength}/6
                    </span>
                  </div>
                  <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${passwordStrength.color} transition-all duration-300`}
                      style={{ width: `${(passwordStrength.strength / 6) * 100}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Confirm Password Field */}
            <div>
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
                Confirmer le mot de passe
              </label>
              <input
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleInputChange}
                placeholder="••••••••"
                className={`
                  w-full px-4 py-3 rounded-lg border
                  ${validationErrors.confirmPassword ? 'border-red-500' : 'border-gray-300'}
                  focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                  transition-all duration-200
                `}
              />
              {validationErrors.confirmPassword && (
                <p className="text-sm text-red-600 mt-1">{validationErrors.confirmPassword}</p>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-semibold py-3 px-4 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Création du compte...
                </span>
              ) : (
                'Créer mon compte'
              )}
            </button>

            {/* Cancel Button */}
            <button
              type="button"
              onClick={handleClose}
              disabled={isLoading}
              className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium py-3 px-4 rounded-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Plus tard
            </button>
          </form>

          {/* Terms */}
          <p className="text-xs text-gray-500 text-center mt-4">
            En créant un compte, vous acceptez nos{' '}
            <button className="text-blue-600 hover:text-blue-700 underline">
              Conditions d'utilisation
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default UpgradeGuestModal;