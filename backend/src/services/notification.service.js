const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");

const list = userId => prisma.notification.findMany({
  where: { userId: Number(userId) }, orderBy: { createdAt: "desc" }, take: 100,
});

const markRead = async (userId, id) => {
  const result = await prisma.notification.updateMany({ where: { id: Number(id), userId: Number(userId) }, data: { isRead: true } });
  if (!result.count) throw new ApiError(404, "Notification not found.");
  return prisma.notification.findUnique({ where: { id: Number(id) } });
};

const markAllRead = userId => prisma.notification.updateMany({ where: { userId: Number(userId), isRead: false }, data: { isRead: true } });

const notify = (client, userId, { title, message, link, category = "GENERAL" }) => client.notification.create({
  data: { userId: Number(userId), title: String(title).slice(0, 200), message: String(message).slice(0, 1000), link: link ? String(link).slice(0, 500) : null, category },
});

module.exports = { list, markRead, markAllRead, notify };
