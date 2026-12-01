import { badRequest } from '../lib/errors.js';

// Checks req.body (or another source) against a zod schema and replaces it with the cleaned value
export const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    return next(badRequest(first.path.length ? `${first.path.join('.')}: ${first.message}` : first.message));
  }
  req[source] = result.data;
  next();
};
