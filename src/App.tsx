import { useState } from "react";
import Studio from "./Studio";
import Diagnostics from "./Diagnostics";

type Tab = "voz" | "diag";

export default function App() {
  const [tab, setTab] = useState<Tab>("voz");
  return (
    <main>
      <header>
        <h1>Clon Digital</h1>
      </header>
      <div className="tabs" role="tablist" aria-label="Secciones">
        <button role="tab" aria-selected={tab === "voz"} className={tab === "voz" ? "on" : ""} onClick={() => setTab("voz")}>
          Mi voz
        </button>
        <button role="tab" aria-selected={tab === "diag"} className={tab === "diag" ? "on" : ""} onClick={() => setTab("diag")}>
          Diagnóstico
        </button>
      </div>
      {tab === "voz" ? <Studio /> : <Diagnostics />}
    </main>
  );
}
