"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/**
 * Last resort: replaces the whole page when the root layout itself crashes. It cannot use the
 * app's styles or components (they may be what broke), so it is plain HTML with inline styles.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, "app/global-error", error.digest);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000000",
          color: "#FFFFFF",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
        }}
      >
        <main style={{ maxWidth: 480, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: "0 0 12px" }}>Something went wrong</h1>
          <p style={{ margin: "0 0 16px", lineHeight: 1.5, color: "#8E8E8E" }}>
            Synkrave hit an unexpected problem. Try again. If it keeps happening, email support@synkrave.com.
          </p>
          {error.digest !== undefined && <p style={{ margin: "0 0 16px", fontSize: 12, color: "#8E8E8E" }}>Reference: {error.digest}</p>}
          <button
            type="button"
            onClick={reset}
            style={{ height: 44, padding: "0 24px", borderRadius: 10, border: 0, fontSize: 16, fontWeight: 600, cursor: "pointer" }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
