export function downloadBlob(
  filename: string,
  data: BlobPart,
  mime = "application/octet-stream",
) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const EXT: [RegExp, string][] = [
  [/json/, "json"],
  [/html/, "html"],
  [/xml/, "xml"],
  [/png/, "png"],
  [/jpe?g/, "jpg"],
  [/gif/, "gif"],
  [/webp/, "webp"],
  [/svg/, "svg"],
  [/pdf/, "pdf"],
  [/zip/, "zip"],
  [/csv/, "csv"],
  [/javascript/, "js"],
  [/css/, "css"],
  [/plain/, "txt"],
];

export function guessFilename(url: string, contentType = ""): string {
  let base = "response";
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop();
    if (last) base = last;
  } catch {
    /* keep default */
  }
  if (/\.[a-z0-9]{1,5}$/i.test(base)) return base;
  const ext = EXT.find(([re]) => re.test(contentType))?.[1];
  return ext ? `${base}.${ext}` : base;
}
