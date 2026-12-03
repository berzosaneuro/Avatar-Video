export type Status = "ok" | "warn" | "fail" | "info";

export interface Check {
  id: string;
  label: string;
  status: Status;
  detail: string;
}

export interface Report {
  checks: Check[];
  verdict: { level: "apto" | "parcial" | "no-apto"; text: string };
  userAgent: string;
  date: string;
}

const MB = 1024 * 1024;

function has(name: string): boolean {
  return name in globalThis;
}

async function checkWebGPU(): Promise<Check[]> {
  const out: Check[] = [];
  if (!("gpu" in navigator) || !navigator.gpu) {
    out.push({
      id: "webgpu",
      label: "WebGPU",
      status: "fail",
      detail: "No disponible en este navegador. Sin WebGPU los modelos de voz y labios no van a ir a una velocidad usable.",
    });
    return out;
  }
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      out.push({ id: "webgpu", label: "WebGPU", status: "fail", detail: "El navegador la expone, pero no hay adaptador de GPU." });
      return out;
    }
    const info = adapter.info;
    const f16 = adapter.features.has("shader-f16");
    const maxBuf = adapter.limits.maxBufferSize;
    const maxStorage = adapter.limits.maxStorageBufferBindingSize;

    let deviceOk = false;
    try {
      const device = await adapter.requestDevice();
      const buf = device.createBuffer({ size: 1024, usage: GPUBufferUsage.STORAGE });
      buf.destroy();
      device.destroy();
      deviceOk = true;
    } catch {
      deviceOk = false;
    }

    out.push({
      id: "webgpu",
      label: "WebGPU",
      status: deviceOk ? "ok" : "warn",
      detail: deviceOk
        ? `Disponible. GPU: ${[info.vendor, info.architecture, info.description].filter(Boolean).join(" · ") || "no informada"}.`
        : "Hay adaptador, pero no se pudo crear un dispositivo.",
    });
    out.push({
      id: "f16",
      label: "Cálculo en 16 bits (shader-f16)",
      status: f16 ? "ok" : "warn",
      detail: f16 ? "Soportado: los modelos pesan y consumen menos." : "No soportado: los modelos irán más lentos y gastarán más memoria.",
    });
    out.push({
      id: "gpumem",
      label: "Buffer máximo de GPU",
      status: maxBuf >= 1024 * MB ? "ok" : "warn",
      detail: `maxBufferSize ${(maxBuf / MB).toFixed(0)} MB · maxStorageBuffer ${(maxStorage / MB).toFixed(0)} MB. Los modelos grandes necesitan buffers grandes.`,
    });
  } catch (e) {
    out.push({ id: "webgpu", label: "WebGPU", status: "fail", detail: `Error al iniciar: ${e instanceof Error ? e.message : String(e)}` });
  }
  return out;
}

function checkWebCodecs(): Check {
  const parts = ["VideoEncoder", "VideoDecoder", "AudioEncoder", "AudioDecoder"];
  const missing = parts.filter((p) => !has(p));
  return {
    id: "webcodecs",
    label: "WebCodecs (codificar/decodificar vídeo)",
    status: missing.length === 0 ? "ok" : missing.length === parts.length ? "fail" : "warn",
    detail: missing.length === 0 ? "Completo." : `Faltan: ${missing.join(", ")}.`,
  };
}

function checkJSPI(): Check {
  const wa = WebAssembly as unknown as Record<string, unknown>;
  const ok = "Suspending" in wa || "promising" in wa || "Suspender" in wa;
  return {
    id: "jspi",
    label: "WebAssembly JSPI",
    status: ok ? "ok" : "warn",
    detail: ok ? "Disponible." : "No disponible. Algunos motores de IA en el navegador lo exigen.",
  };
}

function checkIsolation(): Check {
  const sab = typeof SharedArrayBuffer !== "undefined";
  const iso = typeof crossOriginIsolated !== "undefined" && crossOriginIsolated;
  return {
    id: "isolation",
    label: "Hilos en WASM (SharedArrayBuffer)",
    status: sab && iso ? "ok" : "warn",
    detail: sab && iso ? "Disponible: se puede usar multihilo." : "No disponible: el procesado en WASM irá en un solo hilo.",
  };
}

function checkMemory(): Check {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory;
  const cores = navigator.hardwareConcurrency;
  return {
    id: "memory",
    label: "Memoria y núcleos",
    status: "info",
    detail: `${mem ? `RAM ≈ ${mem} GB (valor aproximado que da el navegador)` : "RAM: el navegador no la informa"} · ${cores ?? "?"} núcleos.`,
  };
}

async function checkStorage(): Promise<Check> {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est || est.quota === undefined) {
      return { id: "storage", label: "Espacio para modelos", status: "info", detail: "El navegador no informa de la cuota." };
    }
    const free = (est.quota - (est.usage ?? 0)) / MB;
    return {
      id: "storage",
      label: "Espacio para modelos",
      status: free >= 1500 ? "ok" : "warn",
      detail: `Cuota libre ≈ ${free.toFixed(0)} MB. Los modelos se descargan una vez y se guardan en el dispositivo.`,
    };
  } catch {
    return { id: "storage", label: "Espacio para modelos", status: "info", detail: "No se pudo consultar." };
  }
}

function checkRecording(): Check {
  const mr = typeof MediaRecorder !== "undefined";
  const mimes = ["video/mp4", "video/webm"].filter((m) => mr && MediaRecorder.isTypeSupported(m));
  const cam = !!navigator.mediaDevices?.getUserMedia;
  return {
    id: "recording",
    label: "Cámara y grabación",
    status: mr && cam && mimes.length > 0 ? "ok" : "warn",
    detail: `Cámara/micro: ${cam ? "sí" : "no"} · MediaRecorder: ${mr ? "sí" : "no"} · formatos: ${mimes.join(", ") || "ninguno"}.`,
  };
}

function buildVerdict(checks: Check[]): Report["verdict"] {
  const s = (id: string) => checks.find((c) => c.id === id)?.status;
  const gpu = s("webgpu") === "ok";
  const codecs = s("webcodecs") === "ok";
  const jspi = s("jspi") === "ok";
  if (gpu && codecs && jspi) {
    return {
      level: "apto",
      text: "Cumple los requisitos técnicos que declara un proyecto abierto de labios en navegador. Falta la prueba real con modelos; esto no garantiza buena velocidad.",
    };
  }
  if (gpu) {
    const missing = [!codecs && "WebCodecs", !jspi && "JSPI"].filter(Boolean).join(" y ");
    return { level: "parcial", text: `Tiene WebGPU, pero falta ${missing}. Probablemente solo sirva para voz y subtítulos, no para labios.` };
  }
  return {
    level: "no-apto",
    text: "Sin WebGPU. Este dispositivo sirve para grabar, escribir guiones y editar, pero no para generar voz ni labios.",
  };
}

export async function runDiagnostics(): Promise<Report> {
  const checks: Check[] = [];
  checks.push(...(await checkWebGPU()));
  checks.push(checkWebCodecs(), checkJSPI(), checkIsolation(), checkMemory(), await checkStorage(), checkRecording());
  return {
    checks,
    verdict: buildVerdict(checks),
    userAgent: navigator.userAgent,
    date: new Date().toISOString(),
  };
}

export function reportToText(r: Report): string {
  const icon: Record<Status, string> = { ok: "OK ", warn: "AVISO", fail: "FALLA", info: "INFO" };
  return [
    `Clon Digital · diagnóstico (${r.date})`,
    `Veredicto: ${r.verdict.level.toUpperCase()} — ${r.verdict.text}`,
    "",
    ...r.checks.map((c) => `[${icon[c.status]}] ${c.label}: ${c.detail}`),
    "",
    `UA: ${r.userAgent}`,
  ].join("\n");
}
