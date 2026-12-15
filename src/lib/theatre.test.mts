import { beforeEach, describe, expect, it, mock } from "bun:test";

const rpc = mock(async () => ({ data: [], error: null }));
const insert = mock(async () => ({ error: null }));

mock.module("@/integrations/supabase/client", () => ({
  supabase: {
    rpc,
    from: () => ({ insert }),
  },
}));

const { cachedRoom, createRoom, findRoom } = await import("./theatre");

beforeEach(() => {
  rpc.mockClear();
  insert.mockClear();
});

describe("theatre room revocation", () => {
  it("uses the cached room for ordinary lookups", async () => {
    const code = await createRoom({ hostId: "host-1", mediaType: "movie", tmdbId: 931285, title: "Test movie" });

    expect(await findRoom(code)).toMatchObject({ code, tmdb_id: 931285 });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("evicts a cached room when an authoritative lookup finds it deleted", async () => {
    const code = await createRoom({ hostId: "host-1", mediaType: "movie", tmdbId: 931285, title: "Test movie" });
    expect(cachedRoom(code)?.code).toBe(code);

    expect(await findRoom(code, true)).toBeNull();
    expect(rpc).toHaveBeenCalledWith("find_theatre_room", { _code: code });
    expect(cachedRoom(code)).toBeUndefined();
  });
});
