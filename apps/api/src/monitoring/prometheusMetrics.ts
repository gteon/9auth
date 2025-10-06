/**
 * @fileoverview Prometheus metrics configuration
 * @description Centralized metrics collection for monitoring and observability
 */

import { Counter, Histogram, Gauge, collectDefaultMetrics, register } from 'prom-client';

// Collect default Node.js metrics (CPU, memory, event loop lag, etc.)
collectDefaultMetrics({
  prefix: 'csblock_',
  gcDurationBuckets: [0.001, 0.01, 0.1, 1, 2, 5], // Garbage collection duration buckets
});

// =============================================================================
// HTTP METRICS
// =============================================================================

/**
 * Counter: Total HTTP requests
 * Labels: method, route, status
 */
export const httpRequestCounter = new Counter({
  name: 'csblock_http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status'],
});

/**
 * Histogram: HTTP request duration
 * Labels: method, route, status
 * Buckets: 10ms, 50ms, 100ms, 500ms, 1s, 2s, 5s
 */
export const httpRequestDuration = new Histogram({
  name: 'csblock_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
});

// =============================================================================
// WEBSOCKET METRICS
// =============================================================================

/**
 * Gauge: Active WebSocket connections
 */
export const activeWebSocketConnections = new Gauge({
  name: 'csblock_websocket_connections_active',
  help: 'Number of active WebSocket connections',
});

/**
 * Counter: WebSocket messages
 * Labels: type (incoming/outgoing), direction
 */
export const websocketMessageCounter = new Counter({
  name: 'csblock_websocket_messages_total',
  help: 'Total number of WebSocket messages',
  labelNames: ['type', 'direction'],
});

// =============================================================================
// ERROR METRICS
// =============================================================================

/**
 * Counter: Application errors
 * Labels: type (ClientError/ServerError), endpoint
 */
export const errorCounter = new Counter({
  name: 'csblock_errors_total',
  help: 'Total number of errors',
  labelNames: ['type', 'endpoint'],
});

// =============================================================================
// DATABASE METRICS
// =============================================================================

/**
 * Histogram: Database query duration
 * Labels: operation (select/insert/update/delete), table
 * Buckets: 1ms, 10ms, 50ms, 100ms, 500ms, 1s
 */
export const dbQueryDuration = new Histogram({
  name: 'csblock_db_query_duration_seconds',
  help: 'Database query duration in seconds',
  labelNames: ['operation', 'table'],
  buckets: [0.001, 0.01, 0.05, 0.1, 0.5, 1],
});

/**
 * Gauge: Database connection pool
 * Labels: state (idle/active/waiting)
 */
export const dbConnectionPool = new Gauge({
  name: 'csblock_db_connections',
  help: 'Number of database connections',
  labelNames: ['state'],
});

// =============================================================================
// REDIS METRICS
// =============================================================================

/**
 * Counter: Redis cache operations
 * Labels: result (hit/miss), key_prefix
 */
export const redisCacheCounter = new Counter({
  name: 'csblock_redis_cache_total',
  help: 'Total number of Redis cache operations',
  labelNames: ['result', 'key_prefix'],
});

/**
 * Histogram: Redis operation duration
 * Labels: operation (get/set/del)
 * Buckets: 1ms, 5ms, 10ms, 50ms, 100ms
 */
export const redisOperationDuration = new Histogram({
  name: 'csblock_redis_operation_duration_seconds',
  help: 'Redis operation duration in seconds',
  labelNames: ['operation'],
  buckets: [0.001, 0.005, 0.01, 0.05, 0.1],
});

// =============================================================================
// GAME METRICS
// =============================================================================

/**
 * Gauge: Active game rooms
 */
export const activeGameRooms = new Gauge({
  name: 'csblock_game_rooms_active',
  help: 'Number of active game rooms',
});

/**
 * Gauge: Players in game
 */
export const playersInGame = new Gauge({
  name: 'csblock_players_in_game',
  help: 'Number of players currently in-game',
});

/**
 * Histogram: Game tick duration
 * Buckets: 1ms, 5ms, 10ms, 16.7ms (60fps), 20ms, 50ms
 */
export const gameTickDuration = new Histogram({
  name: 'csblock_game_tick_duration_seconds',
  help: 'Game tick duration in seconds',
  buckets: [0.001, 0.005, 0.01, 0.0167, 0.02, 0.05],
});

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/**
 * Get all metrics in Prometheus format
 * @returns Promise resolving to metrics string
 */
export async function getMetrics(): Promise<string> {
  return register.metrics();
}

/**
 * Get the Prometheus registry
 * @returns Prometheus registry
 */
export function getRegistry() {
  return register;
}

/**
 * Clear all metrics (useful for testing)
 */
export function clearMetrics(): void {
  register.clear();
}
