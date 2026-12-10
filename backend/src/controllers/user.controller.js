const userService = require("../services/user.service");

const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getAuditMetadata } = require("../utils/audit");

const getAllUsers = asyncHandler(async (req, res) => {
  const users = await userService.getAllUsers();

  return res
    .status(200)
    .json(
      new ApiResponse(200, users, "Users fetched successfully.")
    );
});

const getUserById = asyncHandler(async (req, res) => {
  const user = await userService.getUserById(req.params.id);

  return res
    .status(200)
    .json(
      new ApiResponse(200, user, "User fetched successfully.")
    );
});

const getAllTrainers = asyncHandler(async (req, res) => {
  const trainers = await userService.getAllTrainers();

  return res
    .status(200)
    .json(
      new ApiResponse(200, trainers, "Trainers fetched successfully.")
    );
});

const updateUserRole = asyncHandler(async (req, res) => {
  const { role } = req.body;

  const updatedUser = await userService.updateUserRole(
    req.params.id,
    role,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        updatedUser,
        "User role updated successfully."
      )
    );
});

const updateUserRoles = asyncHandler(async (req, res) => {
  const result = await userService.updateUserRoles(
    req.params.id,
    req.body.roles,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(new ApiResponse(200, result, "Account access updated successfully."));
});

const getOwnProfile = asyncHandler(async (req, res) => {
  const profile = await userService.getOwnProfile(req.user.id);
  return res.status(200).json(new ApiResponse(200, profile, "Profile fetched successfully."));
});

const updateOwnProfile = asyncHandler(async (req, res) => {
  const profile = await userService.updateOwnProfile(req.user.id, req.body);
  return res.status(200).json(new ApiResponse(200, profile, "Profile updated successfully."));
});

const setOwnCertificateDisplayName = asyncHandler(async (req, res) => {
  const user = await userService.setOwnCertificateDisplayName(
    req.user.id,
    req.body.certificateDisplayName,
    req.user,
    getAuditMetadata(req)
  );
  return res.status(200).json(
    new ApiResponse(200, user, "Certificate display name saved and locked.")
  );
});
const updateOwnCertificateTitle = asyncHandler(async (req, res) => {
  const user = await userService.updateOwnCertificateTitle(req.user.id, req.body);
  return res.status(200).json(new ApiResponse(200, user, "Certificate title updated."));
});
const updateOwnTrainerName = asyncHandler(async (req, res) => {
  const trainer = await userService.updateOwnTrainerName(req.user.id, req.body);
  return res.status(200).json(new ApiResponse(200, trainer, "Trainer name updated."));
});
const updateOwnOrganizationMemberCertificateTitle = asyncHandler(async (req, res) => {
  const member = await userService.updateOwnOrganizationMemberCertificateTitle(
    req.user.id, req.params.memberId, req.body
  );
  return res.status(200).json(new ApiResponse(200, member, "Member certificate title updated."));
});

const getOrganizationMembers = asyncHandler(async (req, res) => {
  const members = await userService.getOrganizationMembers(req.user.id);
  return res.status(200).json(new ApiResponse(200, members, "Organisation members fetched."));
});

const addOrganizationMember = asyncHandler(async (req, res) => {
  const member = await userService.addOrganizationMember(req.user.id, req.body);
  return res.status(201).json(new ApiResponse(201, member, "Organisation member added."));
});

const removeOrganizationMember = asyncHandler(async (req, res) => {
  const member = await userService.removeOrganizationMember(req.user.id, req.params.memberId);
  return res.status(200).json(new ApiResponse(200, member, "Organisation member removed."));
});

const updateCertificateDisplayName = asyncHandler(async (req, res) => {
  const user = await userService.updateCertificateDisplayName(
    req.params.id,
    req.body.certificateDisplayName,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(
    new ApiResponse(200, user, "Certificate display name updated successfully.")
  );
});

const updateOrganizationMemberCertificateDisplayName = asyncHandler(async (req, res) => {
  const member = await userService.updateOrganizationMemberCertificateDisplayName(
    req.params.id,
    req.params.memberId,
    req.body.certificateDisplayName,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(
    new ApiResponse(200, member, "Organisation member certificate display name updated.")
  );
});

const updateTrainerActivation = asyncHandler(async (req, res) => {
  const trainer = await userService.updateTrainerActivation(
    req.params.id,
    req.body.isActive,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      trainer,
      trainer.isActive ? "Trainer reactivated successfully." : "Trainer deactivated successfully."
    )
  );
});

const resetAdministratorTotp = asyncHandler(async (req, res) => {
  const authSecurity = require("../services/authSecurity.service");
  await authSecurity.resetAdministratorTotp(
    req.params.id, req.user, req.body.totpCode, getAuditMetadata(req)
  );
  return res.status(200).json(new ApiResponse(
    200, null, "Two-step verification reset. The administrator must enroll a new authenticator at next login."
  ));
});

module.exports = {
  getAllUsers,
  getUserById,
  getAllTrainers,
  getOwnProfile,
  updateOwnProfile,
  setOwnCertificateDisplayName,
  getOrganizationMembers,
  addOrganizationMember,
  removeOrganizationMember,
  updateCertificateDisplayName,
  updateOrganizationMemberCertificateDisplayName,
  updateUserRole,
  updateUserRoles,
  updateTrainerActivation,
  updateOwnCertificateTitle,
  updateOwnTrainerName,
  updateOwnOrganizationMemberCertificateTitle,
  resetAdministratorTotp,
};
