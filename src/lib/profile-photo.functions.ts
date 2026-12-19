import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const account = z.string().uuid();

export const getPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: string) => account.parse(input))
  .handler(async ({ context, data }) => {
    // Don't cache a new session's photo under the previous account's query key.
    if (context.userId !== data) throw new Error("Account changed");
    const { readPhoto } = await import("./profile-photo.server");
    return readPhoto(context.userId);
  });

export const savePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { account: string; photo: string | null }) =>
    z.object({ account, photo: z.string().max(200000).nullable() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    if (context.userId !== data.account) throw new Error("Account changed");
    const { writePhoto } = await import("./profile-photo.server");
    await writePhoto(context.userId, data.photo);
    return { ok: true };
  });

export function photoQuery(userId: string) {
  return {
    queryKey: ["profile-photo", userId],
    queryFn: () => getPhoto({ data: userId }),
    staleTime: 5 * 60_000,
    retry: 1,
  };
}
