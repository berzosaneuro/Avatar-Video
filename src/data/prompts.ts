export interface Prompt {
  id: string;
  text: string;
}

// Frases en español variadas: afirmaciones, preguntas, exclamaciones, tono cercano y explicativo.
const TEXTS = [
  "Hola, bienvenido. Hoy vamos a hablar de algo que te puede cambiar el día.",
  "No es falta de fuerza de voluntad, es un hábito, y los hábitos se entrenan.",
  "¿Alguna vez te has preguntado por qué tu mente no se detiene cuando te acuestas?",
  "Respira despacio, suelta los hombros y vuelve al presente.",
  "El cerebro tiene una capacidad enorme para cambiar a cualquier edad.",
  "Cada pequeño paso cuenta, aunque hoy te parezca que no avanzas.",
  "Primero observa lo que sientes, y después decide qué hacer con ello.",
  "Dos minutos al día pueden marcar una diferencia real si los haces con constancia.",
  "No tienes que cambiar nada, solo observa cómo entra el aire y cómo sale.",
  "Si aparece un pensamiento, no pasa nada, déjalo pasar como una nube.",
  "¡Qué alegría verte por aquí otra vez!",
  "Te lo explico de forma sencilla, sin tecnicismos y sin complicaciones.",
  "La neuroplasticidad es la capacidad del cerebro para reorganizarse con la práctica.",
  "Con paciencia y repetición, el cuerpo y la mente aprenden caminos nuevos.",
  "Esto no se trata de hacerlo perfecto, sino de hacerlo cada día.",
  "Mañana por la mañana, antes de mirar el móvil, haz una pausa de un minuto.",
  "¿Y si lo que necesitas no es más esfuerzo, sino un método mejor?",
  "Quiero que pienses en un momento en el que te sentiste realmente tranquilo.",
  "A veces el cansancio no está en el cuerpo, sino en todo lo que llevamos en la cabeza.",
  "Vamos a hacerlo juntos, paso a paso, sin prisa.",
  "Lo importante es que empieces hoy, aunque sea con algo muy pequeño.",
  "Tu cuerpo te está hablando constantemente, y aprender a escucharlo lo cambia todo.",
  "No te compares con nadie, tu proceso es solo tuyo.",
  "Cuando te sientas bloqueado, detente, respira y vuelve a empezar.",
  "Hay tres cosas que puedes hacer ahora mismo para sentirte mejor.",
  "Pon una mano en el pecho y otra en el abdomen, y siente cómo se mueven.",
  "Gracias por confiar en este método y por dedicarte este tiempo.",
  "Recuerda que descansar también forma parte del entrenamiento.",
  "Si hoy no te sale, no pasa nada, mañana lo intentamos de nuevo.",
  "La atención es como un músculo: cuanto más la entrenas, más fuerte se vuelve.",
  "Imagina que cada respiración es una oportunidad para empezar de nuevo.",
  "Esta semana te propongo un reto muy sencillo, pero muy poderoso.",
  "No hace falta que lo entiendas todo, basta con que lo practiques.",
  "El estrés no desaparece de golpe, se va soltando poco a poco.",
  "¿Cómo te sientes ahora mismo? Tómate un momento para responderte con sinceridad.",
  "Un hábito pequeño, repetido todos los días, vale más que un esfuerzo enorme una sola vez.",
  "Hoy es un buen día para cuidar de ti, y empieza por pararte un instante.",
  "Escucha el silencio entre un sonido y otro, ahí también hay información.",
  "Los resultados llegan, pero llegan cuando dejas de exigirte que lleguen ya.",
  "Quédate con una idea: lo que repites, se queda contigo.",
  "Si te ha gustado, comparte este vídeo con alguien que lo necesite.",
  "Nos vemos en el próximo, cuídate mucho y hasta pronto.",
  "Primero, siéntate cómodo con la espalda recta y los pies apoyados en el suelo.",
  "Cuenta hasta cuatro al inhalar, sostén un instante y suelta despacio.",
  "Mira, esto es lo que de verdad funciona, y te lo cuento tal como lo vivo yo.",
  "A mí me costó años entenderlo, y por eso quiero ahorrarte el camino.",
  "Piensa en cómo te hablas a ti mismo, y pregúntate si se lo dirías a un amigo.",
  "Y ahora sí, empecemos. Cierra los ojos si quieres y escucha con atención.",
];

export const PROMPTS: Prompt[] = TEXTS.map((text, i) => ({ id: `p${String(i + 1).padStart(2, "0")}`, text }));

const CUSTOM_KEY = "clon-digital.custom-prompts";

export function loadCustomPrompts(): Prompt[] {
  try {
    const raw = localStorage.getItem(CUSTOM_KEY);
    return raw ? (JSON.parse(raw) as Prompt[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomPrompts(list: Prompt[]): void {
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
  } catch {
    /* sin almacenamiento: la app sigue funcionando */
  }
}
