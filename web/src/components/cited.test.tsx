import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Cited, StorySources } from "./cited";
import { NotesProvider } from "./notes";
import type { Source } from "@/lib/types";

const source: Source = {
  article_id: 1,
  outlet: "The Example",
  headline: "A real headline",
  url: "https://example.com/a",
  published_at: null,
  allsides_rating: null,
  is_opinion: false,
};

// A term that is wider than the screen wraps inside its button, and the button is then as
// wide as the line. Punctuation outside it would float at the far right of the page.
it.each([
  { where: "inside a sentence", rest: ", which was renewed.", mark: "," },
  { where: "at the end of one", rest: ".", mark: "." },
])("keeps the punctuation next to a wrapped glossary term $where", ({ rest, mark }) => {
  const text = "Foreign Intelligence Surveillance Act";
  const term = { term: text, definition: "A law.", source_ids: [1] };
  const html = renderToStaticMarkup(
    <NotesProvider>
      <StorySources storyId={1} sources={[source]}>
        <Cited
          id="brief-0"
          text={`It cites the ${text}${rest}`}
          sourceIds={[1]}
          segments={[
            { kind: "text", text: "It cites the " },
            { kind: "term", text, term },
            { kind: "text", text: rest },
          ]}
        />
      </StorySources>
    </NotesProvider>,
  );
  const button = /<button[^>]*class="term"[^>]*>(.*?)<\/button>/.exec(html)?.[1] ?? "";
  expect(button.replace(/<[^>]+>/g, "")).toBe(text + mark);
});
