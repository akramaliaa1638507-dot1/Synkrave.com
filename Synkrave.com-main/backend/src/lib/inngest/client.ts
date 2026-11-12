import { Inngest } from "inngest";

/**
 * The one Inngest client. Async jobs run through Inngest only (no BullMQ, Redis or pg-boss).
 *
 * Keys are read from the environment by the SDK itself:
 *   INNGEST_EVENT_KEY    lets this app send events (inngest.send)
 *   INNGEST_SIGNING_KEY  lets Inngest call /api/inngest and proves the call is really Inngest
 *
 * checkpointing is off on purpose. In SDK v4 it is on by default and runs several steps back to
 * back inside one request. Here every step.run should be its own short invocation, so each one
 * fits inside the Vercel function limit (vercel.json maxDuration 300) with room to spare.
 */
export const inngest = new Inngest({ id: "synkrave-backend", checkpointing: false });

/** Event that starts one blueprint generation. Sent by POST /api/generate/start. */
export const GENERATION_REQUESTED = "generation/requested";
