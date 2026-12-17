import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod/v4";
import { captureServerError } from "./instrument";

/**
 * Shared HTTP plumbing.
 *
 * Every error response has one shape:
 *   { "error": { "code": string, "message": string, "details"?: [{ "path", "message" }], "id"?: string } }
 *
 * `id` is the request id (also sent in the X-Request-Id header). On 500 and other server errors
 * it is what a person quotes to support and what the log line and Sentry event carry.
 *
 * Unexpected errors are logged without their message. Database driver errors include the
 * failed SQL and its parameters (emails, password hashes), so only the error name and
 * Postgres error codes are logged in production.
 */

export interface ErrorDetail {
  path: string;
  message: string;
}

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetail[] | undefined;

  constructor(status: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void> | void;

/** Express 5 also forwards rejected promises to the error handler. Every async route still goes through this wrapper, so each route behaves exactly as it did before the upgrade. */
export function asyncHandler(handler: AsyncHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res, next))
      .catch(next);
  };
}

/** Validates untrusted input. Error details contain paths and messages only, never values. */
export function parseBody<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(
      400,
      "invalid_request",
      "The request is invalid.",
      result.error.issues.slice(0, 20).map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
      })),
    );
  }
  return result.data as z.output<S>;
}

function errorCode(value: unknown): string | undefined {
  if (typeof value === "object" && value !== null && "code" in value) {
    const code = (value as { code: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function errorCause(value: unknown): unknown {
  if (typeof value === "object" && value !== null && "cause" in value) {
    return (value as { cause: unknown }).cause;
  }
  return undefined;
}

/** True for a Postgres unique violation, including when the driver wraps the original error. */
export function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current !== undefined; depth += 1) {
    if (errorCode(current) === "23505") {
      return true;
    }
    current = errorCause(current);
  }
  return false;
}

function logUnexpected(errorId: string, error: unknown, req: Request): void {
  const summary = {
    id: errorId,
    method: req.method,
    path: req.path,
    name: error instanceof Error ? error.name : typeof error,
    code: errorCode(error),
    causeCode: errorCode(errorCause(error)),
  };

  if (process.env["NODE_ENV"] === "production") {
    console.error("Unhandled request error", summary);
  } else {
    console.error("Unhandled request error", summary, error);
  }
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: "not_found", message: "Route not found." } });
};

function requestIdOf(req: Request): string {
  return req.requestId ?? randomUUID();
}

export const errorHandler: ErrorRequestHandler = async (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    const serverError = error.status >= 500;
    if (serverError) {
      await captureServerError(error, {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status: error.status,
      });
    }
    res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ? { details: error.details } : {}),
        ...(serverError && req.requestId !== undefined ? { id: req.requestId } : {}),
      },
    });
    return;
  }

  // The AI provider refused or could not be reached (no balance, bad key, overloaded). The real reason
  // goes to the log and error reporting only; the person is told it is the AI service, not their input.
  if (error instanceof Anthropic.APIError) {
    console.error("[ai-provider]", req.method, req.path, error.status, error.message);
    await captureServerError(error, { requestId: req.requestId, method: req.method, path: req.path, status: 503 });
    res.status(503).json({
      error: { code: "ai_unavailable", message: "The AI service is unavailable right now. Please try again later." },
    });
    return;
  }

  // A route that validated with schema.parse() instead of parseBody() throws a ZodError. That
  // is the caller's mistake, so it is a 400 with the same details shape, never a 500.
  if (error instanceof z.ZodError) {
    res.status(400).json({
      error: {
        code: "invalid_request",
        message: "The request is invalid.",
        details: error.issues.slice(0, 20).map((issue) => ({
          path: issue.path.map(String).join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  const bodyParserType =
    typeof error === "object" && error !== null && "type" in error
      ? (error as { type: unknown }).type
      : undefined;

  if (bodyParserType === "entity.too.large") {
    res.status(413).json({ error: { code: "payload_too_large", message: "The request body is too large." } });
    return;
  }

  if (bodyParserType === "entity.parse.failed") {
    res.status(400).json({ error: { code: "invalid_json", message: "The request body is not valid JSON." } });
    return;
  }

  // Body problems that are the caller's fault, not ours: no 500, no log line, no Sentry event.
  if (bodyParserType === "encoding.unsupported") {
    res.status(415).json({ error: { code: "unsupported_encoding", message: "Compressed request bodies are not accepted." } });
    return;
  }

  if (bodyParserType === "charset.unsupported") {
    res.status(415).json({ error: { code: "unsupported_charset", message: "Send the request body as UTF-8." } });
    return;
  }

  if (bodyParserType === "request.aborted" || bodyParserType === "request.size.invalid") {
    res.status(400).json({ error: { code: "invalid_request", message: "The request body could not be read." } });
    return;
  }

  const errorId = requestIdOf(req);
  logUnexpected(errorId, error, req);
  await captureServerError(error, { requestId: errorId, method: req.method, path: req.path, status: 500 });
  res.status(500).json({
    error: { code: "internal_error", message: "Something went wrong.", id: errorId },
  });
};
