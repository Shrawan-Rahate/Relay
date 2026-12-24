import { createHash } from "node:crypto";
import { knowledgeRouter, type KnowledgeDatabase } from "./knowledge.js";
import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { createAuthMiddleware, type AuthDatabase, type AuthOptions } from "./auth.js";
import { type Prisma } from "./generated/prisma/client.js";
import { createSourcesRouter, type SourcesDatabase } from "./sources.js";
import type { GitHubOptions } from "./github.js";
import { createExtractionsRouter, type ExtractionsDatabase, type ExtractionOptions } from "./extractions.js";

import { createGapsRouter, type GapsDatabase } from "./gaps.js";

import { createReviewsRouter, type ReviewsDatabase } from "./reviews.js";

import { createHandoversRouter, type HandoversDatabase } from "./handovers.js";

type ProjectStore = Pick<Prisma.TransactionClient, "project" | "projectMember" | "user" | "$queryRaw" | "knowledgeGap" | "handoverSnapshot" | "handoverReceipt" | "knowledgeClaim" | "source" | "clarificationResponse" | "knowledgeSubmission">;
export type ProjectsDatabase = AuthDatabase & KnowledgeDatabase & ProjectStore & SourcesDatabase & ExtractionsDatabase & GapsDatabase & ReviewsDatabase & HandoversDatabase;

const projectInput = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
}).strict();
const memberInput = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  role: z.enum(["REVIEWER", "OUTGOING", "INCOMING"]),
}).strict();
const memberSelect = {
  id: true, projectId: true, userId: true, role: true, createdAt: true, updatedAt: true,
  user: { select: { id: true, email: true, name: true } },
} satisfies Prisma.ProjectMemberSelect;

class ProjectError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
const notFound = () => new ProjectError(404, "NOT_FOUND", "Project or membership not found");

async function membership(db: ProjectStore, projectId: string, userId: string) {
  const member = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } }, include: { project: true },
  });
  if (!member) throw notFound();
  return member;
}

function requireReviewer(role: string) {
  if (role !== "REVIEWER") throw new ProjectError(403, "FORBIDDEN", "Reviewer role required");
}

async function withReviewerLock<T>(db: ProjectsDatabase, projectId: string, userId: string, work: (tx: ProjectStore) => Promise<T>): Promise<T> {
  const run = async (tx: ProjectStore) => {
    // Serialize all membership mutations per project, including authorization.
    // This prevents concurrent reviewer removals from both passing the count check.
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Project" WHERE "id" = ${projectId}::uuid FOR UPDATE`;
    if (!rows.length) throw notFound();
    requireReviewer((await membership(tx, projectId, userId)).role);
    return work(tx);
  };
  // Interactive transactions already provide the enclosing boundary in tests.
  return db.$transaction ? db.$transaction(tx => run(tx)) : run(db);
}

export function createProjectsRouter(db: ProjectsDatabase, options: AuthOptions & GitHubOptions & ExtractionOptions = {}) {
  const router = Router();
  const clientOrigin = options.clientOrigin ?? process.env.CLIENT_ORIGIN ?? "http://localhost:5173";
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.use(createAuthMiddleware(db, options));
  router.use((req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.get("Origin") && req.get("Origin") !== clientOrigin) {
      res.status(403).json({ error: { code: "FORBIDDEN", message: "Request origin is not allowed" } });
      return;
    }
    next();
  });
  for (const name of ["id", "memberId"]) {
    router.param(name, (_req, res, next, value: string) => {
      if (!z.string().uuid().safeParse(value).success) {
        res.status(400).json({ error: { code: "INVALID_INPUT", message: "Invalid project or member id" } });
        return;
      }
      next();
    });
  }

  router.use("/:id/knowledge", knowledgeRouter(db));
  router.use("/:id/handovers", createHandoversRouter(db));
  router.use("/:id", createReviewsRouter(db));
  router.use("/:id/gaps", createGapsRouter(db));
  router.use("/:id", createExtractionsRouter(db, options));
  router.use("/:id/sources", createSourcesRouter(db, options));

  router.post("/", async (req, res) => {
    const parsed = projectInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: "INVALID_INPUT", message: "Invalid project details" } });
      return;
    }
    const { members, ...project } = await db.project.create({
      data: { ...parsed.data, members: { create: { userId: res.locals.auth.user.id, role: "REVIEWER" } } },
      include: { members: { select: { role: true } } },
    });
    res.status(201).json({ project: { ...project, role: members[0]!.role } });
  });

  router.get("/", async (_req, res) => {
    const memberships = await db.projectMember.findMany({
      where: { userId: res.locals.auth.user.id }, include: { project: true },
      orderBy: [{ project: { createdAt: "desc" } }, { id: "asc" }],
    });
    res.json({ projects: memberships.map(({ project, role }) => ({ ...project, role })) });
  });

  router.get("/:id", async (req, res) => {
    const member = await membership(db, req.params.id, res.locals.auth.user.id);
    res.json({ project: { ...member.project, role: member.role } });
  });

  router.get("/:id/members", async (req, res) => {
    requireReviewer((await membership(db, req.params.id, res.locals.auth.user.id)).role);
    const members = await db.projectMember.findMany({ where: { projectId: req.params.id }, select: memberSelect, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    res.json({ members });
  });

  router.post("/:id/members", async (req, res) => {
    const parsed = memberInput.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: "INVALID_INPUT", message: "Invalid member details" } });
      return;
    }
    const { email, role } = parsed.data;
    const member = await withReviewerLock(db, req.params.id, res.locals.auth.user.id, async tx => {
      const [user] = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "User" WHERE "email"=${email} AND NOT "emailConflict"
        AND (${(options.authMode ?? process.env.RELAY_AUTH_MODE) !== "supabase"} OR "supabaseUserId" IS NOT NULL) FOR SHARE`;
      if (!user) throw new ProjectError(404, "USER_NOT_FOUND", "Registered user not found");
      // On conflict, never update an existing role (including the caller's role).
      const inserted = await tx.projectMember.createMany({ data: { projectId: req.params.id, userId: user.id, role }, skipDuplicates: true });
      if (!inserted.count) throw new ProjectError(409, "MEMBERSHIP_EXISTS", "User is already a project member");
      return tx.projectMember.findUniqueOrThrow({ where: { projectId_userId: { projectId: req.params.id, userId: user.id } }, select: memberSelect });
    });
    res.status(201).json({ member });
  });

  router.patch("/:id", async (req,res) => {
    const parsed = projectInput.safeParse(req.body);
    if (!parsed.success) throw new ProjectError(400,"INVALID_INPUT","Invalid project");
    const project = await withReviewerLock(db,req.params.id,res.locals.auth.user.id,tx =>
      tx.project.update({where:{id:req.params.id},data:parsed.data}));
    res.json({project:{...project,role:"REVIEWER"}});
  });
  router.patch("/:id/members/:memberId", async (req,res) => {
    const parsed = memberInput.pick({role:true}).strict().safeParse(req.body);
    if (!parsed.success) throw new ProjectError(400,"INVALID_INPUT","Invalid role");
    const projectId = req.params.id;
    const member = await withReviewerLock(db,projectId,res.locals.auth.user.id,async tx => {
      const prior = await tx.projectMember.findFirst({where:{id:req.params.memberId,projectId}});
      if (!prior) throw notFound();
      if (prior.role==="REVIEWER" && parsed.data.role!=="REVIEWER" &&
        await tx.projectMember.count({where:{projectId,role:"REVIEWER"}})<=1)
        throw new ProjectError(409,"LAST_REVIEWER","Project must retain at least one reviewer");
      return tx.projectMember.update({where:{id:prior.id},data:parsed.data,select:memberSelect});
    });
    res.json({member});
  });
  router.post("/:id/gaps", async (req,res) => {
    const parsed = z.object({question:z.string().trim().min(1).max(2000),category:z.enum(["MISSING_OWNER","UNCLEAR_STATUS","UNRESOLVED_DEPENDENCY","POTENTIAL_CONFLICT"])}).strict().safeParse(req.body);
    if (!parsed.success) throw new ProjectError(400,"INVALID_INPUT","Invalid question");
    const projectId=req.params.id, authorId=res.locals.auth.user.id;
    const gap=await withReviewerLock(db,projectId,authorId,async tx=>{
      const fingerprint=createHash("sha256").update(JSON.stringify(["manual",parsed.data.category,parsed.data.question.toLowerCase()])).digest("hex");
      if(await tx.knowledgeGap.findUnique({where:{projectId_fingerprint:{projectId,fingerprint}}}))
        throw new ProjectError(409,"DUPLICATE_GAP","Question already exists");
      return tx.knowledgeGap.create({data:{projectId,...parsed.data,fingerprint,provenance:{method:"manual",authorId}}});
    });
    res.status(201).json({gap});
  });
  router.patch("/:id/gaps/:gapId", async (req,res) => {
    const parsed=z.object({status:z.enum(["OPEN","DISMISSED"]),from:z.enum(["OPEN","DISMISSED","RESOLVED"])}).strict().safeParse(req.body);
    if(!parsed.success || !z.uuid().safeParse(req.params.gapId).success ||
      (parsed.data.from==="OPEN")===(parsed.data.status==="OPEN")) throw new ProjectError(400,"INVALID_INPUT","Invalid gap transition");
    const projectId=req.params.id;
    await withReviewerLock(db,projectId,res.locals.auth.user.id,async tx=>{
      const updated=await tx.knowledgeGap.updateMany({where:{projectId,id:req.params.gapId,status:parsed.data.from},data:{status:parsed.data.status}});
      if(!updated.count) throw new ProjectError(409,"GAP_CHANGED","Reload the question");
    });
    res.sendStatus(204);
  });
  router.get("/:id/overview", async (req,res)=>{
    const projectId=req.params.id,userId=res.locals.auth.user.id as string;
    const read=async (tx:ProjectStore)=>{
      await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id"=${projectId}::uuid FOR SHARE`;
      const {role}=await membership(tx,projectId,userId);
      const open=await tx.knowledgeGap.count({where:{projectId,status:"OPEN"}});
      const latest=await tx.handoverSnapshot.findFirst({where:{projectId},orderBy:{version:"desc"},select:{id:true,version:true,content:true}});
      const version=latest?.version ?? 0;
      const finalActions = ["APPROVE","EDIT","REJECT"] as const;
      const pending={reviews:{none:{action:{in:[...finalActions]}}}};
      const base={role,projectId,open,version};
      if(role==="INCOMING"){
        const data=latest?.content as {confirmedKnowledge:unknown[];unresolvedGaps:unknown[];nextActions:unknown[]}|undefined;
        return {...base,confirmed:data?.confirmedKnowledge.length??0,unknown:data?.unresolvedGaps.length??0,
          actions:data?.nextActions.length??0,acknowledged:!!latest && !!await tx.handoverReceipt.findUnique({where:{snapshotId_userId:{snapshotId:latest.id,userId}}})};
      }
      if(role==="OUTGOING"){
        const own={projectId,authorId:userId};
        return {...base,sources:await tx.source.count({where:{projectId}}),claims:await tx.knowledgeClaim.count({where:{projectId}}),
          submissions:await tx.knowledgeSubmission.count({where:own}),answers:await tx.clarificationResponse.count({where:own}),
          waiting:await tx.knowledgeSubmission.count({where:{...own,...pending}})+await tx.clarificationResponse.count({where:{...own,...pending}})};
      }
      return {...base,members:await tx.projectMember.count({where:{projectId}}),
        answers:await tx.clarificationResponse.count({where:{projectId,...pending}}),
        submissions:await tx.knowledgeSubmission.count({where:{projectId,...pending}}),
        receipts:latest?await tx.handoverReceipt.count({where:{projectId,snapshotId:latest.id}}):0};
    };
    res.json(db.$transaction ? await db.$transaction(read) : await read(db));
  });

  router.delete("/:id/members/:memberId", async (req, res) => {
    await withReviewerLock(db, req.params.id, res.locals.auth.user.id, async tx => {
      const member = await tx.projectMember.findFirst({ where: { id: req.params.memberId, projectId: req.params.id } });
      if (!member) throw notFound();
      if (member.role === "REVIEWER" && await tx.projectMember.count({ where: { projectId: req.params.id, role: "REVIEWER" } }) <= 1) {
        throw new ProjectError(409, "LAST_REVIEWER", "Project must retain at least one reviewer");
      }
      await tx.projectMember.deleteMany({ where: { id: member.id, projectId: req.params.id } });
    });
    res.sendStatus(204);
  });

  const errors: ErrorRequestHandler = (error: unknown, _req, res, next) => {
    if (error instanceof ProjectError) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }
    next(error);
  };
  router.use(errors);
  return router;
}
