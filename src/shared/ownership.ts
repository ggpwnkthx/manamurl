import { z } from "zod";

export const OWNER_FILE = "/manamurl/owner/owner.json";

export const ownershipSchema = z.strictObject({
  version: z.literal(1),
  controllerId: z.string(),
  controllerName: z.string(),
  revision: z.number().int().min(1),
  changedAt: z.number().int().min(0),
});

export type OwnershipRecord = z.infer<typeof ownershipSchema>;
