const crypto = require("crypto");
const fs = require("fs/promises");
const fsSync = require("fs");
const path = require("path");
const { configuredRoot } = require("../services/storageHealth.service");

const privateRoot = configuredRoot();
const legacyRoot = path.resolve(__dirname, "../../uploads");
const uploadDirectory = path.join(privateRoot, "payments");
const trainerPayoutDirectory = path.join(privateRoot, "trainer-payouts");
const paymentQrDirectory = path.join(privateRoot, "payment-qr");
const existingPath = (directory, legacyDirectory, filename) => {
  const current = path.join(directory, filename);
  return fsSync.existsSync(current) ? current : path.join(legacyDirectory, filename);
};

const detectImageExtension = (buffer) => {
  if (
    buffer?.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    )
  ) {
    return ".png";
  }

  if (buffer?.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return ".jpg";
  }
  if (
    buffer?.length >= 12
    && buffer.subarray(0, 4).toString("ascii") === "RIFF"
    && buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return ".webp";
  }

  return null;
};

const persistImage = async (file, directory) => {
  const extension = detectImageExtension(file?.buffer);

  if (!extension) {
    const error = new Error("The uploaded file is not a valid PNG, JPEG, or WebP image.");
    error.statusCode = 400;
    throw error;
  }

  await require('../services/uploadScan.service').scanUpload(file.buffer);
  await fs.mkdir(directory, { recursive: true });
  const filename = `${crypto.randomUUID()}${extension}`;
  await fs.writeFile(path.join(directory, filename), file.buffer, {
    flag: "wx",
    mode: 0o600,
  });
  return filename;
};

const persistPaymentScreenshot = (file) => persistImage(file, uploadDirectory);
const persistTrainerPayoutProof = (file) => persistImage(file, trainerPayoutDirectory);
const persistPaymentQr = (file) => persistImage(file, paymentQrDirectory);

const removePaymentScreenshot = async (filename) => {
  if (!filename) return;
  const safeFilename = path.basename(filename);
  await fs.unlink(path.join(uploadDirectory, safeFilename)).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
};

const resolvePaymentScreenshot = (filename) => {
  if (!filename) return null;
  const safeFilename = path.basename(filename);
  if (!/\.(png|jpe?g|webp)$/i.test(safeFilename)) return null;
  return existingPath(uploadDirectory, path.join(legacyRoot, "payments"), safeFilename);
};

const resolveTrainerPayoutProof = (filename) => {
  if (!filename) return null;
  const safeFilename = path.basename(filename);
  if (!/\.(png|jpe?g|webp)$/i.test(safeFilename)) return null;
  return existingPath(trainerPayoutDirectory, path.join(legacyRoot, "trainer-payouts"), safeFilename);
};

const removeTrainerPayoutProof = async (filename) => {
  if (!filename) return;
  const safeFilename = path.basename(filename);
  await fs.unlink(path.join(trainerPayoutDirectory, safeFilename)).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
};

const removePaymentQr = async (filename) => {
  if (!filename) return;
  const safeFilename = path.basename(filename);
  await fs.unlink(path.join(paymentQrDirectory, safeFilename)).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
};

const resolvePaymentQr = (filename) => {
  if (!filename) return null;
  const safeFilename = path.basename(filename);
  if (!/\.(png|jpe?g|webp)$/i.test(safeFilename)) return null;
  return existingPath(paymentQrDirectory, path.join(legacyRoot, "payment-qr"), safeFilename);
};

module.exports = {
  persistPaymentScreenshot,
  removePaymentScreenshot,
  resolvePaymentScreenshot,
  persistTrainerPayoutProof,
  resolveTrainerPayoutProof,
  removeTrainerPayoutProof,
  persistPaymentQr,
  removePaymentQr,
  resolvePaymentQr,
};
