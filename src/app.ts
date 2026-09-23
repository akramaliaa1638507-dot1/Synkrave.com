import express, { json } from "express";
import cors from "cors";
import router from "./routes";
import { errorHandler, notFoundHandler } from "./lib/http";

const app = express();

app.use(cors());
app.use(json());

app.use("/api", router);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
