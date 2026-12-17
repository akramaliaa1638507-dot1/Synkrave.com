import { desc, gt, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod/v4";
import { aiBalanceTopups, db, editProposals, feedback, generationHistory, projects, users } from "../db";
import { getAiBalance } from "../lib/ai-balance";
import { asyncHandler, HttpError } from "../lib/http";

/**
 * Admin usage numbers. Mounted behind requireRole("admin") in src/routes/index.ts (the
 * "/admin" prefix is protected there, so this file adds no auth of its own).
 *
 *   GET /admin/stats        -> users, generations (last 30 days), projects, feedback
 *   GET /admin/ai-balance   -> estimated AI provider balance and days left
 *   POST /admin/ai-balance  -> record a top-up { amountUsd, toppedUpAt? }
 *
 * No revenue: that waits until Lemon Squeezy is live. "active7" counts people whose last sign-in
 * was in the last 7 days, so someone who stays signed in is undercounted. Cost is the sum of the
 * cost recorded on each generation, so a run with no recorded cost counts as zero.
 *
 * Previews: a chat edit or a fix runs the model BEFORE the person decides, and only an accepted one
 * becomes a generation_history row (with its cost). A preview that is rejected, goes stale or
 * expires still cost us the provider's price, so it is counted separately in
 * generations.discardedPreviews (from edit_proposals.cost_micro_usd). An "open" preview past its
 * expiry time counts as discarded too, because the row is only marked expired when someone touches it.
 * An accepted one is NOT counted there (its cost is already in costUsd7 and costUsd30), so the two
 * can be added together without counting anything twice.
 */

const router = Router();

const TOP_MODELS = 8;

function microToUsd(micro: number | null | undefined): number {
  return Math.round(((micro ?? 0) / 1_000_000) * 10_000) / 10_000;
}

router.get(
  "/stats",
  asyncHandler(async (_req, res) => {
    const last30 = gt(generationHistory.createdAt, sql`now() - interval '30 days'`);

    const discarded = sql`(${editProposals.status} in ('rejected', 'stale', 'expired') or (${editProposals.status} = 'open' and ${editProposals.expiresAt} < now()))`;
    const [userRows, tierRows, genRows, modelRows, projectRows, feedbackRows, previewRows] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          new7: sql<number>`(count(*) filter (where ${users.createdAt} > now() - interval '7 days'))::int`,
          new30: sql<number>`(count(*) filter (where ${users.createdAt} > now() - interval '30 days'))::int`,
          active7: sql<number>`(count(*) filter (where ${users.lastLoginAt} > now() - interval '7 days'))::int`,
          disabled: sql<number>`(count(*) filter (where ${users.disabledAt} is not null))::int`,
        })
        .from(users),

      db
        .select({ tier: users.tier, count: sql<number>`count(*)::int` })
        .from(users)
        .groupBy(users.tier),

      db
        .select({
          last7: sql<number>`(count(*) filter (where ${generationHistory.createdAt} > now() - interval '7 days'))::int`,
          last30: sql<number>`count(*)::int`,
          completed30: sql<number>`(count(*) filter (where ${generationHistory.status} = 'completed'))::int`,
          failed30: sql<number>`(count(*) filter (where ${generationHistory.status} = 'failed'))::int`,
          pending30: sql<number>`(count(*) filter (where ${generationHistory.status} = 'pending'))::int`,
          cost7Micro: sql<number>`coalesce(sum(${generationHistory.costMicroUsd}) filter (where ${generationHistory.createdAt} > now() - interval '7 days'), 0)::float8`,
          cost30Micro: sql<number>`coalesce(sum(${generationHistory.costMicroUsd}), 0)::float8`,
        })
        .from(generationHistory)
        .where(last30),

      db
        .select({
          model: sql<string>`coalesce(${generationHistory.model}, 'unknown')`,
          count: sql<number>`count(*)::int`,
          costMicro: sql<number>`coalesce(sum(${generationHistory.costMicroUsd}), 0)::float8`,
        })
        .from(generationHistory)
        .where(last30)
        .groupBy(generationHistory.model)
        .orderBy(desc(sql`count(*)`))
        .limit(TOP_MODELS),

      db
        .select({
          total: sql<number>`count(*)::int`,
          new7: sql<number>`(count(*) filter (where ${projects.createdAt} > now() - interval '7 days'))::int`,
        })
        .from(projects),

      db
        .select({
          total: sql<number>`count(*)::int`,
          unread: sql<number>`(count(*) filter (where ${feedback.status} = 'new'))::int`,
          average: sql<number>`coalesce(avg(${feedback.rating}), 0)::float8`,
        })
        .from(feedback),

      db
        .select({
          last7: sql<number>`(count(*) filter (where ${discarded} and ${editProposals.createdAt} > now() - interval '7 days'))::int`,
          last30: sql<number>`(count(*) filter (where ${discarded}))::int`,
          cost7Micro: sql<number>`coalesce(sum(${editProposals.costMicroUsd}) filter (where ${discarded} and ${editProposals.createdAt} > now() - interval '7 days'), 0)::float8`,
          cost30Micro: sql<number>`coalesce(sum(${editProposals.costMicroUsd}) filter (where ${discarded}), 0)::float8`,
        })
        .from(editProposals)
        .where(gt(editProposals.createdAt, sql`now() - interval '30 days'`)),
    ]);

    const userRow = userRows[0];
    const genRow = genRows[0];
    const projectRow = projectRows[0];
    const feedbackRow = feedbackRows[0];
    const previewRow = previewRows[0];

    const byTier: Record<string, number> = {};
    for (const row of tierRows) {
      byTier[row.tier] = row.count;
    }

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      generatedAt: new Date().toISOString(),
      users: {
        total: userRow?.total ?? 0,
        new7: userRow?.new7 ?? 0,
        new30: userRow?.new30 ?? 0,
        active7: userRow?.active7 ?? 0,
        disabled: userRow?.disabled ?? 0,
        byTier,
      },
      generations: {
        last7: genRow?.last7 ?? 0,
        last30: genRow?.last30 ?? 0,
        completed30: genRow?.completed30 ?? 0,
        failed30: genRow?.failed30 ?? 0,
        pending30: genRow?.pending30 ?? 0,
        costUsd7: microToUsd(genRow?.cost7Micro),
        costUsd30: microToUsd(genRow?.cost30Micro),
        discardedPreviews: {
          last7: previewRow?.last7 ?? 0,
          last30: previewRow?.last30 ?? 0,
          costUsd7: microToUsd(previewRow?.cost7Micro),
          costUsd30: microToUsd(previewRow?.cost30Micro),
        },
        topModels: modelRows.map((row: any) => ({
          model: row.model,
          count: row.count,
          costUsd: microToUsd(row.costMicro),
        })),
      },
      projects: {
        total: projectRow?.total ?? 0,
        new7: projectRow?.new7 ?? 0,
      },
      feedback: {
        total: feedbackRow?.total ?? 0,
        unread: feedbackRow?.unread ?? 0,
        averageRating: Math.round((feedbackRow?.average ?? 0) * 100) / 100,
      },
    });
  }),
);

/**
 * Estimated AI provider balance. The provider has no balance API, so this is:
 *   latest top-up amount minus the cost we recorded since that top-up
 * Cost is accepted generations (generation_history) plus discarded edit previews, the same
 * two sources as /stats, so nothing is counted twice. It does not include anything the provider
 * charges that we never recorded (for example helper chat), so it can read high: compare it
 * with the provider's own balance now and then and enter a fresh top-up to reset it.
 * Days left = remaining / average daily cost over the last 7 days (null when that is zero).
 */
const topupBody = z.object({
  amountUsd: z.number().positive().max(100_000),
  toppedUpAt: z.iso.datetime().optional(),
  note: z.string().trim().max(200).optional(),
});

router.get(
  "/ai-balance",
  asyncHandler(async (_req, res) => {
    const balance = await getAiBalance();
    res.setHeader("Cache-Control", "private, no-store");
    if (!balance.configured) {
      res.json(balance);
      return;
    }
    const { topUpId: _id, lowAlertSentAt: _sent, ...visible } = balance;
    res.json(visible);
  }),
);

router.post(
  "/ai-balance",
  asyncHandler(async (req, res) => {
    const parsed = topupBody.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(
        400,
        "invalid_body",
        "Enter an amount in dollars, more than 0.",
        parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      );
    }
    const { amountUsd, toppedUpAt, note } = parsed.data;
    await db.insert(aiBalanceTopups).values({
      amountMicroUsd: Math.round(amountUsd * 1_000_000),
      toppedUpAt: toppedUpAt ? new Date(toppedUpAt) : new Date(),
      note: note && note.length > 0 ? note : null,
    });
    res.status(201).json({ ok: true });
  }),
);

export default router;
