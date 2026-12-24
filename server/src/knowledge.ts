import { createHash, randomUUID } from "node:crypto";
import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { evidenceDocument, evidenceReference } from "./evidence.js";

type Store = Pick<Prisma.TransactionClient, "knowledgeSubmission" | "knowledgeReview" | "projectMember" | "knowledgeClaim" | "sourceDocument" | "$queryRaw">;
export type KnowledgeDatabase = Store & Partial<Pick<PrismaClient, "$transaction">>;
const text = (max: number) => z.string().max(max).refine(s => !!s.trim() && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s));
const citation = z.object({ documentId: z.uuid(), quote: text(4000) }).strict();
const evidence = z.array(citation).max(10);
const actions = z.array(z.object({ text: text(500), owner: text(100).optional(), due: z.iso.date().optional() }).strict()).max(10).default([]);
const input = z.union([
  z.object({ claimId: z.uuid(), actions }).strict(),
  z.object({ text: text(10000), evidence, actions }).strict(),
]);
const decision = z.discriminatedUnion("action", [
  z.object({ action: z.literal("APPROVE") }).strict(),
  z.object({ action: z.literal("EDIT"), correctedText: text(10000), evidence }).strict(),
  z.object({ action: z.literal("DEFER"), reason: text(5000) }).strict(),
  z.object({ action: z.literal("REJECT"), reason: text(5000) }).strict(),
]);
export function knowledgeKey(value: string) {
  return createHash("sha256").update(value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase()).digest("hex");
}
class Failure extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
const missing = () => new Failure(404, "NOT_FOUND");
async function validate(tx: Store, projectId: string, items: {documentId: string; quote: string; documentSha256?: string}[]) {
  const ids = [...new Set(items.map(item => item.documentId))];
  if (!ids.length) return [];
  await tx.$queryRaw`SELECT "id" FROM "SourceDocument" WHERE "projectId"=${projectId}::uuid AND "id" IN (${Prisma.join(ids)}) FOR SHARE`;
  const documents = await tx.sourceDocument.findMany({ where: { projectId, id: { in: ids } },
    select: { ...evidenceDocument.select, content: true, sha256: true } });
  return items.map(item => {
    const doc = documents.find(d => d.id === item.documentId);
    if (!doc) throw missing();
    const startOffset = doc.content.indexOf(item.quote);
    if (startOffset < 0 || !item.quote.trim() || (item.documentSha256 && doc.sha256 !== item.documentSha256)
      || createHash("sha256").update(doc.content).digest("hex") !== doc.sha256) throw new Failure(409, "INVALID_EVIDENCE");
    return { evidenceId: randomUUID(), documentId: doc.id, documentSha256: doc.sha256, quote: item.quote,
      startOffset, endOffset: startOffset + item.quote.length, ...evidenceReference(doc, projectId) };
  });
}
export function knowledgeRouter(db: KnowledgeDatabase) {
  const router = Router({ mergeParams: true });
  function withAccess<T>(projectId: string, userId: string, work: (tx: Store, reviewer: boolean) => Promise<T>) {
    const run = async (tx: Store) => {
      await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id"=${projectId}::uuid FOR UPDATE`;
      const member = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
      if (!member) throw missing();
      if (member.role === "INCOMING") throw new Failure(403, "FORBIDDEN");
      return work(tx, member.role === "REVIEWER");
    };
    return db.$transaction ? db.$transaction(tx => run(tx)) : run(db);
  }
  router.get<{id:string}>("/", async (req, res) => {
    const projectId = req.params.id, userId = res.locals.auth.user.id as string;
    const { cursor, pending } = z.object({ pending:z.literal("true").optional(), cursor: z.uuid().optional() }).strict().parse(req.query);
    const result = await withAccess(projectId, userId, async (tx, reviewer) => {
      const rows = await tx.knowledgeSubmission.findMany({
        where: { projectId, ...(pending ? {reviews:{none:{action:{not:"DEFER"}}}} : {}), ...(reviewer ? {} : { authorId: userId }), ...(cursor ? { id: { gt: cursor } } : {}) },
        orderBy: { id: "asc" }, take: 26, include: { reviews: { orderBy: { sequence: "desc" }, take: 1,
          select: { action: true, correctedText: true, createdAt: true, reason: reviewer, evidence:true } } }
      });
      return { submissions: rows.slice(0,25), nextCursor: rows.length > 25 ? rows[24]!.id : null };
    });
    res.json(result);
  });
  router.post<{id:string}>("/", async (req, res) => {
    const projectId = req.params.id, authorId = res.locals.auth.user.id as string;
    const submission = await withAccess(projectId, authorId, async tx => {
      const body = input.parse(req.body);
      const claim = "claimId" in body ? await tx.knowledgeClaim.findFirst({ where: { id: body.claimId, projectId,
        run: { status: "SUCCEEDED" } }, include: { evidence: true } }) : null;
      if ("claimId" in body && (!claim || !claim.evidence.length || claim.evidence.some(e => e.quote !== claim.text))) throw missing();
      const value = "text" in body ? body.text : claim!.text;
      const items = await validate(tx, projectId, "text" in body ? body.evidence : claim!.evidence);
      return tx.knowledgeSubmission.create({ data: { projectId, authorId, claimId: claim?.id,
        text: value, evidence: items, actions: body.actions, activeKey: knowledgeKey(value) } });
    });
    res.status(201).json({ submission });
  });
  router.post<{id:string; submissionId:string}>("/:submissionId/review", async (req, res) => {
    const projectId = req.params.id, reviewerId = res.locals.auth.user.id as string;
    const review = await withAccess(projectId, reviewerId, async (tx, reviewer) => {
      if (!reviewer) throw new Failure(403, "FORBIDDEN");
      const submissionId = z.uuid().parse(req.params.submissionId);
      const body = decision.parse(req.body);
      const item = await tx.knowledgeSubmission.findFirst({ where: { projectId, id: submissionId },
        include: { reviews: { orderBy: { sequence: "desc" }, take: 1 } } });
      if (!item) throw missing();
      const last = item.reviews[0];
      if (last && last.action !== "DEFER") throw new Failure(409, "ALREADY_REVIEWED");
      const prior = item.evidence as {documentId:string; quote:string; documentSha256:string}[];
      if (body.action === "EDIT" && prior.length && !body.evidence.length) throw new Failure(400, "EVIDENCE_REQUIRED");
      const checked = body.action === "APPROVE" ? await validate(tx, projectId, prior)
        : body.action === "EDIT" ? await validate(tx, projectId, body.evidence) : [];
      if (body.action === "EDIT" || body.action === "REJECT") await tx.knowledgeSubmission.update({
        where: { id: item.id }, data: { activeKey: body.action === "EDIT" ? knowledgeKey(body.correctedText) : null } });
      return tx.knowledgeReview.create({ data: { projectId, submissionId, reviewerId, action: body.action,
        sequence: (last?.sequence ?? 0) + 1, reason: "reason" in body ? body.reason : null,
        correctedText: "correctedText" in body ? body.correctedText : null, evidence: checked } });
    });
    res.status(201).json({ review });
  });
  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    const problem = error instanceof Failure ? error : error instanceof z.ZodError ? new Failure(400,"INVALID_INPUT")
      : error?.code === "P2002" ? new Failure(409,"DUPLICATE_KNOWLEDGE") : null;
    if (!problem) return next(error);
    res.status(problem.status).json({ error: { code: problem.code, message: problem.message } });
  };
  router.use(errors);
  return router;
}
