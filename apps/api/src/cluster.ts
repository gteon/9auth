/**
 * @fileoverview Node.js Cluster Mode - Master/Worker Pattern
 * @description Multi-core CPU utilization with automatic worker restart on failure
 */

import cluster from 'cluster';
import os from 'os';
import { disconnectPrisma } from './config/prisma';
import { disconnectRedis } from './config/redis';

const numCPUs = os.cpus().length;

if (cluster.isPrimary) {
  // =============================================================================
  // MASTER PROCESS
  // =============================================================================

  console.log(`🎯 Master process ${process.pid} starting`);
  console.log(`🚀 Spawning ${numCPUs} workers (1 per CPU core)`);

  // Set cluster mode flag for workers
  process.env.CLUSTER_MODE = 'true';

  // Fork workers (one per CPU core)
  for (let i = 0; i < numCPUs; i++) {
    const worker = cluster.fork();
    console.log(`✅ Worker ${worker.process.pid} started`);
  }

  // Handle worker death - auto-restart
  cluster.on('exit', (worker, code, signal) => {
    console.log(`❌ Worker ${worker.process.pid} died (${signal || code})`);
    console.log('🔄 Starting new worker...');
    const newWorker = cluster.fork();
    console.log(`✅ New worker ${newWorker.process.pid} started`);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    console.log('\n🛑 SIGTERM received, shutting down gracefully...');

    // Kill all workers gracefully
    for (const id in cluster.workers) {
      cluster.workers[id]?.kill('SIGTERM');
    }

    // Wait for all workers to exit
    cluster.on('exit', () => {
      if (Object.keys(cluster.workers || {}).length === 0) {
        console.log('👋 All workers stopped, exiting master');
        process.exit(0);
      }
    });

    // Force shutdown after 30 seconds
    setTimeout(() => {
      console.error('⚠️  Forcing shutdown after timeout');
      process.exit(1);
    }, 30000);
  });

  process.on('SIGINT', () => process.emit('SIGTERM' as any));
} else {
  // =============================================================================
  // WORKER PROCESS
  // =============================================================================

  console.log(`🏃 Worker ${process.pid} running server`);

  // Import and start the server
  import('./server').catch((err) => {
    console.error(`💥 Worker ${process.pid} crashed:`, err);
    process.exit(1);
  });

  // Graceful shutdown for worker
  process.on('SIGTERM', async () => {
    console.log(`\n🛑 Worker ${process.pid} shutting down...`);

    try {
      await disconnectPrisma();
      await disconnectRedis();
      console.log(`✅ Worker ${process.pid} cleanup complete`);
      process.exit(0);
    } catch (error) {
      console.error(`❌ Worker ${process.pid} cleanup error:`, error);
      process.exit(1);
    }
  });
}
