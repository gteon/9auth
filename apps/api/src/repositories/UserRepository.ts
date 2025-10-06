/**
 * @fileoverview Repository pour la gestion des utilisateurs
 * @description Implémentation concrète du repository pattern avec Prisma ORM
 * 
 * @architecture Clean Architecture - Infrastructure Layer
 * @pattern Repository Pattern (Martin Fowler, PoEAA)
 * @pattern Data Mapper Pattern
 * 
 * @references
 * - Prisma Documentation: https://www.prisma.io/docs
 * - Repository Pattern: https://martinfowler.com/eaaCatalog/repository.html
 * - Domain-Driven Design (Eric Evans, 2003)
 * 
 * @rationale
 * Le Repository Pattern offre:
 * 1. Abstraction de la couche de persistance
 * 2. Testabilité (mock du repository dans les tests)
 * 3. Changement de BDD sans impacter le domaine
 * 4. Centralisation des requêtes
 */

import type { User as PrismaUser, AuthProvider as PrismaAuthProvider } from '@prisma/client';
import type { IUserRepository } from '../services/auth/AuthService';
import type { User, AuthProvider } from '../services/auth/AuthService';
import { prisma } from '../config/prisma';

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/**
 * @function mapPrismaUserToDomain
 * @description Conversion Prisma User → Domain User
 * 
 * @pattern Adapter Pattern (GoF)
 * @rationale Découpler la structure de BDD de l'entité métier
 * 
 * @param {PrismaUser} prismaUser - Entité Prisma
 * @returns {User} Entité métier
 */
function mapPrismaUserToDomain(prismaUser: PrismaUser): User {
  return {
    id: prismaUser.id,
    email: prismaUser.email,
    username: prismaUser.username,
    password: prismaUser.password,
    provider: prismaUser.provider as unknown as AuthProvider,
    providerId: prismaUser.providerId,
    isGuest: prismaUser.isGuest,
    avatarUrl: prismaUser.avatarUrl,
    createdAt: prismaUser.createdAt,
    updatedAt: prismaUser.updatedAt,
  };
}

/**
 * @function mapAuthProviderToPrisma
 * @description Conversion AuthProvider → Prisma AuthProvider
 * 
 * @param {AuthProvider} provider - Provider métier
 * @returns {PrismaAuthProvider} Provider Prisma
 */
function mapAuthProviderToPrisma(provider: AuthProvider): PrismaAuthProvider {
  const mapping: Record<AuthProvider, PrismaAuthProvider> = {
    local: 'LOCAL',
    google: 'GOOGLE',
    facebook: 'FACEBOOK',
    guest: 'GUEST',
  };
  return mapping[provider] as PrismaAuthProvider;
}

// =============================================================================
// CLASSE REPOSITORY
// =============================================================================

/**
 * @class UserRepository
 * @description Repository concret pour les opérations utilisateur
 * @implements {IUserRepository} Interface définie dans le domaine
 * 
 * @responsibility
 * - CRUD operations sur les utilisateurs
 * - Requêtes optimisées avec indexes
 * - Gestion des transactions
 * - Mapping Prisma ↔ Domain
 */
export class UserRepository implements IUserRepository {
  /**
   * @constructor
   * @param {typeof prisma} prismaClient - Singleton Prisma Client
   *
   * @pattern Dependency Injection (IoC - Inversion of Control)
   * @rationale Utilise le singleton Prisma pour éviter les connexions multiples
   */
  constructor(private readonly prismaClient: typeof prisma = prisma) {}

  // ===========================================================================
  // CREATE
  // ===========================================================================

  /**
   * @method create
   * @description Création d'un nouvel utilisateur
   * 
   * @param {Omit<User, 'id' | 'createdAt' | 'updatedAt'>} userData - Données utilisateur
   * @returns {Promise<User>} Utilisateur créé avec ID et timestamps
   * 
   * @throws {PrismaClientKnownRequestError} Si contrainte unique violée (email)
   * 
   * @example
   * ```typescript
   * const user = await userRepository.create({
   *   email: 'user@example.com',
   *   username: 'JohnDoe',
   *   password: 'hashedPassword',
   *   provider: AuthProvider.LOCAL,
   *   providerId: null,
   *   isGuest: false,
   *   avatarUrl: null,
   * });
   * ```
   */
  async create(userData: Omit<User, 'id' | 'createdAt' | 'updatedAt'>): Promise<User> {
    const prismaUser = await this.prismaClient.user.create({
      data: {
        email: userData.email,
        username: userData.username,
        password: userData.password,
        provider: mapAuthProviderToPrisma(userData.provider),
        providerId: userData.providerId,
        isGuest: userData.isGuest,
        avatarUrl: userData.avatarUrl,
      },
    });

    return mapPrismaUserToDomain(prismaUser);
  }

  // ===========================================================================
  // READ
  // ===========================================================================

  /**
   * @method findById
   * @description Recherche d'un utilisateur par ID
   * 
   * @param {string} id - UUID de l'utilisateur
   * @returns {Promise<User | null>} Utilisateur trouvé ou null
   * 
   * @performance
   * Index PRIMARY KEY sur colonne 'id' (UUID)
   * Complexité: O(1) avec B-tree index
   * 
   * @example
   * ```typescript
   * const user = await userRepository.findById('uuid-v4');
   * if (user) {
   *   console.log('Utilisateur trouvé:', user.username);
   * }
   * ```
   */
  async findById(id: string): Promise<User | null> {
    const prismaUser = await this.prismaClient.user.findUnique({
      where: { id },
    });

    return prismaUser ? mapPrismaUserToDomain(prismaUser) : null;
  }

  /**
   * @method findByEmail
   * @description Recherche d'un utilisateur par email
   * 
   * @param {string} email - Email de l'utilisateur
   * @returns {Promise<User | null>} Utilisateur trouvé ou null
   * 
   * @performance
   * Index UNIQUE sur colonne 'email'
   * Complexité: O(log n) avec B-tree index
   * 
   * @security
   * Utiliser pour authentification locale (email/password)
   * Ne pas exposer l'existence d'un email (énumération)
   */
  async findByEmail(email: string): Promise<User | null> {
    const prismaUser = await this.prismaClient.user.findFirst({
      where: { email },
    });

    return prismaUser ? mapPrismaUserToDomain(prismaUser) : null;
  }

  /**
   * @method findByProviderIdAndProvider
   * @description Recherche d'un utilisateur OAuth par provider ID
   *
   * @param {string} providerId - ID unique du provider OAuth
   * @param {AuthProvider} provider - Type de provider (GOOGLE, FACEBOOK)
   * @returns {Promise<User | null>} Utilisateur trouvé ou null
   *
   * @performance
   * ✅ Utilise UNIQUE constraint composite @@unique([providerId, provider])
   * Défini dans schema.prisma avec name: "provider_id_provider_unique"
   * Complexité: O(1) avec hash index
   *
   * @rationale
   * - Chaque OAuth provider crée un compte SÉPARÉ
   * - Même email peut avoir Google ET Facebook (comptes différents)
   * - providerId + provider = clé unique garantie par la BDD
   *
   * @example
   * ```typescript
   * const user = await userRepository.findByProviderIdAndProvider(
   *   '1234567890',
   *   AuthProvider.GOOGLE
   * );
   * ```
   */
  async findByProviderIdAndProvider(
    providerId: string,
    provider: AuthProvider
  ): Promise<User | null> {
    const prismaUser = await this.prismaClient.user.findUnique({
      where: {
        provider_id_provider_unique: {
          providerId,
          provider: mapAuthProviderToPrisma(provider),
        },
      },
    });

    return prismaUser ? mapPrismaUserToDomain(prismaUser) : null;
  }

  /**
   * @method findAll
   * @description Récupération de tous les utilisateurs (avec pagination)
   * 
   * @param {Object} options - Options de pagination
   * @param {number} options.skip - Nombre d'éléments à sauter
   * @param {number} options.take - Nombre d'éléments à récupérer
   * @returns {Promise<User[]>} Liste des utilisateurs
   * 
   * @performance
   * Toujours utiliser la pagination pour éviter de charger toute la table
   * Recommandation: take <= 100
   * 
   * @example
   * ```typescript
   * // Page 1 (10 premiers)
   * const users = await userRepository.findAll({ skip: 0, take: 10 });
   * 
   * // Page 2 (10 suivants)
   * const usersPage2 = await userRepository.findAll({ skip: 10, take: 10 });
   * ```
   */
  async findAll(options: { skip?: number; take?: number } = {}): Promise<User[]> {
    const prismaUsers = await this.prismaClient.user.findMany({
      skip: options.skip || 0,
      take: options.take || 50,
      orderBy: { createdAt: 'desc' },
    });

    return prismaUsers.map(mapPrismaUserToDomain);
  }

  // ===========================================================================
  // UPDATE
  // ===========================================================================

  /**
   * @method update
   * @description Mise à jour d'un utilisateur
   * 
   * @param {string} id - ID de l'utilisateur
   * @param {Partial<User>} data - Données à mettre à jour
   * @returns {Promise<User>} Utilisateur mis à jour
   * 
   * @throws {PrismaClientKnownRequestError} Si utilisateur non trouvé
   * 
   * @security
   * - Ne jamais permettre la modification de l'ID
   * - Valider les données avant update
   * - Ne pas exposer le password hashé dans les réponses API
   * 
   * @example
   * ```typescript
   * // Upgrade d'un compte invité
   * const upgradedUser = await userRepository.update(userId, {
   *   email: 'user@example.com',
   *   password: 'hashedPassword',
   *   provider: AuthProvider.LOCAL,
   *   isGuest: false,
   * });
   * ```
   */
  async update(id: string, data: Partial<User>): Promise<User> {
    const updateData: any = {};

    // Mapping sélectif des champs modifiables
    if (data.email !== undefined) updateData.email = data.email;
    if (data.username !== undefined) updateData.username = data.username;
    if (data.password !== undefined) updateData.password = data.password;
    if (data.provider !== undefined) {
      updateData.provider = mapAuthProviderToPrisma(data.provider);
    }
    if (data.providerId !== undefined) updateData.providerId = data.providerId;
    if (data.isGuest !== undefined) updateData.isGuest = data.isGuest;
    if (data.avatarUrl !== undefined) updateData.avatarUrl = data.avatarUrl;

    const prismaUser = await this.prismaClient.user.update({
      where: { id },
      data: updateData,
    });

    return mapPrismaUserToDomain(prismaUser);
  }

  // ===========================================================================
  // DELETE
  // ===========================================================================

  /**
   * @method delete
   * @description Suppression d'un utilisateur
   * 
   * @param {string} id - ID de l'utilisateur
   * @returns {Promise<void>}
   * 
   * @throws {PrismaClientKnownRequestError} Si utilisateur non trouvé
   * 
   * @security
   * Considérations importantes:
   * - Soft delete vs Hard delete (garder l'historique)
   * - Anonymiser les données RGPD (email → "deleted@deleted.com")
   * - Supprimer en cascade les données associées (scores, sessions)
   * 
   * @gdpr
   * Implémenter le "droit à l'oubli" (RGPD Article 17)
   * 
   * @example
   * ```typescript
   * // Hard delete
   * await userRepository.delete(userId);
   * 
   * // Soft delete (recommandé)
   * await userRepository.update(userId, {
   *   email: null,
   *   username: 'Utilisateur supprimé',
   *   password: null,
   *   deletedAt: new Date(), // Ajouter ce champ au schema
   * });
   * ```
   */
  async delete(id: string): Promise<void> {
    await this.prismaClient.user.delete({
      where: { id },
    });
  }

  // ===========================================================================
  // MÉTHODES UTILITAIRES
  // ===========================================================================

  /**
   * @method count
   * @description Comptage total des utilisateurs
   * 
   * @param {Object} where - Conditions de filtrage (optionnel)
   * @returns {Promise<number>} Nombre d'utilisateurs
   * 
   * @performance
   * Prisma utilise COUNT(*) optimisé par PostgreSQL
   * 
   * @example
   * ```typescript
   * // Tous les utilisateurs
   * const total = await userRepository.count();
   * 
   * // Uniquement les invités
   * const guests = await userRepository.count({ isGuest: true });
   * 
   * // Uniquement les OAuth
   * const oauthUsers = await userRepository.count({
   *   provider: { not: 'LOCAL' }
   * });
   * ```
   */
  async count(where?: any): Promise<number> {
    return this.prismaClient.user.count({ where });
  }

  /**
   * @method exists
   * @description Vérification de l'existence d'un utilisateur
   * 
   * @param {string} id - ID de l'utilisateur
   * @returns {Promise<boolean>} true si existe, false sinon
   * 
   * @performance
   * Plus efficace que findById car ne récupère pas les données
   * Utilise SELECT EXISTS(...) en SQL
   * 
   * @example
   * ```typescript
   * if (await userRepository.exists(userId)) {
   *   // L'utilisateur existe
   * }
   * ```
   */
  async exists(id: string): Promise<boolean> {
    const count = await this.prismaClient.user.count({
      where: { id },
    });
    return count > 0;
  }

  /**
   * @method disconnect
   * @description Fermeture de la connexion Prisma
   * 
   * @returns {Promise<void>}
   * 
   * @usage
   * Appelé lors de l'arrêt graceful du serveur
   * 
   * @example
   * ```typescript
   * process.on('SIGTERM', async () => {
   *   await userRepository.disconnect();
   *   process.exit(0);
   * });
   * ```
   */
  async disconnect(): Promise<void> {
    await this.prismaClient.$disconnect();
  }
}

// =============================================================================
// EXPORT D'UNE INSTANCE SINGLETON
// =============================================================================

/**
 * @constant userRepository
 * @description Instance singleton du repository
 * @pattern Singleton Pattern
 * 
 * @usage
 * ```typescript
 * import { userRepository } from '@/repositories/UserRepository';
 * 
 * const user = await userRepository.findById(userId);
 * ```
 */
export const userRepository = new UserRepository(prisma);