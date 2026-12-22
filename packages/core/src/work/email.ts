/** A client email as a junior writes it (M3.5). A draft may still be incomplete. */
import { z } from "zod";

export const EmailContentSchema = z.strictObject({
  to: z.discriminatedUnion("type", [
    /** `client` is the client's code in the firm's register. */
    z.strictObject({
      type: z.literal("client"),
      client: z.string().min(1).max(20),
      name: z.string().max(120),
    }),
    z.strictObject({ type: z.literal("internal"), name: z.string().max(120) }),
  ]),
  subject: z.string().max(300),
  body: z.string().max(20_000),
  /** File names only; files are never uploaded with an email. */
  attachments: z.array(z.string().min(1).max(200)).max(20),
});
export type EmailContent = z.infer<typeof EmailContentSchema>;
