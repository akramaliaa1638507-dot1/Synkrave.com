import { serve } from "inngest/express";
import { inngest } from "./client";
import { buildProjectJob } from "../../codegen/build-inngest";
import { generateBlueprintJob } from "./functions";

/**
 * The handler Inngest calls. Mounted in app.ts at /api/inngest, before the main router, with its
 * own JSON body limit. It is not session-authenticated: Inngest signs every request and the SDK
 * verifies the signature with INNGEST_SIGNING_KEY.
 */
export const inngestHandler = serve({ client: inngest, functions: [generateBlueprintJob, buildProjectJob] });
