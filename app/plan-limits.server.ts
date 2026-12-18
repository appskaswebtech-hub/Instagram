import prisma from "./db.server";

import { PLAN_POST_LIMITS, normalizePlan } from "./plans";

export { PLAN_POST_LIMITS };

export function getPostLimitForPlan(planHandle: string) {
  return PLAN_POST_LIMITS[normalizePlan(planHandle)];
}

export async function getCachedPlanHandle(shop: string) {
  const record = await prisma.shopPlan.findUnique({ where: { shop } });
  return record?.planHandle ?? "free";
}

export function setCachedPlanHandle(shop: string, planHandle: string) {
  return prisma.shopPlan.upsert({
    where: { shop },
    create: { shop, planHandle },
    update: { planHandle },
  });
}
