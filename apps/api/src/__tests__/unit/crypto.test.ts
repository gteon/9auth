/**
 * @fileoverview Unit tests for crypto utilities
 * @description Tests for password hashing and JWT token generation/verification
 */

import { hashPassword, verifyPassword, generateAccessToken, generateRefreshToken, verifyAccessToken, verifyRefreshToken } from '../../utils/crypto';
import { setupTestEnvironment, cleanupTestEnvironment } from '../helpers/testSetup';

describe('Crypto Utilities', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  afterAll(() => {
    cleanupTestEnvironment();
  });

  describe('Password Hashing', () => {
    it('should hash a password', async () => {
      const plainPassword = 'SecureP@ssw0rd123';
      const hashedPassword = await hashPassword(plainPassword);

      expect(hashedPassword).toBeDefined();
      expect(hashedPassword).not.toBe(plainPassword);
      expect(hashedPassword).toMatch(/^\$2b\$/); // bcrypt hash format
    });

    it('should verify a correct password', async () => {
      const plainPassword = 'SecureP@ssw0rd123';
      const hashedPassword = await hashPassword(plainPassword);
      const isValid = await verifyPassword(plainPassword, hashedPassword);

      expect(isValid).toBe(true);
    });

    it('should reject an incorrect password', async () => {
      const plainPassword = 'SecureP@ssw0rd123';
      const wrongPassword = 'WrongPassword123!';
      const hashedPassword = await hashPassword(plainPassword);
      const isValid = await verifyPassword(wrongPassword, hashedPassword);

      expect(isValid).toBe(false);
    });
  });

  describe('JWT Tokens', () => {
    const userId = '123e4567-e89b-12d3-a456-426614174000';

    it('should generate an access token', () => {
      const token = generateAccessToken(userId);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
    });

    it('should generate a refresh token', () => {
      const token = generateRefreshToken(userId);

      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
    });

    it('should verify a valid access token', () => {
      const token = generateAccessToken(userId);
      const payload = verifyAccessToken(token);

      expect(payload).toBeDefined();
      expect(payload?.userId).toBe(userId);
      expect(payload?.type).toBe('access');
    });

    it('should verify a valid refresh token', () => {
      const token = generateRefreshToken(userId);
      const payload = verifyRefreshToken(token);

      expect(payload).toBeDefined();
      expect(payload?.userId).toBe(userId);
      expect(payload?.type).toBe('refresh');
    });

    it('should reject an invalid token', () => {
      const invalidToken = 'invalid.jwt.token';
      const payload = verifyAccessToken(invalidToken);

      expect(payload).toBeNull();
    });

    it('should reject a refresh token as access token', () => {
      const refreshToken = generateRefreshToken(userId);
      const payload = verifyAccessToken(refreshToken);

      expect(payload).toBeNull();
    });

    it('should reject an access token as refresh token', () => {
      const accessToken = generateAccessToken(userId);
      const payload = verifyRefreshToken(accessToken);

      expect(payload).toBeNull();
    });
  });
});
