// Log route templates rather than invitation, verification or reset tokens.
module.exports = req => typeof req?.route?.path === 'string'
  ? `${req.baseUrl || ''}${req.route.path}` : '/[unmatched]';
