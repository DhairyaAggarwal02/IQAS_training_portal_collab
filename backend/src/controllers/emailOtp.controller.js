const jwt = require('jsonwebtoken');
const otp = require('../services/emailOtp.service');
const prisma = require('../db/prisma');
const asyncHandler = require('../utils/asyncHandler');
const ApiResponse = require('../utils/apiResponse');
const { getAuditMetadata } = require('../utils/audit');

exports.request = asyncHandler(async (req, res) => {
  await require('../services/turnstile.service').verifyTurnstile(req.body.turnstileToken, req.ip);
  const data = await otp.request(req.body.email, req.body.purpose);
  res.json(new ApiResponse(200, data, 'If eligible, a code has been requested. If you already have an unexpired code, keep using it: new requests do not replace it. Check your inbox and spam folder.'));
});
exports.verify = asyncHandler(async (req, res) => {
  const { purpose, challengeId, code } = req.body;
  const emailProof = await otp.verify(challengeId, code, purpose, req.body.email);
  const { email } = jwt.decode(emailProof);
  if (purpose.startsWith('REGISTER_') || purpose === 'MANAGED_HANDOVER') return res.json(new ApiResponse(200, { emailProof, email }, 'Email verified. Complete the next step within ten minutes.'));
  let token, data;
  if (purpose === 'USER') {
    const user = await prisma.user.findUnique({ where: { email }, include: { roleGrants: true } });
    const auth = require('../services/auth.service');
    token = await auth.createLoginSession(user, getAuditMetadata(req), 'USER', null, emailProof);
    data = { user: await auth.getCurrentUser(user.id, 'USER') };
  } else {
    const result = await require('../services/assessorProgramme.service').login(email, emailProof, getAuditMetadata(req));
    token = result.token;
    data = { account: result.account };
  }
  res.cookie(purpose === 'USER' ? 'iqas_token' : 'iqas_assessor_token', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: Math.max(0, jwt.decode(token).exp * 1000 - Date.now()) });
  res.json(new ApiResponse(200, data, 'Signed in successfully.'));
});
