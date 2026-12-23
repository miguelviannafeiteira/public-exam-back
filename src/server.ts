import express, { Request, Response } from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { connectDB } from "./config/database";
import subjectRoutes from "./routes/subjectRoutes";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.get("/health", (_req: Request, res: Response) => {
  const dbReadyState = mongoose.connection.readyState;
  res.json({
    status: "ok",
    environment: process.env.ENVIRONMENT || "dev",
    database: dbReadyState === 1 ? "connected" : "disconnected",
    message: "API Ciclo de Estudos rodando com Express + TypeScript + MongoDB",
  });
});

app.use("/api/subjects", subjectRoutes);

async function startServer() {
  await connectDB();

  app.listen(PORT, () => {
    console.log(
      `🚀 Servidor rodando em http://localhost:${PORT} [${process.env.ENVIRONMENT || "dev"}]`
    );
  });
}

startServer();
