const router = require('express').Router();
const multer = require('multer');
const { verifyToken, authorizeRoles } = require('../middleware/auth.middleware');
const wrap = require('../utils/asyncHandler');
const service = require('../services/managedAccount.service');
const { createRateLimiter } = require('../middleware/security.middleware');
const limiter = createRateLimiter({ windowMs: 15 * 60000, max: 20 });
const respond = name => wrap(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ success: true, data: await service[name](req) }); });
router.post('/handover', limiter, respond('handover'));
router.use(verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'));
router.post('/', limiter, respond('create'));
router.post('/:id/convert', limiter, respond('convert'));
router.get('/:id/conversion', respond('conversion'));
router.post('/:id/conversion/approve', authorizeRoles('SUPER_ADMIN'), limiter, respond('approveConversion'));
router.post('/:id/start', limiter, respond('start'));
router.get('/:id', respond('view'));
router.post('/:id/actions/:action', (req, res, next) => req.params.action === 'review-exception' ? limiter(req, res, next) : next(), wrap(async (req, _res, next) => { await service.authorize(req); next(); }),
  multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 4, fields: 40 } }).fields([{ name: 'screenshot', maxCount: 1 }, { name: 'qualification', maxCount: 1 }, { name: 'cv', maxCount: 1 }, { name: 'qadx', maxCount: 1 }]), respond('execute'));
module.exports = router;
