const { BadRequestError } = require('../utils/errors');

function validate(schemas) {
  return (req, res, next) => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          throw new BadRequestError('Invalid route parameters', parsed.error.flatten(), 'VALIDATION_ERROR');
        }
        req.params = parsed.data;
      }
      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          throw new BadRequestError('Invalid query parameters', parsed.error.flatten(), 'VALIDATION_ERROR');
        }
        req.query = parsed.data;
      }
      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          throw new BadRequestError('Invalid request body', parsed.error.flatten(), 'VALIDATION_ERROR');
        }
        req.body = parsed.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = validate;
