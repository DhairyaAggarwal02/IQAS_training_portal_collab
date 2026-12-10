const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const ApiError = require("../utils/apiError");
const { configuredRoot } = require("./storageHealth.service");

const storageRoot = configuredRoot();
const imageDirectory = path.join(storageRoot, "training-images");

const detectImageType = (buffer) => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { extension: "jpg", contentType: "image/jpeg" };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { extension: "png", contentType: "image/png" };
  }
  if (
    buffer.length >= 12
    && buffer.subarray(0, 4).toString() === "RIFF"
    && buffer.subarray(8, 12).toString() === "WEBP"
  ) {
    return { extension: "webp", contentType: "image/webp" };
  }
  throw new ApiError(400, "Training image must be a valid JPEG, PNG, or WebP file.");
};

const saveTrainingImage = async (file) => {
  if (!file) return null;
  const type = detectImageType(file.buffer);
  await fs.mkdir(imageDirectory, { recursive: true });
  const filename = `${crypto.randomUUID()}.${type.extension}`;
  await require('./uploadScan.service').scanUpload(file.buffer);
  await fs.writeFile(path.join(imageDirectory, filename), file.buffer, { flag: "wx", mode: 0o600 });
  return `/api/v1/trainings/images/${filename}`;
};

const filenameFromUrl = (imageUrl) => {
  const prefix = "/api/v1/trainings/images/";
  if (!imageUrl?.startsWith(prefix)) return null;
  return path.basename(imageUrl.slice(prefix.length));
};

const removeTrainingImage = async (imageUrl) => {
  const filename = filenameFromUrl(imageUrl);
  if (filename) await fs.unlink(path.join(imageDirectory, filename)).catch(() => {});
};

const getTrainingImage = async (filename) => {
  filename = path.basename(filename);
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) throw new ApiError(404, "Training image not found.");
  const absolutePath = path.join(imageDirectory, filename);
  await fs.access(absolutePath).catch(() => { throw new ApiError(404, "Training image not found."); });
  const extension = path.extname(filename).slice(1);
  return {
    absolutePath,
    contentType: extension === "jpg" ? "image/jpeg" : `image/${extension}`,
  };
};

module.exports = { saveTrainingImage, removeTrainingImage, getTrainingImage };
