const ApiError = require('./apiError');
module.exports = (actorId, submitterId, kind, id) => {
  if (!submitterId || Number(actorId) !== submitterId) return;
  const override = require('../services/managedContext').getStore()?.reviewOverride;
  if (override?.actorId === Number(actorId) && override.kind === kind && override.id === id) return;
  throw new ApiError(403, 'Another administrator must review payment proof you submitted. A Super Admin can use the explicit exception in the managed-account workspace.');
};
