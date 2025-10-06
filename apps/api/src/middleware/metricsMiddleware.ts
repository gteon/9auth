/**
 * @fileoverview Metrics middleware for Prometheus
 * @description Collects HTTP request metrics automatically
 */

import { Request, Response, NextFunction } from 'express';
import {
  httpRequestCounter,
  httpRequestDuration,
  errorCounter,
} from '../monitoring/prometheusMetrics';

/**
 * Middleware to track HTTP request metrics
 * Automatically measures request duration and counts requests by method/route/status
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const startTime = Date.now();

  // Track metrics when response finishes
  res.on('finish', () => {
    const durationSeconds = (Date.now() - startTime) / 1000;
    const method = req.method;
    const route = req.route?.path || req.path || 'unknown';
    const status = res.statusCode.toString();

    // Increment request counter
    httpRequestCounter.inc({
      method,
      route,
      status,
    });

    // Record request duration
    httpRequestDuration.observe(
      {
        method,
        route,
        status,
      },
      durationSeconds
    );

    // Track errors (4xx and 5xx responses)
    if (res.statusCode >= 400) {
      const errorType = res.statusCode >= 500 ? 'ServerError' : 'ClientError';
      errorCounter.inc({
        type: errorType,
        endpoint: route,
      });
    }
  });

  next();
}

/**
 * Endpoint to expose Prometheus metrics
 * GET /metrics
 */
export async function metricsEndpoint(_req: Request, res: Response): Promise<void> {
  try {
    const { getMetrics, getRegistry } = await import('../monitoring/prometheusMetrics');
    res.set('Content-Type', getRegistry().contentType);
    res.end(await getMetrics());
  } catch (error) {
    res.status(500).send('Error collecting metrics');
  }
}
