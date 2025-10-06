/**
 * @fileoverview Point d'entrée du serveur Express
 * @description Initialisation du serveur HTTP avec WebSocket, middleware et routes
 */

import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import config from './config/environment';
import authRoutes from './routes/authRoutes';
import { requestLogger, errorLogger } from './utils/logger';

import { disconnectPrisma } from './config/prisma';
import { disconnectRedis } from './config/redis';
import { metricsMiddleware, metricsEndpoint } from './middleware/metricsMiddleware';

// Création de l'application Express
const app = express();
const httpServer = http.createServer(app);

// Middleware de sécurité
app.use(helmet());
app.use(cors({
  ...config.security.cors,
  credentials: true, // REQUIRED for cookies to work with CORS
}));
app.use(compression());

// Middleware de parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser()); // Parse cookies for cookie-based auth

// Middleware de logging
app.use(requestLogger);

// Metrics collection middleware (tracks all HTTP requests)
app.use(metricsMiddleware);

// Routes
app.use('/api/v1/auth', authRoutes);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Prometheus metrics endpoint (for monitoring dashboard)
app.get('/metrics', metricsEndpoint);

// Error handling middleware
app.use(errorLogger);


// Démarrage du serveur
const PORT = config.server.port;

// En mode cluster, chaque worker écoute automatiquement via le master
// En mode standalone, on démarre normalement
if (!process.env.CLUSTER_MODE) {
  httpServer.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
    console.log(`📡 Environment: ${config.env}`);
    console.log(`🔗 Health check: http://localhost:${PORT}/health`);
  });
} else {
  // Mode cluster: Le master gère le port binding
  httpServer.listen(PORT, () => {
    console.log(`✅ Worker ${process.pid} ready on port ${PORT}`);
  });
}

httpServer.keepAliveTimeout = 65000;
httpServer.headersTimeout = 66000;

// =============================================================================
// GRACEFUL SHUTDOWN
// =============================================================================

/**
 * @function gracefulShutdown
 * @description Properly close all connections before process exit
 *
 * @pattern Graceful Shutdown Pattern
 * @security Prevents data corruption and connection leaks
 *
 * @algorithm
 * 1. Stop accepting new connections (httpServer.close)
 * 2. Close database connections (Prisma.disconnect)
 * 3. Close cache connections (Redis.quit)
 * 4. Close WebSocket connections (GameSocketService)
 * 5. Exit process with appropriate code
 */
async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`\n${signal} received, initiating graceful shutdown...`);

  // Stop accepting new HTTP connections
  httpServer.close(async (err) => {
    if (err) {
      console.error('❌ Error closing HTTP server:', err);
    } else {
      console.log('✅ HTTP server closed');
    }

    try {
      // Close Prisma database connections
      await disconnectPrisma();
    } catch (error) {
      console.error('❌ Error closing Prisma connections:', error);
    }

    try {
      // Close Redis connection
      await disconnectRedis();
    } catch (error) {
      console.error('❌ Error closing Redis connection:', error);
    }

    console.log('👋 Graceful shutdown complete');
    process.exit(err ? 1 : 0);
  });

  // Force shutdown after 10 seconds if graceful shutdown hangs
  setTimeout(() => {
    console.error('⚠️  Forcefully shutting down after timeout');
    process.exit(1);
  }, 10000);
}

// Handle different termination signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT')); // Ctrl+C

// Handle uncaught exceptions (should never happen in production)
process.on('uncaughtException', (error) => {
  console.error('💥 Uncaught Exception:', error);
  gracefulShutdown('UNCAUGHT_EXCEPTION');
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('💥 Unhandled Promise Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('UNHANDLED_REJECTION');
});