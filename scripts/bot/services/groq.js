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
    '', 'Tu misión es crear TRES (3) versiones de publicación sobre este tema: una para Facebook, una para TikTok y una para YouTube Community.',
    '', `Datos del tema/efeméride:`,
    `Fecha/Contexto: ${fechaHistorica}`,
    `Título: ${eventoTexto.split('.')[0]}`,
    `Resumen: ${eventoTexto}`,
    '', 'REGLAS CRÍTICAS DE FACEBOOK Y MONETIZACIÓN (APLICA A TODAS LAS REDES):',
    '- 🚨 ES ESTRICTAMENTE OBLIGATORIO USAR UN MÁXIMO DE 5 HASHTAGS POR PUBLICACIÓN. Si usas 6 o más, las cuentas serán baneadas por spam.',
    '- 🚨 LAS DESCRIPCIONES DEBEN SER CORTAS. No uses descripciones extremadamente largas (máximo 1 o 2 párrafos breves).',
    '- NO uses lenguaje de clickbait ni pidas interacción engañosa.',
    '- 🚨 OBLIGATORIO: Si en el "Resumen" se proporciona una "Fuente oficial: [url]", DEBES incluir textualmente "Fuente: [url]" en los textos de Facebook y YouTube.',
    '', 'Instrucciones para FACEBOOK:',
    '- 1 o 2 párrafos breves con un gancho inicial masivo.',
    '- Finaliza con una pregunta corta para la comunidad.',
    '- Hashtags (MÁXIMO 5): incluye #Almaniq #Tendencias y 3 relevantes al tema.',
    '', 'Instrucciones para TIKTOK:',
    '- Estilo muy corto, directo y altamente dinámico.',
    '- Hashtags (MÁXIMO 5): usa hashtags virales de TikTok (ej. #fyp #viral #Almaniq) y 2 del tema.',
    '', 'Instrucciones para YOUTUBE COMMUNITY:',
    '- Formato "Sabías que..." o dato impactante para lectura rápida.',
    '- Hashtags (MÁXIMO 5): incluye #Almaniq #Curiosidades y 3 relevantes.',
    '', 'Devuelve el resultado EXACTAMENTE con esta estructura (respeta los límites a rajatabla):',
    '', '=== 📱 FACEBOOK ===',
    '🚀 Almaniq | Lo que está en boca de todos',
    `📅 ${fechaHistorica}`,
    '', '[Texto para Facebook - 1 o 2 párrafos máximo]',
    '', '🌍 Más contenido fascinante: https://almaniq.atpdev.dev',
    '[ESCRIBE AQUÍ MÁXIMO 5 HASHTAGS PARA FB]',
    '', '=== 🎵 TIKTOK ===',
    `📅 ${fechaHistorica}`,
    '', '[Texto para TikTok - Corto y al grano. MÁXIMO 2 LÍNEAS]',
    '', '🌐 Visita: https://almaniq.atpdev.dev',
    '[ESCRIBE AQUÍ MÁXIMO 5 HASHTAGS VIRALES PARA TIKTOK]',
    '', '=== ▶️ YOUTUBE COMMUNITY ===',
    '🚀 Almaniq | Dato Impactante',
    `📅 ${fechaHistorica}`,
    '', '[Texto para YouTube - Curiosidad rápida]',
    '', '🌐 Visita: https://almaniq.atpdev.dev',
    '📺 ¡No te pierdas los nuevos videos en el canal!',
    '[ESCRIBE AQUÍ MÁXIMO 5 HASHTAGS PARA YOUTUBE]',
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
