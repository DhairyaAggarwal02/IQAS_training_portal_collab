const express = require("express");
const cors = require("cors");
const crypto = require("node:crypto");

const authRoutes = require("./routes/auth.routes");
const trainingRoutes = require("./routes/training.routes");
const userRoutes = require("./routes/user.routes");
const applicationRoutes = require("./routes/application.routes");
const paymentRoutes = require("./routes/payment.routes");
const certificateRoutes = require("./routes/certificate.routes");
const dashboardRoutes = require("./routes/dashboard.routes");
const auditRoutes = require("./routes/audit.routes");
const trainerPayoutRoutes = require("./routes/trainerPayout.routes");
const paymentSettingsRoutes = require("./routes/paymentSettings.routes");
const blogRoutes = require("./routes/blog.routes");
const trainerOnboardingRoutes = require("./routes/trainerOnboarding.routes");
const feedbackRoutes = require("./routes/feedback.routes");
const assessorProgrammeRoutes = require("./routes/assessorProgramme.routes");
const operationsRoutes = require("./routes/operations.routes");
const notificationRoutes = require("./routes/notification.routes");
const healthRoutes = require("./routes/health.routes");

const errorMiddleware = require("./middleware/error.middleware");
const ApiError = require("./utils/apiError");
const {
  securityHeaders,
  createRateLimiter,
} = require("./middleware/security.middleware");

const app = express();

/* -------------------------- Middlewares -------------------------- */

app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : false);
app.use((req, res, next) => {
  const incoming = req.get("x-request-id");
  req.requestId = /^[A-Za-z0-9._:-]{1,100}$/.test(incoming || "") ? incoming : crypto.randomUUID();
  res.setHeader("X-Request-ID", req.requestId);
  next();
});
app.use(securityHeaders);
app.use(require('./middleware/uploadCapacity.middleware'));

const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new ApiError(403, "Origin is not allowed."));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Authorization", "X-IQAS-Email-Secret", "X-Managed-Access"],
  credentials: true,
}));

app.use(express.json({ limit: "100kb" }));

app.use(express.urlencoded({ extended: true, limit: "100kb" }));

/* ----------------------------- Routes ---------------------------- */

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Training Management System Backend Running",
  });
});

app.use("/api/health", healthRoutes);

app.use("/api/v1/auth", authRoutes);
app.use('/api/v1/managed-accounts', require('./routes/managedAccount.routes'));
app.use("/api/v1/trainings", trainingRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/applications", applicationRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/certificates", certificateRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/v1/audit-logs", auditRoutes);
app.use("/api/trainer-payouts", trainerPayoutRoutes);
app.use("/api/payment-settings", paymentSettingsRoutes);
app.use("/api/v1/blogs", blogRoutes);
app.use("/api/v1/trainer-onboarding", trainerOnboardingRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/assessor-programme", assessorProgrammeRoutes);
app.use("/api/v1/operations", operationsRoutes);
app.use("/api/v1/notifications", notificationRoutes);

app.use((req, res, next) => {
  next(new ApiError(404, "Route not found."));
});

/* ------------------------ Error Middleware ----------------------- */

app.use(errorMiddleware);

module.exports = app;
