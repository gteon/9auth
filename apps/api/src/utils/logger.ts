/**
 * @fileoverview Système de logging centralisé
 * @description Logger configuré avec Winston pour logs structurés
 * 
 * @architecture Infrastructure Layer
 * @pattern Singleton Pattern
 * @pattern Adapter Pattern (Winston)
 * 
 * @features
 * - Logs structurés (JSON)
 * - Niveaux de log (error, warn, info, debug)
 * - Rotation des fichiers
 * - Logs colorés en développement
 * - Intégration avec monitoring (Sentry, DataDog)
 * - Performance tracking
 * - Request logging middleware
 * 
 * @levels
 * - error   : Erreurs critiques nécessitant une action
 * - warn    : Situations anormales mais gérables
 * - info    : Événements importants de l'application
 * - http    : Requêtes HTTP
 * - debug   : Informations de debugging (dev uniquement)
 * 
 * @author Votre Nom
 * @version 1.0.0
 */

import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import { config } from '../config/environment';
import { Request, Response, NextFunction } from 'express';

// =============================================================================
// CONFIGURATION
// =============================================================================

/**
 * @constant LOG_DIR
 * @description Répertoire des fichiers de log
 */
const LOG_DIR = path.join(__dirname, '../../logs');

/**
 * @constant LOG_LEVELS
 * @description Niveaux de log avec priorités
 * @reference RFC 5424 Syslog
 */
const LOG_LEVELS = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4,
};

/**
 * @constant LOG_COLORS
 * @description Couleurs pour les logs en développement
 */
const LOG_COLORS = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'blue',
};

// Enregistrer les couleurs dans Winston
winston.addColors(LOG_COLORS);

// =============================================================================
// FORMATS
// =============================================================================

/**
 * @constant consoleFormat
 * @description Format des logs pour la console (développement)
 * 
 * @pattern Decorator Pattern
 * @output [2024-01-15 10:30:45] INFO: User registered { userId: '123', email: 'user@example.com' }
 */
const consoleFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.colorize({ all: true }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const metaString = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return `[${timestamp}] ${level}: ${message} ${metaString}`;
  })
);

/**
 * @constant fileFormat
 * @description Format JSON pour les fichiers de log (production)
 * 
 * @pattern Structured Logging
 * @output {"timestamp":"2024-01-15T10:30:45.123Z","level":"info","message":"User registered","userId":"123","email":"user@example.com"}
 */
const fileFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json()
);

// =============================================================================
// TRANSPORTS
// =============================================================================

/**
 * @const transports
 * @description Configuration des destinations de log
 * 
 * @transport console - Console colorée (toujours actif)
 * @transport file    - Fichiers avec rotation quotidienne
 */
const transports: winston.transport[] = [
  // Console (développement)
  new winston.transports.Console({
    format: consoleFormat,
    level: config.isDevelopment ? 'debug' : 'info',
  }),
];

// Fichiers de log (production et développement)
if (config.isProduction || config.isDevelopment) {
  // Logs combinés (tous les niveaux)
  transports.push(
    new DailyRotateFile({
      filename: path.join(LOG_DIR, 'combined-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d', // Garder 14 jours
      maxSize: '20m',  // Maximum 20MB par fichier
      format: fileFormat,
      level: 'info',
    })
  );

  // Logs d'erreurs uniquement
  transports.push(
    new DailyRotateFile({
      filename: path.join(LOG_DIR, 'error-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '30d', // Garder 30 jours pour les erreurs
      maxSize: '20m',
      format: fileFormat,
      level: 'error',
    })
  );

  // Logs HTTP (requêtes)
  transports.push(
    new DailyRotateFile({
      filename: path.join(LOG_DIR, 'http-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '7d',
      maxSize: '50m',
      format: fileFormat,
      level: 'http',
    })
  );
}

// =============================================================================
// LOGGER INSTANCE
// =============================================================================

/**
 * @const logger
 * @description Instance Winston configurée
 * @pattern Singleton Pattern
 * 
 * @usage
 * ```typescript
 * import { logger } from '@/utils/logger';
 * 
 * logger.info('User registered', { userId: '123', email: 'user@example.com' });
 * logger.error('Database connection failed', { error: err.message });
 * logger.debug('Processing request', { method: 'POST', url: '/api/auth/login' });
 * ```
 */
export const logger = winston.createLogger({
  levels: LOG_LEVELS,
  level: config.isDevelopment ? 'debug' : 'info',
  transports,
  exitOnError: false,
  
  // Exception handlers (uncaught exceptions)
  exceptionHandlers: [
    new winston.transports.File({ 
      filename: path.join(LOG_DIR, 'exceptions.log'),
      format: fileFormat,
    }),
  ],
  
  // Rejection handlers (unhandled promise rejections)
  rejectionHandlers: [
    new winston.transports.File({ 
      filename: path.join(LOG_DIR, 'rejections.log'),
      format: fileFormat,
    }),
  ],
});

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/**
 * @function sanitizeForLog
 * @description Nettoie les données sensibles avant logging
 * 
 * @security
 * Ne jamais logger:
 * - Passwords (même hashés)
 * - Tokens JWT
 * - Clés API
 * - Données personnelles sensibles (RGPD)
 * 
 * @param {any} data - Données à nettoyer
 * @returns {any} Données nettoyées
 */
function sanitizeForLog(data: any): any {
  if (!data || typeof data !== 'object') return data;

  const sensitiveKeys = [
    'password',
    'token',
    'accessToken',
    'refreshToken',
    'apiKey',
    'secret',
    'authorization',
  ];

  const sanitized = { ...data };

  for (const key of Object.keys(sanitized)) {
    if (sensitiveKeys.some(sk => key.toLowerCase().includes(sk))) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof sanitized[key] === 'object') {
      sanitized[key] = sanitizeForLog(sanitized[key]);
    }
  }

  return sanitized;
}

/**
 * @function logWithContext
 * @description Log avec contexte applicatif
 * 
 * @param {string} level - Niveau de log
 * @param {string} message - Message
 * @param {object} meta - Métadonnées
 */
export function logWithContext(level: keyof typeof LOG_LEVELS, message: string, meta?: any): void {
  const sanitizedMeta = sanitizeForLog(meta);
  
  logger.log(level, message, {
    ...sanitizedMeta,
    timestamp: new Date().toISOString(),
    environment: config.env,
  });
}

// =============================================================================
// EXPRESS MIDDLEWARE
// =============================================================================

/**
 * @middleware requestLogger
 * @description Middleware Express pour logger les requêtes HTTP
 * 
 * @pattern Middleware Pattern (Express)
 * @pattern Aspect-Oriented Programming (AOP)
 * 
 * @logs
 * - Méthode HTTP
 * - URL
 * - Status code
 * - Temps de réponse
 * - User agent
 * - IP
 * - User ID (si authentifié)
 * 
 * @usage
 * ```typescript
 * import { requestLogger } from '@/utils/logger';
 * app.use(requestLogger);
 * ```
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();

  // Hook sur la fin de la réponse
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const user = (req as any).user;

    logger.http('HTTP Request', {
      method: req.method,
      url: req.originalUrl || req.url,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
      userAgent: req.get('user-agent'),
      ip: req.ip || req.connection.remoteAddress,
      userId: user?.id,
      referer: req.get('referer'),
    });

    // Log des erreurs serveur (5xx)
    if (res.statusCode >= 500) {
      logger.error('Server Error Response', {
        method: req.method,
        url: req.originalUrl || req.url,
        statusCode: res.statusCode,
        userId: user?.id,
      });
    }

    // Alertes pour requêtes lentes (>3s)
    if (duration > 3000) {
      logger.warn('Slow Request Detected', {
        method: req.method,
        url: req.originalUrl || req.url,
        duration: `${duration}ms`,
      });
    }
  });

  next();
}

/**
 * @middleware errorLogger
 * @description Middleware Express pour logger les erreurs
 * 
 * @usage
 * ```typescript
 * import { errorLogger } from '@/utils/logger';
 * app.use(errorLogger); // Après toutes les routes
 * ```
 */
export function errorLogger(err: Error, req: Request, _res: Response, next: NextFunction): void {
  logger.error('Express Error', {
    error: {
      message: err.message,
      stack: err.stack,
      name: err.name,
    },
    request: {
      method: req.method,
      url: req.originalUrl || req.url,
      body: sanitizeForLog(req.body),
      query: req.query,
      params: req.params,
    },
    user: sanitizeForLog((req as any).user),
  });

  next(err);
}

// =============================================================================
// PERFORMANCE MONITORING
// =============================================================================

/**
 * @class PerformanceLogger
 * @description Utilitaire pour mesurer les performances
 * 
 * @example
 * ```typescript
 * const perf = new PerformanceLogger('Database Query');
 * await db.query('SELECT * FROM users');
 * perf.end(); // Log automatique si >100ms
 * ```
 */
export class PerformanceLogger {
  private startTime: number;
  private operation: string;
  private metadata: any;

  constructor(operation: string, metadata?: any) {
    this.operation = operation;
    this.metadata = metadata;
    this.startTime = Date.now();
  }

  end(additionalMeta?: any): number {
    const duration = Date.now() - this.startTime;
    
    // Log si opération lente (>100ms)
    if (duration > 100) {
      logger.warn('Slow Operation', {
        operation: this.operation,
        duration: `${duration}ms`,
        ...this.metadata,
        ...additionalMeta,
      });
    } else if (config.isDevelopment) {
      logger.debug('Operation Completed', {
        operation: this.operation,
        duration: `${duration}ms`,
        ...this.metadata,
        ...additionalMeta,
      });
    }

    return duration;
  }
}

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * @function logAuthEvent
 * @description Log spécialisé pour les événements d'authentification
 * 
 * @security
 * Logs d'audit pour la conformité et la sécurité
 * 
 * @example
 * ```typescript
 * logAuthEvent('login_success', { userId: '123', email: 'user@example.com', ip: req.ip });
 * logAuthEvent('login_failed', { email: 'user@example.com', reason: 'invalid_password', ip: req.ip });
 * ```
 */
export function logAuthEvent(event: string, data: any): void {
  logger.info(`[AUTH] ${event}`, {
    event,
    ...sanitizeForLog(data),
    category: 'authentication',
  });
}

/**
 * @function logGameEvent
 * @description Log spécialisé pour les événements de jeu
 * 
 * @example
 * ```typescript
 * logGameEvent('game_started', { roomId: 'room_123', players: ['user1', 'user2'] });
 * logGameEvent('player_scored', { userId: 'user1', score: 100, roomId: 'room_123' });
 * ```
 */
export function logGameEvent(event: string, data: any): void {
  logger.info(`[GAME] ${event}`, {
    event,
    ...data,
    category: 'game',
  });
}

/**
 * @function logDatabaseQuery
 * @description Log des requêtes base de données
 * 
 * @performance
 * Aide à identifier les requêtes lentes (N+1, missing indexes)
 */
export function logDatabaseQuery(query: string, duration: number, params?: any): void {
  const level = duration > 1000 ? 'warn' : 'debug';
  
  logger.log(level, 'Database Query', {
    query,
    duration: `${duration}ms`,
    params: sanitizeForLog(params),
    category: 'database',
  });
}

// =============================================================================
// EXPORT
// =============================================================================

export default logger;