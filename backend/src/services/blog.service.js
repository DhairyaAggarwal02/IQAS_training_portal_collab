const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const {
  optionalUrl,
  requireEnum,
  requireString,
} = require("../utils/inputValidation");

const publicAuthorSelect = {
  firstName: true,
  lastName: true,
};

const publicReviewInclude = {
  user: {
    select: {
      firstName: true,
      lastName: true,
      accountType: true,
      organizationName: true,
    },
  },
};

const slugify = value => String(value)
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "")
  .slice(0, 90);

const uniqueSlug = async (title, excludedId) => {
  const base = slugify(title) || "blog";
  let slug = base;
  let suffix = 2;
  while (await prisma.blogPost.findFirst({
    where: { slug, ...(excludedId && { id: { not: Number(excludedId) } }) },
    select: { id: true },
  })) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
  return slug;
};

const normalizePost = data => {
  const title = requireString(data.title, "Blog title", { max: 180 });
  const excerpt = requireString(data.excerpt, "Blog summary", { max: 500 });
  const content = requireString(data.content, "Blog content", { max: 50000 });
  const imageUrl = optionalUrl(data.imageUrl, "Blog image URL");
  const isPublished = data.isPublished === true;
  let publishedAt = null;
  if (data.publishedAt) {
    publishedAt = new Date(data.publishedAt);
    if (Number.isNaN(publishedAt.getTime())) {
      throw new ApiError(400, "Enter a valid publication date.");
    }
  } else if (isPublished) {
    publishedAt = new Date();
  }
  return { title, excerpt, content, imageUrl, isPublished, publishedAt };
};

const getPublishedPosts = () => prisma.blogPost.findMany({
  where: {
    isPublished: true,
    publishedAt: { lte: new Date() },
  },
  include: {
    author: { select: publicAuthorSelect },
    _count: { select: { likes: true, reviews: { where: { status: "APPROVED" } } } },
  },
  orderBy: { publishedAt: "desc" },
});

const getPublishedPost = async slug => {
  const post = await prisma.blogPost.findFirst({
    where: {
      slug,
      isPublished: true,
      publishedAt: { lte: new Date() },
    },
    include: {
      author: { select: publicAuthorSelect },
      reviews: {
        where: { status: "APPROVED" },
        include: publicReviewInclude,
        orderBy: { createdAt: "desc" },
      },
      _count: { select: { likes: true } },
    },
  });
  if (!post) throw new ApiError(404, "Blog post not found.");
  return post;
};

const getAdminPosts = () => prisma.blogPost.findMany({
  include: {
    author: { select: { ...publicAuthorSelect, email: true } },
    _count: { select: { likes: true, reviews: true } },
  },
  orderBy: { updatedAt: "desc" },
});

const createPost = async (data, actor) => {
  const normalized = normalizePost(data);
  return prisma.blogPost.create({
    data: {
      ...normalized,
      slug: await uniqueSlug(normalized.title),
      authorId: Number(actor.id),
    },
  });
};

const updatePost = async (id, data) => {
  const existing = await prisma.blogPost.findUnique({ where: { id: Number(id) } });
  if (!existing) throw new ApiError(404, "Blog post not found.");
  const normalized = normalizePost({
    title: data.title ?? existing.title,
    excerpt: data.excerpt ?? existing.excerpt,
    content: data.content ?? existing.content,
    imageUrl: data.imageUrl !== undefined ? data.imageUrl : existing.imageUrl,
    isPublished: data.isPublished !== undefined ? data.isPublished : existing.isPublished,
    publishedAt: data.publishedAt !== undefined ? data.publishedAt : existing.publishedAt,
  });
  return prisma.blogPost.update({
    where: { id: Number(id) },
    data: {
      ...normalized,
      slug: normalized.title === existing.title
        ? existing.slug
        : await uniqueSlug(normalized.title, existing.id),
    },
  });
};

const deletePost = async id => {
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    throw new ApiError(400, "Enter a valid blog post ID.");
  }
  const existing = await prisma.blogPost.findUnique({
    where: { id: postId },
    select: { id: true, title: true },
  });
  if (!existing) throw new ApiError(404, "Blog post not found.");
  await prisma.blogPost.delete({ where: { id: postId } });
  return existing;
};

const toggleLike = async (blogId, userId) => {
  const id = Number(blogId);
  const post = await prisma.blogPost.findFirst({
    where: { id, isPublished: true, publishedAt: { lte: new Date() } },
  });
  if (!post) throw new ApiError(404, "Blog post not found.");
  const existing = await prisma.blogLike.findUnique({
    where: { blogId_userId: { blogId: id, userId: Number(userId) } },
  });
  if (existing) {
    await prisma.blogLike.delete({ where: { id: existing.id } });
  } else {
    await prisma.blogLike.create({ data: { blogId: id, userId: Number(userId) } });
  }
  const count = await prisma.blogLike.count({ where: { blogId: id } });
  return { liked: !existing, count };
};

const getLikeStatus = async (blogId, userId) => ({
  liked: Boolean(await prisma.blogLike.findUnique({
    where: {
      blogId_userId: { blogId: Number(blogId), userId: Number(userId) },
    },
  })),
});

const createReview = async (blogId, userId, content) => {
  const post = await prisma.blogPost.findFirst({
    where: { id: Number(blogId), isPublished: true, publishedAt: { lte: new Date() } },
  });
  if (!post) throw new ApiError(404, "Blog post not found.");
  return prisma.blogReview.create({
    data: {
      blogId: post.id,
      userId: Number(userId),
      content: requireString(content, "Review", { min: 3, max: 2000 }),
    },
  });
};

const getAdminReviews = () => prisma.blogReview.findMany({
  include: {
    blog: { select: { id: true, title: true, slug: true } },
    user: {
      select: {
        id: true, firstName: true, lastName: true, email: true,
        accountType: true, organizationName: true,
      },
    },
  },
  orderBy: { createdAt: "desc" },
});

const moderateReview = async (id, status) => {
  status = requireEnum(status, "Review status", ["PENDING", "APPROVED", "REJECTED"]);
  const review = await prisma.blogReview.findUnique({ where: { id: Number(id) } });
  if (!review) throw new ApiError(404, "Blog review not found.");
  return prisma.blogReview.update({ where: { id: review.id }, data: { status } });
};

module.exports = {
  createPost,
  createReview,
  deletePost,
  getAdminPosts,
  getAdminReviews,
  getLikeStatus,
  getPublishedPost,
  getPublishedPosts,
  moderateReview,
  toggleLike,
  updatePost,
};
