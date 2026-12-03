# Clon Digital

App web propia para crear un clon de uno mismo: voz clonada + vídeo con labios sincronizados + subtítulos, para publicar contenido sin grabarse cada vez.

**Principios:** sin servicios de IA de terceros, sin alquilar GPU. Todo lo que se pueda se ejecuta en el propio dispositivo (navegador). Se aloja en GitHub + Vercel; Vercel solo sirve la web, no procesa nada.

## Estado

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Diagnóstico: qué soporta cada dispositivo (WebGPU, WebCodecs, memoria…) | ✅ hecho |
| 1a | **Estudio "Mi voz"**: grabación guiada en PCM sin compresión, control de calidad (ruido, saturación, volumen), textos propios y exportación del dataset (LJSpeech, .zip). Funciona en el iPad. | ✅ hecho y probado en Chromium con micrófono simulado; **sin probar aún en Safari/iPad** |
| 1b | Captura de vídeo base; guiones | pendiente |
| 2 | Subtítulos con Whisper en el navegador | pendiente |
| 3 | Entrenamiento y generación de la voz clonada | **necesita un equipo con GPU** (ver abajo). Pruebas hechas: la conversión de timbre (OpenVoice) y la clonación sin entrenar (XTTS) no sonaron como el usuario; el entrenamiento con más audio es el siguiente paso |
| 4 | Labios sincronizados en el navegador | **por validar, ver abajo** |

## Riesgos conocidos (investigados, no resueltos)

- **Voz en español:** existe clonación de voz en el navegador (Chatterbox ONNX con Transformers.js), pero la variante multilingüe no se podía cargar y la que sí carga es inglés (según el README de VoxShot). Sin voz en español clonada no hay producto: es el bloqueo principal.
- **Labios en el navegador:** hay un proyecto abierto (Ampixa talkinghead) que lo hace con WebGPU, a unos 245 ms por fotograma en un M4 Pro (un clip de 10 s ≈ 1 minuto). Declara requerir Chrome o Edge con WebGPU, WebCodecs y JSPI. En iPad todos los navegadores usan el motor de Safari, así que **no está comprobado que funcione en iPad**. Licencia sin revisar.
- **Vercel no puede ejecutar los modelos:** no ofrece GPU; solo aloja la web.

La página de diagnóstico (fase 0) existe para decidir con datos reales, no con suposiciones.

## Desarrollo

```sh
npm install
npm run dev      # servidor local
npm run build    # comprobación de tipos + build
```

Las cabeceras COOP/COEP (en `vite.config.ts` y `vercel.json`) permiten SharedArrayBuffer para WASM multihilo.
