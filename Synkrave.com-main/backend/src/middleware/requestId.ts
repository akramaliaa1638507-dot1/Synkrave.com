import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/** Only short, plain ids are accepted from the caller. Anything else is replaced. */
const ACCEPTED_ID = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Gives every request an id, returns it in the X-Request-Id response header, and writes one
 * structured log line when the response finishes.
 *
 * A caller (the Next.js app, a support tool) may send its own X-Request-Id to follow one action
 * across systems. It is used only when it looks like a plain id (8 to 64 letters, digits, dot,
 * dash or underscore); otherwise a fresh UUID is generated, so a caller can never inject
 * odd characters into logs or headers.
 *
 * The log line has no query string, no headers and no body. It is skipped under test.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get("x-request-id");
  const id = incoming !== undefined && ACCEPTED_ID.test(incoming) ? incoming : randomUUID();
  req.requestId = id;
  res.setHeader("X-Request-Id", id);

  if (process.env.NODE_ENV !== "test") {
    const startedAt = Date.now();
    res.on("finish", () => {
      console.log(
        JSON.stringify({
          msg: "request",
          id,
          method: req.method,
          path: req.originalUrl.split("?")[0],
          status: res.statusCode,
          ms: Date.now() - startedAt,
          userId: req.auth?.user.id,
        }),
      );
    });
  }

  next();
};
