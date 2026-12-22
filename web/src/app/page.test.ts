// Today is a stored page: Next prepares it ahead of time and refreshes it in the
// background every few minutes. These tests pin down what a failed read may do to it.

import { connection } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Today from "./page";

vi.mock("next/server", () => ({ connection: vi.fn() }));

// connection() means "this needs a real request". Next stops the render there when it
// is only preparing a page to store, and carries on when a reader is waiting.
const preparingAPageToStore = () =>
  vi.mocked(connection).mockRejectedValue(new Error("stopped: there is no request"));
const answeringAReader = () => vi.mocked(connection).mockResolvedValue(undefined);

const card = {
  tier: "full",
  rank: 1,
  cluster_id: 10,
  category: "world",
  ai_label: "AI-generated from 1 source",
  headline: { text: "Something happened", source_ids: [1] },
  brief: [{ text: "It happened today.", source_ids: [1] }],
  sources: [
    {
      article_id: 1,
      outlet: "The Example",
      headline: "A real headline",
      url: "https://example.com/a",
      published_at: "2026-10-25T23:46:52+00:00",
      allsides_rating: "center",
      is_opinion: false,
    },
  ],
  confidence: { outlet_count: 1, article_count: 1, spectrum: { center: 1 }, developing: false },
};

/** Stands in for the edition store: the published editions, or null when it is down. */
function store(editions: { id: number; edition_date: string; slot: string }[] | null) {
  vi.stubGlobal("fetch", async (url: string) => {
    if (!editions) return { ok: false, status: 500, json: async () => ({}) };
    const rows = url.includes("/editions?")
      ? editions
      : [{ rank: 1, tier: "full", cards: { card } }];
    return { ok: true, status: 200, json: async () => rows };
  });
}

describe("Today", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives Next nothing to store when the edition cannot be loaded", async () => {
    store(null);
    preparingAPageToStore();
    await expect(Today()).rejects.toThrow("there is no request");
  });

  it("tells a waiting reader that the edition didn't load", async () => {
    store(null);
    answeringAReader();
    const html = renderToStaticMarkup(await Today());
    expect(html).toContain('data-edition-state="error"');
    expect(html).toContain("The edition didn’t load");
  });

  it("stays a stored page when there is an edition, or none published yet", async () => {
    preparingAPageToStore();
    store([{ id: 7, edition_date: "2026-11-24", slot: "midday" }]);
    expect(renderToStaticMarkup(await Today())).toContain("Something happened");
    store([]);
    expect(renderToStaticMarkup(await Today())).toContain("No edition yet");
  });
});
