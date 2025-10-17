export async function analyzeWithLocalLLM(
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>
) {
  const ollamaUrl = process.env.OLLAMA_URL || "http://localhost:11434";
  const ollamaModel = process.env.OLLAMA_MODEL || "llama3:8b-instruct";
  const llamaCppUrl = process.env.LLAMA_CPP_URL;

  // Try Ollama
  try {
    const res = await fetch(`${ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: ollamaModel,
        messages,
        options: { temperature: 0.3, num_ctx: 8192 },
        stream: false,
      }),
      cache: "no-store" as RequestCache,
    });
    if (!res.ok) throw new Error(`Ollama returned ${res.status}`);
    const data = await res.json();
    if (data?.message?.content) return data.message.content as string;
    if (Array.isArray(data?.messages)) {
      const last = data.messages[data.messages.length - 1];
      if (last?.content) return last.content as string;
    }
    if (typeof data === "string") return data;
    return JSON.stringify(data);
  } catch (err) {
    if (!llamaCppUrl) throw err;
  }

  // Fallback: llama.cpp (OpenAI-compatible)
  if (llamaCppUrl) {
    const res2 = await fetch(`${llamaCppUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "local", messages, temperature: 0.3 }),
      cache: "no-store" as RequestCache,
    });
    if (!res2.ok) throw new Error(`llama.cpp error ${res2.status}: ${await res2.text()}`);
    const data2 = await res2.json();
    const content = data2?.choices?.[0]?.message?.content;
    if (!content) throw new Error("llama.cpp returned no content");
    return content as string;
  }

  throw new Error("No local LLM endpoint available. Set OLLAMA_URL or LLAMA_CPP_URL.");
}
