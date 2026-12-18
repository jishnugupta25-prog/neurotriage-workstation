import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { classifyScanImage } from "./ct-verify.server";

const input = z.object({
  imageDataUrl: z.string().startsWith("data:image/jpeg;base64,").max(700_000),
});

/** Signed-in users only: says whether the picture is a head CT slice. Returns null when the check could not run. */
export const verifyCtImage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data }) => classifyScanImage(data.imageDataUrl));
