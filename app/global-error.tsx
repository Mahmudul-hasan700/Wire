"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ background: "#0b0d0e", color: "#d7dde0", fontFamily: "ui-monospace, monospace", display: "grid", placeItems: "center", height: "100vh", margin: 0 }}>
        <div style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: 18 }}>Wire failed to load</h1>
          <p style={{ fontSize: 12, opacity: 0.7 }}>Your data is stored locally and is safe.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "6px 12px", cursor: "pointer" }}>Reload</button>
        </div>
      </body>
    </html>
  );
}
