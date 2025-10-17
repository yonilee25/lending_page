import { NextRequest } from "next/server";
import { ANALYST_SYSTEM_PROMPT } from "../../../lib/prompt";
export const runtime = "nodejs";

type Msg = { role: "system" | "user" | "assistant"; content: string };

async function streamFromOllama(messages: Msg[]) {
  const url = process.env.OLLAMA_URL || "http://localhost:11434";
  const model = process.env.OLLAMA_MODEL || "llama3:8b-instruct";

  const res = await fetch(`${url}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: true, options: { temperature: 0.3, num_ctx: 8192 }, messages }),
  });
  if (!res.ok || !res.body) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
            if (!line) continue;
            try {
              const json = JSON.parse(line);                 // Ollama streams JSON per line
              const chunk = json?.message?.content;
              if (chunk) controller.enqueue(new TextEncoder().encode(chunk));
              if (json?.done) { controller.close(); return; }
            } catch {}
          }
        }
      } catch (e) { controller.error(e); return; }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

async function streamFromLlamaCpp(messages: Msg[]) {
  const url = process.env.LLAMA_CPP_URL;
  if (!url) throw new Error("LLAMA_CPP_URL not set");
  const res = await fetch(`${url}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "local", messages, temperature: 0.3, stream: true }),
  });
  if (!res.ok || !res.body) throw new Error(`llama.cpp error ${res.status}: ${await res.text()}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, idx).trim(); buf = buf.slice(idx + 1);
            if (!line || !line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") { controller.close(); return; }
            try {
              const json = JSON.parse(payload);
              const piece = json?.choices?.[0]?.delta?.content;
              if (piece) controller.enqueue(new TextEncoder().encode(piece));
            } catch {}
          }
        }
      } catch (e) { controller.error(e); return; }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export async function POST(req: NextRequest) {
  const { query, corpus } = (await req.json()) as {
    query: string;
    corpus: Array<{ rank: number; title: string; url: string; engine: string; snippet: string }>;
  };
  if (!query || !Array.isArray(corpus)) return new Response("Invalid body", { status: 400 });

  const userMessage =
    `Target Person: ${query}\n\n` +
    `Search Corpus (JSON):\n${JSON.stringify(corpus, null, 2)}\n\n` +
    `Instruction: Using ONLY the information above, synthesize a psychoanalytical profile in EXACTLY the structure defined by the system prompt.\n` +
    `Use bullet points where appropriate and keep to the requested word counts.`;

  const messages: Msg[] = [
    { role: "system", content: ANALYST_SYSTEM_PROMPT },
    { role: "user", content: userMessage },
  ];

  try { return await streamFromOllama(messages); }
  catch (e) {
    if (process.env.LLAMA_CPP_URL) return await streamFromLlamaCpp(messages);
    throw e;
  }
}
