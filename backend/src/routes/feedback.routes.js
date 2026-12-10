const express = require("express");
const controller = require("../controllers/feedback.controller");
const { verifyToken, authorizeRoles } = require("../middleware/auth.middleware");
const assessorAuth = require("../middleware/assessorAuth.middleware");

const router = express.Router();
router.get("/certificate/:certificateId", verifyToken, authorizeRoles("USER"), controller.getCertificateForm);
router.post("/certificate/:certificateId", verifyToken, authorizeRoles("USER"), controller.submitCertificateFeedback);
router.get("/applications/:applicationId", verifyToken, authorizeRoles("USER"), controller.getApplicationFeedback);
router.post("/applications/:applicationId", verifyToken, authorizeRoles("USER"), controller.submitApplicationFeedback);
router.get("/assessor/enrollments/:enrollmentId", assessorAuth, controller.getAssessorFeedback);
router.post("/assessor/enrollments/:enrollmentId", assessorAuth, controller.submitAssessorFeedback);
router.get("/templates", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.getLibrary);
router.post("/templates", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.createTemplate);
router.put("/templates/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.updateTemplate);
router.delete("/templates/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.deleteTemplate);
router.put("/assignments/:programmeType", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.assignTemplate);
router.get("/trainings", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.getCompletedTrainings);
router.get("/trainings/:trainingId", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.getTrainingReport);
router.get("/trainings/:trainingId/export", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.exportTrainingCsv);
router.get("/assessor-courses", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.getCompletedAssessorCourses);
router.get("/assessor-courses/:courseId", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.getAssessorCourseReport);
router.get("/assessor-courses/:courseId/export", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.exportAssessorCourseCsv);

module.exports = router;
