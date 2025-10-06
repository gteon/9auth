/**
 * @fileoverview Password Validation Service - Phase 4
 * @description Server-side password strength validation
 *
 * @architecture Clean Architecture - Domain Layer
 * @pattern Strategy Pattern (validation rules)
 *
 * @security
 * - NEVER trust frontend validation alone
 * - Enforce strong password policies server-side
 * - Prevent common weak passwords
 *
 * @reference OWASP Password Guidelines
 * @reference NIST SP 800-63B
 */

// =============================================================================
// TYPES
// =============================================================================

/**
 * @interface PasswordValidationResult
 * @description Result of password validation with detailed feedback
 */
export interface PasswordValidationResult {
  isValid: boolean;
  errors: string[];
  strength: 'weak' | 'medium' | 'strong' | 'very-strong';
  score: number; // 0-100
}

/**
 * @interface PasswordPolicy
 * @description Configurable password policy
 */
export interface PasswordPolicy {
  minLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumbers: boolean;
  requireSpecialChars: boolean;
  minStrengthScore: number;
  preventCommonPasswords: boolean;
}

// =============================================================================
// COMMON WEAK PASSWORDS (Top 100)
// =============================================================================

/**
 * @constant COMMON_PASSWORDS
 * @description List of most common weak passwords to reject
 *
 * @reference https://github.com/danielmiessler/SecLists
 * @reference OWASP - Common Password List
 */
const COMMON_PASSWORDS = new Set([
  'password',
  '123456',
  '12345678',
  'qwerty',
  'abc123',
  'monkey',
  '1234567',
  'letmein',
  'trustno1',
  'dragon',
  'baseball',
  'iloveyou',
  'master',
  'sunshine',
  'ashley',
  'bailey',
  'passw0rd',
  'shadow',
  '123123',
  '654321',
  'superman',
  'qazwsx',
  'michael',
  'football',
  'password1',
  'password123',
  'admin',
  'root',
  'guest',
  'test',
  'user',
  'welcome',
  'login',
  'access',
]);

// =============================================================================
// DEFAULT POLICY
// =============================================================================

/**
 * @constant DEFAULT_PASSWORD_POLICY
 * @description Default password policy (OWASP compliant)
 */
export const DEFAULT_PASSWORD_POLICY: PasswordPolicy = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSpecialChars: true,
  minStrengthScore: 40, // Minimum "medium" strength
  preventCommonPasswords: true,
};

// =============================================================================
// PASSWORD VALIDATOR SERVICE
// =============================================================================

/**
 * @class PasswordValidator
 * @description Server-side password validation service
 *
 * @pattern Strategy Pattern (multiple validation strategies)
 * @pattern Builder Pattern (configurable policy)
 *
 * @example
 * ```typescript
 * const validator = new PasswordValidator();
 * const result = validator.validate('MyP@ssw0rd123');
 *
 * if (!result.isValid) {
 *   throw new Error(result.errors.join(', '));
 * }
 * ```
 */
export class PasswordValidator {
  private policy: PasswordPolicy;

  /**
   * @constructor
   * @param {PasswordPolicy} policy - Custom password policy (optional)
   */
  constructor(policy: PasswordPolicy = DEFAULT_PASSWORD_POLICY) {
    this.policy = policy;
  }

  /**
   * @method validate
   * @description Validate password against policy and strength requirements
   *
   * @param {string} password - Password to validate
   * @returns {PasswordValidationResult} Validation result
   *
   * @algorithm
   * 1. Check length requirements
   * 2. Check character type requirements (upper, lower, numbers, special)
   * 3. Calculate strength score
   * 4. Check against common passwords
   * 5. Return comprehensive result
   */
  validate(password: string): PasswordValidationResult {
    const errors: string[] = [];
    let score = 0;

    // Validation: Minimum length
    if (password.length < this.policy.minLength) {
      errors.push(`Password must be at least ${this.policy.minLength} characters long`);
    } else {
      score += Math.min(25, password.length * 2); // Max 25 points for length
    }

    // Validation: Uppercase letters
    if (this.policy.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    } else if (/[A-Z]/.test(password)) {
      score += 15;
    }

    // Validation: Lowercase letters
    if (this.policy.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    } else if (/[a-z]/.test(password)) {
      score += 15;
    }

    // Validation: Numbers
    if (this.policy.requireNumbers && !/[0-9]/.test(password)) {
      errors.push('Password must contain at least one number');
    } else if (/[0-9]/.test(password)) {
      score += 15;
    }

    // Validation: Special characters
    if (this.policy.requireSpecialChars && !/[^A-Za-z0-9]/.test(password)) {
      errors.push('Password must contain at least one special character');
    } else if (/[^A-Za-z0-9]/.test(password)) {
      score += 20;
    }

    // Validation: Common passwords
    if (this.policy.preventCommonPasswords && COMMON_PASSWORDS.has(password.toLowerCase())) {
      errors.push('This password is too common. Please choose a stronger password');
      score = Math.min(score, 20); // Cap score for common passwords
    }

    // Bonus: Character variety (entropy)
    const uniqueChars = new Set(password).size;
    score += Math.min(10, uniqueChars); // Max 10 points for variety

    // Bonus: No repeated patterns
    if (!this.hasRepeatedPatterns(password)) {
      score += 10;
    }

    // Normalize score to 0-100
    score = Math.min(100, score);

    // Determine strength level
    const strength = this.calculateStrength(score);

    // Check if meets minimum strength
    if (score < this.policy.minStrengthScore) {
      errors.push(`Password is too weak (score: ${score}/${this.policy.minStrengthScore} required)`);
    }

    return {
      isValid: errors.length === 0,
      errors,
      strength,
      score,
    };
  }

  /**
   * @method hasRepeatedPatterns
   * @description Check for repeated character patterns (e.g., "aaa", "111")
   *
   * @param {string} password - Password to check
   * @returns {boolean} True if has repeated patterns
   *
   * @algorithm
   * Look for 3+ consecutive identical characters
   */
  private hasRepeatedPatterns(password: string): boolean {
    return /(.)\1{2,}/.test(password);
  }

  /**
   * @method calculateStrength
   * @description Calculate password strength category from score
   *
   * @param {number} score - Password score (0-100)
   * @returns {'weak' | 'medium' | 'strong' | 'very-strong'} Strength category
   */
  private calculateStrength(score: number): 'weak' | 'medium' | 'strong' | 'very-strong' {
    if (score < 40) return 'weak';
    if (score < 60) return 'medium';
    if (score < 80) return 'strong';
    return 'very-strong';
  }

  /**
   * @method setPolicy
   * @description Update password policy
   *
   * @param {Partial<PasswordPolicy>} policy - Policy updates
   */
  setPolicy(policy: Partial<PasswordPolicy>): void {
    this.policy = { ...this.policy, ...policy };
  }

  /**
   * @method getPolicy
   * @description Get current password policy
   *
   * @returns {PasswordPolicy} Current policy
   */
  getPolicy(): PasswordPolicy {
    return { ...this.policy };
  }
}

// =============================================================================
// SINGLETON INSTANCE
// =============================================================================

/**
 * @constant passwordValidator
 * @description Singleton instance with default policy
 *
 * @pattern Singleton Pattern
 */
export const passwordValidator = new PasswordValidator();

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * @function validatePassword
 * @description Quick validation function using default validator
 *
 * @param {string} password - Password to validate
 * @returns {PasswordValidationResult} Validation result
 *
 * @usage
 * ```typescript
 * import { validatePassword } from './PasswordValidator';
 *
 * const result = validatePassword('MyP@ssw0rd123');
 * if (!result.isValid) {
 *   throw new Error(result.errors[0]);
 * }
 * ```
 */
export function validatePassword(password: string): PasswordValidationResult {
  return passwordValidator.validate(password);
}

/**
 * @function validatePasswordOrThrow
 * @description Validate password and throw error if invalid
 *
 * @param {string} password - Password to validate
 * @throws {Error} If password is invalid
 *
 * @usage
 * ```typescript
 * try {
 *   validatePasswordOrThrow('weak');
 * } catch (error) {
 *   console.error(error.message); // "Password must be at least 8 characters long"
 * }
 * ```
 */
export function validatePasswordOrThrow(password: string): void {
  const result = passwordValidator.validate(password);
  if (!result.isValid) {
    throw new Error(result.errors.join(', '));
  }
}
