/**
 * @fileoverview Auth WebSocket Service for Real-time Events
 * @description Scalable WebSocket service for authentication events across applications
 *
 * @architecture Event-Driven Architecture with Redis Pub/Sub
 * @pattern Observer Pattern for real-time notifications
 * @organization Khalak
 *
 * @features
 * - Real-time authentication events
 * - Multi-application support
 * - Session management notifications
 * - Horizontal scaling with Redis adapter
 * - Rate limiting and security
 *
 * @events
 * - user:login - User logged in to an application
 * - user:logout - User logged out from an application
 * - user:register - New user registered
 * - user:updated - User profile updated
 * - session:created - New session created
 * - session:expired - Session expired
 * - session:revoked - Session manually revoked
 * - security:alert - Security event detected
 *
 * @author Khalak
 * @version 2.0.0
 */

import { Server as HTTPServer } from 'http';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import jwt from 'jsonwebtoken';
import { config } from '../../config/environment';
import { userRepository } from '../../repositories/UserRepository';
import {
  activeWebSocketConnections,
  websocketMessageCounter,
} from '../../monitoring/prometheusMetrics';

// =============================================================================
// TYPES & INTERFACES
// =============================================================================

/**
 * @interface AuthenticatedSocket
 * @description Socket with authentication context
 */
interface AuthenticatedSocket extends Socket {
  userId?: string;
  username?: string;
  applicationId?: string;
  permissions?: string[];
}

/**
 * @interface AuthEvent
 * @description Authentication event structure
 */
interface AuthEvent {
  type: 'login' | 'logout' | 'register' | 'update' | 'session_created' | 'session_expired' | 'security_alert';
  userId: string;
  applicationId: string;
  timestamp: number;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * @interface SessionEvent
 * @description Session management event
 */
interface SessionEvent {
  sessionId: string;
  userId: string;
  applicationId: string;
  action: 'created' | 'refreshed' | 'expired' | 'revoked';
  timestamp: number;
  expiresAt?: number;
}

/**
 * @interface SecurityAlert
 * @description Security event notification
 */
interface SecurityAlert {
  type: 'suspicious_login' | 'password_reset' | 'account_locked' | 'mfa_failed';
  userId: string;
  applicationId?: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  details: Record<string, any>;
  timestamp: number;
}

// =============================================================================
// MAIN SERVICE CLASS
// =============================================================================

/**
 * @class AuthSocketService
 * @description WebSocket service for authentication events
 * @pattern Singleton Pattern
 */
export class AuthSocketService {
  private io!: Server;
  private pubClient: any;
  private subClient: any;

  private static instance: AuthSocketService;
  private readonly HEARTBEAT_INTERVAL = 30000; // 30 seconds
  private readonly NAMESPACE = '/auth';

  /**
   * Get singleton instance
   */
  static getInstance(httpServer?: HTTPServer): AuthSocketService {
    if (!AuthSocketService.instance) {
      if (!httpServer) {
        throw new Error('HTTP server required for first initialization');
      }
      AuthSocketService.instance = new AuthSocketService(httpServer);
    }
    return AuthSocketService.instance;
  }

  /**
   * @constructor
   * @param {HTTPServer} httpServer - Express HTTP server
   */
  private constructor(httpServer: HTTPServer) {
    this.initializeRedisAdapter();
    this.initializeSocketIO(httpServer);
    this.setupMiddleware();
    this.setupEventHandlers();

    console.log('✅ 9Auth WebSocket Service initialized');
  }

  /**
   * Initialize Redis adapter for clustering
   */
  private initializeRedisAdapter(): void {
    const redisUrl = new URL(config.redis.url);

    this.pubClient = new Redis({
      host: redisUrl.hostname,
      port: parseInt(redisUrl.port || '6379'),
      password: redisUrl.password,
    });

    this.subClient = this.pubClient.duplicate();

    // Error handling
    this.pubClient.on('error', (err: Error) => {
      console.error('Redis pub client error:', err);
    });

    this.subClient.on('error', (err: Error) => {
      console.error('Redis sub client error:', err);
    });
  }

  /**
   * Initialize Socket.IO server
   */
  private initializeSocketIO(httpServer: HTTPServer): void {
    this.io = new Server(httpServer, {
      cors: {
        origin: config.security.cors.origin,
        credentials: true,
      },
      pingTimeout: 60000,
      pingInterval: this.HEARTBEAT_INTERVAL,
      transports: ['websocket', 'polling'],
      path: '/ws',
    });

    // Apply Redis adapter
    this.io.adapter(createAdapter(this.pubClient, this.subClient));
  }

  /**
   * Setup authentication middleware
   */
  private setupMiddleware(): void {
    const authNamespace = this.io.of(this.NAMESPACE);

    authNamespace.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const token = socket.handshake.auth.token ||
                      socket.handshake.headers.authorization?.split(' ')[1];

        if (!token) {
          return next(new Error('Authentication required'));
        }

        // Verify JWT
        const decoded = jwt.verify(token, config.jwt.secret) as any;

        // Load user
        const user = await userRepository.findById(decoded.userId);
        if (!user) {
          return next(new Error('User not found'));
        }

        // Set socket context
        socket.userId = user.id;
        socket.username = user.username;
        socket.applicationId = decoded.applicationId;
        socket.permissions = decoded.permissions || [];

        console.log(`🔐 Auth socket connected: ${user.username} from app ${decoded.applicationId}`);
        next();
      } catch (error) {
        next(new Error('Authentication failed'));
      }
    });
  }

  /**
   * Setup event handlers
   */
  private setupEventHandlers(): void {
    const authNamespace = this.io.of(this.NAMESPACE);

    authNamespace.on('connection', (socket: AuthenticatedSocket) => {
      // Update metrics
      activeWebSocketConnections.inc();
      websocketMessageCounter.labels({ type: 'connection', direction: 'incoming' }).inc();

      // Join user and application rooms
      if (socket.userId) {
        socket.join(`user:${socket.userId}`);
      }
      if (socket.applicationId) {
        socket.join(`app:${socket.applicationId}`);
      }

      // Subscribe to auth events
      socket.on('subscribe:user', (userId: string) => {
        if (socket.permissions?.includes('admin') || socket.userId === userId) {
          socket.join(`user:${userId}`);
          socket.emit('subscribed', { channel: `user:${userId}` });
        }
      });

      socket.on('subscribe:application', (appId: string) => {
        if (socket.permissions?.includes('admin') || socket.applicationId === appId) {
          socket.join(`app:${appId}`);
          socket.emit('subscribed', { channel: `app:${appId}` });
        }
      });

      // Handle disconnect
      socket.on('disconnect', () => {
        activeWebSocketConnections.dec();
        websocketMessageCounter.labels({ type: 'disconnect', direction: 'incoming' }).inc();
        console.log(`Socket disconnected: ${socket.id}`);
      });

      // Send welcome message
      socket.emit('connected', {
        userId: socket.userId,
        applicationId: socket.applicationId,
        serverTime: Date.now(),
      });
    });
  }

  // ===========================================================================
  // PUBLIC API FOR EMITTING EVENTS
  // ===========================================================================

  /**
   * Emit user login event
   */
  emitUserLogin(userId: string, applicationId: string, metadata?: any): void {
    const event: AuthEvent = {
      type: 'login',
      userId,
      applicationId,
      timestamp: Date.now(),
      metadata,
    };

    // Emit to user's channel
    this.io.of(this.NAMESPACE).to(`user:${userId}`).emit('user:login', event);

    // Emit to application's channel
    this.io.of(this.NAMESPACE).to(`app:${applicationId}`).emit('user:login', event);

    // Track metric
    websocketMessageCounter.labels({ type: 'auth_event', direction: 'outgoing' }).inc();
  }

  /**
   * Emit user logout event
   */
  emitUserLogout(userId: string, applicationId: string): void {
    const event: AuthEvent = {
      type: 'logout',
      userId,
      applicationId,
      timestamp: Date.now(),
    };

    this.io.of(this.NAMESPACE).to(`user:${userId}`).emit('user:logout', event);
    this.io.of(this.NAMESPACE).to(`app:${applicationId}`).emit('user:logout', event);

    websocketMessageCounter.labels({ type: 'auth_event', direction: 'outgoing' }).inc();
  }

  /**
   * Emit user registration event
   */
  emitUserRegistration(userId: string, applicationId: string, metadata?: any): void {
    const event: AuthEvent = {
      type: 'register',
      userId,
      applicationId,
      timestamp: Date.now(),
      metadata,
    };

    this.io.of(this.NAMESPACE).to(`app:${applicationId}`).emit('user:register', event);
    websocketMessageCounter.labels({ type: 'auth_event', direction: 'outgoing' }).inc();
  }

  /**
   * Emit user update event
   */
  emitUserUpdate(userId: string, changes: Record<string, any>): void {
    const event = {
      userId,
      changes,
      timestamp: Date.now(),
    };

    this.io.of(this.NAMESPACE).to(`user:${userId}`).emit('user:updated', event);
    websocketMessageCounter.labels({ type: 'auth_event', direction: 'outgoing' }).inc();
  }

  /**
   * Emit session event
   */
  emitSessionEvent(event: SessionEvent): void {
    // Emit to user channel
    this.io.of(this.NAMESPACE).to(`user:${event.userId}`).emit('session:event', event);

    // Emit to application channel
    this.io.of(this.NAMESPACE).to(`app:${event.applicationId}`).emit('session:event', event);

    websocketMessageCounter.labels({ type: 'session_event', direction: 'outgoing' }).inc();
  }

  /**
   * Emit security alert
   */
  emitSecurityAlert(alert: SecurityAlert): void {
    // Always emit to user
    this.io.of(this.NAMESPACE).to(`user:${alert.userId}`).emit('security:alert', alert);

    // Emit to application if specified
    if (alert.applicationId) {
      this.io.of(this.NAMESPACE).to(`app:${alert.applicationId}`).emit('security:alert', alert);
    }

    // Emit to admin channel for high/critical alerts
    if (alert.severity === 'high' || alert.severity === 'critical') {
      this.io.of(this.NAMESPACE).to('admin:security').emit('security:alert', alert);
    }

    websocketMessageCounter.labels({ type: 'security_alert', direction: 'outgoing' }).inc();
  }

  /**
   * Broadcast to all connected clients in an application
   */
  broadcastToApplication(applicationId: string, event: string, data: any): void {
    this.io.of(this.NAMESPACE).to(`app:${applicationId}`).emit(event, data);
    websocketMessageCounter.labels({ type: 'broadcast', direction: 'outgoing' }).inc();
  }

  /**
   * Send direct message to a user
   */
  sendToUser(userId: string, event: string, data: any): void {
    this.io.of(this.NAMESPACE).to(`user:${userId}`).emit(event, data);
    websocketMessageCounter.labels({ type: 'direct_message', direction: 'outgoing' }).inc();
  }

  /**
   * Get connected users count
   */
  async getConnectedUsers(): Promise<number> {
    const sockets = await this.io.of(this.NAMESPACE).fetchSockets();
    return sockets.length;
  }

  /**
   * Get users by application
   */
  async getUsersByApplication(applicationId: string): Promise<string[]> {
    const sockets = await this.io.of(this.NAMESPACE).in(`app:${applicationId}`).fetchSockets();
    return sockets.map((s: any) => s.userId).filter(Boolean);
  }

  /**
   * Graceful shutdown
   */
  async shutdown(): Promise<void> {
    console.log('🛑 Shutting down 9Auth WebSocket Service...');

    // Disconnect all sockets
    const sockets = await this.io.of(this.NAMESPACE).fetchSockets();
    for (const socket of sockets) {
      socket.disconnect(true);
    }

    // Close Redis connections
    this.pubClient.quit();
    this.subClient.quit();

    // Close Socket.IO
    this.io.close();

    console.log('✅ Auth WebSocket Service shutdown complete');
  }
}

// =============================================================================
// EXPORTS
// =============================================================================

export default AuthSocketService;