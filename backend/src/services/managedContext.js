// Only established by authenticated managed-account routes, never from request data.
const { AsyncLocalStorage } = require('node:async_hooks');
module.exports = new AsyncLocalStorage();
