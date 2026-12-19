import { expect, mock, test } from "bun:test";

const files = new Map<string, Blob>();
let bucket: { public: boolean } | undefined;
const missing = { data: null, error: { message: "Object not found", status: 400 } };
const storage = {
  getBucket: async () => (bucket ? { data: bucket, error: null } : missing),
  createBucket: async (name: string, options: { public: boolean }) => {
    expect(name).toBe("playhub-profile-photos");
    expect(options).toEqual({
      public: false,
      fileSizeLimit: 150000,
      allowedMimeTypes: ["image/jpeg"],
    });
    bucket = options;
    return { error: null };
  },
  from: (name: string) => {
    expect(name).toBe("playhub-profile-photos");
    return {
      download: async (path: string) =>
        files.has(path) ? { data: files.get(path), error: null } : missing,
      upload: async (path: string, bytes: Uint8Array, options: { contentType: string }) => {
        files.set(path, new Blob([bytes], { type: options.contentType }));
        return { error: null };
      },
      remove: async (paths: string[]) => {
        for (const path of paths) files.delete(path);
        return { error: null };
      },
    };
  },
};

mock.module("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { storage } }));
const { readPhoto, writePhoto } = await import("./profile-photo.server");
const sample = "data:image/jpeg;base64," + btoa("\xff\xd8\xff" + "x".repeat(10000) + "\xff\xd9");

test("private photos initialize on first upload, stay separate, and can be removed", async () => {
  expect(await readPhoto("a")).toBeNull();
  expect(bucket).toBeUndefined();
  await writePhoto("a", sample);
  expect(await readPhoto("a")).toBe(sample);
  expect(await readPhoto("b")).toBeNull();
  await writePhoto("b", sample);
  await writePhoto("a", null);
  expect(await readPhoto("a")).toBeNull();
  expect(await readPhoto("b")).toBe(sample);
});

test("an existing public bucket, oversized images and invalid files are rejected", async () => {
  await expect(writePhoto("c", "data:image/svg+xml;base64,YQ==")).rejects.toThrow();
  await expect(writePhoto("c", "data:image/jpeg;base64,YQ==")).rejects.toThrow();
  await expect(writePhoto("c", sample + "A".repeat(200000))).rejects.toThrow();
  bucket = { public: true };
  await expect(writePhoto("c", sample)).rejects.toThrow();
  expect(await readPhoto("c")).toBeNull();
});
