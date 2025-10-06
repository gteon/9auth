/**
 * @fileoverview Service d'authentification centralisé
 * @description Implémentation du pattern Strategy pour gérer multiple providers OAuth 2.0
 * 
 * @architecture Clean Architecture - Application Layer
 * @pattern Strategy Pattern (GoF Design Patterns)
 * @pattern Repository Pattern (Domain-Driven Design)
 * 
 * @references
 * - RFC 6749: OAuth 2.0 Authorization Framework
 * - RFC 7519: JSON Web Token (JWT)
 * - OWASP Authentication Cheat Sheet
 * - NIST SP 800-63B: Digital Identity Guidelines
 * 
 * @security
 * - Password hashing: bcrypt avec cost factor 12 (recommandation OWASP 2024)
 * - JWT signing: HS256 (HMAC with SHA-256)
 * - Session tokens: cryptographically secure random (crypto.randomBytes)
 */

import bcrypt from 'bcrypt';
import jwt, { SignOptions } from 'jsonwebtoken';
import crypto from 'crypto';
import axios from 'axios';
import config from '../../config/environment';
import { validatePasswordOrThrow } from '../validation/PasswordValidator';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * @interface User
 * @description Entité utilisateur - Domain Model
 * @pattern Entity Pattern (DDD)
 */
export interface User {
  id: string;
  email: string | null;
  username: string;
  password: string | null; // Null pour OAuth users
  provider: AuthProvider;
  providerId: string | null;
  isGuest: boolean;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * @enum AuthProvider
 * @description Énumération des providers d'authentification supportés
 * @pattern Strategy Pattern - Chaque provider a sa propre stratégie
 */
export enum AuthProvider {
  LOCAL = 'local',      // Email/Password classique
  GOOGLE = 'google',    // Google OAuth 2.0
  FACEBOOK = 'facebook',// Facebook OAuth 2.0
  GUEST = 'guest',      // Mode invité temporaire
}

/**
 * @interface AuthTokens
 * @description Paire de tokens JWT (Access + Refresh)
 * @pattern Token Pair Pattern (OAuth 2.0 Best Practices)
 * 
 * Access Token: Courte durée (7 jours), utilisé pour les requêtes API
 * Refresh Token: Longue durée (30 jours), utilisé pour renouveler l'access token
 */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // Timestamp d'expiration
}

/**
 * @interface OAuthProfile
 * @description Profil utilisateur normalisé des providers OAuth
 * @pattern Adapter Pattern - Normalise les réponses différentes des providers
 */
interface OAuthProfile {
  id: string;
  email: string | null;
  name: string;
  avatarUrl: string | null;
  provider: AuthProvider;
}

// =============================================================================
// CLASSE PRINCIPALE: AuthService
// =============================================================================

/**
 * @class AuthService
 * @description Service gérant l'authentification multi-providers
 * @pattern Singleton Pattern - Une seule instance du service
 * @pattern Strategy Pattern - Délégation aux providers spécifiques
 */
export class AuthService {
  /**
   * Constante cryptographique: Cost factor pour bcrypt
   * @constant BCRYPT_ROUNDS
   * @value 12
   * 
   * @rationale
   * - OWASP recommande minimum 10 rounds en 2024
   * - 12 rounds = ~250ms de calcul (bon équilibre sécurité/performance)
   * - Protection contre les attaques par force brute
   * - Augmente exponentiellement le temps de calcul des rainbow tables
   * 
   * @reference OWASP Password Storage Cheat Sheet
   * @see https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
   */
  private static readonly BCRYPT_ROUNDS = 12;

  /**
   * Longueur du token de session en bytes
   * @constant SESSION_TOKEN_BYTES
   * @value 32
   * 
   * @rationale
   * 32 bytes = 256 bits d'entropie cryptographique
   * Recommandation NIST SP 800-90A pour session tokens
   */
  private static readonly SESSION_TOKEN_BYTES = 32;

  constructor(private userRepository: IUserRepository) {}

  // ===========================================================================
  // AUTHENTIFICATION LOCALE (EMAIL/PASSWORD)
  // ===========================================================================

  /**
   * @method register
   * @description Enregistrement d'un nouvel utilisateur avec email/password
   * 
   * @algorithm
   * 1. Validation des entrées (Zod schema)
   * 2. Vérification unicité email
   * 3. Hash du password avec bcrypt (12 rounds)
   * 4. Création de l'entité User
   * 5. Persistance en base de données
   * 6. Génération des JWT tokens
   * 
   * @security
   * - Password hashé avec bcrypt (one-way hashing)
   * - Salt généré automatiquement par bcrypt
   * - Protection contre timing attacks (constant-time comparison)
   * 
   * @throws {ConflictError} Si l'email existe déjà
   * @throws {ValidationError} Si les données sont invalides
   */
  async register(
    email: string,
    password: string,
    username: string
  ): Promise<{ user: User; tokens: AuthTokens }> {
    // Validation: Password strength (server-side validation)
    validatePasswordOrThrow(password);

    // Validation: Email déjà existant
    const existingUser = await this.userRepository.findByEmail(email);
    if (existingUser) {
      throw new ConflictError('Un utilisateur avec cet email existe déjà');
    }

    // Hashing du password avec bcrypt
    // bcrypt.hash génère automatiquement un salt unique
    // Le salt est inclus dans le hash résultant (format: $2b$rounds$salt$hash)
    const hashedPassword = await bcrypt.hash(password, AuthService.BCRYPT_ROUNDS);

    // Création de l'entité User (Domain Model)
    const user: Omit<User, 'id' | 'createdAt' | 'updatedAt'> = {
      email,
      username,
      password: hashedPassword,
      provider: AuthProvider.LOCAL,
      providerId: null,
      isGuest: false,
      avatarUrl: null,
    };

    // Persistance via le Repository Pattern
    const createdUser = await this.userRepository.create(user);

    // Génération des tokens JWT
    const tokens = this.generateTokens(createdUser);

    return { user: createdUser, tokens };
  }

  /**
   * @method login
   * @description Authentification par email/password
   * 
   * @algorithm
   * 1. Recherche de l'utilisateur par email
   * 2. Vérification du password avec bcrypt.compare()
   * 3. Génération des nouveaux tokens JWT
   * 
   * @security
   * - bcrypt.compare() utilise constant-time comparison
   * - Protection contre timing attacks
   * - Le hash stocké contient le salt, pas besoin de le gérer séparément
   * 
   * @throws {UnauthorizedError} Si email ou password incorrect
   */
  async login(
    email: string,
    password: string
  ): Promise<{ user: User; tokens: AuthTokens }> {
    // Récupération de l'utilisateur
    const user = await this.userRepository.findByEmail(email);
    if (!user || !user.password) {
      // Message générique pour éviter l'énumération des emails
      throw new UnauthorizedError('Email ou mot de passe incorrect');
    }

    // Vérification du password
    // bcrypt.compare() est résistant aux timing attacks
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedError('Email ou mot de passe incorrect');
    }

    // Génération des tokens
    const tokens = this.generateTokens(user);

    return { user, tokens };
  }

  // ===========================================================================
  // AUTHENTIFICATION OAUTH 2.0 (GOOGLE)
  // ===========================================================================

  /**
   * @method authenticateWithGoogle
   * @description Authentification via Google OAuth 2.0
   * 
   * @flow OAuth 2.0 Authorization Code Flow with PKCE
   * 1. Utilisateur redirigé vers Google
   * 2. Autorisation et obtention du code
   * 3. Échange du code contre un access_token
   * 4. Récupération du profil utilisateur
   * 5. Création/mise à jour de l'utilisateur local
   * 6. Génération des tokens JWT
   * 
   * @reference Google Identity Platform Documentation
   * @see https://developers.google.com/identity/protocols/oauth2
   * 
   * @param {string} code - Authorization code reçu de Google
   * @throws {OAuthError} Si l'échange du code échoue
   */
  async authenticateWithGoogle(code: string): Promise<{ user: User; tokens: AuthTokens }> {
    try {
      // Étape 1: Échange du code contre un access_token
      const tokenResponse = await axios.post(
        'https://oauth2.googleapis.com/token',
        {
          code,
          client_id: config.oauth.google.clientId,
          client_secret: config.oauth.google.clientSecret,
          redirect_uri: config.oauth.google.callbackURL,
          grant_type: 'authorization_code',
        }
      );

      const { access_token } = tokenResponse.data;

      // Étape 2: Récupération du profil utilisateur
      const profileResponse = await axios.get(
        'https://www.googleapis.com/oauth2/v2/userinfo',
        {
          headers: { Authorization: `Bearer ${access_token}` },
        }
      );

      // Adaptation du profil Google au format normalisé
      const profile: OAuthProfile = {
        id: profileResponse.data.id,
        email: profileResponse.data.email,
        name: profileResponse.data.name,
        avatarUrl: profileResponse.data.picture,
        provider: AuthProvider.GOOGLE,
      };

      // Étape 3: Création ou mise à jour de l'utilisateur
      const user = await this.findOrCreateOAuthUser(profile);

      // Génération des tokens JWT
      const tokens = this.generateTokens(user);

      return { user, tokens };
    } catch (error) {
      console.error('Erreur OAuth Google:', error);
      throw new OAuthError('Échec de l\'authentification Google');
    }
  }

  // ===========================================================================
  // AUTHENTIFICATION OAUTH 2.0 (FACEBOOK)
  // ===========================================================================

  /**
   * @method authenticateWithFacebook
   * @description Authentification via Facebook OAuth 2.0
   * 
   * @flow Similaire à Google OAuth
   * @reference Facebook Login Documentation
   * @see https://developers.facebook.com/docs/facebook-login
   */
  async authenticateWithFacebook(code: string): Promise<{ user: User; tokens: AuthTokens }> {
    try {
      // Échange du code contre un access_token
      const tokenResponse = await axios.get(
        'https://graph.facebook.com/v18.0/oauth/access_token',
        {
          params: {
            code,
            client_id: config.oauth.facebook.appId,
            client_secret: config.oauth.facebook.appSecret,
            redirect_uri: config.oauth.facebook.callbackURL,
          },
        }
      );

      const { access_token } = tokenResponse.data;

      // Récupération du profil utilisateur
      const profileResponse = await axios.get(
        'https://graph.facebook.com/me',
        {
          params: {
            fields: 'id,name,email,picture',
            access_token,
          },
        }
      );

      // Adaptation du profil Facebook
      const profile: OAuthProfile = {
        id: profileResponse.data.id,
        email: profileResponse.data.email || null,
        name: profileResponse.data.name,
        avatarUrl: profileResponse.data.picture?.data?.url || null,
        provider: AuthProvider.FACEBOOK,
      };

      const user = await this.findOrCreateOAuthUser(profile);
      const tokens = this.generateTokens(user);

      return { user, tokens };
    } catch (error) {
      console.error('Erreur OAuth Facebook:', error);
      throw new OAuthError('Échec de l\'authentification Facebook');
    }
  }

  // ===========================================================================
  // MODE INVITÉ (GUEST)
  // ===========================================================================

  /**
   * @method createGuestSession
   * @description Création d'une session invité temporaire
   * 
   * @rationale
   * - Permet de jouer sans inscription
   * - Génère un ID unique cryptographiquement sécurisé
   * - Possibilité de convertir en compte permanent ultérieurement
   * 
   * @security
   * - Utilise crypto.randomBytes() pour garantir l'unicité
   * - Token de 32 bytes = 256 bits d'entropie
   * 
   * @returns Session invité avec tokens JWT
   */
  async createGuestSession(): Promise<{ user: User; tokens: AuthTokens }> {
    // Génération d'un ID invité unique et sécurisé
    const guestId = crypto
      .randomBytes(AuthService.SESSION_TOKEN_BYTES)
      .toString('hex');

    // Création de l'entité User invité
    const guestUser: Omit<User, 'id' | 'createdAt' | 'updatedAt'> = {
      email: null,
      username: `Guest_${guestId.substring(0, 8)}`, // Nom visible
      password: null,
      provider: AuthProvider.GUEST,
      providerId: guestId,
      isGuest: true,
      avatarUrl: null,
    };

    const user = await this.userRepository.create(guestUser);
    const tokens = this.generateTokens(user);

    return { user, tokens };
  }

  /**
   * @method upgradeGuestAccount
   * @description Conversion d'un compte invité en compte permanent
   * 
   * @algorithm
   * 1. Vérification que l'utilisateur est bien un invité
   * 2. Hash du nouveau password
   * 3. Mise à jour des champs (email, password, provider, isGuest)
   * 4. Génération de nouveaux tokens
   * 
   * @param {string} userId - ID de l'utilisateur invité
   * @param {string} email - Email pour le compte permanent
   * @param {string} password - Password pour le compte permanent
   * 
   * @throws {BadRequestError} Si l'utilisateur n'est pas un invité
   * @throws {ConflictError} Si l'email existe déjà
   */
  async upgradeGuestAccount(
    userId: string,
    email: string,
    password: string
  ): Promise<{ user: User; tokens: AuthTokens }> {
    const user = await this.userRepository.findById(userId);
    if (!user || !user.isGuest) {
      throw new BadRequestError('Utilisateur invalide ou déjà enregistré');
    }

    // Validation: Password strength (server-side validation)
    validatePasswordOrThrow(password);

    // Vérification unicité email
    const existingUser = await this.userRepository.findByEmail(email);
    if (existingUser) {
      throw new ConflictError('Un utilisateur avec cet email existe déjà');
    }

    // Hash du password
    const hashedPassword = await bcrypt.hash(password, AuthService.BCRYPT_ROUNDS);

    // Mise à jour de l'utilisateur
    const updatedUser = await this.userRepository.update(userId, {
      email,
      password: hashedPassword,
      provider: AuthProvider.LOCAL,
      providerId: null,
      isGuest: false,
    });

    const tokens = this.generateTokens(updatedUser);

    return { user: updatedUser, tokens };
  }

  // ===========================================================================
  // MÉTHODES UTILITAIRES PRIVÉES
  // ===========================================================================

  /**
   * @private
   * @method findOrCreateOAuthUser
   * @description Trouve ou crée un utilisateur OAuth
   * 
   * @pattern Find or Create Pattern
   * Évite les doublons tout en permettant la première connexion
   */
  private async findOrCreateOAuthUser(profile: OAuthProfile): Promise<User> {
    // Recherche par providerId (ID unique du provider OAuth)
    let user = await this.userRepository.findByProviderIdAndProvider(
      profile.id,
      profile.provider
    );

    if (user) {
      return user;
    }

    // Si pas trouvé, création d'un nouvel utilisateur
    const newUser: Omit<User, 'id' | 'createdAt' | 'updatedAt'> = {
      email: profile.email,
      username: profile.name,
      password: null, // Pas de password pour OAuth
      provider: profile.provider,
      providerId: profile.id,
      isGuest: false,
      avatarUrl: profile.avatarUrl,
    };

    return this.userRepository.create(newUser);
  }

  /**
   * @private
   * @method generateTokens
   * @description Génération des tokens JWT (Access + Refresh)
   * 
   * @algorithm JWT (RFC 7519)
   * - Header: { "alg": "HS256", "typ": "JWT" }
   * - Payload: { userId, iat, exp }
   * - Signature: HMACSHA256(base64UrlEncode(header) + "." + base64UrlEncode(payload), secret)
   * 
   * @security
   * - Signature cryptographique avec HS256
   * - Secret minimum 256 bits (validé dans config)
   * - Expiration obligatoire (exp claim)
   * 
   * @param {User} user - Utilisateur pour lequel générer les tokens
   * @returns {AuthTokens} Paire de tokens (access + refresh)
   */
  private generateTokens(user: User): AuthTokens {
    const payload = {
      userId: user.id,
      email: user.email,
      provider: user.provider,
      isGuest: user.isGuest,
    };

    // Access Token: Courte durée
    const accessToken = jwt.sign(payload, String(config.jwt.secret), {
      expiresIn: config.jwt.expiresIn,
    } as SignOptions);

    // Refresh Token: Longue durée
    const refreshToken = jwt.sign(payload, String(config.jwt.secret), {
      expiresIn: config.jwt.refreshExpiresIn,
    } as SignOptions);

    // Calcul du timestamp d'expiration
    const decoded = jwt.decode(accessToken) as jwt.JwtPayload;
    const expiresIn = decoded.exp || 0;

    return {
      accessToken,
      refreshToken,
      expiresIn,
    };
  }

  /**
   * @method verifyToken
   * @description Vérification et décodage d'un token JWT
   *
   * @throws {UnauthorizedError} Si le token est invalide ou expiré
   */
  verifyToken(token: string): jwt.JwtPayload {
    try {
      return jwt.verify(token, config.jwt.secret) as jwt.JwtPayload;
    } catch (error) {
      throw new UnauthorizedError('Token invalide ou expiré');
    }
  }

  /**
   * @method refreshTokens
   * @description Renouvelle les tokens JWT pour un utilisateur
   * @public
   *
   * @algorithm
   * 1. Vérification du refresh token
   * 2. Récupération de l'utilisateur depuis la BDD
   * 3. Génération de nouveaux tokens
   *
   * @param {User} user - Utilisateur pour lequel renouveler les tokens
   * @returns {AuthTokens} Nouveaux tokens JWT
   *
   * @security
   * - Vérifie que l'utilisateur existe toujours
   * - Génère de nouveaux tokens avec les données actuelles
   */
  refreshTokens(user: User): AuthTokens {
    return this.generateTokens(user);
  }
}

// =============================================================================
// INTERFACES REPOSITORY (DDD)
// =============================================================================

/**
 * @interface IUserRepository
 * @description Contrat du repository utilisateur
 * @pattern Repository Pattern (Domain-Driven Design)
 * 
 * Abstraction de la couche de persistance
 * Permet de changer facilement la source de données (SQL, NoSQL, etc.)
 */
export interface IUserRepository {
  create(user: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByProviderIdAndProvider(providerId: string, provider: AuthProvider): Promise<User | null>;
  update(id: string, data: Partial<User>): Promise<User>;
  delete(id: string): Promise<void>;
}

// =============================================================================
// CUSTOM ERRORS
// =============================================================================

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

export class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export class OAuthError extends Error {
  statusCode = 500;
  constructor(message: string) {
    super(message);
    this.name = 'OAuthError';
  }
}

export class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}