import zlib from 'node:zlib';

// ===================================================================
// 1. IN-MEMORY LRU + TTL CACHE (Reduces Database Load)
// ===================================================================
const MAX_CACHE_ENTRIES = 200;
const responseCache = new Map(); // key -> { body, status, headers, expiresAt }

export const metricsState = {
  startedAt: new Date().toISOString(),
  totalRequests: 0,
  cacheHits: 0,
  cacheMisses: 0,
  rateLimitedCount: 0,
  avgLatencyMs: 0,
  _latencySum: 0
};

export function cacheMiddleware(ttlSeconds = 15) {
  return (req, res, next) => {
    if (req.method !== 'GET') return next();
    const authPart = req.headers.authorization ? req.headers.authorization.slice(-16) : 'anon';
    const key = `${req.originalUrl}::${authPart}`;
    const cached = responseCache.get(key);

    if (cached && Date.now() < cached.expiresAt) {
      metricsState.cacheHits++;
      // Refresh LRU position
      responseCache.delete(key);
      responseCache.set(key, cached);
      res.setHeader('X-Cache', 'HIT');
      if (cached.shard) res.setHeader('X-CivicPulse-Shard', cached.shard);
      if (cached.node) res.setHeader('X-CivicPulse-Node', cached.node);
      return res.status(cached.status).json(cached.body);
    }

    metricsState.cacheMisses++;
    res.setHeader('X-Cache', 'MISS');

    const originalJson = res.json.bind(res);
    res.json = body => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        if (responseCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = responseCache.keys().next().value;
          responseCache.delete(oldestKey);
        }
        responseCache.set(key, {
          body,
          status: res.statusCode,
          shard: res.getHeader('X-CivicPulse-Shard'),
          node: res.getHeader('X-CivicPulse-Node'),
          expiresAt: Date.now() + ttlSeconds * 1000
        });
      }
      return originalJson(body);
    };

    next();
  };
}

export function invalidateCache(prefixes = ['/api/complaints', '/api/stats']) {
  for (const key of responseCache.keys()) {
    if (prefixes.some(p => key.startsWith(p))) {
      responseCache.delete(key);
    }
  }
}

// ===================================================================
// 2. SLIDING-WINDOW RATE LIMITER (Protects API & DB from Spikes)
// ===================================================================
const rateWindowMap = new Map(); // ip -> number[]

export function rateLimitMiddleware({ windowMs = 60_000, maxRequests = 180 } = {}) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const timestamps = (rateWindowMap.get(ip) || []).filter(t => now - t < windowMs);
    timestamps.push(now);
    rateWindowMap.set(ip, timestamps);

    const remaining = Math.max(0, maxRequests - timestamps.length);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (timestamps.length > maxRequests) {
      metricsState.rateLimitedCount++;
      return res.status(429).json({
        error: 'Too many requests. Please slow down and try again shortly.'
      });
    }
    next();
  };
}

// ===================================================================
// 3. GZIP RESPONSE COMPRESSION & LATENCY TELEMETRY
// ===================================================================
export function telemetryAndCompressionMiddleware(req, res, next) {
  const start = performance.now();
  res.on('finish', () => {
    const elapsed = performance.now() - start;
    metricsState.totalRequests++;
    metricsState._latencySum += elapsed;
    metricsState.avgLatencyMs = Math.round((metricsState._latencySum / metricsState.totalRequests) * 100) / 100;
  });

  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (acceptEncoding.includes('gzip')) {
    const originalJson = res.json.bind(res);
    res.json = body => {
      if (res.headersSent) return originalJson(body);
      const raw = JSON.stringify(body);
      if (raw.length > 1024) {
        const compressed = zlib.gzipSync(raw);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Vary', 'Accept-Encoding');
        return res.send(compressed);
      }
      return originalJson(body);
    };
  }
  next();
}

export function getSystemMetricsSnapshot() {
  const totalLookups = metricsState.cacheHits + metricsState.cacheMisses;
  return {
    startedAt: metricsState.startedAt,
    totalRequests: metricsState.totalRequests,
    cacheHits: metricsState.cacheHits,
    cacheMisses: metricsState.cacheMisses,
    cacheEntries: responseCache.size,
    cacheHitRatePercent: totalLookups > 0 ? Math.round((metricsState.cacheHits / totalLookups) * 100) : 0,
    rateLimitedCount: metricsState.rateLimitedCount,
    avgLatencyMs: metricsState.avgLatencyMs
  };
}
