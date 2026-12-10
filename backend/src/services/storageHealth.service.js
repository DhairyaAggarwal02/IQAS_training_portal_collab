const crypto = require("node:crypto");
const fsConstants = require("node:fs").constants;
const fs = require("node:fs/promises");
const path = require("node:path");

const MARKER_FILE = ".iqas-storage";
const MARKER_CONTENT = "IQAS_PRIVATE_STORAGE_V1\n";
const DEFAULT_PRODUCTION_PREFIX = "/app/uploads";

const normalizeConfiguredPath = raw => {
  let value = raw.trim();
  let changed = value !== raw;

  // Hosting dashboards sometimes preserve shell-style quotes as part of the
  // value. Remove only edge quoting; embedded quotes and backslashes stay invalid.
  for (let pass = 0; pass < 3; pass += 1) {
    const previous = value;
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value.startsWith('\\"') || value.startsWith("\\'")) value = value.slice(2);
    if (value.startsWith('"') || value.startsWith("'")) value = value.slice(1);
    if (value.endsWith('"') || value.endsWith("'")) value = value.slice(0, -1);
    changed ||= value !== previous;
    if (value === previous) break;
  }

  if (!value || value !== value.trim() || /["'\\\0]/.test(value)) {
    throw new Error("PRIVATE_STORAGE_ROOT contains invalid quote, backslash, or whitespace characters.");
  }
  return { value, changed };
};

const configuredRoot = (environment = process.env) => {
  const raw = environment.PRIVATE_STORAGE_ROOT;
  const production = environment.NODE_ENV === "production";

  if (!raw) {
    if (production) throw new Error("PRIVATE_STORAGE_ROOT is required in production.");
    return path.resolve(__dirname, "../../private-storage");
  }

  const normalized = normalizeConfiguredPath(raw);
  if (normalized.changed && environment === process.env) {
    console.warn("PRIVATE_STORAGE_ROOT contained hosting-dashboard quotes and was safely normalized.");
  }

  if (production && !path.isAbsolute(normalized.value)) {
    throw new Error("PRIVATE_STORAGE_ROOT must be an absolute path in production.");
  }

  const root = path.resolve(normalized.value);
  if (production) {
    const allowedPrefix = path.resolve(environment.PRIVATE_STORAGE_ALLOWED_PREFIX || DEFAULT_PRODUCTION_PREFIX);
    const relative = path.relative(allowedPrefix, root);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error("PRIVATE_STORAGE_ROOT must be a child of PRIVATE_STORAGE_ALLOWED_PREFIX.");
    }
  }

  return root;
};

const markerPath = root => path.join(root, MARKER_FILE);

const preparePrivateStorage = async (environment = process.env) => {
  const root = configuredRoot(environment);
  const production = environment.NODE_ENV === "production";

  if (production) {
    const allowedPrefix = path.resolve(environment.PRIVATE_STORAGE_ALLOWED_PREFIX || DEFAULT_PRODUCTION_PREFIX);
    const parent = await fs.stat(allowedPrefix).catch(() => null);
    if (!parent?.isDirectory()) {
      throw new Error(`Persistent storage mount is unavailable at ${allowedPrefix}.`);
    }
  }

  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  try {
    await fs.writeFile(markerPath(root), MARKER_CONTENT, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const marker = await fs.readFile(markerPath(root), "utf8");
    if (marker !== MARKER_CONTENT) throw new Error("Private storage marker is invalid.");
  }
  return root;
};

const validatePrivateStorage = async (environment = process.env) => {
  const root = configuredRoot(environment);
  let directory = await fs.stat(root).catch(() => null);
  if (!directory && environment.NODE_ENV !== "production") {
    await preparePrivateStorage(environment);
    directory = await fs.stat(root);
  }
  if (!directory?.isDirectory()) throw new Error(`Private storage directory is unavailable at ${root}.`);

  if (environment.NODE_ENV === "production") {
    const marker = await fs.readFile(markerPath(root), "utf8").catch(() => null);
    if (marker !== MARKER_CONTENT) {
      throw new Error("Private storage marker is missing or invalid.");
    }
  }

  await fs.access(root, fsConstants.R_OK | fsConstants.W_OK);
  const probe = path.join(root, `.health-${crypto.randomUUID()}`);
  await fs.writeFile(probe, "ok", { flag: "wx", mode: 0o600 });
  await fs.unlink(probe);

  return { root, healthy: true };
};

module.exports = {
  MARKER_CONTENT,
  MARKER_FILE,
  configuredRoot,
  preparePrivateStorage,
  validatePrivateStorage,
};
