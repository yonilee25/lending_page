"use client";
import { useState, useRef, type CSSProperties } from "react";
import ReactMarkdown from "react-markdown";

type SearchSource = { title?: string; url: string; content?: string; engine?: string };
type ResearchResponse = { query: string; sources: SearchSource[]; tookMs: number };

type AbortHandle = AbortController | null;

export default function LandingPage() {
  const mainStyle: CSSProperties = {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#05090c",
    color: "#ffffff",
    padding: "3rem 1.5rem",
  };
  const cardStyle: CSSProperties = {
    width: "100%",
    maxWidth: "900px",
    borderRadius: "30px",
    border: "1px solid rgba(255,255,255,0.1)",
    background: "#0b0f12",
    padding: "2.5rem",
    boxShadow: "0 30px 60px rgba(0,0,0,0.35)",
  };
  const panelStyle: CSSProperties = {
    borderRadius: "24px",
    border: "1px solid rgba(255,255,255,0.1)",
    background: "#080d11",
    padding: "1.5rem",
  };
  const subtleText: CSSProperties = { color: "rgba(255,255,255,0.65)" };
  const controlsRow: CSSProperties = {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.75rem",
    alignItems: "center",
    justifyContent: "center",
  };
  const inputField: CSSProperties = {
    flex: "1 1 260px",
    width: "100%",
    borderRadius: "18px",
    padding: "0.75rem 1rem",
    background: "transparent",
    border: "1px solid rgba(255,255,255,0.2)",
    color: "#fff",
    outline: "none",
  };
  const primaryButton: CSSProperties = {
    borderRadius: "18px",
    padding: "0.75rem 1.5rem",
    fontWeight: 600,
    height: "3rem",
    border: "1px solid rgba(99,179,237,0.8)",
    background: "rgba(37, 99, 235, 0.15)",
    color: "#fff",
    cursor: "pointer",
    transition: "transform 0.2s ease, box-shadow 0.2s ease",
  };
  const secondaryButton: CSSProperties = {
    borderRadius: "18px",
    padding: "0.75rem 1.5rem",
    fontWeight: 600,
    height: "3rem",
    border: "1px solid rgba(255,255,255,0.2)",
    background: "transparent",
    color: "#fff",
    cursor: "pointer",
  };

  const [name, setName] = useState("Bill Gates");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState<SearchSource[]>([]);
  const [tookMs, setTookMs] = useState<number | null>(null);
  const [bias, setBias] = useState(true);
  const [maxResults, setMaxResults] = useState(40);
  const [analysis, setAnalysis] = useState("");
  const controllerRef = useRef<AbortHandle>(null);

  const buildCorpus = (input: SearchSource[]) =>
    input.map((s, idx) => ({
      rank: idx + 1,
      title: s.title || "",
      url: s.url,
      engine: s.engine || "",
      snippet: s.content || "",
    }));

  const doResearch = async () => {
    const res = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: name.trim(), biasToPreferred: bias, maxResults }),
    });
    if (!res.ok) throw new Error(await res.text());
    const json = (await res.json()) as ResearchResponse;
    setSources(json.sources);
    setTookMs(json.tookMs);
    return json.sources;
  };

  const doAnalyzeStream = async (corpusSources: SearchSource[]) => {
    controllerRef.current = new AbortController();
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: name.trim(), corpus: buildCorpus(corpusSources) }),
      signal: controllerRef.current.signal,
    });
    if (!res.ok || !res.body) throw new Error(await res.text());

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    setAnalysis("");
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      setAnalysis((prev) => prev + decoder.decode(value, { stream: true }));
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    setAnalysis("");
    setSources([]);
    setTookMs(null);

    try {
      const latestSources = await doResearch();
      await doAnalyzeStream(latestSources);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
    } finally {
      setBusy(false);
      controllerRef.current = null;
    }
  };

  const cancel = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusy(false);
  };

  return (
    <main style={mainStyle}>
      <section style={{ ...cardStyle, display: "grid", gap: "2rem" }}>
        <header style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: "2.5rem", fontWeight: 800, marginBottom: "0.5rem" }}>SOCINT - Search & Psychoanalyze</h1>
          <p style={subtleText}>Two-agent flow: Research (SearXNG) to Analyze (Llama, streaming).</p>
        </header>

        <div style={panelStyle}>
          <div style={controlsRow}>
            <input
              style={inputField}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Bill Gates"
              onKeyDown={(e) => {
                if (e.key === "Enter") run();
              }}
            />
            <button
              style={{
                ...primaryButton,
                cursor: busy || !name.trim() ? "not-allowed" : "pointer",
                opacity: busy || !name.trim() ? 0.5 : 1,
                boxShadow: busy || !name.trim() ? "none" : "0 8px 20px rgba(37,99,235,0.35)",
              }}
              onClick={run}
              disabled={busy || !name.trim()}
            >
              {busy ? "Working." : "Analyze"}
            </button>
            <button
              style={{
                ...secondaryButton,
                cursor: busy ? "pointer" : "not-allowed",
                opacity: busy ? 1 : 0.4,
              }}
              onClick={cancel}
              disabled={!busy}
              title="Cancel streaming"
            >
              Cancel
            </button>
          </div>
          <div
            style={{
              marginTop: "1rem",
              display: "flex",
              flexWrap: "wrap",
              gap: "1rem",
              justifyContent: "center",
              fontSize: "0.9rem",
              color: "rgba(255,255,255,0.75)",
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <input type="checkbox" checked={bias} onChange={(e) => setBias(e.target.checked)} /> Bias search to preferred sources
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              Max results:
              <input
                style={{
                  width: "5rem",
                  borderRadius: "12px",
                  border: "1px solid rgba(255,255,255,0.2)",
                  background: "transparent",
                  padding: "0.35rem 0.75rem",
                  color: "#fff",
                  outline: "none",
                }}
                type="number"
                min={1}
                max={50}
                value={maxResults}
                onChange={(e) => setMaxResults(parseInt(e.target.value || "20", 10))}
              />
            </label>
          </div>
        </div>

        {error && (
          <div
            style={{
              borderRadius: "22px",
              border: "1px solid rgba(248,113,113,0.35)",
              background: "rgba(127,29,29,0.35)",
              padding: "1.25rem",
              color: "#fecaca",
            }}
          >
            <div className="font-semibold mb-1">Error</div>
            <div className="text-sm">{error}</div>
          </div>
        )}

        {!!sources.length && (
          <div style={{ display: "grid", gap: "1rem" }}>
            <p style={{ ...subtleText, textAlign: "center", fontSize: "0.95rem" }}>
              {`Found ${sources.length} sources${tookMs !== null ? ` in ${Math.round(tookMs)}ms` : ""}.`}
            </p>
            <div style={{ display: "grid", gap: "1rem", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
              {sources.map((s, i) => {
                let host = s.url;
                try {
                  host = new URL(s.url).host.replace(/^www\./, "");
                } catch {}
                return (
                  <article
                    key={s.url + i}
                    style={{
                      borderRadius: "20px",
                      border: "1px solid rgba(255,255,255,0.1)",
                      background: "#080d11",
                      padding: "1.25rem",
                    }}
                  >
                    <div style={{ ...subtleText, fontSize: "0.9rem" }}>
                      #{i + 1} - {host}
                      {s.engine ? ` | ${s.engine}` : ""}
                    </div>
                    <a
                      style={{
                        display: "block",
                        marginTop: "0.5rem",
                        fontSize: "1.1rem",
                        fontWeight: 600,
                        color: "#93c5fd",
                        textDecoration: "none",
                      }}
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {s.title || s.url}
                    </a>
                    {s.content && (
                      <p style={{ marginTop: "0.65rem", fontSize: "0.9rem", color: "rgba(255,255,255,0.75)" }}>{s.content}</p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}

        <div style={panelStyle}>
          <div style={{ marginBottom: "1rem", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 600 }}>Analysis (streaming)</h2>
            <button
              style={{
                borderRadius: "14px",
                border: "1px solid rgba(99,179,237,0.8)",
                padding: "0.5rem 1rem",
                background: "transparent",
                color: "#fff",
                cursor: analysis ? "pointer" : "not-allowed",
                opacity: analysis ? 1 : 0.5,
              }}
              onClick={() => navigator.clipboard.writeText(analysis)}
              disabled={!analysis}
            >
              Copy
            </button>
          </div>
          <article
            style={{
              minHeight: "200px",
              whiteSpace: "pre-wrap",
              color: "rgba(255,255,255,0.8)",
              fontSize: "0.95rem",
            }}
          >
            <ReactMarkdown>{analysis || (busy ? "*Waiting for model output.*" : "*No output yet.*")}</ReactMarkdown>
          </article>
        </div>
      </section>
    </main>
  );
}
