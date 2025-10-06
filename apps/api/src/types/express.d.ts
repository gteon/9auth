/**
 * @fileoverview Express type definitions extension
 * @description Extend Express Request interface with custom properties
 *
 * @architecture TypeScript Declaration Merging
 * @pattern Module Augmentation
 *
 * @rationale
 * - Type safety for req.user added by authenticateJWT middleware
 * - Eliminates need for (req as any).user
 * - Provides autocomplete in IDEs
 * - Compile-time error detection
 *
 * @reference TypeScript Handbook - Declaration Merging
 * @see https://www.typescriptlang.org/docs/handbook/declaration-merging.html
 */

import { User } from '../services/auth/AuthService';

declare global {
  namespace Express {
    /**
     * @interface Request
     * @description Extended Express Request with auth properties
     *
     * @property {User} [user] - Authenticated user (added by authenticateJWT middleware)
     *
     * @usage
     * ```typescript
     * router.get('/me', authenticateJWT, (req: Request, res: Response) => {
     *   const user = req.user; // ✅ TypeScript knows user: User | undefined
     *
     *   if (!user) { // ✅ Type guard
     *     return res.status(401).json({ error: 'Not authenticated' });
     *   }
     *
     *   res.json({ user }); // ✅ TypeScript knows user: User here
     * });
     * ```
     */
    interface Request {
      user?: User;
    }
  }
}

// This export is required for module augmentation to work
export {};
