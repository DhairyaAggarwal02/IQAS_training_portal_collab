const blogService = require("../services/blog.service");
const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");

const listPublished = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.getPublishedPosts(), "Blogs fetched."));
});
const getPublished = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.getPublishedPost(req.params.slug), "Blog fetched."));
});
const listAdmin = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.getAdminPosts(), "Blogs fetched."));
});
const create = asyncHandler(async (req, res) => {
  res.status(201).json(new ApiResponse(201, await blogService.createPost(req.body, req.user), "Blog created."));
});
const update = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.updatePost(req.params.id, req.body), "Blog updated."));
});
const remove = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.deletePost(req.params.id), "Blog deleted."));
});
const toggleLike = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.toggleLike(req.params.id, req.user.id), "Like updated."));
});
const likeStatus = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.getLikeStatus(req.params.id, req.user.id), "Like status fetched."));
});
const createReview = asyncHandler(async (req, res) => {
  res.status(201).json(new ApiResponse(201, await blogService.createReview(req.params.id, req.user.id, req.body.content), "Review submitted for moderation."));
});
const listReviews = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.getAdminReviews(), "Reviews fetched."));
});
const moderateReview = asyncHandler(async (req, res) => {
  res.status(200).json(new ApiResponse(200, await blogService.moderateReview(req.params.id, req.body.status), "Review moderation updated."));
});

module.exports = {
  create, createReview, getPublished, likeStatus, listAdmin, listPublished,
  listReviews, moderateReview, remove, toggleLike, update,
};
