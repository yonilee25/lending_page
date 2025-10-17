import { z } from "zod";
import { scoreByPreferredDomains } from "./searx";

const TavilyResponse = z.object({
  results: z.array(
    z.object({
      title: z.string().optional(),
      url: z.string(),
      content: z.string().optional(),
    })
  ),
});

const BraveResponse = z.object({
  web: z
    .object({
      results: z.array(
        z.object({
          title: z.string().optional(),
          url: z.string(),
          description: z.string().optional(),
        })
      ),
    })
    .optional(),
});

export type UnifiedSearchSource = {
  title?: string;
  url: string;
  content?: string;
  engine?: string;
  score?: number;
};

function withScore(entry: UnifiedSearchSource): UnifiedSearchSource {
  return {
    ...entry,
    score: scoreByPreferredDomains(entry.url),
  };
}

export async function tavilySearch(query: string, limit: number): Promise<UnifiedSearchSource[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return [];

  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tavily-API-Key": apiKey,
    },
    body: JSON.stringify({
      query,
      search_depth: "advanced",
      max_results: Math.min(limit, 20),
      include_answer: false,
      include_images: false,
      include_raw_content: false,
    }),
  });

  if (!res.ok) throw new Error(`Tavily error ${res.status}: ${await res.text()}`);

  const json = await res.json();
  const parsed = TavilyResponse.safeParse(json);
  if (!parsed.success) throw new Error("Unexpected Tavily response shape");

  return parsed.data.results.slice(0, limit).map((item) =>
    withScore({
      title: item.title,
      url: item.url,
      content: item.content,
      engine: "tavily",
    })
  );
}

export async function braveSearch(query: string, limit: number): Promise<UnifiedSearchSource[]> {
  const apiKey = process.env.BRAVE_API_KEY;
  if (!apiKey) return [];

  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(Math.min(limit, 20)));

  const res = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "X-Subscription-Token": apiKey,
    },
  });

  if (!res.ok) throw new Error(`Brave error ${res.status}: ${await res.text()}`);

  const json = await res.json();
  const parsed = BraveResponse.safeParse(json);
  if (!parsed.success) throw new Error("Unexpected Brave response shape");

  const results = parsed.data.web?.results ?? [];
  const seen: Record<string, true> = {};
  const unique = results.filter((item) => {
    if (!item.url || seen[item.url]) return false;
    seen[item.url] = true;
    return true;
  });

  return unique.slice(0, limit).map((item) =>
    withScore({
      title: item.title,
      url: item.url,
      content: item.description,
      engine: "brave",
    })
  );
}
