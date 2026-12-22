// The service worker (public/sw.js) is plain JavaScript served as-is, so it cannot be
// imported. The first tests pull its one pure function out of the file text: a stored
// page is useless offline if the assets its HTML refers to are missed. The others run
// the whole file with stand-ins for the browser's caches and network.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  fileURLToPath(new URL("../../public/sw.js", import.meta.url)),
  "utf8",
);

function loadAssetUrls(): (html: string) => string[] {
  const start = source.indexOf("function assetUrls(html) {");
  const end = source.indexOf("\n}\n", start) + 3;
  expect(start).toBeGreaterThan(-1);
  return new Function(`return (${source.slice(start, end)})`)();
}

describe("service worker assetUrls", () => {
  const assetUrls = loadAssetUrls();

  it("finds scripts, styles and fonts a page refers to, once each", () => {
    const html =
      '<link rel="stylesheet" href="/_next/static/css/a1b2.css" data-precedence="next"/>' +
      '<script src="/_next/static/chunks/webpack-abc.js" async=""></script>' +
      '<script src="/_next/static/chunks/webpack-abc.js" async=""></script>' +
      '<link rel="preload" href="/_next/static/media/font-x.woff2" as="font"/>' +
      "url(/_next/static/media/other.woff2)";
    expect(assetUrls(html).sort()).toEqual(
      [
        "/_next/static/css/a1b2.css",
        "/_next/static/chunks/webpack-abc.js",
        "/_next/static/media/font-x.woff2",
        "/_next/static/media/other.woff2",
      ].sort(),
    );
  });

  it("finds lazy chunks named in Next's inline page data without the /_next/ prefix", () => {
    const html = 'self.__next_f.push([1,"3:I[123,[\\"255\\",\\"static/chunks/255-b1.js\\"],\\"x\\"]"])';
    expect(assetUrls(html)).toEqual(["/_next/static/chunks/255-b1.js"]);
  });

  it("returns nothing for a page with no build assets, and ignores other paths", () => {
    expect(assetUrls("<p>plain</p>")).toEqual([]);
    expect(assetUrls('<a href="/story/12">x</a><img src="/icon.svg">')).toEqual([]);
  });
});

describe("service worker page requests", () => {
  const ORIGIN = "https://news.example";
  const good = '<main id="main">The morning edition</main>';
  const failed = '<main id="main" data-edition-state="error">The edition didn’t load</main>';

  type Listener = (event: object) => void;

  /** Starts the worker with one stored page (or none) and opens "/" through it. */
  async function openToday(answer: Response, stored?: string) {
    const pages = new Map<string, Response>();
    if (stored) pages.set("/", new Response(stored));
    const cache = {
      match: async (path: string) => pages.get(path)?.clone(),
      put: async (path: string, page: Response) => void pages.set(path, page),
    };
    const listeners: Record<string, Listener> = {};
    const self = {
      location: { origin: ORIGIN },
      addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
    };
    new Function("self", "caches", "fetch", source)(
      self,
      { open: async () => cache },
      async () => answer,
    );

    const background: Promise<unknown>[] = [];
    let shown: Promise<Response> | undefined;
    listeners.fetch({
      request: { method: "GET", mode: "navigate", url: `${ORIGIN}/` },
      respondWith: (page: Promise<Response>) => (shown = page),
      waitUntil: (work: Promise<unknown>) => background.push(work),
    });
    const html = await (await shown!).text();
    await Promise.all(background);
    return { html, stored: await pages.get("/")?.text() };
  }

  it("shows the stored edition instead of a page that says it didn't load", async () => {
    const { html, stored } = await openToday(new Response(failed), good);
    expect(html).toBe(good);
    expect(stored).toBe(good);
  });

  it("shows that page when there is no stored edition, and does not store it", async () => {
    const { html, stored } = await openToday(new Response(failed));
    expect(html).toBe(failed);
    expect(stored).toBeUndefined();
  });

  it("shows a new edition and stores it in place of the old one", async () => {
    const newer = '<main id="main">The evening edition</main>';
    const { html, stored } = await openToday(new Response(newer), good);
    expect(html).toBe(newer);
    expect(stored).toBe(newer);
  });
});
