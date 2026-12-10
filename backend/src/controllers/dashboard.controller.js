const dashboardService = require("../services/dashboard.service");

const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");

const getAdminDashboard = asyncHandler(async (req, res) => {
  const dashboard = await dashboardService.getAdminDashboard(req.user.role);

  return res.status(200).json(
    new ApiResponse(
      200,
      dashboard,
      "Admin dashboard fetched successfully."
    )
  );
});

const getUserDashboard = asyncHandler(async (req, res) => {
  const dashboard = await dashboardService.getUserDashboard(req.user.id);

  return res.status(200).json(
    new ApiResponse(
      200,
      dashboard,
      "User dashboard fetched successfully."
    )
  );
});

module.exports = {
  getAdminDashboard,
  getUserDashboard,
};
