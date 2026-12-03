import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PcmRecorder, analyze, encodeWav, type Quality } from "./lib/audio";
import { listTakes, removeTake, saveTake, type Take } from "./lib/db";
import { makeZip } from "./lib/zip";
import { PROMPTS, loadCustomPrompts, saveCustomPrompts, type Prompt } from "./data/prompts";

// Objetivo orientativo: no es un dato verificado de ningún modelo concreto.
const TARGET_MIN = 30;
const MAX_REC_SEC = 20;

type Phase = "idle" | "rec" | "busy" | "review";

interface Pending {
  pcm: Float32Array;
  quality: Quality;
  url: string;
}

const STATUS_LABEL = { ok: "Buena", warn: "Aceptable", bad: "Repetir" } as const;

function fmtMin(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function TakeRow({ take, onDelete }: { take: Take; onDelete: (id: string) => void }) {
  const url = useMemo(() => URL.createObjectURL(new Blob([take.wav], { type: "audio/wav" })), [take.wav]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return (
    <li className="take">
      <div className="take-head">
        <span className={`badge ${take.quality.status}`}>{STATUS_LABEL[take.quality.status]}</span>
        <span className="muted">{take.durationSec.toFixed(1)} s</span>
        <button className="link danger" onClick={() => onDelete(take.id)} aria-label={`Borrar toma: ${take.text}`}>
          Borrar
        </button>
      </div>
      <p className="take-text">{take.text}</p>
      <audio controls src={url} preload="none" />
    </li>
  );
}

export default function Studio() {
  const [takes, setTakes] = useState<Take[]>([]);
  const [custom, setCustom] = useState<Prompt[]>(loadCustomPrompts);
  const [selected, setSelected] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [level, setLevel] = useState(-90);
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const rec = useRef<PcmRecorder | null>(null);
  const levelRef = useRef(-90);
  const startedAt = useRef(0);

  const refresh = useCallback(async () => setTakes(await listTakes()), []);

  useEffect(() => {
    void refresh();
    navigator.storage?.persist?.().then(setPersisted).catch(() => setPersisted(null));
  }, [refresh]);

  const prompts = useMemo(() => [...custom, ...PROMPTS], [custom]);
  const done = useMemo(() => new Set(takes.map((t) => t.promptId)), [takes]);
  const current = prompts.find((p) => p.id === selected) ?? prompts.find((p) => !done.has(p.id)) ?? null;
  const totalSec = takes.reduce((a, t) => a + t.durationSec, 0);
  const progress = Math.min(100, (totalSec / 60 / TARGET_MIN) * 100);

  // Medidor de nivel y cronómetro mientras se graba.
  useEffect(() => {
    if (phase !== "rec") return;
    const id = window.setInterval(() => {
      setLevel(levelRef.current);
      setElapsed((performance.now() - startedAt.current) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [phase]);

  const stop = useCallback(async () => {
    const r = rec.current;
    if (!r) return;
    setPhase("busy");
    try {
      const pcm = await r.stop();
      const quality = analyze(pcm);
      const url = URL.createObjectURL(new Blob([encodeWav(pcm)], { type: "audio/wav" }));
      setPending({ pcm, quality, url });
      setPhase("review");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo procesar la grabación.");
      setPhase("idle");
    } finally {
      rec.current = null;
    }
  }, []);

  useEffect(() => {
    if (phase === "rec" && elapsed >= MAX_REC_SEC) void stop();
  }, [phase, elapsed, stop]);

  const start = async () => {
    setError(null);
    try {
      const r = new PcmRecorder();
      r.onLevel = (db) => {
        levelRef.current = db;
      };
      await r.start();
      rec.current = r;
      startedAt.current = performance.now();
      setElapsed(0);
      setLevel(-90);
      setPhase("rec");
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      setError(
        denied
          ? "No hay permiso para usar el micrófono. Actívalo en Ajustes del navegador y vuelve a intentarlo."
          : "No se pudo abrir el micrófono en este dispositivo.",
      );
      setPhase("idle");
    }
  };

  const discard = () => {
    if (pending) URL.revokeObjectURL(pending.url);
    setPending(null);
    setPhase("idle");
  };

  const keep = async () => {
    if (!pending || !current || pending.quality.status === "bad") return;
    const take: Take = {
      id: `t_${Date.now()}`,
      promptId: current.id,
      text: current.text,
      wav: encodeWav(pending.pcm),
      durationSec: pending.quality.durationSec,
      quality: pending.quality,
      createdAt: Date.now(),
    };
    await saveTake(take);
    URL.revokeObjectURL(pending.url);
    setPending(null);
    setSelected(null);
    setPhase("idle");
    await refresh();
  };

  const del = async (id: string) => {
    await removeTake(id);
    await refresh();
  };

  const addCustom = () => {
    const text = draft.trim();
    if (text.length < 10) return;
    const next = [{ id: `c${Date.now()}`, text }, ...custom];
    setCustom(next);
    saveCustomPrompts(next);
    setSelected(next[0].id);
    setDraft("");
  };

  const exportZip = () => {
    const clean = (s: string) => s.replace(/[|\r\n]+/g, " ").trim();
    const enc = new TextEncoder();
    const files = takes.map((t) => ({ name: `wavs/${t.id}.wav`, data: new Uint8Array(t.wav) }));
    const meta = takes.map((t) => `${t.id}|${clean(t.text)}|${clean(t.text)}`).join("\n") + "\n";
    const qual =
      "id,duracion_s,voz_db,ruido_db,snr_db,estado\n" +
      takes
        .map((t) => [t.id, t.durationSec.toFixed(2), t.quality.rmsDb.toFixed(1), t.quality.noiseDb.toFixed(1), t.quality.snrDb.toFixed(1), t.quality.status].join(","))
        .join("\n") +
      "\n";
    const readme =
      "Dataset de voz generado por Clon Digital.\n" +
      "Formato: wavs/ID.wav (mono, 22050 Hz, 16 bits) y metadata.csv (ID|texto|texto), el formato LJSpeech.\n" +
      "Las grabaciones se hicieron sin cancelación de ruido ni control automático de ganancia.\n";
    files.push(
      { name: "metadata.csv", data: enc.encode(meta) },
      { name: "calidad.csv", data: enc.encode(qual) },
      { name: "LEEME.txt", data: enc.encode(readme) },
    );
    const url = URL.createObjectURL(makeZip(files));
    const a = document.createElement("a");
    a.href = url;
    a.download = "mi-voz-dataset.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const meter = Math.max(0, Math.min(100, ((level + 60) / 60) * 100));

  return (
    <section aria-label="Mi voz">
      <p className="sub">
        Graba frases en español para entrenar tu voz. Todo se guarda solo en este dispositivo.
      </p>

      <div className="card">
        <div className="row">
          <strong>
            {fmtMin(totalSec)} de {TARGET_MIN}:00 grabados
          </strong>
          <span className="muted">
            {takes.length} {takes.length === 1 ? "toma" : "tomas"}
          </span>
        </div>
        <div className="bar" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${progress}%` }} />
        </div>
        <p className="muted small">
          El objetivo de {TARGET_MIN} minutos es orientativo: cuanto más audio limpio, mejor podrá entrenarse la voz.
          {persisted === false && " Aviso: el navegador podría borrar las grabaciones si falta espacio. Exporta copias."}
        </p>
      </div>

      {current ? (
        <div className="card prompt">
          <p className="muted small">Lee esta frase con tu voz natural:</p>
          <p className="prompt-text">{current.text}</p>

          {phase === "rec" && (
            <div className="meter" aria-label="Nivel de entrada">
              <div style={{ width: `${meter}%` }} />
            </div>
          )}

          {phase === "review" && pending && (
            <div className="review">
              <span className={`badge ${pending.quality.status}`}>{STATUS_LABEL[pending.quality.status]}</span>
              <span className="muted">
                {pending.quality.durationSec.toFixed(1)} s · ruido {pending.quality.snrDb.toFixed(0)} dB sobre el fondo
              </span>
              {pending.quality.issues.map((m) => (
                <p key={m} className="issue">
                  {m}
                </p>
              ))}
              <audio controls src={pending.url} />
            </div>
          )}

          <div className="actions">
            {phase === "idle" && <button onClick={start}>Grabar</button>}
            {phase === "rec" && (
              <button className="stop" onClick={() => void stop()}>
                Parar · {elapsed.toFixed(1)} s
              </button>
            )}
            {phase === "busy" && <button disabled>Procesando…</button>}
            {phase === "review" && (
              <>
                <button onClick={() => void keep()} disabled={pending?.quality.status === "bad"}>
                  Guardar
                </button>
                <button className="secondary" onClick={discard}>
                  Repetir
                </button>
              </>
            )}
            {phase === "idle" && selected && (
              <button className="secondary" onClick={() => setSelected(null)}>
                Siguiente pendiente
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="issue">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="card">
          <p>Has grabado todas las frases. Añade tus propios textos abajo o exporta el material.</p>
        </div>
      )}

      <details className="card">
        <summary>Añadir mi propio texto</summary>
        <p className="muted small">
          Lo más útil: textos que tú dirías de verdad, con tu forma de hablar. Así el modelo aprende tu estilo.
        </p>
        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} placeholder="Escribe una frase o dos…" />
        <div className="actions">
          <button className="secondary" onClick={addCustom} disabled={draft.trim().length < 10}>
            Añadir y grabar
          </button>
        </div>
      </details>

      <div className="card">
        <div className="row">
          <strong>Entrenar mi voz</strong>
          <span className="badge info">Pendiente de motor</span>
        </div>
        <p className="muted small">
          El entrenamiento necesita un equipo con potencia de cálculo (GPU). Este dispositivo no puede hacerlo. Mientras
          tanto, exporta el material: quedará listo para entrenar en cuanto haya un equipo.
        </p>
        <div className="actions">
          <button className="secondary" onClick={exportZip} disabled={takes.length === 0}>
            Exportar material (.zip)
          </button>
        </div>
      </div>

      {takes.length > 0 && (
        <>
          <h2>Mis tomas</h2>
          <ul className="takes">
            {[...takes].reverse().map((t) => (
              <TakeRow key={t.id} take={t} onDelete={(id) => void del(id)} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
