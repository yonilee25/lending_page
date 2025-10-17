import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { searxSearch } from "../../../lib/searx";
import { ANALYST_SYSTEM_PROMPT } from "../../../lib/prompt";
import { analyzeWithLocalLLM } from "../../../lib/llm";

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

  // === Research Agent (SearXNG) ===
  const sources = await searxSearch(query, { limit: maxResults, biasToPreferred });

  // compact corpus for LLM
  const corpus = sources.map((s, idx) => ({
    rank: idx + 1,
    title: s.title || "",
    url: s.url,
    engine: s.engine || "",
    snippet: s.content || "",
  }));

  // === Analyst Agent (Local Llama) ===
  const userMessage = [
    `Target Person: ${query}`,
    ``,
    `Search Corpus (JSON):`,
    JSON.stringify(corpus, null, 2),
    ``,
    `Instruction: Using ONLY the information above, synthesize a psychoanalytical profile in EXACTLY the structure defined by the system prompt.`,
    `Use bullet points where appropriate and keep to the requested word counts.`,
  ].join("\n");

  const analysis = await analyzeWithLocalLLM([
    { role: "system", content: ANALYST_SYSTEM_PROMPT },
    { role: "user", content: userMessage },
  ]);

  const tookMs = Date.now() - started;
  return NextResponse.json({ query, sources, analysis, tookMs });
}
