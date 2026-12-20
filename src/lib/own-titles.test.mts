import { describe, expect, it } from "bun:test";
import { ownsTitle, type OwnedTitlesClient } from "./own-titles";

type Row = { table: string; user_id: string; media_type: string; tmdb_id: number };

function fakeClient(rows: Row[], failing = false): OwnedTitlesClient {
  return {
    from(table) {
      const filters: Record<string, string | number> = {};
      const query = {
        select: () => query,
        eq: (column: string, value: string | number) => {
          filters[column] = value;
          return query;
        },
        limit: () => query,
        then: (resolve: (value: { data: unknown[] | null; error: unknown }) => unknown) =>
          Promise.resolve(
            failing
              ? { data: null, error: new Error("down") }
              : {
                  data: rows.filter(
                    (row) =>
                      row.table === table &&
                      row.user_id === filters["user_id"] &&
                      row.media_type === filters["media_type"] &&
                      row.tmdb_id === filters["tmdb_id"],
                  ),
                  error: null,
                },
          ).then(resolve),
      };
      return query as never;
    },
  };
}

const rows: Row[] = [
  { table: "movie_votes", user_id: "user-a", media_type: "movie", tmdb_id: 11 },
  { table: "watch_history", user_id: "user-a", media_type: "tv", tmdb_id: 22 },
  { table: "watchlist", user_id: "user-b", media_type: "movie", tmdb_id: 33 },
];

describe("lightweight title lookups", () => {
  it("allows titles the caller rated, watched or saved", async () => {
    expect(await ownsTitle(fakeClient(rows), "user-a", "movie", 11)).toBe(true);
    expect(await ownsTitle(fakeClient(rows), "user-a", "tv", 22)).toBe(true);
    expect(await ownsTitle(fakeClient(rows), "user-b", "movie", 33)).toBe(true);
  });
  it("refuses arbitrary titles, other users' titles and the wrong media type", async () => {
    expect(await ownsTitle(fakeClient(rows), "user-a", "movie", 999)).toBe(false);
    expect(await ownsTitle(fakeClient(rows), "user-a", "movie", 33)).toBe(false);
    expect(await ownsTitle(fakeClient(rows), "user-a", "tv", 11)).toBe(false);
  });
  it("refuses when there is no caller or ownership cannot be confirmed", async () => {
    expect(await ownsTitle(fakeClient(rows), "", "movie", 11)).toBe(false);
    expect(await ownsTitle(fakeClient(rows, true), "user-a", "movie", 11)).toBe(false);
  });
});
