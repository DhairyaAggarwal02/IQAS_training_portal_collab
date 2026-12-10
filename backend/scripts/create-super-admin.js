require("dotenv").config();
const prisma = require("../src/db/prisma");

const email = String(process.argv[2] || "").trim().toLowerCase();

const run = async () => {
  if (!email) {
    throw new Error("Usage: npm run create-super-admin -- admin@example.com");
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, role: true, isActive: true },
  });

  if (!user) {
    throw new Error("Account not found. Register or create the account first.");
  }
  if (!user.isActive) {
    throw new Error("The account is deactivated and cannot become Super Admin.");
  }
  if (!["ADMIN", "SUPER_ADMIN"].includes(user.role)) {
    throw new Error("Only an existing Admin account can be promoted by this bootstrap command.");
  }
  if (user.role === "SUPER_ADMIN") {
    await prisma.$transaction([
      prisma.userRoleGrant.deleteMany({ where: { userId: user.id } }),
      prisma.userRoleGrant.create({ data: { userId: user.id, role: "SUPER_ADMIN" } }),
    ]);
    console.log(`${user.email} is already a Super Admin.`);
    return;
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { role: "SUPER_ADMIN" } }),
    prisma.userRoleGrant.deleteMany({ where: { userId: user.id } }),
    prisma.userRoleGrant.create({ data: { userId: user.id, role: "SUPER_ADMIN" } }),
    prisma.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revocationReason: "ROLE_CHANGED" } }),
  ]);

  console.log(`${user.email} is now a Super Admin.`);
};

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
