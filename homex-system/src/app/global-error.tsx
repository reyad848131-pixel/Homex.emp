"use client";

import { useEffect, useState } from "react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // This is the root error boundary — it renders its own <html> OUTSIDE the
  // i18n provider, so it can't use the translation hook. Read the saved locale
  // directly; default to Arabic until mounted to avoid a hydration mismatch.
  const [en, setEn] = useState(false);
  useEffect(() => {
    try { setEn(localStorage.getItem("locale") === "en"); } catch { /* ignore */ }
  }, []);
  const L = (ar: string, enText: string) => (en ? enText : ar);

  return (
    <html dir={en ? "ltr" : "rtl"} lang={en ? "en" : "ar"}>
      <body
        style={{
          margin: 0,
          fontFamily: "system-ui, sans-serif",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#fafafa",
          padding: "1rem",
        }}
      >
        <div style={{ textAlign: "center", maxWidth: "400px" }}>
          <div style={{ fontSize: "3.5rem", marginBottom: "1rem" }}>⚠️</div>
          <h2
            style={{
              fontSize: "1.25rem",
              fontWeight: 700,
              color: "#171717",
              marginBottom: "0.5rem",
            }}
          >
            {L("حدث خطأ غير متوقع", "Something went wrong")}
          </h2>
          <p style={{ color: "#666", marginBottom: "1.5rem" }}>
            {L("عذراً، حدث خطأ في النظام. يرجى إعادة تحميل الصفحة.", "Sorry, a system error occurred. Please reload the page.")}
          </p>
          <button
            onClick={reset}
            style={{
              backgroundColor: "#171717",
              color: "#fff",
              border: "none",
              padding: "0.625rem 1.5rem",
              borderRadius: "0.5rem",
              fontWeight: 600,
              cursor: "pointer",
              fontSize: "0.875rem",
            }}
          >
            {L("إعادة المحاولة", "Try again")}
          </button>
        </div>
      </body>
    </html>
  );
}
