import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { searxSearch, scoreByPreferredDomains, SearxItem } from "../../../lib/searx";
import { braveSearch, tavilySearch, UnifiedSearchSource } from "../../../lib/searchProviders";

export const runtime = "nodejs";

const BodySchema = z.object({
  query: z.string().min(1),
  maxResults: z.number().int().min(1).max(50).optional(),
  biasToPreferred: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const started = Date.now();
  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await req.json());
  } catch (e: any) {
    return NextResponse.json({ error: "Invalid body", details: e?.message }, { status: 400 });
  }

  const { query, maxResults = 20, biasToPreferred = true } = body;
  const limit = Math.max(1, Math.min(maxResults, 50));
  const fetchLimit = Math.min(limit * 2, 50);

  const [searxRaw, tavilyRaw, braveRaw] = await Promise.all([
    safeProvider(() => searxSearch(query, { limit: fetchLimit, biasToPreferred })),
    safeProvider(() => tavilySearch(query, Math.min(fetchLimit, 40))),
    safeProvider(() => braveSearch(query, fetchLimit)),
  ]);

  const searxList = (searxRaw ?? []).map((item: SearxItem) => ({
    title: item.title,
    url: item.url,
    content: item.content,
    engine: "searx",
    score: scoreByPreferredDomains(item.url),
  }));

  const tavilyList = (tavilyRaw ?? []).map((item) => ({
    ...item,
    engine: "tavily",
    score: item.score ?? scoreByPreferredDomains(item.url),
  }));

  const braveList = (braveRaw ?? []).map((item) => ({
    ...item,
    engine: "brave",
    score: item.score ?? scoreByPreferredDomains(item.url),
  }));

  const providers: UnifiedSearchSource[][] = [searxList, tavilyList, braveList].map((list) =>
    biasToPreferred ? [...list].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)) : list
  );

  const seen: Record<string, true> = {};
  const result: UnifiedSearchSource[] = [];
  const quotas = providers.map((list) => Math.min(Math.ceil(limit / providers.length), list.length));

  const pushIfNew = (item: UnifiedSearchSource) => {
    const key = item.url.trim();
    if (seen[key]) return false;
    seen[key] = true;
    result.push(item);
    return true;
  };

  // First pass: satisfy per-provider quotas.
  providers.forEach((list, idx) => {
    let taken = 0;
    for (const item of list) {
      if (result.length >= limit) break;
      if (taken >= quotas[idx]) break;
      if (pushIfNew(item)) taken += 1;
    }
  });

  // Second pass: fill remaining slots with best remaining results.
  if (result.length < limit) {
    const leftovers = providers.flat().filter((item) => !seen[item.url.trim()]);
    leftovers.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    for (const item of leftovers) {
      if (result.length >= limit) break;
      pushIfNew(item);
    }
  }

  const sanitized = result.slice(0, limit).map(({ score, ...rest }) => rest);
  return NextResponse.json({ query, sources: sanitized, tookMs: Date.now() - started });
}

async function safeProvider<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (err) {
    console.error("Search provider failed:", err);
    return null;
  }
}
