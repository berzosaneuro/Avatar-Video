/**
 * Captura de voz en PCM sin compresión, análisis de calidad y codificación WAV.
 * Todo ocurre en el dispositivo: nada se envía a ningún servidor.
 */

export const TARGET_SR = 22050; // formato habitual para entrenar modelos de voz

export interface Quality {
  durationSec: number;
  peakDb: number;
  rmsDb: number; // nivel de la voz
  noiseDb: number; // suelo de ruido
  snrDb: number;
  clippedPct: number;
  status: "ok" | "warn" | "bad";
  issues: string[];
}

// Procesador de audio en línea: acumula bloques de 2048 muestras y los envía al hilo principal.
const WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === 2048) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
}
registerProcessor("pcm-capture", PcmCapture);
`;

async function resample(pcm: Float32Array, from: number, to: number): Promise<Float32Array> {
  if (from === to) return pcm;
  const len = Math.max(1, Math.ceil((pcm.length * to) / from));
  const off = new OfflineAudioContext(1, len, to);
  const buf = off.createBuffer(1, pcm.length, from);
  buf.copyToChannel(new Float32Array(pcm), 0);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  return (await off.startRendering()).getChannelData(0).slice();
}

export class PcmRecorder {
  onLevel?: (db: number) => void;
  private ctx?: AudioContext;
  private stream?: MediaStream;
  private node?: AudioWorkletNode;
  private chunks: Float32Array[] = [];
  private sr = 48000;

  async start(): Promise<void> {
    // Sin cancelación de eco, supresión de ruido ni control de ganancia: queremos tu voz tal cual.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    this.ctx = new AudioContext();
    await this.ctx.resume();
    this.sr = this.ctx.sampleRate;
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" }));
    try {
      await this.ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, "pcm-capture");
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const c = e.data;
      this.chunks.push(c);
      if (this.onLevel) {
        let s = 0;
        for (let i = 0; i < c.length; i++) s += c[i] * c[i];
        this.onLevel(10 * Math.log10(s / c.length + 1e-12));
      }
    };
    // Salida silenciada: el nodo necesita estar conectado para que el navegador lo procese.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    source.connect(this.node);
    this.node.connect(mute).connect(this.ctx.destination);
  }

  /** Detiene la captura y devuelve PCM mono a TARGET_SR, con los silencios de los extremos recortados. */
  async stop(): Promise<Float32Array> {
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close();
    const total = this.chunks.reduce((a, c) => a + c.length, 0);
    const pcm = new Float32Array(total);
    let o = 0;
    for (const c of this.chunks) {
      pcm.set(c, o);
      o += c.length;
    }
    this.chunks = [];
    return trimSilence(await resample(pcm, this.sr, TARGET_SR));
  }

  cancel(): void {
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.chunks = [];
  }
}

function windowDbs(pcm: Float32Array, sr: number, seconds: number): number[] {
  const win = Math.max(1, Math.round(sr * seconds));
  const out: number[] = [];
  for (let i = 0; i + win <= pcm.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += pcm[j] * pcm[j];
    out.push(10 * Math.log10(s / win + 1e-12));
  }
  return out;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return -120;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

/** Recorta el silencio inicial y final dejando 150 ms de margen. */
export function trimSilence(pcm: Float32Array, sr = TARGET_SR): Float32Array {
  const dbs = windowDbs(pcm, sr, 0.01);
  if (dbs.length === 0) return pcm;
  const threshold = Math.max(percentile(dbs, 0.05) + 12, -55);
  const first = dbs.findIndex((d) => d > threshold);
  let last = -1;
  for (let i = dbs.length - 1; i >= 0; i--) {
    if (dbs[i] > threshold) {
      last = i;
      break;
    }
  }
  if (first < 0 || last < first) return pcm;
  const pad = Math.round(sr * 0.15);
  const start = Math.max(0, Math.round(first * sr * 0.01) - pad);
  const end = Math.min(pcm.length, Math.round((last + 1) * sr * 0.01) + pad);
  return pcm.slice(start, end);
}

export function analyze(pcm: Float32Array, sr = TARGET_SR): Quality {
  const durationSec = pcm.length / sr;
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
    if (a >= 0.999) clipped++;
  }
  const dbs = windowDbs(pcm, sr, 0.05);
  const noiseDb = percentile(dbs, 0.05);
  const rmsDb = percentile(dbs, 0.95);
  const snrDb = rmsDb - noiseDb;
  const clippedPct = pcm.length ? (clipped / pcm.length) * 100 : 0;
  const peakDb = 20 * Math.log10(peak + 1e-9);

  const bad: string[] = [];
  const warn: string[] = [];
  if (durationSec < 2) bad.push("Muy corta: menos de 2 segundos.");
  if (rmsDb < -50) bad.push("No se oye voz. Comprueba el micrófono.");
  else if (rmsDb < -35) warn.push("Volumen bajo: acércate un poco al micrófono.");
  if (clippedPct > 0.05 || peak >= 0.99) bad.push("Saturada: aléjate del micrófono o habla más suave.");
  if (snrDb < 20) bad.push("Demasiado ruido de fondo. Busca una sala más silenciosa.");
  else if (snrDb < 30) warn.push("Algo de ruido de fondo.");
  if (durationSec > 15) warn.push("Larga: para entrenar funcionan mejor frases de 2 a 12 segundos.");

  return {
    durationSec,
    peakDb,
    rmsDb,
    noiseDb,
    snrDb,
    clippedPct,
    status: bad.length ? "bad" : warn.length ? "warn" : "ok",
    issues: [...bad, ...warn],
  };
}

export function encodeWav(pcm: Float32Array, sr = TARGET_SR): ArrayBuffer {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  let o = 44;
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    o += 2;
  }
  return buf;
}
