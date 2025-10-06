/**
 * @fileoverview Routes Express pour l'authentification
 * @description Configuration des endpoints API d'authentification
 * 
 * @architecture Clean Architecture - Interface Adapters Layer
 * @pattern Router Pattern (Express)
 * @pattern Controller Pattern (MVC)
 * 
 * @routes
 * POST   /api/v1/auth/register          - Inscription locale
 * POST   /api/v1/auth/login             - Connexion locale
 * POST   /api/v1/auth/google            - Connexion Google OAuth
 * POST   /api/v1/auth/facebook          - Connexion Facebook OAuth
 * POST   /api/v1/auth/guest             - Création session invité
 * POST   /api/v1/auth/upgrade-guest     - Upgrade invité → permanent
 * POST   /api/v1/auth/refresh           - Refresh access token
 * POST   /api/v1/auth/logout            - Déconnexion
 * GET    /api/v1/auth/me                - Profil utilisateur courant
 * 
 * @security
 * - Validation des entrées avec Zod
 * - Rate limiting par endpoint
 * - JWT middleware pour routes protégées
 * - Sanitization des erreurs (pas d'infos sensibles)
 */

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthService, AuthTokens } from '../services/auth/AuthService';
import { userRepository } from '../repositories/UserRepository';
import config from '../config/environment';
import {
  authRateLimiter,
  oauthRateLimiter,
  refreshRateLimiter,
  guestRateLimiter,
} from '../middleware/security';

// =============================================================================
// INITIALISATION
// =============================================================================

const router = Router();
const authService = new AuthService(userRepository);

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * @function setAuthCookies
 * @description Set httpOnly cookies for access and refresh tokens
 *
 * @param {Response} res - Express response object
 * @param {AuthTokens} tokens - JWT tokens to set as cookies
 *
 * @security
 * - httpOnly: Prevents JavaScript access (XSS protection)
 * - secure: HTTPS only in production
 * - sameSite: 'strict' prevents CSRF
 * - path: '/' makes cookies available to entire app
 *
 * @pattern Security Best Practice (OWASP)
 */
function setAuthCookies(res: Response, tokens: AuthTokens): void {
  // Access token cookie (7 days)
  res.cookie('accessToken', tokens.accessToken, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
    path: '/',
  });

  // Refresh token cookie (30 days)
  res.cookie('refreshToken', tokens.refreshToken, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'strict',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days in milliseconds
    path: '/',
  });
}

/**
 * @function clearAuthCookies
 * @description Clear auth cookies on logout
 *
 * @param {Response} res - Express response object
 */
function clearAuthCookies(res: Response): void {
  res.clearCookie('accessToken', { path: '/' });
  res.clearCookie('refreshToken', { path: '/' });
}

// =============================================================================
// VALIDATION SCHEMAS (ZOD)
// =============================================================================

/**
 * @schema registerSchema
 * @description Validation pour l'inscription
 */
const registerSchema = z.object({
  email: z.string().email('Email invalide'),
  password: z
    .string()
    .min(8, 'Minimum 8 caractères')
    .regex(/[A-Z]/, 'Au moins 1 majuscule')
    .regex(/[a-z]/, 'Au moins 1 minuscule')
    .regex(/[0-9]/, 'Au moins 1 chiffre')
    .regex(/[^A-Za-z0-9]/, 'Au moins 1 caractère spécial'),
  username: z
    .string()
    .min(3, 'Minimum 3 caractères')
    .max(20, 'Maximum 20 caractères')
    .regex(/^[a-zA-Z0-9_]+$/, 'Uniquement lettres, chiffres et underscore'),
});

/**
 * @schema loginSchema
 * @description Validation pour la connexion
 */
const loginSchema = z.object({
  email: z.string().email('Email invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
});

/**
 * @schema oauthSchema
 * @description Validation pour OAuth callback
 */
const oauthSchema = z.object({
  code: z.string().min(1, 'Code d\'autorisation requis'),
});

/**
 * @schema upgradeGuestSchema
 * @description Validation pour upgrade invité
 */
const upgradeGuestSchema = z.object({
  email: z.string().email('Email invalide'),
  password: z
    .string()
    .min(8, 'Minimum 8 caractères')
    .regex(/[A-Z]/, 'Au moins 1 majuscule')
    .regex(/[a-z]/, 'Au moins 1 minuscule')
    .regex(/[0-9]/, 'Au moins 1 chiffre')
    .regex(/[^A-Za-z0-9]/, 'Au moins 1 caractère spécial'),
});

/**
 * @schema refreshTokenSchema
 * @description Validation pour refresh token (NO LONGER USED - tokens in cookies)
 */
// const refreshTokenSchema = z.object({
//   refreshToken: z.string().min(1, 'Refresh token requis'),
// });

// =============================================================================
// MIDDLEWARE: VALIDATION
// =============================================================================

/**
 * @middleware validateRequest
 * @description Validation générique des requêtes avec Zod
 * 
 * @param {z.ZodSchema} schema - Schéma de validation Zod
 * @returns {RequestHandler} Middleware Express
 * 
 * @pattern Middleware Pattern (Express)
 * @pattern Higher-Order Function (Functional Programming)
 */
const validateRequest = (schema: z.ZodSchema) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        res.status(400).json({
          message: 'Données invalides',
          code: 'VALIDATION_ERROR',
          statusCode: 400,
          details: error.flatten().fieldErrors,
        });
        return;
      }
      next(error);
    }
  };
};

// =============================================================================
// MIDDLEWARE: AUTHENTICATION
// =============================================================================

/**
 * @middleware authenticateJWT
 * @description Middleware de vérification du token JWT
 * 
 * @algorithm
 * 1. Extraction du token depuis header Authorization
 * 2. Vérification et décodage du token
 * 3. Récupération de l'utilisateur depuis la BDD
 * 4. Injection de l'utilisateur dans req.user
 * 
 * @throws {401} Si token manquant ou invalide
 * @throws {404} Si utilisateur n'existe plus
 * 
 * @security
 * - Validation cryptographique du token
 * - Vérification de l'expiration
 * - Vérification de l'existence de l'utilisateur
 */
const authenticateJWT = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Extract token from cookie (NOT from Authorization header)
    const token = req.cookies?.accessToken;

    if (!token) {
      res.status(401).json({
        message: 'Token d\'authentification manquant',
        code: 'AUTH_TOKEN_MISSING',
        statusCode: 401,
      });
      return;
    }

    // Vérification du token
    const decoded = authService.verifyToken(token);

    // Récupération de l'utilisateur
    const user = await userRepository.findById(decoded.userId);
    if (!user) {
      res.status(404).json({
        message: 'Utilisateur non trouvé',
        code: 'USER_NOT_FOUND',
        statusCode: 404,
      });
      return;
    }

    // ✅ Injection dans la requête avec type safety
    req.user = user;
    next();
  } catch (error: any) {
    res.status(401).json({
      message: error.message || 'Token invalide',
      code: 'AUTH_TOKEN_INVALID',
      statusCode: 401,
    });
  }
};

// =============================================================================
// ROUTES PUBLIQUES
// =============================================================================

/**
 * @route POST /api/v1/auth/register
 * @description Inscription d'un nouvel utilisateur
 * @access Public
 *
 * @body {string} email - Email
 * @body {string} password - Mot de passe
 * @body {string} username - Nom d'utilisateur
 *
 * @returns {201} Utilisateur créé avec tokens JWT
 * @returns {400} Données invalides
 * @returns {409} Email déjà existant
 * @returns {429} Rate limit exceeded (5 requests per 15 minutes)
 */
router.post('/register', authRateLimiter, validateRequest(registerSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password, username } = req.body;

    const result = await authService.register(email, password, username);

    // Set tokens as httpOnly cookies (XSS protection)
    setAuthCookies(res, result.tokens);

    // Return only user data (NO tokens in response body)
    res.status(201).json({
      user: {
        ...result.user,
        password: undefined, // Ne jamais exposer le password
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/v1/auth/login
 * @description Connexion avec email/password
 * @access Public
 *
 * @body {string} email - Email
 * @body {string} password - Mot de passe
 *
 * @returns {200} Utilisateur authentifié avec tokens
 * @returns {400} Données invalides
 * @returns {401} Credentials incorrects
 * @returns {429} Rate limit exceeded (5 requests per 15 minutes)
 */
router.post('/login', authRateLimiter, validateRequest(loginSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;

    const result = await authService.login(email, password);

    // Set tokens as httpOnly cookies
    setAuthCookies(res, result.tokens);

    res.status(200).json({
      user: {
        ...result.user,
        password: undefined,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/v1/auth/google
 * @description Authentification via Google OAuth 2.0
 * @access Public
 *
 * @body {string} code - Authorization code de Google
 *
 * @returns {200} Utilisateur authentifié avec tokens
 * @returns {400} Code invalide
 * @returns {429} Rate limit exceeded (10 requests per 15 minutes)
 * @returns {500} Erreur OAuth
 */
router.post('/google', oauthRateLimiter, validateRequest(oauthSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = req.body;

    const result = await authService.authenticateWithGoogle(code);

    // Set tokens as httpOnly cookies
    setAuthCookies(res, result.tokens);

    res.status(200).json({
      user: {
        ...result.user,
        password: undefined,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/v1/auth/facebook
 * @description Authentification via Facebook OAuth 2.0
 * @access Public
 *
 * @body {string} code - Authorization code de Facebook
 *
 * @returns {200} Utilisateur authentifié avec tokens
 * @returns {400} Code invalide
 * @returns {429} Rate limit exceeded (10 requests per 15 minutes)
 * @returns {500} Erreur OAuth
 */
router.post('/facebook', oauthRateLimiter, validateRequest(oauthSchema), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = req.body;

    const result = await authService.authenticateWithFacebook(code);

    // Set tokens as httpOnly cookies
    setAuthCookies(res, result.tokens);

    res.status(200).json({
      user: {
        ...result.user,
        password: undefined,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/v1/auth/guest
 * @description Création d'une session invité
 * @access Public
 *
 * @returns {201} Session invité créée avec tokens
 * @returns {429} Rate limit exceeded (3 requests per hour)
 * @returns {500} Erreur serveur
 */
router.post('/guest', guestRateLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await authService.createGuestSession();

    // Set tokens as httpOnly cookies
    setAuthCookies(res, result.tokens);

    res.status(201).json({
      user: {
        ...result.user,
        password: undefined,
      },
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @route POST /api/v1/auth/refresh
 * @description Renouvellement de l'access token
 * @access Public
 *
 * @body {string} refreshToken - Refresh token JWT
 *
 * @returns {200} Nouveaux tokens
 * @returns {401} Refresh token invalide
 * @returns {429} Rate limit exceeded (20 requests per 15 minutes)
 */
router.post('/refresh', refreshRateLimiter, async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Get refresh token from cookie (NOT from body)
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      res.status(401).json({
        message: 'Refresh token manquant',
        code: 'REFRESH_TOKEN_MISSING',
        statusCode: 401,
      });
      return;
    }

    // Vérification du refresh token
    const decoded = authService.verifyToken(refreshToken);

    // Récupération de l'utilisateur
    const user = await userRepository.findById(decoded.userId);
    if (!user) {
      res.status(404).json({
        message: 'Utilisateur non trouvé',
        code: 'USER_NOT_FOUND',
        statusCode: 404,
      });
      return;
    }

    // Génération de nouveaux tokens
    const tokens = authService.refreshTokens(user);

    // Set new tokens as httpOnly cookies
    setAuthCookies(res, tokens);

    res.status(200).json({ message: 'Tokens refreshed successfully' });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// ROUTES PROTÉGÉES (JWT required)
// =============================================================================

/**
 * @route GET /api/v1/auth/me
 * @description Récupération du profil utilisateur courant
 * @access Private (JWT required)
 * 
 * @returns {200} Profil utilisateur
 * @returns {401} Non authentifié
 */
router.get('/me', authenticateJWT, async (req: Request, res: Response) => {
  const user = req.user;

  res.status(200).json({
    user: {
      ...user,
      password: undefined,
    },
    // ✅ NO tokens - client uses existing ones
    // If access token expired, client calls /auth/refresh via interceptor
  });
});

/**
 * @route POST /api/v1/auth/upgrade-guest
 * @description Conversion invité → compte permanent
 * @access Private (JWT required)
 * 
 * @body {string} email - Email pour le compte permanent
 * @body {string} password - Mot de passe pour le compte permanent
 * 
 * @returns {200} Compte mis à jour avec nouveaux tokens
 * @returns {400} Utilisateur invalide ou données invalides
 * @returns {401} Non authentifié
 * @returns {409} Email déjà existant
 */
router.post(
  '/upgrade-guest',
  authenticateJWT,
  validateRequest(upgradeGuestSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({
          message: 'Non authentifié',
          code: 'AUTH_REQUIRED',
          statusCode: 401,
        });
        return;
      }

      const { email, password } = req.body;

      const result = await authService.upgradeGuestAccount(user.id, email, password);

      // Set tokens as httpOnly cookies
      setAuthCookies(res, result.tokens);

      res.status(200).json({
        user: {
          ...result.user,
          password: undefined,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * @route POST /api/v1/auth/logout
 * @description Déconnexion de l'utilisateur
 * @access Private (JWT required)
 * 
 * @returns {200} Déconnexion réussie
 * @returns {401} Non authentifié
 * 
 * @note
 * Côté serveur, cette route pourrait:
 * - Invalider le refresh token en base
 * - Ajouter l'access token à une blacklist Redis
 * - Logger l'événement de déconnexion
 */
router.post('/logout', authenticateJWT, async (_req: Request, res: Response) => {
  // Note: Token blacklist will be implemented in Phase 7 (Advanced Security)
  // - Store invalidated refresh tokens in Redis set
  // - Check blacklist before token refresh

  // Clear auth cookies
  clearAuthCookies(res);

  res.status(200).json({
    message: 'Déconnexion réussie',
  });
});

// =============================================================================
// ERROR HANDLER
// =============================================================================

/**
 * @middleware errorHandler
 * @description Gestionnaire d'erreurs centralisé
 * 
 * @pattern Error Handling Middleware (Express)
 * 
 * @security
 * Ne jamais exposer les stack traces en production
 * Logger toutes les erreurs pour monitoring
 */
router.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Auth Routes Error]', error);

  // Erreurs connues du service
  const statusCode = error.statusCode || 500;
  const message = error.message || 'Erreur serveur interne';
  const code = error.name || 'INTERNAL_SERVER_ERROR';

  res.status(statusCode).json({
    message,
    code,
    statusCode,
    ...(process.env.NODE_ENV === 'development' && { stack: error.stack }),
  });
});

// =============================================================================
// EXPORT
// =============================================================================

export default router;