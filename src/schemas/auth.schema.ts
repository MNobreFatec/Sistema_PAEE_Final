import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  senha: z.string().min(1).superRefine((value, context) => {
    if (Buffer.byteLength(value, "utf8") > 72) {
      context.addIssue({
        code: "custom",
        message: "A senha excede o limite aceito.",
      });
    }
  }),
});

export type LoginInput = z.infer<typeof loginSchema>;
