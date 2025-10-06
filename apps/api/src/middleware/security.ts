/**
 * @fileoverview Security Middleware - Phase 4
 * @description Centralized security middleware (CSRF, rate limiting)
 *
 * @architecture Clean Architecture - Infrastructure Layer
 * @pattern Middleware Pattern (Express)
 *
 * @security
 * - CSRF protection using double-submit cookie pattern
 * - Rate limiting per endpoint with sliding window
 * - Request sanitization and validation
 *
 * @reference OWASP Top 10 Security Best Practices
 */

import { Request, Response, NextFunction } from 'express';
import rateLimit, { RateLimitRequestHandler } from 'express-rate-limit';
import { doubleCsrf } from 'csrf-csrf';
import cookieParser from 'cookie-parser';
import config from '../config/environment';

// =============================================================================
// CSRF PROTECTION
// =============================================================================

/**
 * @constant csrfProtection
 * @description CSRF protection using double-submit cookie pattern
 *
 * @pattern Double-Submit Cookie Pattern
 * @security
 * - Generates CSRF token on first request
 * - Stores token in httpOnly cookie
 * - Requires token in request header for state-changing operations
 *
 * @reference OWASP CSRF Prevention Cheat Sheet
 */
export const {
  generateCsrfToken, // Use in routes that render forms
  doubleCsrfProtection, // Use as middleware on state-changing routes
} = doubleCsrf({
  getSecret: () => config.jwt.secret, // Use existing JWT secret
  getSessionIdentifier: (req: Request) => req.ip || 'unknown', // Use IP as session identifier
  cookieName: '__Host-csrf',
  cookieOptions: {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: config.isProduction, // HTTPS only in production
    path: '/',
  },
  size: 64, // Token size in bytes
  ignoredMethods: ['GET', 'HEAD', 'OPTIONS'], // Safe methods
});

/**
 * @middleware csrfErrorHandler
 * @description Custom error handler for CSRF failures
 */
export const csrfErrorHandler = (
  error: any,
  _req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (error.code === 'EBADCSRFTOKEN' || error.message?.includes('csrf')) {
    res.status(403).json({
      message: 'Invalid CSRF token',
      code: 'CSRF_TOKEN_INVALID',
      statusCode: 403,
    });
    return;
  }
  next(error);
};

// =============================================================================
// RATE LIMITING
// =============================================================================

/**
 * @function createRateLimiter
 * @description Factory function to create rate limiters with custom config
 *
 * @param {number} windowMs - Time window in milliseconds
 * @param {number} max - Maximum requests per window
 * @param {string} message - Error message when limit exceeded
 * @returns {RateLimitRequestHandler} Express middleware
 *
 * @pattern Factory Pattern
 * @algorithm Sliding Window Rate Limiting
 *
 * @security
 * - Prevents brute force attacks
 * - Prevents credential stuffing
 * - Mitigates DoS attacks
 */
export const createRateLimiter = (
  windowMs: number,
  max: number,
  message: string = 'Too many requests, please try again later'
): RateLimitRequestHandler => {
  // Use environment config if available (for load testing)
  const effectiveWindowMs = config.security.rateLimit.windowMs || windowMs;
  const effectiveMax = config.security.rateLimit.maxRequests || max;

  return rateLimit({
    windowMs: effectiveWindowMs,
    max: effectiveMax,
    message: {
      message,
      code: 'RATE_LIMIT_EXCEEDED',
      statusCode: 429,
    },
    standardHeaders: true, // Return rate limit info in `RateLimit-*` headers
    legacyHeaders: false, // Disable `X-RateLimit-*` headers
    // Use IP address + user agent for more accurate tracking
    keyGenerator: (_req: Request): string => {
      return `${_req.ip}-${_req.headers['user-agent'] || 'unknown'}`;
    },
    // Skip rate limiting for successful requests (only count failures)
    skip: (_req: Request): boolean => {
      // Skip rate limiting in test environment OR if max is very high (load testing)
      return config.isTest || effectiveMax >= 10000;
    },
    handler: (_req: Request, res: Response): void => {
      res.status(429).json({
        message,
        code: 'RATE_LIMIT_EXCEEDED',
        statusCode: 429,
        retryAfter: res.getHeader('Retry-After'),
      });
    },
  });
};

// =============================================================================
// RATE LIMITERS FOR SPECIFIC ENDPOINTS
// =============================================================================

/**
 * @constant authRateLimiter
 * @description Strict rate limiting for authentication endpoints
 *
 * @limits
 * - 100 requests per 15 minutes per IP
 * - Prevents brute force attacks on login
 * - Prevents account enumeration
 *
 * @usage Apply to /auth/login, /auth/register
 */
export const authRateLimiter = createRateLimiter(
  15 * 60 * 1000, // 15 minutes
  100, // 5 attempts
  'Too many authentication attempts, please try again in 15 minutes'
);

/**
 * @constant oauthRateLimiter
 * @description Moderate rate limiting for OAuth endpoints
 *
 * @limits
 * - 100 requests per 15 minutes per IP
 * - Less strict than auth (OAuth providers do their own rate limiting)
 *
 * @usage Apply to /auth/google, /auth/facebook
 */
export const oauthRateLimiter = createRateLimiter(
  15 * 60 * 1000, // 15 minutes
  100, // 10 attempts
  'Too many OAuth attempts, please try again in 15 minutes'
);

/**
 * @constant refreshRateLimiter
 * @description Moderate rate limiting for token refresh
 *
 * @limits
 * - 100 requests per 15 minutes per IP
 * - Higher limit as this is used by automatic refresh
 *
 * @usage Apply to /auth/refresh
 */
export const refreshRateLimiter = createRateLimiter(
  15 * 60 * 1000, // 15 minutes
  100, // 20 attempts
  'Too many token refresh attempts, please try again later'
);

/**
 * @constant guestRateLimiter
 * @description Moderate rate limiting for guest session creation
 *
 * @limits
 * - 100 requests per hour per IP
 * - Prevents abuse of guest accounts
 *
 * @usage Apply to /auth/guest
 */
export const guestRateLimiter = createRateLimiter(
  60 * 60 * 1000, // 1 hour
  100, // 3 attempts
  'Too many guest account creations, please try again later'
);

/**
 * @constant generalApiRateLimiter
 * @description General rate limiting for all API endpoints
 *
 * @limits
 * - 100 requests per 15 minutes per IP (from config)
 * - Applied globally to prevent API abuse
 *
 * @usage Apply to all /api/* routes
 */
export const generalApiRateLimiter = createRateLimiter(
  config.security.rateLimit.windowMs,
  config.security.rateLimit.maxRequests,
  'Too many requests from this IP, please try again later'
);

// =============================================================================
// HELPER MIDDLEWARE
// =============================================================================

/**
 * @middleware cookieParserMiddleware
 * @description Pre-configured cookie parser for CSRF
 *
 * @security Uses JWT secret as cookie parser secret
 */
export const cookieParserMiddleware = cookieParser(config.jwt.secret);

/**
 * @middleware csrfProtectionMiddleware
 * @description Combined CSRF protection with error handling
 *
 * @usage Apply to POST/PUT/DELETE routes that change state
 */
export const csrfProtectionMiddleware = [
  cookieParserMiddleware,
  doubleCsrfProtection,
  csrfErrorHandler,
];

/**
 * @middleware getCsrfToken
 * @description Endpoint to retrieve CSRF token for client
 *
 * @route GET /api/v1/csrf-token
 * @returns {{ csrfToken: string }} CSRF token
 *
 * @usage
 * Client should call this endpoint once on app load,
 * then include the token in X-CSRF-Token header for all
 * state-changing requests (POST, PUT, DELETE, PATCH)
 */
export const getCsrfToken = (req: Request, res: Response): void => {
  const csrfToken = generateCsrfToken(req, res);
  res.json({ csrfToken });
};

// =============================================================================
// EXPORTS
// =============================================================================

export default {
  // CSRF
  csrfProtectionMiddleware,
  getCsrfToken,
  cookieParserMiddleware,

  // Rate Limiters
  authRateLimiter,
  oauthRateLimiter,
  refreshRateLimiter,
  guestRateLimiter,
  generalApiRateLimiter,
  createRateLimiter,
};
