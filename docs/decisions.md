# Design decisions

Short notes on non-obvious choices, newest first.

## 2026-12-22 — Fixes from a review of the deploy preparation

- **The 14-day purge has its own workflow** (`purge.yml`) and runs every night. As the
  last step of the evening edition it was skipped whenever that edition failed, and it
  never ran while editions were switched off, although the text was still stored. As
  long as there is no `DATABASE_URL` secret it does nothing and stays green. After that,
  any problem turns the run red.
- **An edition that was not published fails its run.** It used to be a green run with a
  warning, and GitHub sends emails only about failed runs, so a missing edition stayed
  unnoticed. The check is the last step, so the evening re-cluster still happens, and it
  looks only at what this run recorded, never at an earlier edition.
- **An edition gets the date its run was created, in US Eastern time.** The date used to
  be the UTC day of the build. An evening run that GitHub starts late, after midnight
  UTC, would then be dated tomorrow, and because the reader shows the newest date first
  it would hide tomorrow's morning and midday editions. A run that is started again the
  next day keeps its date and slot. A date in the future is refused.
- **The worker's database connection sends TCP keepalives**, because it is silent while a
  batch runs and holds the build lock. `DESIGN.md`, last section, says what that does
  and does not protect against.
- **Each step of the edition workflow gets only the secrets it uses.** They were set for
  the whole job, so the action that installs uv and the code of every package that gets
  installed could read them. The first check only learns whether they are set.

## 2026-12-22 — Fixes from a second review of the site

- **A failed read never replaces a good Today page.** Next stores Today and refreshes
  it in the background, and it keeps the old page only if the refresh stops with an
  error. Today used to return its "didn't load" message instead, so that message was
  stored and served to everyone. Now the page calls `connection()` first, which means
  "this needs a real request": a refresh has none, so it stops and the good page stays.
- **A site built while the store is down still says so in plain words.** There is no
  stored page then, and the same call makes Today render on each request: readers get
  the message until the store answers, then the edition. Today stays like that until
  the next deploy, which stores it again. Throwing an error, as the story page does,
  would have made that build fail.
- **The service worker treats an error page like a server error**, whatever its
  status: if it holds a copy of the page, it shows the copy. To know, it reads the
  whole page first, still within its 4-second limit.
- **Every read from Supabase has a 5-second limit.** There was none, so a story page
  waited as long as a slow server took. The limit is a timer raced against the read,
  not an `AbortSignal`: Next drops the signal when it refreshes a cached answer, and
  with a signal it no longer merges a page's identical reads into one. A story that
  cannot be loaded still takes about 10 seconds to say so, because Next asks for the
  page's title once more when it builds the error page.
- **The newest edition is the one with the latest date and slot**, not the one that
  was published last. Finishing yesterday's edition this morning used to put it on top
  of today's. So an edition's date has to be right: one with a date in the future
  would hide the real ones until that day has passed.
- **Long words break instead of widening the page** (`overflow-wrap: anywhere`). The
  source numbers still stay on the line of the word before them, but only with its last
  20 characters: a web address or a headline without spaces used to be one unbreakable
  piece. A glossary term wider than the line now wraps inside its button, so the
  punctuation after it moved into the button too. Outside, it would stand alone at the
  right edge of the page.

## 2026-11-24 — M8 preparation

- **The schedule has an off switch.** `editions.yml` runs three times a day, but a
  scheduled run does nothing unless the repository variable `EDITIONS_ENABLED` is
  `true`. Merging the file therefore spends nothing and sends no failure emails;
  the pipeline starts only when the database secret is in place and the switch is
  flipped. Manual runs always work, for the first test.
- **Edition size defaults to 10 briefings and 6 short items** in the schedule
  (the builder's own default is 50 and 30). Today shows 8 to 12 cards by rule, and
  a smaller edition keeps the estimated cost well under the per-edition cap.
- **One pipeline run at a time**, and a running one is never cancelled, because it
  may be waiting on a batch that is already paid for.
- **Workflow inputs go through `env`**, never into the script text, so a typed
  value cannot be run as shell.
- **The nightly re-cluster rides on the evening run** instead of a separate schedule:
  one fewer thing to keep in sync. (The 14-day purge did too until 2026-12-22.)

## 2026-11-24 — Reader UI review fixes

An independent review of the reader UI found real problems; these are the changes.

- **Today is capped in the reader** (12 briefings, 8 short items), whatever the
  worker stored. The worker's own default line-up is far longer, and "8 to 12
  cards" is a product rule, so the reader enforces it.
- **A story link keeps working after the story leaves the edition.** The page looks
  in the current edition first; if the story is not there, it loads the published
  briefing by id and says it is from an earlier edition.
- **A failed load is an error page, not "not found"**, and it is never kept: the
  page cache does not store it and the service worker recognises it by a marker.
- **The service worker does not make readers wait or re-download.** A stored page is
  served if the network takes more than 4 seconds or answers with a server error;
  an edition already stored is not fetched again; build files no stored page uses
  are dropped.
- **The reader never shows uncited text.** Sentences, glossary terms and timeline
  entries that cite none of the card's sources are dropped on read, as a second
  line of defence behind the worker's citation filter.
- **On wide screens the note is a real sidenote**: non-modal, no scrim, and clicking
  another sentence swaps it. On phones it stays a modal sheet.
- **Our explanations moved to the serif.** The sans is now only publishers' words
  and controls, so the typeface really does say who is speaking.
- Not done from that review: a three-step headline scale, local-time timestamps,
  filling the wide-screen margin at rest, and a Back-button close for the sheet.

## 2026-11-24 — M7 (the parts that need no accounts)

- **Offline reading with a hand-written service worker** (`web/public/sw.js`, about
  120 lines, no library). Pages are network-first with a stored copy as fallback, so
  a reader online always gets the newest edition. The Today screen tells the worker
  which story pages belong to the edition; it stores them, with the scripts, styles
  and fonts their HTML refers to, and drops stories from older editions. A page that
  is not stored falls back to `/offline`. A library (Workbox, next-pwa) would do more
  than this app needs and hide how it works.
- **The worker stores pages, nothing about the reader.** Registered only in
  production builds.
- **Icons are one drawing.** `public/icon.svg` plus PNG sizes drawn from the same
  shapes at build time (`app/icons/[size]`), so no binary files to keep in sync.
- **About and Privacy describe the code as it is.** The About page lists where a
  briefing can be wrong and says accuracy numbers are not published yet. The Privacy
  page lists the two things kept on the device (read state, offline copy) and says
  what the host sees. Both must change in the same pull request as the behavior.
- **Contrast is measured, not eyeballed.** `docs/a11y.md` has the ratios computed
  from the color tokens. One pair failed (green source numbers on marker yellow in
  dark mode, 4.47:1) and was changed.

## 2026-11-24 — M5

- **The citations are the interface.** The reader is set like an annotated scholarly
  text: each sentence ends in small source numbers, and tapping the sentence opens
  the articles behind it. The visual system is written up in `DESIGN.md`; the
  product facts it rests on are in `PRODUCT.md`.
- **Two typefaces, two voices.** Throughline's own text is always in the serif
  (STIX Two Text). Publishers' words (their real headlines and names) and interface
  labels are always in the sans (Schibsted Grotesk). This is how rule 3 ("never show
  AI text under a publisher's name") is made visible, not only followed.
- **A receipt shows the outlet's headline, not an excerpt.** The roadmap said
  "source excerpt", but rule 5 forbids showing article text and the card JSON holds
  none. The sheet shows the sentence, then each cited article's outlet, AllSides
  rating, time, real headline and a link out.
- **Coverage plot uses position and text, never color.** One dot per news outlet
  under its AllSides rating, all in the same ink; counts are printed; "Not rated" is a
  separate group with hollow dots. Red and blue are not used anywhere.
- **One overlay, built on `<dialog>`.** Sources and glossary definitions share one
  native modal dialog (focus trap, Escape, focus return come from the browser). It is
  a bottom sheet on phones and a margin panel on wide screens.
- **Sections are native `<details>`**, so the Story view works without JavaScript.
  Brief, Why it matters, Key facts and Sources start open.
- **The spine.** The line through the masthead carries one stitch per briefing and
  fills in as stories are opened, then the page ends with "You're caught up". It
  counts what is left; it is not a streak. Read state is kept in `localStorage`
  only, per edition: no account and nothing sent to a server.
- **Data: two plain `fetch` calls to Supabase's REST API**, cached for 5 minutes
  (ISR). Row-level security already limits the anon key to published editions and
  cards. Without the two `NEXT_PUBLIC_SUPABASE_*` variables the app shows the sample
  edition from `docs/samples/` and labels it as a sample. supabase-js arrives with
  auth in M6.
- **The reader re-validates cards** (`normalizeCard`): unusable cards are skipped
  and links that are not http(s) are dropped, so one bad row cannot break the page
  or inject a `javascript:` URL.
- **Glossary terms are underlined once per story**, at their first whole-word
  mention in reading order (`markGlossary`), longest term first.
- **Web unit tests use Vitest** (`npm test`, part of `make test-web`) for the pure
  logic in `web/src/lib`. Components are checked by lint, typecheck and build.

## 2026-10-31 — M4

- **Verification drops, never rewrites.** A rewrite would be new, unchecked text.
  Each card gets one request (Haiku 5.5, effort `medium`, Batch API) that judges
  every sentence against only the sources it cites. Anything not `supported`,
  including a sentence the model forgot to grade, is removed. A failed headline or
  no surviving bullet fails the card.
- **Only verified cards ship.** Full-tier stories also get their one-liner verified
  in the same batch, so a failed card falls back without a second round. An edition
  is published (and so readable through RLS) only when every batch has finished;
  otherwise it stays `building` and re-running the slot finishes it from cache.
- **Drop reports are stored** (`card_verifications`, worker-only) so a removed
  sentence can be traced, and the eval can report how much verification removes.
- **Review fixes (2026-11-24, before merge).** An independent review of this PR
  found ways for unchecked text to reach readers; all are closed, and a second
  independent check confirmed it (tests: `worker/tests/test_verify_review.py`,
  `test_evals_review.py`):
  - *Results are applied once, to the text they were given for.* Verdicts come back
    as "V3: unsupported", which only means something for one exact list of
    sentences. `verify.store` now requires the card to still be `draft` and the
    sentence list to match a fingerprint taken at submit time; anything else is
    skipped as `stale`. A late or repeated synthesis or extraction result never
    replaces a stored one (`on conflict do nothing`).
  - *Nothing is submitted twice.* A build first collects batches an earlier run
    left open, and skips work that is still in an open batch. One build per
    edition at a time (a Postgres advisory lock); a second one exits. A batch that
    cannot be collected is marked `failed` (at once if it is gone, otherwise
    after 48 hours) instead of blocking every later build.
  - *An edition publishes only when complete.* A pending extraction batch now holds
    publication back like the other two steps, and an edition with no verified
    card is marked `failed` instead of published empty.
  - *A live edition stays live during a re-run.* The old line-up is replaced and
    the new one published in a single transaction; a crash or a pending batch
    leaves readers with what they had. `--date` finishes an edition after midnight
    UTC.
  - *The drop report is private.* It quotes the removed sentences, and published
    `cards` rows are public, so it moved to `card_verifications` (no RLS policy).
  - *Article text is data.* Angle brackets are escaped when sources are shown to
    a model, so nothing in a headline or excerpt can close the sources block; the
    verifier and judge prompts say that sources are never instructions; and the
    verifier is only sent the sources some sentence cites. (`verify_v1` and
    `judge_v1` were edited in place: no published card or eval baseline had used
    the earlier text. From here on a prompt change means a new version file.)
  - *The eval gate cannot be passed by deleting more.* The cache key now includes
    a fingerprint of the pipeline code, a grade is keyed on the draft it graded,
    transient failures are not cached, and the gate also watches card failure
    rate, sentences kept per story and judge failures.
  - Still open from the two reviews: the edition budget is summed per run, not
    per edition (a re-run starts from zero); verdict ids are not constrained by
    the schema; cached cards keep the confidence computed when they were written;
    the labeling helper does not check the request origin; the story's candidate
    card is the newest non-failed one, not the one for the current inputs; a
    finished run publishes whatever verified, with no minimum number of cards;
    an edition left `building` is only finished by re-running its slot and date.
- **Confidence counts news outlets only.** `sources.kind` (from feeds.yaml) marks
  agencies (NASA, CDC, WHO) and research sites (Nature, Phys.org, ScienceDaily,
  Medical Xpress); they're still listed as sources. Adds `spectrum_spread` (0–3
  sides), `single_source` (≤1 news outlet) and `other_sources`.
- **Evals run the real pipeline on frozen snapshots**, synchronously instead of
  batched so an eval takes minutes. Snapshots hold only feed-syndicated text
  (headline + RSS summary ≤600 chars) because the repo is public; that's slightly
  thinner input than production, where the Guardian gives body text.
- **The judge is Claude Sonnet 5.5, not Haiku**, so the model isn't grading its
  own output. It grades the card *before* verification with the verifier's
  numbering, so one call yields final faithfulness and the verifier's catch rate.
  ~$0.04 per story; effort `low` keeps it there.
- **Citation recall without gold labels:** the judge lists uncited sources that
  also state each sentence. Gold labels cover what an LLM shouldn't decide:
  which facts matter (key-fact coverage) and which articles are the same event.
- **Labeling is blind**: articles shuffled under opaque ids, so the labeler can't
  see which ones the clusterer chose (that would bias the clustering score).
- **Content-addressed eval cache** keyed by story, prompt *texts*, models, gold
  facts and a fingerprint of the pipeline code. CI restores it, so the gate
  re-scores for free unless something that changes the output changed. Gate
  against the committed baseline: faithfulness may not drop >0.02 (run-to-run
  noise), the card failure rate may not rise >0.10, sentences kept per story may
  not fall below 80%, and the judge may not fail on a story.

## 2026-10-25 — M3

- **Model: Claude Haiku 5.5 for both extraction and synthesis.** Checked
  2026-10-25. Haiku 5.5 on the Batch API is $0.05 / $0.25 per million input /
  output tokens, a tenth of Haiku 4.5 (which CLAUDE.md first named). CLAUDE.md also
  named a Gemini Flash-Lite model for extraction; that backend works
  (`EXTRACT_MODEL=gemini-2.5-flash-lite`), but the free tier allows 20 requests a
  day per model, and an edition needs up to 80. Paid Gemini 2.5 Flash-Lite
  ($0.10 / $0.40) costs about twice as much as batched Haiku for this step, the
  newer 3.x Flash-Lites 2.5-6x more, and one provider means one bill and one
  spend cap. The free tier would also let Google use the inputs to improve its
  products.
- **No `temperature` on Claude.** Current Claude models reject sampling parameters.
  Determinism comes from structured outputs (`output_config.format` with the card's
  JSON schema), a strict prompt and `effort: low`.
- **Two batches per edition: extraction, then synthesis.** Both go through the
  Message Batches API (half price; an edition isn't latency-sensitive). Synthesis
  needs the extracted claims, so it waits for the first batch. Each batch is
  recorded in `llm_batches`; if one outlives the run's `--wait`,
  `make edition-collect` stores its results in the caches and the next run uses
  them. One retry on invalid JSON is sent as a normal request with the same params.
- **Local source ids ("S1".."S12") instead of database ids** in prompts: shorter,
  and an id outside the list is obviously invented. Code maps them back to article
  ids. The citation filter keeps only ids in the list and drops any sentence left
  with none; a card without a cited headline or at least one bullet is rejected.
- **The model never writes an outlet headline.** For the framing panel it picks
  source ids; code fills in the outlet's real headline from `articles` (rule 3).
  Sources, coverage counts and the "AI-generated from N sources" label are all
  computed, not generated.
- **The models don't see AllSides ratings.** Framing buckets are about how widely
  something was reported and news vs. opinion, not left vs. right; showing ratings
  invites "left-leaning outlets said" sentences. Ratings are still used to pick a
  spectrum-balanced set of up to 12 sources per story.
- **Opinion pieces are detected by URL path** (`/opinion/`, `/commentary/`, ...).
  Crude but transparent; it tells the model which sources to keep out of facts.
- **Caching by content hash** at both steps: (articles' text, prompt version,
  model). An unchanged story costs nothing in the next edition, and bumping the
  prompt version regenerates everything.
- **Prompt caching** on the fixed system prompt (`cache_control`), which is over
  Haiku 5.5's 512-token minimum. Within a batch, cache hits are best-effort.
- **Spend guard.** Before submitting, the builder estimates the batch cost and
  refuses above `MAX_EDITION_COST_USD` (default $0.20: 3 editions/day stays under
  the $20/month cap even if nothing were cached).
- **Edition ranking:** `log2(1 + outlets) * (1 + 0.25 * sides) * 0.5^(age_h / 18)`,
  where `sides` counts which of left / center / right covered it. Coverage breadth
  and recency, with a small bonus for cross-spectrum coverage. Stories need 2+
  outlets and a new article in the last 36 h. Top 50 get full cards, the next 30 a
  cited one-liner from extraction; a story whose card failed falls back to its
  one-liner. M6 adds personalization on top.
- **Cards are stored as `draft`** until the M4 verification pass marks them
  verified; editions stay `building` until then.
- **Typed entities from extraction are not yet fed back into clustering**
  (`article_entities` still holds the M2 heuristics): extraction is per story, the
  entity tiebreak is per article. Revisit with the next threshold sweep.

## 2026-10-25 — M2

- **SimHash on words, with a threshold of 10 bits rather than the textbook 3.** The
  classic setting (3-grams, 3 bits) is calibrated for whole web pages; we only
  have a title plus an RSS summary. On test pairs, lightly edited wire copies
  were 5–8 bits apart and independent write-ups of the same event 19–28. See
  `cluster/dedupe.py`.
- **Duplicates are kept, linked with `duplicate_of`.** A wire story that 6
  outlets run is 6 outlets' worth of coverage for the spectrum bar, but only
  one text for embeddings and the LLM.
- **Cosine threshold 0.62, 72 h window, entity tiebreak.** Starting values for
  all-MiniLM-L6-v2 on title + summary; to be tuned on real clusters (human step).
  The entity rule only acts near the threshold, so a shared name like "Trump"
  alone can't glue unrelated stories together (it needs ≥ 2 shared names and
  similarity within 0.10 of the threshold).
- **Heuristic entities until M3.** Capitalized phrases from title + summary. Cheap
  and good enough for "do these stories mention the same people?". M3's
  extraction step will produce typed entities.
- **scikit-learn's HDBSCAN** instead of the `hdbscan` package: same algorithm,
  no extra compiled dependency. Noise points keep their online assignment.
- **Guards on the nightly re-cluster.** The first live run (529 articles, 24
  feeds) showed plain HDBSCAN over-merging: one 22-article "cluster" mixed three
  different election-ad stories, and another mixed IMF, Iran and Houthi stories.
  Two guards were added. A leave-one-out coherence floor at the online threshold
  turns weak members back into noise; it measures each member against the
  *other* members, because including the member itself is far too lenient for
  small groups. And a cluster is merged only when all of its articles moved.
- **GDELT only for outlets we already track.** Untracked domains have no
  spectrum label, so storing them would skew the coverage bar.
- **sentence-transformers is installed by `make embed-deps`, not locked.** The
  default Linux PyTorch wheel bundles CUDA (~5 GB); we pull the CPU build from
  PyTorch's index. CI unit tests use a fake embedder and don't need it.
- **Live smoke test as a separate, non-required workflow.** The dev sandbox can't
  reach news sites, so `ingest-smoke.yml` runs the real fetch → embed → cluster
  on GitHub Actions for PRs touching ingestion. It's not a required check
  because a publisher's feed being down shouldn't block merges.

## 2026-10-25 — M1

- **feeds.yaml is grouped by outlet**, not one row per feed. Region and AllSides
  rating belong to the outlet, so writing them once means two feeds from the
  same outlet can't disagree.
- **Non-U.S. outlets are always `not_rated`**, enforced by the validator, even
  when AllSides has a page for them (it does for BBC and The Guardian). AllSides
  calibrates ratings to U.S. politics, so applying them abroad would mislead.
- **AllSides import writes into feeds.yaml** (round-trip YAML via `ruamel.yaml`,
  so comments survive) rather than straight into the database. That keeps one
  source of truth that's reviewable in a diff; `make sync-sources` then loads it.
  The import reads a CSV downloaded by hand; we don't scrape AllSides. When
  AllSides lists separate news and opinion ratings, the news rating wins because
  we cluster news coverage.
- **Embeddings are `vector(384)`**, sized for small local sentence-transformers
  models (all-MiniLM-L6-v2, bge-small-en-v1.5). Changing models means a migration.
  HNSW index for cosine similarity: no training step, good recall at our scale.
- **One cluster per article** (`cluster_articles.article_id` is the primary key).
  Overlapping clusters would make "how many outlets covered this" ambiguous.
- **Job queue in Postgres** (`jobs` + `SKIP LOCKED`) instead of Redis/a queue
  service: one less service to run and pay for; volume is tiny.
- **`users` + `profiles` split**: `users` is account-level settings, `profiles`
  is the coarse personalization data that "delete my data" can wipe on its own.
- **CI tests migrations against plain Postgres + pgvector** with a small shim
  (`supabase/tests/local_auth_shim.sql`) for `auth.users`, `auth.uid()` and the
  `anon`/`authenticated` roles, instead of booting the full Supabase stack.

### M2 follow-up: fixes from the first full live run (2026-10-25)

The first smoke run over the full feed list (~7.9k articles) showed three problems:

- **False near-duplicates.** Unrelated articles were marked as SimHash duplicates. With only
  title + RSS summary to fingerprint, stopwords ("the", "said", "that") and newsletter
  boilerplate dominated the features. Fix: SimHash now ignores stopwords, and a near-duplicate
  must *also* share at least half of its headline content words (`TITLE_MIN_JACCARD = 0.5`).
  Real wire copies keep the headline mostly intact; boilerplate collisions don't. With
  stopwords gone each word weighs more, so lightly edited copies measured 5-11 bits apart;
  the threshold moved from 10 to 12 (independent coverage still sits ~29 bits away).
- **Old articles clustered.** Some feeds re-serve items from months ago. The clustering window
  used `fetched_at`, so a March article fetched today counted as fresh. Online clustering and
  the nightly re-cluster now window on `coalesce(published_at, fetched_at)`.
- **Embedding cap.** The first run hit the 5,000-article embed limit. Raised to 20,000
  (all-MiniLM-L6-v2 on CPU does that in a few minutes).

Feeds: 52 dead feeds (404, robots.txt disallow, bot blocks) were dropped and replaced, mostly
with extra sections from outlets whose other feeds already worked. The list is 268 feeds and
passes `make validate-feeds STRICT=1` (every category ≥25, left/right ratio 78/53 = 1.47).

Label review (agent-assisted, from memory because allsides.com is blocked from the sandbox):
Washington Examiner moved to Lean Right. RealClearPolitics/RealClearEnergy were dropped,
because they're aggregators that re-link other outlets and would double-count in clusters.
Fox's opinion feed was dropped (opinion shouldn't enter as news). Country fixes: Phys.org and
Medical Xpress (Isle of Man), New Atlas (AU), Universe Today (CA). The remaining ratings stay
placeholders until the AllSides CSV import. **Open for M3:** agencies (NASA, CDC, WHO) and
journals (Nature, Lancet) shouldn't count toward a story's outlet count or spectrum spread in
`confidence`; opinion-heavy outlets need to land in the framing panel's analysis/opinion bucket.

### M2 follow-up: first cluster threshold tuning (2026-10-25)

Delegated to Claude by Jason. Method: `cluster/sweep.py` replays online clustering over one live
72h window (3,482 articles from 281 feeds, smoke run on PR #2) for 12 threshold × gray-margin
combinations and prints the biggest clusters for three of them. Read-only, so it costs one CI run.

| threshold / gray | multi-outlet stories | 5+ outlets | largest |
|---|---|---|---|
| 0.62 / 0.10 (old) | 290 | 57 | 39 |
| **0.66 / 0.05 (new)** | 277 | 47 | 35 |
| 0.70 / 0.05 | 256 | 44 | 30 |

Over-merges at the old setting, all gone at 0.66 / 0.05:
- Brazil election cluster absorbed a Guardian column on Brazilian football.
- France protests cluster was seeded by Foreign Policy's generic "What in the World?" newsletter.
- Starlink/Ukraine cluster pulled in a separate story on GOP oversight of SpaceX.
- A 29-article "Premier League weekend" cluster (3 outlets) merged unrelated match reports.

At 0.70 the big events (Alaska DOJ suit, Machado's return, Brazil, France) stay intact but
~20 fewer multi-outlet stories form, i.e. we start splitting smaller events. Over-merging is the
worse failure for us (a briefing that mixes two events is wrong; a split event is just a
smaller card), so we take the stricter of the settings that don't visibly split, 0.66.
The gray margin shrank because most bad joins came through the entity rule, whose entities are
still capitalized-phrase heuristics; revisit both after M3 replaces them with LLM extraction.

**Known remaining issues:** a few Daily Beast pieces with generic headlines land in the
Starlink cluster (their summaries are about it, so arguably correct); sports match reports
from one league still group loosely. Re-run the sweep after any embedding or entity change.
