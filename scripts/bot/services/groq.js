/**
 * bot/services/groq.js — Funciones de IA con Groq
 */
const { log } = require('../safe-action')
const { withRetry } = require('../utils/retry')

/** Generar descripción SEO para YouTube */
async function generateYouTubeDescription(narrationText, postText) {
  try {
    const Groq = require('groq-sdk')
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
    const prompt = [
      'Eres un experto en SEO para YouTube. Genera una descripción optimizada para un video de YouTube basada en esta narración documental.',
      '', 'NARRACIÓN DEL VIDEO:', narrationText.substring(0, 2000),
      '', 'DESCRIPCIÓN CORTA DEL POST (usa como contexto):', postText.substring(0, 500),
      '', 'INSTRUCCIONES:',
      '- Escribe la descripción completa en español neutro',
      '- Primer párrafo: resumen atractivo del video (2-3 frases)',
      '- Segundo párrafo: contexto histórico expandido (3-4 frases)',
      '- Tercer párrafo: ¿por qué es relevante hoy? (2-3 frases)',
      '- Incluye timestamps ficticios (00:00 Intro, 00:10 Contexto, etc.)',
      '- Agrega 15 hashtags relevantes al final',
      '- Incluye links a las redes de Almaniq',
      '- Longitud total: 800-1200 caracteres',
      '- NO uses emojis excesivos, mantén un tono profesional',
    ].join('\n')

    const completion = await withRetry(
      () => groq.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        model: 'llama-3.3-70b-versatile',
        temperature: 0.4,
        max_tokens: 1500,
      }),
      { name: 'Groq YouTube SEO' }
    )
    const result = completion.choices[0]?.message?.content?.trim()
    if (!result || result.length < 100) throw new Error('Respuesta vacía')
    return result
  } catch (err) {
    log('⚠️', 'generateYouTubeDescription falló: ' + err.message + ' — usando descripción básica')
    return null
  }
}

/** Limpiar guion de Meta AI con IA para TTS */
async function cleanScriptWithAI(rawText) {
  try {
    const Groq = require('groq-sdk')
    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
    const prompt = [
      'Actua como guionista documental profesional. Convierte el siguiente texto en una narracion fluida lista para TTS.',
      '', 'REGLAS ESTRICTAS:',
      '- Duracion objetivo: ~2 minutos 5 segundos (maximo 2200 caracteres)',
      '- Elimina TODAS las etiquetas: F1:, F2:, _F1:_, *F1:*, ESCENA 1, ESCENA 2, etc.',
      '- Elimina separadores: ---, ===, ***, emojis, asteriscos, guiones bajos',
      '- Elimina encabezados: ORIGENES, CONTEXTO, DESARROLLO, IMPACTO, DATOS CURIOSOS, CONCLUSION',
      '- Elimina "Empezamos con el FOTOGRAMA 1" y cualquier texto tecnico',
      '- Conserva TODOS los datos historicos: fechas, nombres, lugares',
      '- Espanol neutro, frases claras, pausas naturales con puntuacion correcta',
      '- Tono documental profesional y atractivo',
      '- Un parrafo por bloque narrativo, separados por linea en blanco',
      '- SIN titulos, SIN etiquetas, SIN emojis, SIN numeraciones',
      '- Devuelve UNICAMENTE la narracion final limpia, nada mas',
      '', 'TEXTO A LIMPIAR:', rawText
    ].join('\n')
    const completion = await groq.chat.completions.create({
      messages: [{ role: 'user', content: prompt }],
      model: 'llama-3.3-70b-versatile',
      temperature: 0.3,
      max_tokens: 2048,
    })
    const result = completion.choices[0]?.message?.content?.trim()
    if (!result || result.length < 100) throw new Error('Respuesta vacia de Groq')
    return result
  } catch (err) {
    log('⚠️', 'cleanScriptWithAI fallo: ' + err.message + ' — usando texto local')
    return null
  }
}

/** Generar post profesional con prompt de Director de Contenido */
async function generateProfessionalPost(fechaHistorica, eventoTexto) {
  const Groq = require('groq-sdk')
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const promptPost = [
    'Actúa como Director de Contenido de Almaniq, una marca especializada en curiosidades, historia general, eventos virales, tendencias mundiales y datos impactantes.',
    '', 'Tu misión es crear una publicación profesional, formal, atractiva y potencialmente viral para Facebook, TikTok, Instagram, LinkedIn y YouTube Community.',
    '', `Datos del tema/efeméride:`,
    `Fecha/Contexto: ${fechaHistorica}`,
    `Título: ${eventoTexto.split('.')[0]}`,
    `Resumen: ${eventoTexto}`,
    '', 'Instrucciones:',
    '1. Mantén un tono profesional, educativo, periodístico o entretenido según el tema.',
    '2. Genera un gancho inicial que despierte curiosidad masiva.',
    '3. Explica el acontecimiento o tendencia en 2 o 3 párrafos breves.',
    '4. Destaca por qué este hecho o tendencia es importante, impactante o viral.',
    '5. Relaciona el tema con la cultura popular, la sociedad o la historia.',
    '6. Utiliza emojis de forma moderada y elegante.',
    '7. Finaliza con una pregunta que invite al debate y aumente la interacción.',
    '8. Incluye una llamada a la acción para seguir a Almaniq.',
    '9. Agrega hashtags estratégicos relacionados con el tema, viralidad e historia.',
    '10. El texto debe parecer escrito por un medio digital de primer nivel.',
    '', 'Devuelve el resultado EXACTAMENTE con esta estructura (sin añadir texto extra fuera de ella):',
    '', '🚀 Almaniq | Lo que está en boca de todos',
    '', `📅 ${fechaHistorica}`,
    '', '[TEXTO PRINCIPAL — 2 o 3 párrafos con gancho + explicación del evento/tendencia]',
    '', '🔍 ¿Por qué es importante esto?',
    '[REFLEXIÓN — 2-3 frases conectando el evento con nuestra sociedad o el impacto actual]',
    '', '🌍 Más contenido fascinante:', 'https://almaniq.vercel.app',
    '', '▶️ youtube.com/@Almaniq',
    '', '🎵 tiktok.com/@almaniq',
    '', '📱 facebook.com/Almaniq',
    '', '💬 [PREGUNTA PARA LA COMUNIDAD — una pregunta atractiva que invite al debate]',
    '', '[15 HASHTAGS RELEVANTES separados por espacios — incluye siempre #Almaniq #Tendencias #Historia #Curiosidades #Viral]',
  ].join('\n')

  const completion = await groq.chat.completions.create({
    messages: [{ role: 'user', content: promptPost }],
    model: 'llama-3.1-8b-instant',
    temperature: 0.5,
    max_tokens: 1800,
  })
  if (!result || result.length < 100) throw new Error('Respuesta vacía de Groq')
  return result
}

/** Generar prompts de Shorts para Luma/Veo 3 */
async function generateShortsPrompts(fechaHistorica, tituloEfem, descEfem) {
  const Groq = require('groq-sdk')
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
  const prompt = `Genera un video documental cinematográfico dividido en 3 escenas consecutivas adaptado específicamente al tema del evento.

IMPORTANTE:
- Estilo documental cinematográfico ultra realista adaptado al contexto real del tema (historia, noticias, política, deportes, ciencia o cultura popular).
- ADAPTA EL ENTORNO Y ELEMENTOS VISUALES AL TEMA REAL. (Ejemplo: si es deporte, muestra un estadio o cancha; si es historia/guerra, el contexto histórico real; si es política/noticias, una sala de prensa o ciudad; si es ciencia/tecnología, laboratorios o equipos).
- NO obligues a mostrar elementos informáticos a menos que el tema sea de tecnología.
- Representar a los involucrados con elegancia y realismo cinematográfico documental.
- Narración exclusivamente en español neutro y atractivo.
- Mantener coherencia visual entre las 3 escenas.
- Duración de cada escena: 8 segundos.

==================================================
DATOS DEL TEMA / EFEMÉRIDE
==================================================

FECHA/CONTEXTO:
${fechaHistorica}

TÍTULO:
${tituloEfem}

DESCRIPCIÓN:
${descEfem}

==================================================
ESCENA 1 - EL CONTEXTO
==================================================

Cinematic documentary film, [LUGAR Y AÑO O CONTEXTO REAL DEL TEMA].

Mostrar el contexto y origen del acontecimiento. Ambiente auténtico del lugar o época. Cinematic lighting. Ultra realistic. High detail. Documentary style.

CAMERA:
Slow cinematic push-in revealing the environment and context.

SOUND FX:
Ambience related to the scene.

MUSIC:
Inspirational documentary soundtrack.

NARRATION (Spanish):
"${fechaHistorica}. [INTRODUCCIÓN DEL CONTEXTO Y LA SITUACIÓN QUE DIO ORIGEN AL TEMA.]"

Duration: 8 seconds.

==================================================
ESCENA 2 - EL ACONTECIMIENTO
==================================================

Cinematic documentary film.

Mostrar visualmente el desarrollo del suceso o acontecimiento principal de forma impactante y realista.

CAMERA:
Tracking shot highlighting the key development.

SOUND FX:
Environmental and event sounds.

MUSIC:
Rising tension or motivational documentary soundtrack.

NARRATION (Spanish):
"[EXPLICACIÓN DEL ACONTECIMIENTO PRINCIPAL Y LO MÁS IMPACTANTE DE LA HISTORIA.]"

Duration: 8 seconds.

==================================================
ESCENA 3 - EL IMPACTO
==================================================

Cinematic documentary film.

Visualización del impacto y trascendencia del evento en la actualidad o la sociedad.

CAMERA:
Epic zoom-out showing the influence and legacy.

SOUND FX:
Modern ambience or subtle orchestral/electronic pulses.

MUSIC:
Cinematic finale soundtrack.

NARRATION (Spanish):
"[EXPLICACIÓN DEL IMPACTO FINAL Y CÓMO ESTA HISTORIA PERMANECE HASTA HOY.]"

Duration: 8 seconds.

=== INSTRUCCIÓN FINAL OBLIGATORIA ===
1. MANTÉN LA ESTRUCTURA ORIGINAL EXACTA AL 100%. Por cada escena, debes devolver TODOS los campos tal como te los pasé: la descripción visual inicial, CAMERA, SOUND FX, MUSIC, NARRATION y Duration.
2. Devuelve ÚNICAMENTE el texto de las 3 escenas rellenadas con la información correspondiente.
3. Debes separar cada escena con este texto exacto (incluyendo los pipes): |||ESCENA|||

Ejemplo de salida esperada:
ESCENA 1
Cinematic documentary film, [LUGAR], [AÑO]...
CAMERA: ...
SOUND FX: ...
MUSIC: ...
NARRATION (Spanish): ...
Duration: 8 seconds.
|||ESCENA|||
ESCENA 2
... (toda la estructura completa de la escena 2) ...
|||ESCENA|||
ESCENA 3
... (toda la estructura completa de la escena 3) ...`

  const completion = await groq.chat.completions.create({
    messages: [{ role: 'user', content: prompt }],
    model: 'llama-3.1-8b-instant',
    temperature: 0.5,
    max_tokens: 2500,
  })
  
  const result = completion.choices[0]?.message?.content?.trim()
  if (!result || result.length < 100) throw new Error('Respuesta vacía de Groq')
  return result
}

module.exports = { generateYouTubeDescription, cleanScriptWithAI, generateProfessionalPost, generateShortsPrompts }
