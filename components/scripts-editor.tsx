"use client";

interface ScriptsEditorProps {
  preRequestScript: string;
  testScript: string;
  onChangePreRequest: (v: string) => void;
  onChangeTest: (v: string) => void;
  /** Set when the local assistant (Ollama) is available and a response exists to generate tests from. */
  onGenerateTests?: () => void;
  generating?: boolean;
}

export function ScriptsEditor({
  preRequestScript,
  testScript,
  onChangePreRequest,
  onChangeTest,
  onGenerateTests,
  generating,
}: ScriptsEditorProps) {
  return (
    <div className="w-full space-y-3 py-1">
      <p className="rounded-md border border-border bg-surface-2 px-3 py-2 font-mono text-[11px] leading-relaxed text-fg-dim">
        Scripts run in an isolated Web Worker (no DOM, storage or network; 3s
        limit). Both:{" "}
        <code className="text-json-key">env.get/set/unset(key)</code>,{" "}
        <code className="text-json-key">console.log()</code>. Values set with{" "}
        <code className="text-json-key">env.set()</code> in a test script chain
        into later requests. Test:{" "}
        <code className="text-json-key">
          response.status / body / headers / json() / header(name)
        </code>
        , <code className="text-json-key">test(&quot;desc&quot;, fn)</code>,{" "}
        <code className="text-json-key">
          expect(x).toBe / toEqual / toContain / toMatch / toHaveProperty /
          toHaveLength / toBeOneOf / toMatchSchema(schema)
        </code>{" "}
        and <code className="text-json-key">.not</code>. Dynamic variables:{" "}
        <code className="text-json-key">
          {"{{$uuid}} {{$timestamp}} {{$randomInt}}"}
        </code>
        .
      </p>
      <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-1.5">
          <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
            Pre-request script
          </label>
          <textarea
            value={preRequestScript}
            onChange={(e) => onChangePreRequest(e.target.value)}
            spellCheck={false}
            placeholder="// runs before the request is sent&#10;env.set('timestamp', Date.now())"
            className="h-40 w-full resize-y rounded-md border border-border bg-surface-1 px-3 py-2.5 font-mono text-xs leading-relaxed text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="font-mono text-[11px] uppercase tracking-wider text-fg-dim">
              Test script
            </label>
            {onGenerateTests && (
              <button
                type="button"
                onClick={onGenerateTests}
                disabled={generating}
                className="font-mono text-[11px] text-fg-muted hover:text-success disabled:opacity-50"
              >
                {generating ? "Generating…" : "Generate with local LLM"}
              </button>
            )}
          </div>
          <textarea
            value={testScript}
            onChange={(e) => onChangeTest(e.target.value)}
            spellCheck={false}
            placeholder={
              '// runs after the response arrives\ntest("status is 200", () => {\n  expect(response.status).toBe(200)\n})'
            }
            className="h-40 w-full resize-y rounded-md border border-border bg-surface-1 px-3 py-2.5 font-mono text-xs leading-relaxed text-fg placeholder:text-fg-dim focus:border-info focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
