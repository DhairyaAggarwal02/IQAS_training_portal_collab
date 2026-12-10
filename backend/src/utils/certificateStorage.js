const store = require('../services/localFileStore');
const path = require("path");
const ApiError = require("./apiError");
const { configuredRoot } = require("../services/storageHealth.service");

const privateRoot = configuredRoot();
const certificateDirectory = path.join(privateRoot, "certificates");
const materialDirectory = path.join(privateRoot, "training-materials");
const assessorDocumentDirectory = path.join(privateRoot, "assessor-documents");
const assessorCertificateDirectory = path.join(privateRoot, "assessor-certificates");

const writePrivate = store.put;

const safeResolve = (directory, key, extensions) => {
  if (!key) return null;
  if (!extensions.some(extension => String(key).toLowerCase().endsWith(extension))) return null;
  return store.localPath(directory, key);
};

const removePrivate = store.remove;

const persistCertificate = buffer => writePrivate(certificateDirectory, ".pdf", buffer);
const resolveCertificate = key => safeResolve(certificateDirectory, key, [".pdf"]);
const removeCertificate = key => removePrivate(certificateDirectory, key);

const validateMaterial = file => {
  if (!file?.buffer?.length) throw new ApiError(400, "Choose a training material file.");
  const extension = path.extname(file.originalname || "").toLowerCase();
  if (![".ppt", ".pptx", ".pdf", ".zip"].includes(extension)) {
    throw new ApiError(400, "Training material must be a PPT, PPTX, PDF, or ZIP file.");
  }
  const isPdf = extension === ".pdf" && file.buffer.subarray(0, 5).toString() === "%PDF-";
  const isPptx = extension === ".pptx" && file.buffer.subarray(0, 2).toString() === "PK";
  const isZip = extension === ".zip" && file.buffer.subarray(0, 2).toString() === "PK";
  const oleHeader = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const isPpt = extension === ".ppt" && file.buffer.subarray(0, 8).equals(oleHeader);
  if (!isPdf && !isPptx && !isPpt && !isZip) {
    throw new ApiError(400, "The selected training material does not match its file type.");
  }
  return extension;
};

const persistTrainingMaterial = async file => {
  const extension = validateMaterial(file);
  await require('../services/uploadScan.service').scanUpload(file.buffer);
  return writePrivate(materialDirectory, extension, file.buffer);
};
const resolveTrainingMaterial = key => safeResolve(materialDirectory, key, [".ppt", ".pptx", ".pdf", ".zip"]);
const removeTrainingMaterial = key => removePrivate(materialDirectory, key);

const validateAssessorDocument = file => {
  if (!file?.buffer?.length) throw new ApiError(400, "Choose a document to upload.");
  const extension = path.extname(file.originalname || "").toLowerCase();
  if (![".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"].includes(extension)) {
    throw new ApiError(400, "Documents must be PDF, DOC, DOCX, JPG, or PNG files.");
  }
  const oleHeader = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  const matches = {
    ".pdf": file.buffer.subarray(0, 5).toString() === "%PDF-",
    ".doc": file.buffer.subarray(0, 8).equals(oleHeader),
    ".docx": file.buffer.subarray(0, 2).toString() === "PK",
    ".jpg": file.buffer.length >= 3 && file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff,
    ".jpeg": file.buffer.length >= 3 && file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff,
    ".png": file.buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  };
  if (!matches[extension]) throw new ApiError(400, "The selected document does not match its file type.");
  return extension;
};
const persistAssessorDocument = async file => {
  const extension = validateAssessorDocument(file);
  await require('../services/uploadScan.service').scanUpload(file.buffer);
  return writePrivate(assessorDocumentDirectory, extension, file.buffer);
};
const resolveAssessorDocument = key => safeResolve(assessorDocumentDirectory, key, [".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"]);
const removeAssessorDocument = key => removePrivate(assessorDocumentDirectory, key);
const persistAssessorCertificate = buffer => writePrivate(assessorCertificateDirectory, ".pdf", buffer);
const resolveAssessorCertificate = key => safeResolve(assessorCertificateDirectory, key, [".pdf"]);
const removeAssessorCertificate = key => removePrivate(assessorCertificateDirectory, key);

module.exports = {
  persistCertificate,
  resolveCertificate,
  removeCertificate,
  persistTrainingMaterial,
  resolveTrainingMaterial,
  removeTrainingMaterial,
  persistAssessorDocument,
  resolveAssessorDocument,
  removeAssessorDocument,
  persistAssessorCertificate,
  resolveAssessorCertificate,
  removeAssessorCertificate,
};
