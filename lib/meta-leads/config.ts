import "server-only";
import { z } from "zod";

const digits = z.string().regex(/^\d{1,40}$/);
const connectionSchema = z.object({
  studioId: z.string().regex(/^[A-Za-z0-9_-]+$/), pageId: digits,
  pageName: z.string().trim().min(1).max(150),
  formIds: z.array(digits).min(1),
  pageAccessToken: z.string().min(1), appSecret: z.string().min(1),
  verifyToken: z.string().min(16), graphVersion: z.string().regex(/^v\d+\.\d+$/),
});
export type MetaLeadConnection = z.infer<typeof connectionSchema>;
export function parseLeadConnections(raw: string) {
  const values = z.array(connectionSchema).parse(JSON.parse(raw));
  if (new Set(values.map(v => v.pageId)).size !== values.length) throw new Error("A Meta Page can belong to only one studio.");
  return values;
}
export function leadConnections() { return parseLeadConnections(process.env.META_LEAD_CONNECTIONS || "[]"); }
