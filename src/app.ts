import express, { json, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import router from "./routes";

const app = express();

app.use(cors());
app.use(json());

app.use(router);

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  res.status(err.status || 500).json({
    error: err.message || "Internal Server Error",
    models: [],
    domains: [],
    templates: []
  });
});

export default app;
