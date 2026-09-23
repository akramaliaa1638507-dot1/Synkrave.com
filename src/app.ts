import express, { json } from "express";
import cors from "cors";
import router from "./routes";
import { errorHandler, notFoundHandler } from "./lib/http";
import { getEnv } from "./config/env";

const app = express();

// CORS_ORIGIN can be a comma-separated list. Unset means "reflect any origin"
// (fine for a Bearer-token API with no cookies), but set it once you know
// your frontend's exact domain so a stray origin can't call this API.
const allowedOrigins = (getEnv().CORS_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: false,
    maxAge: 86400,
  }),
);
app.use(json());

app.use("/api", router);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
