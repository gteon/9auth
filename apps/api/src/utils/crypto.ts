/**
 * @fileoverview Cryptographic utilities for password hashing and JWT tokens
 * @description Secure password hashing with bcrypt and JWT token generation/verification
 */

import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import config from '../config/environment';

const BCRYPT_ROUNDS = 12;

/**
 * Hash a plain password using bcrypt
 * @param plainPassword - The plain text password
 * @returns Promise resolving to hashed password
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, BCRYPT_ROUNDS);
}

/**
 * Verify a plain password against a hashed password
 * @param plainPassword - The plain text password
 * @param hashedPassword - The hashed password to compare against
 * @returns Promise resolving to true if passwords match
 */
export async function verifyPassword(
  plainPassword: string,
  hashedPassword: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, hashedPassword);
}

/**
 * JWT Payload Interface
 */
export interface JWTPayload {
  userId: string;
  type: 'access' | 'refresh';
  iat?: number;
  exp?: number;
}

/**
 * Generate an access token for a user
 * @param userId - The user's ID
 * @returns JWT access token
 */
export function generateAccessToken(userId: string): string {
  const payload: JWTPayload = {
    userId,
    type: 'access',
  };

  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  } as jwt.SignOptions);
}

/**
 * Generate a refresh token for a user
 * @param userId - The user's ID
 * @returns JWT refresh token
 */
export function generateRefreshToken(userId: string): string {
  const payload: JWTPayload = {
    userId,
    type: 'refresh',
  };

  return jwt.sign(payload, config.jwt.refreshSecret, {
    expiresIn: config.jwt.refreshExpiresIn,
  } as jwt.SignOptions);
}

/**
 * Verify an access token
 * @param token - The JWT access token
 * @returns Decoded payload or null if invalid
 */
export function verifyAccessToken(token: string): JWTPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwt.secret) as JWTPayload;

    if (decoded.type !== 'access') {
      return null;
    }

    return decoded;
  } catch (_error) {
    return null;
  }
}

/**
 * Verify a refresh token
 * @param token - The JWT refresh token
 * @returns Decoded payload or null if invalid
 */
export function verifyRefreshToken(token: string): JWTPayload | null {
  try {
    const decoded = jwt.verify(token, config.jwt.refreshSecret) as JWTPayload;

    if (decoded.type !== 'refresh') {
      return null;
    }

    return decoded;
  } catch (_error) {
    return null;
  }
}
