import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { createAuthRouter, type AuthOptions } from "./auth.js";
import { createProjectsRouter, type ProjectsDatabase } from "./projects.js";
import type { GitHubOptions } from "./github.js";
import type { ExtractionOptions } from "./extractions.js";

export function createApp(db: ProjectsDatabase, options: AuthOptions & GitHubOptions & ExtractionOptions = {}) {
  const app = express();
  const clientOrigin = options.clientOrigin ?? process.env.CLIENT_ORIGIN ?? "http://localhost:5173";
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use("/api/auth", createAuthRouter(db, { ...options, clientOrigin }));
  app.use("/api/projects", createProjectsRouter(db, { ...options, clientOrigin }));
  app.get("/api/ready", async (_req,res)=>{
    res.setHeader("Cache-Control","no-store");
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        db.$queryRaw`SELECT u."emailConflict", r."requestKey", s."activeKey", d."sequence"
          FROM "User" u, "ExtractionRun" r, "KnowledgeSubmission" s, "KnowledgeReview" d LIMIT 0`,
        new Promise<never>((_,reject)=>{ timer=setTimeout(()=>reject(Error()),3000); }),
      ]);
      res.json({status:"ready"});
    } catch { res.status(503).json({status:"unavailable"}); }
    finally { if(timer) clearTimeout(timer); }
  });
  app.get("/api/health", (_req, res) => {
    res.status(200).json({ status: "ok", service: "relay-api", timestamp: new Date().toISOString() });
  });
  const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (res.headersSent) { _next(error); return; }
    const type = error && typeof error === "object" && "type" in error ? error.type : undefined;
    if (type === "entity.parse.failed" || type === "entity.too.large") {
      res.status(type === "entity.too.large" ? 413 : 400).json({ error: { code: "INVALID_INPUT", message: "Invalid request body" } });
      return;
    }
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Unable to complete request" } });
  };
  app.use(errorHandler);
  return app;
}
