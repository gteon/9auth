/**
 * @fileoverview Configuration centralisée des variables d'environnement
 * @description Gestion sécurisée des secrets et configurations selon le principe
 * de séparation des préoccupations (Separation of Concerns - SoC)
 * 
 * @reference https://12factor.net/config (The Twelve-Factor App methodology)
 * @reference OWASP - Secure Configuration Management
 */

import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';

// Chargement des variables d'environnement depuis .env
dotenvConfig();

/**
 * Schéma de validation Zod pour les variables d'environnement
 * Implémente le principe de "Fail Fast" - détection précoce des erreurs de configuration
 *
 * @pattern Validation Schema Pattern
 * @benefit Prévention des erreurs au démarrage plutôt qu'en production
 *
 * @note ALL environment variables MUST be prefixed with CSBLOCK_
 * @rationale Easy to find, avoid conflicts, clear ownership
 */
const envSchema = z.object({
  // Configuration Node.js
  CSBLOCK_NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CSBLOCK_PORT: z.string().transform(Number).pipe(z.number().min(1).max(65535)).default('3000'),

  // Configuration Base de Données
  // Pattern: Connection String avec validation stricte
  CSBLOCK_DATABASE_URL: z.string().url().startsWith('postgresql://'),
  CSBLOCK_REDIS_URL: z.string().url().startsWith('redis://'),

  // Configuration JWT (JSON Web Tokens - RFC 7519)
  // Secret: Minimum 256 bits (32 bytes) recommandé par NIST SP 800-175B
  CSBLOCK_JWT_SECRET: z.string().min(32, 'JWT Secret must be at least 32 characters for security'),
  CSBLOCK_JWT_REFRESH_SECRET: z.string().min(32, 'JWT Refresh Secret must be at least 32 characters'),
  CSBLOCK_JWT_EXPIRES_IN: z.string().default('7d'), // 7 days in seconds
  CSBLOCK_JWT_REFRESH_EXPIRES_IN: z.string().default('30d'), // 30 days in seconds

  // OAuth 2.0 - Google Provider
  // Configuration selon Google Identity Platform documentation
  CSBLOCK_GOOGLE_CLIENT_ID: z.string().min(1),
  CSBLOCK_GOOGLE_CLIENT_SECRET: z.string().min(1),
  CSBLOCK_GOOGLE_CALLBACK_URL: z.string().url().default('http://localhost:5173/auth/callback/google'),

  // OAuth 2.0 - Facebook Provider
  // Configuration selon Facebook Login documentation
  CSBLOCK_FACEBOOK_APP_ID: z.string().min(1),
  CSBLOCK_FACEBOOK_APP_SECRET: z.string().min(1),
  CSBLOCK_FACEBOOK_CALLBACK_URL: z.string().url().default('http://localhost:5173/auth/callback/facebook'),

  // Client & CORS Configuration
  CSBLOCK_FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  CSBLOCK_CORS_ORIGIN: z.string().default('http://localhost:5173'),

  // Security Headers
  CSBLOCK_HELMET_ENABLED: z.string().transform(val => val === 'true').default('true'),
  CSBLOCK_RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default('900000'), // 15 minutes
  CSBLOCK_RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default('100'),
});

/**
 * Type inféré du schéma de validation
 * @pattern Type Inference - Évite la duplication de définitions
 */
type EnvConfig = z.infer<typeof envSchema>;

/**
 * Validation et export de la configuration
 * @throws {z.ZodError} Si la validation échoue, l'application ne démarre pas
 * 
 * @principle Fail Fast Principle
 * Il est préférable d'échouer au démarrage avec un message clair
 * plutôt que de crasher en production avec des secrets manquants
 */
let env: EnvConfig;

try {
  env = envSchema.parse(process.env);
} catch (error) {
  if (error instanceof z.ZodError) {
    console.error('❌ Configuration invalide détectée:');
    console.error(JSON.stringify(error.format(), null, 2));
    console.error('\n💡 Vérifiez votre fichier .env et assurez-vous que toutes les variables requises sont définies.');
    process.exit(1);
  }
  throw error;
}

/**
 * Configuration structurée de l'application
 * @pattern Configuration Object Pattern
 * Centralise toutes les configurations dans un objet immutable
 */
export const config = {
  env: env.CSBLOCK_NODE_ENV,
  isDevelopment: env.CSBLOCK_NODE_ENV === 'development',
  isProduction: env.CSBLOCK_NODE_ENV === 'production',
  isTest: env.CSBLOCK_NODE_ENV === 'test',

  server: {
    port: env.CSBLOCK_PORT,
  },

  database: {
    url: env.CSBLOCK_DATABASE_URL,
  },

  redis: {
    url: env.CSBLOCK_REDIS_URL,
  },

  /**
   * Configuration JWT selon RFC 7519
   * @algorithm HS256 (HMAC with SHA-256)
   * @security Secret minimum 256 bits recommandé
   */
  jwt: {
    secret: env.CSBLOCK_JWT_SECRET,
    refreshSecret: env.CSBLOCK_JWT_REFRESH_SECRET,
    expiresIn: env.CSBLOCK_JWT_EXPIRES_IN,
    refreshExpiresIn: env.CSBLOCK_JWT_REFRESH_EXPIRES_IN,
  },

  /**
   * Configuration OAuth Providers
   * @pattern Strategy Pattern - Chaque provider a sa propre configuration
   */
  oauth: {
    google: {
      clientId: env.CSBLOCK_GOOGLE_CLIENT_ID,
      clientSecret: env.CSBLOCK_GOOGLE_CLIENT_SECRET,
      callbackURL: env.CSBLOCK_GOOGLE_CALLBACK_URL,
      scope: ['profile', 'email'], // Scopes minimaux requis
    },
    facebook: {
      appId: env.CSBLOCK_FACEBOOK_APP_ID,
      appSecret: env.CSBLOCK_FACEBOOK_APP_SECRET,
      callbackURL: env.CSBLOCK_FACEBOOK_CALLBACK_URL,
      scope: ['email', 'public_profile'], // Scopes minimaux requis
    },
  },

  /**
   * Client Configuration
   */
  client: {
    url: env.CSBLOCK_FRONTEND_URL,
  },

  /**
   * Configuration de sécurité
   * @reference OWASP Top 10 Security Best Practices
   */
  security: {
    helmetEnabled: env.CSBLOCK_HELMET_ENABLED,
    rateLimit: {
      windowMs: env.CSBLOCK_RATE_LIMIT_WINDOW_MS,
      maxRequests: env.CSBLOCK_RATE_LIMIT_MAX_REQUESTS,
    },
    /**
     * CORS Configuration
     * @principle Least Privilege - N'autoriser que les origines nécessaires
     */
    cors: {
      origin: env.CSBLOCK_CORS_ORIGIN,
      credentials: true, // Requis pour les cookies de session
    },
  },
} as const; // Immutabilité via 'as const'

/**
 * Type guard pour vérifier si une variable est définie
 * @pattern Type Guard Pattern
 */
export function isDefined<T>(value: T | undefined | null): value is T {
  return value !== undefined && value !== null;
}

export default config;