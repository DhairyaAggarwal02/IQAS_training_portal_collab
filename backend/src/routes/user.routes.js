const express = require("express");

const router = express.Router();

const userController = require("../controllers/user.controller");

const {
  verifyToken,
  authorizeRoles,
  requireRecentAdminLogin,
} = require("../middleware/auth.middleware");

router.get(
  "/me/profile",
  verifyToken,
  userController.getOwnProfile
);
router.patch("/me/profile", verifyToken, userController.updateOwnProfile);
router.patch("/me/certificate-title", verifyToken, userController.updateOwnCertificateTitle);
router.patch("/me/trainer-name", verifyToken, authorizeRoles("TRAINER"), userController.updateOwnTrainerName);

router.patch(
  "/me/certificate-display-name",
  verifyToken,
  userController.setOwnCertificateDisplayName
);

router.get("/me/organization-members", verifyToken, userController.getOrganizationMembers);
router.post("/me/organization-members", verifyToken, userController.addOrganizationMember);
router.delete(
  "/me/organization-members/:memberId",
  verifyToken,
  userController.removeOrganizationMember
);
router.patch(
  "/me/organization-members/:memberId/certificate-title",
  verifyToken,
  userController.updateOwnOrganizationMemberCertificateTitle
);

// Get All Users
router.get('/directory', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), require('../utils/asyncHandler')(async (req, res) => {
  res.json({ success: true, data: await require('../services/user.service').getAccountDirectory(req.query) });
}));
router.get(
  "/",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  userController.getAllUsers
);

// Get All Trainers
router.get(
  "/trainers",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  userController.getAllTrainers
);

// Get User By Id
router.get(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  userController.getUserById
);

// Update User Role
router.patch(
  "/:id/role",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  userController.updateUserRole
);

router.put(
  "/:id/roles",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  requireRecentAdminLogin,
  userController.updateUserRoles
);

router.patch(
  "/:id/activation",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  requireRecentAdminLogin,
  userController.updateTrainerActivation
);

router.post(
  "/:id/totp/reset",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  userController.resetAdministratorTotp
);

router.patch(
  "/:id/certificate-display-name",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  requireRecentAdminLogin,
  userController.updateCertificateDisplayName
);

router.patch(
  "/:id/organization-members/:memberId/certificate-display-name",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  requireRecentAdminLogin,
  userController.updateOrganizationMemberCertificateDisplayName
);

module.exports = router;
