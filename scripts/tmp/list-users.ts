import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const users = await db.user.findMany({
  select: { id: true, email: true, name: true, role: true, totpEnabled: true, blockedAt: true, createdAt: true },
  orderBy: { createdAt: "asc" },
});
console.log("USERS:", JSON.stringify(users, null, 2));
const roles = await db.userRole.findMany({ include: { role: true, user: { select: { email: true } } } });
console.log("ROLES:", JSON.stringify(roles.map(r => ({ user: r.user.email, role: r.roleId })), null, 2));
await db.$disconnect();
