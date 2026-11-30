import ApiError from '../helpers/ApiError.js';

// validate(schema) checks req.body, validate(schema, 'query') checks query string
export default function validate(schema, from = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[from]);
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue.path.join('.');
      throw ApiError.badRequest(field ? `${field}: ${issue.message}` : issue.message);
    }
    if (from === 'body') req.body = result.data;
    else req.valid = result.data;
    next();
  };
}
