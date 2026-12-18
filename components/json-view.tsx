import { tryFormatJson } from "@/lib/utils";

interface JsonViewProps {
  raw: string;
}

// Tokenizes formatted JSON text and wraps pieces in spans with token classes.
// Regex covers: strings (incl. keys), numbers, booleans/null, punctuation.
function highlight(json: string): string {
  const escaped = json
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const pattern =
    /("(\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?([eE][+-]?\d+)?)/g;

  return escaped.replace(pattern, (match) => {
    if (/^"/.test(match)) {
      if (/:$/.test(match)) {
        return `<span class="text-json-key">${match}</span>`;
      }
      return `<span class="text-success">${match}</span>`;
    }
    if (/true|false/.test(match)) {
      return `<span class="text-redirect">${match}</span>`;
    }
    if (/null/.test(match)) {
      return `<span class="text-fg-dim">${match}</span>`;
    }
    return `<span class="text-info">${match}</span>`;
  });
}

export function JsonView({ raw }: JsonViewProps) {
  const { formatted, isJson } = tryFormatJson(raw);

  if (raw.trim() === "") {
    return <p className="font-mono text-xs text-fg-dim italic">No body</p>;
  }

  if (!isJson) {
    return (
      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-fg">
        {formatted}
      </pre>
    );
  }

  return (
    <pre
      className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed"
      dangerouslySetInnerHTML={{ __html: highlight(formatted) }}
    />
  );
}
