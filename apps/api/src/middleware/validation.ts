/**
 * @fileoverview Request Validation Middleware with Zod
 * @description Comprehensive request validation for all API endpoints
 *
 * @architecture Clean Architecture - Infrastructure Layer
 * @pattern Middleware Pattern + Decorator Pattern
 * @pattern Single Responsibility Principle (SOLID)
 *
 * @security
 * - Input validation and sanitization
 * - Type safety with TypeScript
 * - XSS prevention through sanitization
 * - SQL injection prevention through parameterized queries
 *
 * @reference OWASP Input Validation Cheat Sheet
 * @author CSBlock Team
 * @version 2.0.0
 */

import { Request, Response, NextFunction } from 'express';
import { z, ZodError, ZodSchema } from 'zod';
import { errorCounter } from '../monitoring/prometheusMetrics';

// =============================================================================
// CUSTOM ERROR CLASS
// =============================================================================

/**
 * @class ValidationError
 * @description Custom error for validation failures
 */
export class ValidationError extends Error {
  constructor(
    public errors: Array<{ field: string; message: string }>,
    public statusCode: number = 400
  ) {
    super('Validation failed');
    this.name = 'ValidationError';
  }
}

// =============================================================================
// SANITIZATION HELPERS
// =============================================================================

/**
 * @function sanitizeString
 * @description Remove potential XSS vectors from strings
 */
const sanitizeString = (str: string | undefined): string => {
  if (!str) return '';
  return str
    .replace(/[<>]/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
};

/**
 * @function sanitizeObject
 * @description Recursively sanitize all string values in an object
 */
const sanitizeObject = (obj: any): any => {
  if (typeof obj === 'string') {
    return sanitizeString(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeObject);
  }
  if (obj !== null && typeof obj === 'object') {
    const sanitized: any = {};
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        sanitized[key] = sanitizeObject(obj[key]);
      }
    }
    return sanitized;
  }
  return obj;
};

// =============================================================================
// COMMON VALIDATION SCHEMAS
// =============================================================================

/**
 * Common field validators that can be reused
 */
export const validators = {
  // User fields
  email: z
    .string()
    .email('Invalid email format')
    .toLowerCase()
    .max(255, 'Email too long'),

  username: z
    .string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, underscores, and hyphens'),

  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password too long')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number')
    .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character'),

  // IDs and tokens
  uuid: z.string().uuid('Invalid ID format'),
  jwt: z.string().regex(/^[\w-]+\.[\w-]+\.[\w-]+$/, 'Invalid token format'),

  // Pagination
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),

  // Sorting
  sortBy: z.enum(['createdAt', 'updatedAt', 'name', 'username', 'email']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),

  // Game specific
  roomName: z
    .string()
    .min(3, 'Room name must be at least 3 characters')
    .max(50, 'Room name must be at most 50 characters')
    .transform(sanitizeString),

  maxPlayers: z.coerce
    .number()
    .int()
    .min(2, 'At least 2 players required')
    .max(100, 'Maximum 100 players allowed'),

  gameAction: z.enum([
    'MOVE',
    'SHOOT',
    'RELOAD',
    'JUMP',
    'CROUCH',
    'INTERACT',
    'RESPAWN',
  ]),

  position: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    z: z.number().finite(),
  }),

  rotation: z.object({
    x: z.number().min(-Math.PI).max(Math.PI),
    y: z.number().min(-Math.PI).max(Math.PI),
    z: z.number().min(-Math.PI).max(Math.PI),
  }),
};

// =============================================================================
// VALIDATION SCHEMAS FOR ROUTES
// =============================================================================

/**
 * Authentication route schemas
 */
export const authSchemas = {
  register: z.object({
    body: z.object({
      email: validators.email,
      username: validators.username,
      password: validators.password,
      confirmPassword: z.string(),
    }).refine((data) => data.password === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
  }),

  login: z.object({
    body: z.object({
      email: validators.email,
      password: z.string().min(1, 'Password is required'),
    }),
  }),

  oauthCallback: z.object({
    query: z.object({
      code: z.string().min(1, 'Authorization code is required'),
      state: z.string().optional(),
    }),
    params: z.object({
      provider: z.enum(['google', 'facebook']),
    }),
  }),

  upgradeGuest: z.object({
    body: z.object({
      email: validators.email,
      username: validators.username,
      password: validators.password,
    }),
  }),

  refreshToken: z.object({
    cookies: z.object({
      refreshToken: validators.jwt.optional(),
    }),
  }),

  forgotPassword: z.object({
    body: z.object({
      email: validators.email,
    }),
  }),

  resetPassword: z.object({
    body: z.object({
      token: validators.jwt,
      password: validators.password,
      confirmPassword: z.string(),
    }).refine((data) => data.password === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
  }),
};

/**
 * Room route schemas
 */
export const roomSchemas = {
  createRoom: z.object({
    body: z.object({
      name: validators.roomName,
      maxPlayers: validators.maxPlayers,
      gameMode: z.enum(['deathmatch', 'team', 'capture']).default('deathmatch'),
      mapName: z.string().default('default'),
      timeLimit: z.number().min(60).max(3600).default(600), // 1-60 minutes
      scoreLimit: z.number().min(10).max(1000).default(50),
      friendlyFire: z.boolean().default(false),
      respawnTime: z.number().min(0).max(60).default(5),
    }),
  }),

  joinRoom: z.object({
    params: z.object({
      roomId: validators.uuid,
    }),
    body: z.object({
      team: z.enum(['red', 'blue', 'auto']).optional(),
    }),
  }),

  leaveRoom: z.object({
    params: z.object({
      roomId: validators.uuid,
    }),
  }),

  getRooms: z.object({
    query: z.object({
      page: validators.page,
      limit: validators.limit,
      sortBy: z.enum(['players', 'createdAt', 'name']).default('players'),
      sortOrder: validators.sortOrder,
      gameMode: z.enum(['deathmatch', 'team', 'capture']).optional(),
      hasSpace: z.coerce.boolean().optional(),
      gameState: z.enum(['waiting', 'starting', 'playing', 'finished']).optional(),
    }),
  }),

  getRoomById: z.object({
    params: z.object({
      roomId: validators.uuid,
    }),
  }),

  updateRoomSettings: z.object({
    params: z.object({
      roomId: validators.uuid,
    }),
    body: z.object({
      name: validators.roomName.optional(),
      maxPlayers: validators.maxPlayers.optional(),
      timeLimit: z.number().min(60).max(3600).optional(),
      scoreLimit: z.number().min(10).max(1000).optional(),
      friendlyFire: z.boolean().optional(),
    }).partial(),
  }),
};

/**
 * User profile schemas
 */
export const userSchemas = {
  updateProfile: z.object({
    body: z.object({
      username: validators.username.optional(),
      avatarUrl: z.string().url().optional(),
      bio: z.string().max(500).optional().transform(sanitizeString),
    }).partial(),
  }),

  changePassword: z.object({
    body: z.object({
      currentPassword: z.string().min(1, 'Current password is required'),
      newPassword: validators.password,
      confirmPassword: z.string(),
    }).refine((data) => data.newPassword === data.confirmPassword, {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }),
  }),

  getProfile: z.object({
    params: z.object({
      userId: validators.uuid.optional(),
    }),
  }),
};

/**
 * Game action schemas
 */
export const gameSchemas = {
  gameAction: z.object({
    body: z.object({
      type: validators.gameAction,
      payload: z.any(), // Validated based on action type
      timestamp: z.number(),
      sequenceNumber: z.number().optional(),
    }),
  }),

  playerMove: z.object({
    body: z.object({
      position: validators.position,
      rotation: validators.rotation,
      velocity: z.object({
        x: z.number().finite(),
        y: z.number().finite(),
        z: z.number().finite(),
      }).optional(),
      timestamp: z.number(),
    }),
  }),

  shoot: z.object({
    body: z.object({
      origin: validators.position,
      direction: z.object({
        x: z.number().min(-1).max(1),
        y: z.number().min(-1).max(1),
        z: z.number().min(-1).max(1),
      }),
      weaponId: z.string(),
      timestamp: z.number(),
    }),
  }),
};

// =============================================================================
// VALIDATION MIDDLEWARE FACTORY
// =============================================================================

/**
 * @function validate
 * @description Factory function to create validation middleware
 * @param {ZodSchema} schema - Zod schema to validate against
 * @param {boolean} sanitize - Whether to sanitize input (default: true)
 * @returns {Function} Express middleware
 *
 * @example
 * router.post('/register',
 *   validate(authSchemas.register),
 *   authController.register
 * );
 */
export const validate = (
  schema: ZodSchema,
  options: {
    sanitize?: boolean;
    allowPartial?: boolean;
  } = {}
) => {
  const { sanitize = true, allowPartial = false } = options;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // Build validation object
      const validationObject: any = {};

      // Add body if schema expects it
      if ('body' in (schema as any).shape) {
        validationObject.body = sanitize ? sanitizeObject(req.body) : req.body;
      }

      // Add params if schema expects it
      if ('params' in (schema as any).shape) {
        validationObject.params = req.params;
      }

      // Add query if schema expects it
      if ('query' in (schema as any).shape) {
        validationObject.query = req.query;
      }

      // Add headers if schema expects it
      if ('headers' in (schema as any).shape) {
        validationObject.headers = req.headers;
      }

      // Add cookies if schema expects it
      if ('cookies' in (schema as any).shape) {
        validationObject.cookies = req.cookies;
      }

      // Parse with schema (allow partial if specified)
      const validatedData = allowPartial
        ? await (schema as any).partial().parseAsync(validationObject)
        : await schema.parseAsync(validationObject);

      // Update request with validated and sanitized data
      if (validatedData.body) req.body = validatedData.body;
      if (validatedData.params) req.params = validatedData.params;
      if (validatedData.query) req.query = validatedData.query;

      next();
    } catch (error) {
      // Track validation errors
      errorCounter.labels({
        type: 'ValidationError',
        endpoint: req.path
      }).inc();

      if (error instanceof ZodError) {
        const errors = error.errors.map((err) => ({
          field: err.path.join('.'),
          message: err.message,
        }));

        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors,
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      // Unexpected error
      console.error('Validation middleware error:', error);
      res.status(500).json({
        success: false,
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      });
    }
  };
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * @function validateAsync
 * @description Async validation helper for use outside middleware
 * @param {ZodSchema} schema - Zod schema
 * @param {any} data - Data to validate
 * @returns {Promise<any>} Validated data
 * @throws {ValidationError} If validation fails
 */
export const validateAsync = async (
  schema: ZodSchema,
  data: any,
  sanitize = true
): Promise<any> => {
  try {
    const dataToValidate = sanitize ? sanitizeObject(data) : data;
    return await schema.parseAsync(dataToValidate);
  } catch (error) {
    if (error instanceof ZodError) {
      const errors = error.errors.map((err) => ({
        field: err.path.join('.'),
        message: err.message,
      }));
      throw new ValidationError(errors);
    }
    throw error;
  }
};

/**
 * @function createPaginationSchema
 * @description Create pagination schema with custom defaults
 */
export const createPaginationSchema = (
  defaultLimit = 20,
  maxLimit = 100
) => {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  });
};

// =============================================================================
// EXPORTS
// =============================================================================

export default {
  validate,
  validateAsync,
  authSchemas,
  roomSchemas,
  userSchemas,
  gameSchemas,
  validators,
  ValidationError,
  createPaginationSchema,
};