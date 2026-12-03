import { useEffect, useState } from "react";
import { runDiagnostics, reportToText, type Report, type Status } from "./diagnostics";

const LABEL: Record<Status, string> = { ok: "OK", warn: "Aviso", fail: "Falla", info: "Info" };

export default function App() {
  const [report, setReport] = useState<Report | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  useEffect(() => {
    runDiagnostics().then(setReport);
  }, []);

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportToText(report));
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  };

  return (
    <main>
      <header>
        <h1>Clon Digital</h1>
        <p className="sub">
          Paso 0: comprobar qué puede hacer este dispositivo. Todo se ejecuta aquí, sin enviar nada a ningún servidor.
        </p>
      </header>

      {!report ? (
        <p role="status">Comprobando…</p>
      ) : (
        <>
          <section className={`verdict ${report.verdict.level}`} aria-live="polite">
            <strong>
              {report.verdict.level === "apto" ? "Apto" : report.verdict.level === "parcial" ? "Parcial" : "No apto"}
            </strong>
            <p>{report.verdict.text}</p>
          </section>

          <ul className="checks">
            {report.checks.map((c) => (
              <li key={c.id} className={c.status}>
                <span className="badge">{LABEL[c.status]}</span>
                <div>
                  <p className="label">{c.label}</p>
                  <p className="detail">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="actions">
            <button onClick={copy}>Copiar informe</button>
            {copied === "ok" && <span role="status">Copiado. Pégalo en el chat.</span>}
            {copied === "fail" && <span role="status">No se pudo copiar; selecciona el texto de abajo.</span>}
          </div>
          <textarea readOnly value={reportToText(report)} rows={10} aria-label="Informe de diagnóstico" />
        </>
      )}
    </main>
  );
}
