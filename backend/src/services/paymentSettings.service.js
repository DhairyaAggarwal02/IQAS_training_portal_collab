const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { requireString } = require("../utils/inputValidation");
const { createAuditLog } = require("../utils/audit");
const {
  persistPaymentQr,
  removePaymentQr,
  resolvePaymentQr,
} = require("../utils/uploadStorage");

const SETTINGS_ID = 1;

const normalizeOptional = (value, fieldName, max) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  return requireString(String(value), fieldName, { max });
};

const serialize = (settings, { preview = false } = {}) => {
  const visible = settings?.isEnabled || preview;
  return {
    id: SETTINGS_ID,
    recipientName: settings?.recipientName || null,
    upiId: settings?.upiId || null,
    instructions: settings?.instructions || null,
    isEnabled: settings?.isEnabled || false,
    bankAccountName: settings?.bankAccountName || null,
    bankAddress: settings?.bankAddress || null,
    bankAccountNumber: settings?.bankAccountNumber || null,
    bankIfsc: settings?.bankIfsc || null,
    bankDetailsEnabled: settings?.bankDetailsEnabled || false,
    hasQr: Boolean(settings?.qrStorageKey),
    version: settings?.version || 1,
    qrUrl: visible && settings?.qrStorageKey
      ? `/api/payment-settings/qr?v=${settings.version}`
      : null,
    updatedAt: settings?.updatedAt || null,
    updatedBy: settings?.updatedBy || null,
  };
};

const getPaymentSettings = async (actor) => {
  const settings = await prisma.paymentSettings.findUnique({
    where: { id: SETTINGS_ID },
    include: {
      updatedBy: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  });
  return serialize(settings, { preview: actor.role === "SUPER_ADMIN" });
};

const getPaymentQrPath = async (actor) => {
  const settings = await prisma.paymentSettings.findUnique({
    where: { id: SETTINGS_ID },
  });
  if (!settings?.qrStorageKey) throw new ApiError(404, "Payment QR is not configured.");
  if (!settings.isEnabled && actor.role !== "SUPER_ADMIN") {
    throw new ApiError(404, "Payment QR is not available.");
  }
  const filePath = resolvePaymentQr(settings.qrStorageKey);
  if (!filePath) throw new ApiError(404, "Payment QR is unavailable.");
  return filePath;
};

const updatePaymentSettings = async (actor, data, file, metadata) => {
  const reason = requireString(data.reason, "Change reason", { max: 1000 });
  const recipientName = normalizeOptional(data.recipientName, "Recipient name", 160);
  const upiId = normalizeOptional(data.upiId, "UPI ID", 160);
  const instructions = normalizeOptional(data.instructions, "Payment instructions", 1000);
  const bankAccountName = normalizeOptional(data.bankAccountName, "Bank account name", 160);
  const bankAddress = normalizeOptional(data.bankAddress, "Bank address", 500);
  const bankAccountNumber = normalizeOptional(data.bankAccountNumber, "Bank account number", 100);
  const bankIfsc = normalizeOptional(data.bankIfsc, "RTGS/NEFT IFSC", 50);
  const bankDetailsEnabled = data.bankDetailsEnabled === true || data.bankDetailsEnabled === "true";
  const removeQr = data.removeQr === true || data.removeQr === "true";
  const requestedEnabled = data.isEnabled === true || data.isEnabled === "true";
  const newStorageKey = file ? await persistPaymentQr(file) : null;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.paymentSettings.findUnique({
        where: { id: SETTINGS_ID },
      });
      const finalStorageKey = removeQr
        ? null
        : newStorageKey || existing?.qrStorageKey || null;
      if (requestedEnabled && !finalStorageKey) {
        throw new ApiError(400, "Upload a payment QR before enabling QR payments.");
      }
      if (requestedEnabled && (!recipientName || !upiId)) {
        throw new ApiError(400, "Recipient name and UPI ID are required when QR payments are enabled.");
      }
      if (bankDetailsEnabled && (!bankAccountName || !bankAddress || !bankAccountNumber || !bankIfsc)) {
        throw new ApiError(400, "Account name, address, account number, and RTGS/NEFT IFSC are required when Net Banking is enabled.");
      }
      const nextVersion = (existing?.version || 0) + 1;
      const updated = await tx.paymentSettings.upsert({
        where: { id: SETTINGS_ID },
        create: {
          id: SETTINGS_ID,
          qrStorageKey: finalStorageKey,
          recipientName,
          upiId,
          instructions,
          isEnabled: requestedEnabled,
          bankAccountName,
          bankAddress,
          bankAccountNumber,
          bankIfsc,
          bankDetailsEnabled,
          version: nextVersion,
          updatedById: Number(actor.id),
        },
        update: {
          qrStorageKey: finalStorageKey,
          recipientName,
          upiId,
          instructions,
          isEnabled: requestedEnabled,
          bankAccountName,
          bankAddress,
          bankAccountNumber,
          bankIfsc,
          bankDetailsEnabled,
          version: nextVersion,
          updatedById: Number(actor.id),
        },
        include: {
          updatedBy: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });
      await createAuditLog(tx, {
        action: "PAYMENT_SETTINGS_UPDATED",
        entityType: "PAYMENT_SETTINGS",
        entityId: SETTINGS_ID,
        actor,
        oldValues: existing ? {
          recipientName: existing.recipientName,
          upiId: existing.upiId,
          instructions: existing.instructions,
          isEnabled: existing.isEnabled,
          hasQr: Boolean(existing.qrStorageKey),
          bankAccountName: existing.bankAccountName,
          bankAddress: existing.bankAddress,
          bankAccountNumber: existing.bankAccountNumber,
          bankIfsc: existing.bankIfsc,
          bankDetailsEnabled: existing.bankDetailsEnabled,
          version: existing.version,
        } : null,
        newValues: {
          recipientName,
          upiId,
          instructions,
          isEnabled: requestedEnabled,
          hasQr: Boolean(finalStorageKey),
          bankAccountName,
          bankAddress,
          bankAccountNumber,
          bankIfsc,
          bankDetailsEnabled,
          version: nextVersion,
        },
        reason,
        metadata,
      });
      return { updated, oldStorageKey: existing?.qrStorageKey || null };
    });

    if (
      result.oldStorageKey
      && result.oldStorageKey !== result.updated.qrStorageKey
    ) {
      await removePaymentQr(result.oldStorageKey).catch(error => {
        console.error("Old payment QR cleanup failed:", error.message);
      });
    }
    return serialize(result.updated, { preview: true });
  } catch (error) {
    if (newStorageKey) await removePaymentQr(newStorageKey);
    throw error;
  }
};

module.exports = {
  getPaymentSettings,
  getPaymentQrPath,
  updatePaymentSettings,
};
