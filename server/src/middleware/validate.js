export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/**
 * Wrap all async route handlers on an Express Router so rejections
 * always flow to Express 4's centralized error middleware via next(err).
 */
export function wrapRouterAsync(router) {
  for (const layer of router.stack || []) {
    if (layer.route && Array.isArray(layer.route.stack)) {
      for (const routeLayer of layer.route.stack) {
        if (typeof routeLayer.handle === 'function' && routeLayer.handle.constructor.name === 'AsyncFunction') {
          const orig = routeLayer.handle;
          routeLayer.handle = (req, res, next) => Promise.resolve(orig(req, res, next)).catch(next);
        }
      }
    }
  }
  return router;
}

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues?.[0];
      return res.status(400).json({
        error: firstIssue?.message || 'Invalid request payload',
        issues: parsed.error.issues
      });
    }
    req.body = parsed.data;
    next();
  };
}
