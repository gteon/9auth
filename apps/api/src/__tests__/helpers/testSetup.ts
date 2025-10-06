/**
 * @fileoverview Test setup utilities and mock data
 * @description Common test helpers, mock users, and environment setup
 */

// Mock environment variables for testing
export const mockEnvironment = {
  CSBLOCK_JWT_SECRET: 'test-jwt-secret-512-bits-for-testing-only-do-not-use-in-production',
  CSBLOCK_JWT_REFRESH_SECRET: 'test-jwt-refresh-secret-512-bits-for-testing-only-do-not-use',
  CSBLOCK_JWT_EXPIRES_IN: '3600',
  CSBLOCK_JWT_REFRESH_EXPIRES_IN: '604800',
  CSBLOCK_NODE_ENV: 'test',
  CSBLOCK_DATABASE_URL: 'postgresql://test:test@localhost:5432/test_db',
  CSBLOCK_REDIS_URL: 'redis://localhost:6379',
};

/**
 * Setup test environment variables
 */
export function setupTestEnvironment(): void {
  Object.entries(mockEnvironment).forEach(([key, value]) => {
    process.env[key] = value;
  });
}

/**
 * Cleanup test environment variables
 */
export function cleanupTestEnvironment(): void {
  Object.keys(mockEnvironment).forEach((key) => {
    delete process.env[key];
  });
}

// Mock users for testing
export const mockUsers = {
  validLocalUser: {
    id: '123e4567-e89b-12d3-a456-426614174000',
    email: 'test@example.com',
    username: 'testuser',
    password: '$2b$12$hashedpassword',
    provider: 'local',
    providerId: null,
    isGuest: false,
    avatarUrl: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
  validGoogleUser: {
    id: '223e4567-e89b-12d3-a456-426614174001',
    email: 'google@example.com',
    username: 'googleuser',
    password: null,
    provider: 'google',
    providerId: 'google-123456',
    isGuest: false,
    avatarUrl: 'https://example.com/avatar.jpg',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
  validGuestUser: {
    id: '323e4567-e89b-12d3-a456-426614174002',
    email: null,
    username: 'Guest_abc123',
    password: null,
    provider: 'guest',
    providerId: 'guest-abc123',
    isGuest: true,
    avatarUrl: null,
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
  },
};

// Mock passwords for testing validation
export const mockPasswords = {
  valid: 'SecureP@ssw0rd123',
  tooShort: 'Short1!',
  noUppercase: 'securepassword123!',
  noLowercase: 'SECUREPASSWORD123!',
  noNumber: 'SecurePassword!',
  noSpecial: 'SecurePassword123',
  weak: 'password',
};

/**
 * Generate a mock JWT token (for testing only)
 * @param payload - JWT payload
 * @returns Mock JWT token string
 */
export function generateMockJWT(payload: Record<string, unknown>): string {
  return `mock.jwt.token.${Buffer.from(JSON.stringify(payload)).toString('base64')}`;
}

/**
 * Sleep utility for async tests
 * @param milliseconds - Time to sleep in milliseconds
 */
export async function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
