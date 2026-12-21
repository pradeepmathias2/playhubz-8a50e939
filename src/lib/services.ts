export const regions = { IN: "India", US: "United States" } as const;
export type Region = keyof typeof regions;
export interface Service {
  slug: string;
  name: string;
  art: string;
  color: string;
  ids: Partial<Record<Region, number>>;
}
// TMDB subscription IDs can differ by market even under the same brand.
export const services: Service[] = [
  { slug: "netflix", name: "Netflix", art: "netflix.svg", color: "#a41222", ids: { IN: 8, US: 8 } },
  {
    slug: "prime-video",
    name: "Prime Video",
    art: "prime.svg",
    color: "#0c74ce",
    ids: { IN: 119, US: 9 },
  },
  {
    slug: "jiohotstar",
    name: "JioHotstar",
    art: "jiohotstar.png",
    color: "#7136da",
    ids: { IN: 2336 },
  },
  {
    slug: "apple-tv",
    name: "Apple TV",
    art: "apple.svg",
    color: "#80838d",
    ids: { IN: 350, US: 350 },
  },
  {
    slug: "crunchyroll",
    name: "Crunchyroll",
    art: "crunchyroll.svg",
    color: "#cc560c",
    ids: { IN: 283, US: 283 },
  },
  { slug: "amc-plus", name: "AMC+", art: "amc.png", color: "#0aacae", ids: { US: 526 } },
];
export function getService(slug: string) {
  return services.find((s) => s.slug === slug);
}
export function marketFor(service: Service, requested?: Region): Region {
  return requested && service.ids[requested] ? requested : service.ids.IN ? "IN" : "US";
}
export function discovery(
  slug: string,
  region: Region,
  type: "movie" | "tv",
  page: number,
  today: string,
) {
  const id = getService(slug)?.ids[region];
  if (!id) throw new Error("Unsupported subscription service or region");
  return {
    with_watch_providers: id,
    watch_region: region,
    with_watch_monetization_types: "flatrate",
    include_adult: "false",
    sort_by: "popularity.desc",
    page,
    [type === "movie" ? "primary_release_date.lte" : "first_air_date.lte"]: today,
  };
}
