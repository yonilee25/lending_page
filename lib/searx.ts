import { z } from "zod";

const Result = z.object({
  title: z.string().optional(),
  url: z.string(),
  content: z.string().optional(),
  engine: z.string().optional(),
});
const SearxResponse = z.object({ results: z.array(Result) });
export type SearxItem = z.infer<typeof Result>;

export const PREFERRED_DOMAINS = [
  "arstechnica.com","axios.com","benzinga.com","bloomberg.com","bsky.app",
  "businessinsider.com","businesswire.com","cision.com","crunchbase.com","sec.gov",
  "facebook.com","ft.com","forbes.com","fortune.com","investors.com","instagram.com",
  "linkedin.com","marketwatch.com","mastodon.social","morningstar.com",
  "muckrack.com","newswire.com","pitchbook.com","prweb.com","quora.com",
  "reddit.com","reuters.com","spglobal.com","seekingalpha.com","snapchat.com",
  "techcrunch.com","economist.com","theverge.com","wsj.com","threads.net",
  "tiktok.com","venturebeat.com","wired.com","wikipedia.org","twitter.com",
  "finance.yahoo.com","youtube.com","zdnet.com",
];

function buildQuery(q: string, biasToPreferred: boolean) {
  if (!biasToPreferred) return q;
  const siteClause = PREFERRED_DOMAINS.map((d) => `site:${d}`).join(" OR ");
  return `${q} (${siteClause})`;
}

export function scoreByPreferredDomains(url: string) {
  try {
    const host = new URL(url).host.replace(/^www\./, "");
    return PREFERRED_DOMAINS.includes(host) ? 1 : 0;
  } catch {
    return 0;
  }
}

export async function searxSearch(
  query: string,
  opts?: { limit?: number; biasToPreferred?: boolean }
) {
  const base = process.env.SEARXNG_URL || "http://localhost:8089";
  const limit = opts?.limit ?? 20;
  const bias = !!opts?.biasToPreferred;

  const results: SearxItem[] = [];
  const seen: Record<string, true> = {};
  const perPage = 10;
  const maxPages = Math.max(1, Math.ceil(limit / perPage));

  for (let page = 1; page <= maxPages && results.length < limit; page += 1) {
    const url = new URL(base + "/search");
    url.searchParams.set("q", buildQuery(query, bias));
    url.searchParams.set("format", "json");
    url.searchParams.set("categories", "general");
    url.searchParams.set("language", "en-US");
    url.searchParams.set("safe", "0");
    url.searchParams.set("pageno", String(page));
    url.searchParams.set("results_on_page", String(Math.min(20, limit * 2)));

    const res = await fetch(url.toString(), {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      cache: "no-store" as RequestCache,
    });
    if (!res.ok) throw new Error(`SearXNG error ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const parsed = SearxResponse.safeParse(data);
    if (!parsed.success) throw new Error(`Unexpected SearXNG response shape`);

    let added = 0;
    for (const item of parsed.data.results) {
      if (!item.url || seen[item.url]) continue;
      seen[item.url] = true;
      results.push(item);
      added += 1;
      if (results.length >= limit) break;
    }
    if (added === 0) break;
  }

  results.sort((a, b) => scoreByPreferredDomains(b.url) - scoreByPreferredDomains(a.url));
  return results.slice(0, limit);
}
