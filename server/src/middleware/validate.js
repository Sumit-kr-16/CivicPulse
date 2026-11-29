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
