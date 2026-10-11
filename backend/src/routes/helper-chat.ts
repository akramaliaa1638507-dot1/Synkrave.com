import type Anthropic from "@anthropic-ai/sdk";
import { and, eq, lt, sql } from "drizzle-orm";
import { Router, type Request, type Response } from "express";
import { z } from "zod/v4";
import {
  HELPER_DAILY_MESSAGE_LIMIT,
  HELPER_MAX_HISTORY_MESSAGES,
  HELPER_MAX_MESSAGE_CHARS,
  HELPER_MAX_OUTPUT_TOKENS,
  HELPER_MODEL_ID,
  buildHelperSystemPrompt,
} from "../config/helper-knowledge";
import { getRunnableModel } from "../config/models";
import { db, helperChatUsage } from "../db";
import { getClient } from "../lib/anthropic";
import { describeUpstreamError } from "../lib/failure-detail";
import { HttpError, asyncHandler, parseBody } from "../lib/http";
import { getAuth, requireAuth } from "../middleware/auth";

/**
 * The free helper chatbot: explains Synkrave's features and plans only.
 *
 *   GET  /api/helper-chat/status                  -> { limit, used, remaining }   (today, UTC)
 *   POST /api/helper-chat  { message, history? }  -> { success, reply, remaining }
 *
 * - Free for users, so the cost is bounded here: HELPER_DAILY_MESSAGE_LIMIT messages per user per
 *   UTC day (429 helper_limit_reached), messages up to HELPER_MAX_MESSAGE_CHARS characters, at most
 *   HELPER_MAX_HISTORY_MESSAGES earlier messages sent along, and answers up to HELPER_MAX_OUTPUT_TOKENS tokens.
 *   All of these live in config/helper-knowledge.ts.
 * - The daily count is raised BEFORE the model is called with one atomic statement
 *   ("insert ... on conflict do update ... where message_count < limit"), so two messages sent at the
 *   same moment cannot get past the limit. If the model call fails, the count is given back.
 * - After an answer, the day's token and cost totals (provider price, no markup) are added to
 *   helper_chat_usage, for the admin Stats screen later.
 * - `history` is what the app already shows: alternating user/assistant messages, oldest first.
 *   It is untrusted text and is only used as conversation context; the model has no tools.
 * - Nothing here changes a plan, credits or any account data.
 */

const router = Router();

const DAY_UTC = sql<string>`(now() at time zone 'utc')::date`;
const MICRO_PER_USD = 1_000_000;

const turnSchema = z.strictObject({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(2000),
});

const chatSchema = z.strictObject({
  message: z.string().trim().min(1).max(HELPER_MAX_MESSAGE_CHARS),
  history: z.array(turnSchema).max(40).optional(),
});

/** The last few turns, starting with a user turn and alternating, or a 400 if the app sent something else. */
function cleanHistory(history: z.infer<typeof turnSchema>[] | undefined): Anthropic.MessageParam[] {
  let turns = (history ?? []).slice(-HELPER_MAX_HISTORY_MESSAGES);
  if (turns.length > 0 && turns[0]?.role !== "user") {
    turns = turns.slice(1);
  }
  turns.forEach((turn, index) => {
    const expected = index % 2 === 0 ? "user" : "assistant";
    if (turn.role !== expected) {
      throw new HttpError(400, "invalid_request", "The conversation history is invalid.");
    }
  });
  // The new message is a user turn, so the history has to end with an assistant turn.
  if (turns.length > 0 && turns[turns.length - 1]?.role === "user") {
    turns = turns.slice(0, -1);
  }
  return turns.map((turn) => ({ role: turn.role, content: turn.content }));
}

async function readUsedToday(userId: string): Promise<number> {
  const rows = await db
    .select({ used: helperChatUsage.messageCount })
    .from(helperChatUsage)
    .where(and(eq(helperChatUsage.userId, userId), eq(helperChatUsage.day, DAY_UTC)))
    .limit(1);
  return rows[0]?.used ?? 0;
}

/** Counts one message for today unless the limit is already reached. Returns the new count, or null at the limit. */
async function takeMessage(userId: string): Promise<number | null> {
  const rows = await db
    .insert(helperChatUsage)
    .values({ userId, day: DAY_UTC, messageCount: 1 })
    .onConflictDoUpdate({
      target: [helperChatUsage.userId, helperChatUsage.day],
      set: { messageCount: sql`${helperChatUsage.messageCount} + 1`, updatedAt: sql`now()` },
      setWhere: lt(helperChatUsage.messageCount, HELPER_DAILY_MESSAGE_LIMIT),
    })
    .returning({ count: helperChatUsage.messageCount });
  return rows[0]?.count ?? null;
}

async function giveMessageBack(userId: string): Promise<void> {
  await db
    .update(helperChatUsage)
    .set({ messageCount: sql`greatest(${helperChatUsage.messageCount} - 1, 0)`, updatedAt: sql`now()` })
    .where(and(eq(helperChatUsage.userId, userId), eq(helperChatUsage.day, DAY_UTC)));
}

router.get(
  "/helper-chat/status",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const used = await readUsedToday(user.id);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      limit: HELPER_DAILY_MESSAGE_LIMIT,
      used,
      remaining: Math.max(HELPER_DAILY_MESSAGE_LIMIT - used, 0),
    });
  }),
);

router.post(
  "/helper-chat",
  requireAuth,
  asyncHandler(async (req: Request, res: Response) => {
    const { user } = getAuth(req);
    const input = parseBody(chatSchema, req.body);

    const model = getRunnableModel(HELPER_MODEL_ID);
    if (model === undefined) {
      throw new HttpError(503, "helper_unavailable", "The helper isn't available right now. Try again later.");
    }
    const messages: Anthropic.MessageParam[] = [...cleanHistory(input.history), { role: "user", content: input.message }];

    const used = await takeMessage(user.id);
    if (used === null) {
      throw new HttpError(
        429,
        "helper_limit_reached",
        `You've used all ${HELPER_DAILY_MESSAGE_LIMIT} helper messages for today. Please try again tomorrow.`,
      );
    }

    let response: Anthropic.Message;
    try {
      response = await getClient().messages.create({
        model: model.apiModelId,
        max_tokens: HELPER_MAX_OUTPUT_TOKENS,
        system: buildHelperSystemPrompt(),
        messages,
      });
    } catch (error) {
      console.error("[helper-chat] request failed", describeUpstreamError(error));
      await giveMessageBack(user.id);
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, "helper_unavailable", "The helper couldn't answer right now. Try again in a moment.");
    }

    const reply = response.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("")
      .trim();
    if (reply === "") {
      await giveMessageBack(user.id);
      throw new HttpError(502, "helper_unavailable", "The helper couldn't answer right now. Try again in a moment.");
    }

    const inputTokens = response.usage.input_tokens;
    const outputTokens = response.usage.output_tokens;
    // USD per million tokens x tokens = micro-dollars. No markup: this is what the provider bills us.
    const costMicroUsd = Math.round(
      inputTokens * model.rates.inputUsdPerMTok + outputTokens * model.rates.outputUsdPerMTok,
    );
    try {
      await db
        .update(helperChatUsage)
        .set({
          inputTokens: sql`${helperChatUsage.inputTokens} + ${inputTokens}`,
          outputTokens: sql`${helperChatUsage.outputTokens} + ${outputTokens}`,
          costMicroUsd: sql`${helperChatUsage.costMicroUsd} + ${costMicroUsd}`,
          updatedAt: sql`now()`,
        })
        .where(and(eq(helperChatUsage.userId, user.id), eq(helperChatUsage.day, DAY_UTC)));
    } catch (error) {
      // The person already has an answer; a failed cost record must not take it away.
      console.error("[helper-chat] couldn't record usage", error);
    }

    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      success: true,
      reply,
      remaining: Math.max(HELPER_DAILY_MESSAGE_LIMIT - used, 0),
    });
  }),
);

export default router;
