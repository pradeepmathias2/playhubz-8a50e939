import { supabaseAdmin } from "@/integrations/supabase/client.server";

const bucket = "playhub-profile-photos";
const prefix = "data:image/jpeg;base64,";
const limit = 150000;

function missing(error: { message: string; statusCode?: string; status?: number }) {
  return (
    error.status === 404 ||
    error.statusCode === "404" ||
    /^(object|bucket) not found/i.test(error.message)
  );
}

// Only server handlers call this module. The path is always derived from the
// authenticated subject. Never return a storage credential or a public URL.
export async function readPhoto(userId: string) {
  const { data, error } = await supabaseAdmin.storage.from(bucket).download(userId + "/avatar.jpg");
  if (error) {
    if (missing(error)) return null;
    throw new Error("Unable to load profile photo");
  }
  if (data.size > limit || data.type !== "image/jpeg") return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return prefix + btoa(raw);
}

async function ensurePrivateBucket() {
  const storage = supabaseAdmin.storage;
  let result = await storage.getBucket(bucket);
  if (result.error && missing(result.error)) {
    const { error } = await storage.createBucket(bucket, {
      public: false,
      fileSizeLimit: limit,
      allowedMimeTypes: ["image/jpeg"],
    });
    if (!error) return;
    // Another user's first upload may have created the bucket concurrently.
    result = await storage.getBucket(bucket);
  }
  if (result.data?.public !== false) throw new Error("Private photo storage unavailable");
}

export async function writePhoto(userId: string, photo: string | null) {
  const path = userId + "/avatar.jpg";
  const photos = supabaseAdmin.storage.from(bucket);
  if (photo === null) {
    const { error } = await photos.remove([path]);
    if (error && !missing(error)) throw new Error("Unable to remove profile photo");
    return;
  }
  if (!photo.startsWith(prefix)) throw new Error("Expected a JPEG photo");
  const bytes = Uint8Array.from(atob(photo.slice(prefix.length)), (c) => c.charCodeAt(0));
  if (
    bytes.length > limit ||
    bytes.length < 16 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    throw new Error("Invalid JPEG photo");
  }
  await ensurePrivateBucket();
  const { error } = await photos.upload(path, bytes, {
    upsert: true,
    contentType: "image/jpeg",
    cacheControl: "0",
  });
  if (error) throw new Error("Unable to store profile photo");
}
