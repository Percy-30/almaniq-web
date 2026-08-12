const config = require('../config')
const state  = require('../state')
const { safeAction, safeSend: _safeSend, log } = require('../safe-action')
const { truncateAtWord, detectFrameNumber, escapeHTML } = require('../utils/text')
const { selectBGMByContext, findBGMByTag } = require('../utils/bgm')
const { uploadToGoogleDrive, createDriveClient } = require('../services/drive')
const { generateYouTubeDescription, cleanScriptWithAI, generateProfessionalPost, generateShortsPrompts } = require('../services/groq')
const { getAudioDir } = require('../utils/paths')
const axios = require('axios')
const fs = require('fs')
const path = require('path')
const publisher = require('../services/publisher.js')
const trendScout = require('../services/trend-scout.js')
const { BOT_TOKEN, CHAT_ID, SUPABASE_URL, SUPABASE_KEY, SCENES_BASE_DIR, INTRO_DIR, OUTRO_DIR, LOGOS_DIR, BGM_DIR } = config

let globalBot = null;
async function safeSend(text, opts = {}) {
  if (!globalBot) return;
  try { await globalBot.sendMessage(CHAT_ID, text, opts) }
  catch (e) { log('s?', 'No se pudo enviar mensaje: ' + e.message) }
}

module.exports = function registerCommands(bot) {
  globalBot = bot;
  bot.mostrarPreview = async function(targetSlug = null, targetChatId = CHAT_ID) {
    try {
      await state.syncActivePost()
      const slug = targetSlug || state.TODAY
      const res = await axios.get(
        `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${encodeURIComponent(slug)}&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      )
      
      if (!res.data || res.data.length === 0) {
        await bot.sendMessage(targetChatId, `⚠️ No se encontró contenido guardado para <code>${escapeHTML(slug)}</code>.`, { parse_mode: 'HTML' })
        return
      }

      const item = res.data[0]
      const ephemText = item.ephemeris_text || 'Sin texto'
      const status = item.status || 'pendiente'
      const postType = item.post_type || 'desconocido'
      const socialText = item.social_media_post || (ephemText.substring(0, 300) + '...')
      const scenesCount = Array.isArray(item.scenes) ? item.scenes.length : 0

      let previewMsg = `👁️ <b>PREVIEW DE MODERACIÓN & CONTROL DE CALIDAD</b>\n\n` +
        `📅 <b>Slug:</b> <code>${escapeHTML(slug)}</code>\n` +
        `🏷️ <b>Tipo:</b> <i>${escapeHTML(postType)}</i> | <b>Estado:</b> <i>${escapeHTML(status)}</i>\n\n` +
        `📝 <b>Resumen del Contenido (${scenesCount} escenas):</b>\n${escapeHTML(ephemText.substring(0, 250))}...\n\n` +
        `📱 <b>Post Final para Redes Sociales:</b>\n<i>"${escapeHTML(socialText.substring(0, 350))}..."</i>\n\n` +
        `🔍 Revisa el texto y asegúrate de que todo cumple con los estándares de Almaniq antes de dar la orden final de transmisión.`

      const inlineKeyboard = [
        [ // Fila 1: Textos
          { text: '📋 Guion/Escenas', callback_data: `escenas_${slug}` },
          { text: '📝 Ver Descripción', callback_data: `trigger_cmd_/ver_descripcion_post` }
        ],
        [ // Fila 2: Portada
          { text: '🖼️ Prompt Portada', callback_data: `prompt_portada_${slug}` },
          { text: '📤 Subir Portada', callback_data: `trigger_cmd_/subir_portada` }
        ],
        [ // Fila 3: Generación IA
          { text: '🎨 Generar Imágenes IA', callback_data: `trigger_cmd_/generar_escenas` },
          { text: '🎙️ Generar Audio TTS', callback_data: `trigger_cmd_/subir_audio_text` }
        ],
        [ // Fila 4: Ensamblaje y Shorts Rápidos
          { text: '✅ Ensamblar Video', callback_data: `trigger_cmd_listo` },
          { text: '⚡ Subir Short Directo', callback_data: `trigger_cmd_/subir_video_shorts` }
        ],
        [ // Fila 5: Publicación Video
          { text: '🎥 Publicar Reel (9:16)', callback_data: `trigger_cmd_/publicar_video` },
          { text: '🖥️ Publicar Video (16:9)', callback_data: `trigger_cmd_/publicar_video_16x9` }
        ],
        [ // Fila 6: Publicación
          { text: '📢 Publicar Post', callback_data: `trigger_cmd_/publicar_post` },
          { text: '📢 Publicar Short', callback_data: `trigger_cmd_/publicar_short_directo` }
        ],
        [ // Fila 7: Utilidades
          { text: '🔍 Estado', callback_data: `trigger_cmd_/estado` },
          { text: '⚙️ Config', callback_data: `config_menu` },
          { text: '🗑️ Descartar', callback_data: `del_post_${slug}` }
        ]
      ]

      await bot.sendMessage(targetChatId, previewMsg, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: inlineKeyboard }
      })
    } catch (err) {
      await bot.sendMessage(targetChatId, `❌ Error generando preview: ${err.message}`)
    }
  }

  bot.mostrarCola = async function(targetChatId = CHAT_ID) {
    try {
      await state.syncActivePost()
      // Fetch the 15 most recently modified posts to include recently published ones
      const res = await axios.get(
        `${SUPABASE_URL}/rest/v1/daily_content?order=created_at.desc&limit=15`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      )
      
      // Revertir para mostrar del más antiguo al más nuevo en la lista
      if (res.data && res.data.length > 0) {
        res.data.reverse();
      }
      
      if (!res.data || res.data.length === 0) {
        await bot.sendMessage(targetChatId, "📭 <b>Cola de producción vacía.</b>\n\nUsa /generar_dia para añadir un nuevo post a la cola.", { parse_mode: 'HTML' })
        return
      }
      
      let message = `📊 <b>Cola de Producción Activa (${res.data.length} posts)</b>\n\n`
      const inlineKeyboard = []
      
      res.data.forEach((post, index) => {
        const isActive = post.date === state.TODAY
        const isActiveLabel = isActive ? '🔥 <b>[ACTIVO]</b>' : '⏳ [En espera]'
        const escapedText = post.ephemeris_text ? escapeHTML(post.ephemeris_text.substring(0, 100) + '...') : 'Sin texto generado aún'
        
        let statusDisplay = escapeHTML(post.status || 'pendiente');
        let icon = '⚙️';
        if (post.status && post.status.includes('publicado')) {
           icon = '✅';
           statusDisplay = `<b>${statusDisplay}</b>`;
        }
        
        message += `${index + 1}. ${isActiveLabel} <code>${escapeHTML(post.date)}</code>\n📝 ${escapedText}\n${icon} Estado: <i>${statusDisplay}</i>\n\n`
        
        const row = []
        const label = post.date.length > 25 ? (post.date.substring(11, 25) + '...') : post.date
        row.push({
          text: `👁️ Controlar #${index + 1} (${label})`,
          callback_data: `preview_${post.date}`
        })
        row.push({
          text: `🗑️ Eliminar #${index + 1}`,
          callback_data: `del_post_${post.date}`
        })
        inlineKeyboard.push(row)
      })
      
      const opts = { parse_mode: 'HTML' }
      if (inlineKeyboard.length > 0) {
        opts.reply_markup = { inline_keyboard: inlineKeyboard }
      }
      
      await bot.sendMessage(targetChatId, message, opts)
    } catch (err) {
      await bot.sendMessage(targetChatId, `❌ Error al obtener la cola: ${err.message}`)
    }
  }
  bot.generarContenidoCompleto = async function(targetDate, trendId = null) {
    await bot.sendMessage(CHAT_ID,
      `🚀 *Iniciando generación completa para ${targetDate}...*\n` +
      `Esto puede tardar 30-60 segundos. Te aviso cuando termine.`,
      { parse_mode: 'Markdown' }
    )

    try {
      // 1. Llamar al cron del servidor para generar todo (guión, TXTs, portada en Drive)
      const appUrl = process.env.LOCAL_API_URL || 'http://localhost:3001'
      const cronPayload = { secret: process.env.CRON_SECRET || '' }
      if (trendId) {
        cronPayload.trend_id = trendId
      } else {
        cronPayload.date = targetDate
      }
      if (state.TARGET_CATEGORY) cronPayload.category = state.TARGET_CATEGORY;
      if (state.TARGET_DURATION) cronPayload.duration = state.TARGET_DURATION;

      await bot.sendMessage(CHAT_ID, `⚙️ Paso 1/3 — Generando guión con Groq AI...`)
      const cronRes = await axios.post(`${appUrl}/api/cron/generate`, cronPayload, {
        headers: {
          'x-vercel-cron': '1',
          'Authorization': `Bearer ${process.env.CRON_SECRET || 'dev-secret-change-in-production'}`,
          'x-cron-secret': process.env.CRON_SECRET || 'dev-secret-change-in-production'
        },
        timeout: 120000
      })

      if (!cronRes.data.success) {
        throw new Error(cronRes.data.error || 'Error desconocido en el cron')
      }

      const generatedSlug = cronRes.data.date; // Esto tendrá el uniqueSlug de Supabase

      await bot.sendMessage(CHAT_ID, `✅ Guión generado (${cronRes.data.scenes_count} escenas). Paso 2/3 — Descargando archivos...`)

      // 2. Actualizar state.TODAY, state.MANUAL_ACTIVE_POST y state.SCENES_DIR a la fecha generada
      state.MANUAL_ACTIVE_POST = generatedSlug
      state.TODAY = generatedSlug
      await state.syncActivePost()
      state.SCENES_DIR = path.join(SCENES_BASE_DIR, state.TODAY)
      if (!fs.existsSync(state.SCENES_DIR)) fs.mkdirSync(state.SCENES_DIR, { recursive: true })

      // 3. Descargar los TXTs desde Supabase
      let metaAIPromptText = null

      if (SUPABASE_URL && SUPABASE_KEY) {
        const supaRes = await axios.get(
          `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${generatedSlug}&limit=1&select=ephemeris_text,video_script,scenes`,
          { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
        )
        const supaData = supaRes.data
        if (Array.isArray(supaData) && supaData.length > 0) {
          const record = supaData[0]
          const ephemerisText = record.ephemeris_text || ''
          const scenes = record.scenes || []

          // Reconstruir el prompt de Meta AI localmente (igual que en el cron)
          const baseDate = targetDate.substring(0, 10)
          const dateObj = new Date(`${baseDate}T12:00:00`)
          const formattedDate = dateObj.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
          const ephemerisTitleMatch = ephemerisText.split('.')[0] || 'Evento Histórico'

          // ── Obtener la fecha histórica REAL desde la tabla ephemerides ─────────
          const monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
          let historicalDateStr = formattedDate // fallback: fecha actual si no encontramos la histórica
          try {
            const ephemRes = await axios.get(
              `${SUPABASE_URL}/rest/v1/ephemerides?display_date=eq.${baseDate}&limit=1&select=historical_day,historical_month,historical_year`,
              { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
            )
            if (Array.isArray(ephemRes.data) && ephemRes.data.length > 0) {
              const e = ephemRes.data[0]
              const hDay   = e.historical_day   || dateObj.getUTCDate()
              const hMonth = e.historical_month || (dateObj.getUTCMonth() + 1)
              const hYear  = e.historical_year  || dateObj.getUTCFullYear()
              historicalDateStr = `${hDay} de ${monthNames[hMonth - 1]} de ${hYear}`
              log('📅', `Fecha histórica real: ${historicalDateStr}`)
            }
          } catch (ephemErr) {
            log('⚠️', `No se pudo obtener fecha histórica de ephemerides: ${ephemErr.message}`)
          }

          // Generar TXT del guión de audio desde las escenas de Supabase
          let textAudio = `=== GUIÓN DE AUDIO - ${generatedSlug} ===\n\n`
          let textVideo = `=== PROMPTS DE ANIMACIÓN (META AI) - ${generatedSlug} ===\n\n`
          let textImagenes = `=== PROMPTS DE IMAGEN - ${generatedSlug} ===\n\n`

          scenes.forEach((scene, sIndex) => {
            const sceneHeader = `--- ESCENA ${sIndex + 1} ---\n`
            textAudio += sceneHeader + (scene.narration || '') + '\n\n'
            textVideo += sceneHeader
            textImagenes += sceneHeader
            ;(scene.frames || []).forEach((frame, fIndex) => {
              textAudio += `F${sIndex * 5 + fIndex + 1}: ${frame.narration || frame.frame_prompt || ''}\n`
              textVideo += `[Fotograma ${fIndex + 1}]\n${frame.animation_prompt || ''}\n\n`
              textImagenes += `[Fotograma ${fIndex + 1}]\n${frame.frame_prompt || ''}\n\n`
            })
            textAudio += '\n'
          })

          const isTrend = record.date && (record.date.includes('_') || record.post_type === 'trend')
          const metaHeader = isTrend
            ? `Dale, historia detrás de la tendencia de hoy: ${truncateAtWord(ephemerisTitleMatch, 110)}`
            : `Dale, historia de la efeméride del día ${historicalDateStr} - ${truncateAtWord(ephemerisTitleMatch, 110)}`

          const targetFrames = state.TARGET_DURATION === 'corta' ? 12 : 25;
          const targetMin = state.TARGET_DURATION === 'corta' ? '1 min 0 seg' : '2 min 5 seg';

          metaAIPromptText = `${metaHeader}

Hazme ${targetFrames} fotogramas animados sobre la historia de hoy.
Estructura:
Escena 1: Orígenes/Contexto - ${Math.ceil(targetFrames/5)} fotogramas
Escena 2: Desarrollo/Historia - ${Math.ceil(targetFrames/5)} fotogramas  
Escena 3: Impacto/Actualidad - ${Math.ceil(targetFrames/5)} fotogramas
Escena 4: Datos curiosos - ${Math.floor(targetFrames/5)} fotogramas
Escena 5: Conclusión - ${Math.floor(targetFrames/5)} fotogramas

Por cada fotograma dame:
1. Imagen con estilo cinematográfico, alta calidad
2. Animación sutil de 3-5 segundos
3. NARRACIÓN EXACTA de 5 segundos

Es VITAL que devuelvas la respuesta EXACTAMENTE con este formato:

Me encanta la idea 🔥 
${targetFrames} fotogramas x 5 segundos = *video de ${targetMin}* con narración completa.

Aquí tienes *toda la narración para el audio del video*:

---

*NARRACIÓN COMPLETA - ${targetFrames} FOTOGRAMAS x 5 SEG*

*ESCENA 1: [NOMBRE DE LA ESCENA]*
*F1:* [Texto de la narración de 5 segundos]
*F2:* [Texto de la narración de 5 segundos]
(Y así sucesivamente hasta F${targetFrames})

Empezamos con el FOTOGRAMA 1`

          // Guardar TXTs en la carpeta del día
          fs.writeFileSync(path.join(state.SCENES_DIR, `01_guion_audio_${generatedSlug}.txt`), textAudio, 'utf8')
          fs.writeFileSync(path.join(state.SCENES_DIR, `03_prompts_video_animacion_${generatedSlug}.txt`), textVideo, 'utf8')
          fs.writeFileSync(path.join(state.SCENES_DIR, `02_prompts_imagenes_${generatedSlug}.txt`), textImagenes, 'utf8')
          fs.writeFileSync(path.join(state.SCENES_DIR, `06_prompt_meta_ai_master_${generatedSlug}.txt`), metaAIPromptText, 'utf8')

          await bot.sendMessage(CHAT_ID, `✅ Paso 2/4 — 4 archivos TXT guardados en \`scenes/${generatedSlug}/\``)

          // ── Generar Prompts para Shorts (Luma/Veo 3) ─────────────────────────
          await bot.sendMessage(CHAT_ID, `🎬 Paso 3/4 — Generando prompts cinematográficos para Shorts con IA...`)
          try {
            const shortsPrompts = await generateShortsPrompts(
              historicalDateStr || generatedSlug,
              ephemerisTitleMatch || 'Evento Histórico',
              ephemerisText || 'Efeméride tecnológica.'
            )
            fs.writeFileSync(path.join(state.SCENES_DIR, `07_prompts_shorts_luma_${generatedSlug}.txt`), shortsPrompts, 'utf8')
            
            const scenesOut = shortsPrompts.split('|||ESCENA|||')
            await bot.sendMessage(CHAT_ID, `🎥 *Prompts para Shorts (Cópialos uno por uno):*`, { parse_mode: 'Markdown' })
            for (let i = 0; i < scenesOut.length; i++) {
              const scText = scenesOut[i].trim()
              if (scText.length > 5) {
                await bot.sendMessage(CHAT_ID, `\`\`\`\n${scText}\n\`\`\``, { parse_mode: 'Markdown' })
              }
            }
          } catch (err) {
            log('⚠️', `No se generaron prompts de Shorts: ${err.message}`)
            await bot.sendMessage(CHAT_ID, `⚠️ Error generando prompts de Shorts: ${err.message}`)
          }
        }
      }

      await bot.sendMessage(CHAT_ID, `📣 Paso 4/4 — Enviando Prompts Maestros...`)

      // 4. Enviar el prompt de Meta AI y Copilot al chat
      if (metaAIPromptText) {
        await bot.sendMessage(CHAT_ID,
          `🤖 *¡Generación completa para ${generatedSlug}!*\n\n` +
          `🎯 **Post activo fijado:** \`${generatedSlug}\`\n` +
          `💾 Archivos guardados en: \`scripts/downloads/scenes/${generatedSlug}/\`\n` +
          `📊 Supabase: ✅ | 📂 Drive: ✅ | 📝 TXTs: ✅\n\n` +
          `Copia el siguiente texto y pégalo en *Meta AI* en WhatsApp:`,
          { parse_mode: 'Markdown' }
        )
        await bot.sendMessage(CHAT_ID, `\`\`\`\n${metaAIPromptText}\n\`\`\``, { parse_mode: 'Markdown' })

        // Enviar aviso para prompt de portada
        await bot.sendMessage(CHAT_ID,
          `🖼️ *Para obtener el Prompt de Portada de Copilot Designer:*\n` +
          `Escribe /prompt_portada y pégalo en https://copilot.microsoft.com/images/create\n` +
          `Una vez tengas la foto, súbela usando /subir_portada`,
          { parse_mode: 'Markdown' }
        )
      } else {
        await bot.sendMessage(CHAT_ID,
          `🤖 *¡Generación completa para ${generatedSlug}!*\n\n` +
          `🎯 **Post activo fijado:** \`${generatedSlug}\`\n` +
          `Drive y Supabase actualizados.\n` +
          `Usa /escenas para ver las imágenes y /prompt_portada para el prompt de Copilot.`,
          { parse_mode: 'Markdown' }
        )
      }

    } catch (err) {
      const errorMsg = err.message || String(err)
      const fetchErrorMsg = err.cause?.message || errorMsg
      log('❌', `Error en /generar_dia: ${errorMsg} - ${fetchErrorMsg}`)
      
      if (errorMsg.includes('ECONNREFUSED') || errorMsg.includes('fetch failed') || fetchErrorMsg.includes('ECONNREFUSED')) {
        await bot.sendMessage(CHAT_ID, `❌ *Error de conexión:* El servidor web (Next.js) de Almaniq no está corriendo en el puerto 3001.\n\nPor favor, ejecuta \`npm run dev\` en la terminal de almaniq-web, o configura \`LOCAL_API_URL=https://almaniq.atpdev.dev\` en el archivo \`.env.local\` si quieres usar el servidor en producción.`, { parse_mode: 'Markdown' })
      } else {
        const details = err.response?.data?.details || err.response?.data?.error || errorMsg;
        await bot.sendMessage(CHAT_ID, `❌ Error generando el día: ${details}`)
      }
    }
  }
  bot.obtenerPromptPortada = async function(targetSlug = null, targetChatId = CHAT_ID) {
    await state.syncActivePost()
    const slug = targetSlug || state.getActiveSlug()
    await bot.sendMessage(targetChatId, `🔍 Buscando el prompt de portada para: <code>${escapeHTML(slug)}</code>...`, { parse_mode: 'HTML' })
    try {
      // 1. Probar en Supabase primero (más rápido y directo)
      const dbRes = await axios.get(
        `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${encodeURIComponent(slug)}&limit=1`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      )
      if (dbRes.data && dbRes.data[0] && dbRes.data[0].copilot_prompt) {
        const promptContent = dbRes.data[0].copilot_prompt
        await bot.sendMessage(targetChatId, `🎨 <b>PROMPT PARA PORTADA (COPILOT)</b>\n\nCopia y pega el texto del siguiente mensaje en Copilot Designer:\nhttps://copilot.microsoft.com/images/create\n\nUna vez generada la imagen, mándamela con /subir_portada`, { parse_mode: 'HTML' })
        await bot.sendMessage(targetChatId, `\`\`\`\n${String(promptContent)}\n\`\`\``, { parse_mode: 'Markdown' })
        return
      }

      // 2. Probar archivos locales en SCENES_BASE_DIR
      const dirPath = path.join(SCENES_BASE_DIR, slug)
      if (fs.existsSync(dirPath)) {
        const files = fs.readdirSync(dirPath)
        const promptFile = files.find(f => f.includes('00_prompt_portada_copilot'))
        if (promptFile) {
          const promptContent = fs.readFileSync(path.join(dirPath, promptFile), 'utf8')
          await bot.sendMessage(targetChatId, `🎨 <b>PROMPT PARA PORTADA (COPILOT)</b>\n\nCopia y pega el texto del siguiente mensaje en Copilot Designer:\nhttps://copilot.microsoft.com/images/create\n\nUna vez generada la imagen, mándamela con /subir_portada`, { parse_mode: 'HTML' })
          await bot.sendMessage(targetChatId, `\`\`\`\n${String(promptContent)}\n\`\`\``, { parse_mode: 'Markdown' })
          return
        }
      }

      // 3. Si no existe localmente, buscar en Drive
      const { google } = require('googleapis')
      const oauth2 = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET)
      oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })
      const drive = google.drive({ version: 'v3', auth: oauth2 })

      const folderSearch = await drive.files.list({
        q: `'${process.env.GOOGLE_DRIVE_FOLDER_ID}' in parents and name='${slug}' and mimeType='application/vnd.google-apps.folder'`,
        fields: 'files(id,name)'
      })
      const dayFolder = folderSearch.data.files[0]
      if (!dayFolder) throw new Error('Carpeta del día no encontrada en Drive.')

      const filesRes = await drive.files.list({
        q: `'${dayFolder.id}' in parents and name contains '00_prompt_portada_copilot'`,
        fields: 'files(id,name)'
      })
      const promptFile = filesRes.data.files[0]
      if (!promptFile) throw new Error('No se encontró el archivo del prompt en Drive.')

      const promptRes = await drive.files.get({ fileId: promptFile.id, alt: 'media' })
      const promptContent = promptRes.data

      await bot.sendMessage(targetChatId, `🎨 <b>PROMPT PARA PORTADA (COPILOT)</b>\n\nCopia y pega el texto del siguiente mensaje en Copilot Designer:\nhttps://copilot.microsoft.com/images/create\n\nUna vez generada la imagen, mándamela con /subir_portada`, { parse_mode: 'HTML' })
      await bot.sendMessage(targetChatId, `\`\`\`\n${String(promptContent)}\n\`\`\``, { parse_mode: 'Markdown' })
    } catch (err) {
      log('ℹ️', `Prompt no encontrado en BD ni Drive, auto-generándolo on-the-fly...`)
      
      let title = slug;
      try {
        const dbRes2 = await axios.get(
          `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${encodeURIComponent(slug)}&limit=1`,
          { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
        )
        if (dbRes2.data && dbRes2.data[0] && dbRes2.data[0].ephemeris_text) {
          let txt = dbRes2.data[0].ephemeris_text;
          if (txt.length > 150) {
            let trunc = txt.substring(0, 150);
            const lastSpace = trunc.lastIndexOf(' ');
            if (lastSpace > 0) trunc = trunc.substring(0, lastSpace);
            txt = trunc + '...';
          }
          title = txt;
        }
      } catch(e) {}

      const fallbackPrompt = `Diseño profesional cinematográfico, miniatura destacada de YouTube y redes, formato panorámico 16:9.

MANTENER SIEMPRE LA MISMA ESTRUCTURA VISUAL PROFESIONAL DE LA MARCA "Almaniq".

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CABECERA FIJA

En la parte superior, un elegante título principal:
Almaniq

Subtítulo:
Descubre el mundo día a día

La estructura de la cabecera debe permanecer exactamente igual en todas las imágenes.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
FONDO GENERAL (ADAPTAR AL CONTEXTO)

El entorno, la iluminación y el ambiente deben ADAPTARSE COMPLETAMENTE al tema de la noticia o efeméride. 
- Si es historia, usar estética de la época.
- Si es ciencia/espacio, ambiente cósmico o laboratorio.
- Si es cultura pop o noticias, un entorno vibrante y dinámico.
Ambiente cinematográfico premium (8k, Unreal Engine 5 render style). Iluminación dramática y contrastes fuertes. Sin espacios vacíos.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CONTENIDO VARIABLE

TÍTULO PRINCIPAL:
${title}

SUBTÍTULO:
Noticia o Efeméride del Día

ELEMENTO VISUAL PRINCIPAL:
${title.substring(0, 50)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REGLA CRÍTICA DE FECHAS

IMPORTANTE:
- No agregar textos de fechas incorrectas.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
COMPOSICIÓN VISUAL

LADO IZQUIERDO
Mostrar el protagonista/elemento principal. Retrato realista y cinematográfico integrado perfectamente en el fondo. El elemento debe ocupar aproximadamente el 35% de la imagen.

CENTRO
Mostrar en texto grande y perfectamente legible:
TENDENCIA / EFEMÉRIDE
${title}
El texto debe ser el elemento dominante — aproximadamente el 40% de la composición.

LADO DERECHO
Elementos visuales complementarios que representen el impacto del tema. Si es una noticia mundial, incluir un globo terráqueo cinematográfico. Si es un evento específico, mostrar elementos representativos de esa historia — aproximadamente el 25% de la composición.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
BADGE SUPERIOR DERECHO

Diseñar un badge o "sello" visual adaptado al tema. 
Por ejemplo: "HISTORIA", "NOTICIA GLOBAL", "TECNOLOGÍA", etc.
Estilo moderno y elegante.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PIE DE IMAGEN

© 2026 Almaniq | v0.1.0 |

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
REGLAS OBLIGATORIAS

- Todo el texto debe estar completamente en español.
- Todo el texto debe ser perfectamente legible.
- Sin errores ortográficos.
- No agregar textos aleatorios ni inventar fechas.
- No agregar marcas de agua ni logotipos inventados.
- No deformar letras ni cortar palabras.
- Calidad profesional cinematográfica.
- Estética consistente con el tema tratado.
- Sin espacios vacíos.`;
      
      await bot.sendMessage(targetChatId, `🎨 <b>PROMPT PARA PORTADA (COPILOT)</b>\n\nCopia y pega el texto del siguiente mensaje en Copilot Designer:\nhttps://copilot.microsoft.com/images/create\n\nUna vez generada la imagen, mándamela con /subir_portada`, { parse_mode: 'HTML' })
      await bot.sendMessage(targetChatId, `\`\`\`\n${fallbackPrompt}\n\`\`\``, { parse_mode: 'Markdown' })
    }
  }

  bot.mostrarCatalogo = async function(targetChatId = CHAT_ID) {
    const offset = -5;
    const localDate = new Date(new Date().getTime() + offset * 3600 * 1000);
    const calendarDate = localDate.toISOString().split('T')[0];
    
    await bot.sendMessage(targetChatId, `🔍 Buscando catálogo de efemérides y tendencias de hoy (<code>${calendarDate}</code>)...`, { parse_mode: 'HTML' });
    try {
      // 1. Obtener Efeméride Histórica de hoy (usando solo la fecha YYYY-MM-DD)
      let ephemTitle = 'Efeméride Histórica del Día';
      let ephemEventText = '';
      try {
        const ephemRes = await axios.get(
          `${SUPABASE_URL}/rest/v1/ephemerides?display_date=eq.${calendarDate}&limit=1`,
          { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
        );
        if (ephemRes.data && ephemRes.data[0]) {
          const ephem = ephemRes.data[0];
          ephemTitle = `${ephem.historical_year || ''}: ${ephem.event}`.trim();
          ephemEventText = ephem.event;
        }
      } catch (e) {}

      // Autogenerar si no existe
      if (!ephemEventText) {
        await bot.sendMessage(targetChatId, `⏳ <i>Generando efeméride histórica inédita para hoy en segundo plano...</i>`, { parse_mode: 'HTML' });
        try {
          const Groq = require('groq-sdk');
          const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
          const dateObj = new Date(`${calendarDate}T12:00:00`);
          const monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
          const day = dateObj.getDate();
          const month = monthNames[dateObj.getMonth()];
          
          const prompt = `Actúa como un erudito de la historia universal y la cultura pop.\nDime el acontecimiento histórico más impactante, curioso o importante de toda la historia mundial que haya ocurrido un ${day} de ${month} (en cualquier año del pasado).\nPuede ser de política, ciencia, crímenes históricos, misterios, exploración espacial, desastres, nacimientos de genios, o cultura pop que cambió el mundo.\nDebe ser una historia sumamente interesante para un video viral.\n\nDevuelve EXACTAMENTE un JSON con este formato (sin texto extra):\n{\n  "historical_year": AÑO_EN_QUE_OCURRIÓ (en formato número de 4 dígitos),\n  "event": "Descripción detallada del evento, el impacto masivo que tuvo en el mundo y el detalle más curioso o desconocido de la historia. (Máximo 2 párrafos)"\n}`;
          
          const completion = await groq.chat.completions.create({
            messages: [{ role: 'user', content: prompt }],
            model: 'llama-3.3-70b-versatile',
            temperature: 0.7,
            max_tokens: 1024,
            response_format: { type: 'json_object' },
          });
          
          const content = completion.choices[0]?.message?.content;
          if (content) {
            const parsed = JSON.parse(content);
            const newEphemeris = {
              day: day,
              month: dateObj.getMonth() + 1,
              year: dateObj.getFullYear(),
              event: parsed.event,
              display_date: calendarDate,
              historical_day: day,
              historical_month: dateObj.getMonth() + 1,
              historical_year: parsed.historical_year
            };
            
            await axios.post(
              `${SUPABASE_URL}/rest/v1/ephemerides`,
              newEphemeris,
              { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
            );
            
            ephemTitle = `${parsed.historical_year}: ${parsed.event}`.trim();
            ephemEventText = parsed.event;
          }
        } catch (e) {
          console.log("Error auto-generando efeméride:", e.message);
        }
      }

      // 2. Obtener tendencias aprobadas, pendientes y alertas
      const pendingRes = await axios.get(
        `${SUPABASE_URL}/rest/v1/trends?status=eq.pending&order=detected_at.desc&limit=15`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      const pendingTrends = pendingRes.data || [];
      
      const curationRes = await axios.get(
        `${SUPABASE_URL}/rest/v1/trend_curation?select=*,trends(*)`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      
      // Ordenar todo por fecha de detección descendente y solo retener las de las últimas 24 horas
      const yesterday = new Date(new Date().getTime() - 24 * 3600 * 1000);
      const allCuration = (curationRes.data || [])
        .filter(t => t.trends?.detected_at && new Date(t.trends.detected_at) >= yesterday)
        .sort((a, b) => {
          const timeA = new Date(a.trends.detected_at).getTime();
          const timeB = new Date(b.trends.detected_at).getTime();
          return timeB - timeA;
        });

      const approvedTrends = allCuration
        .filter(t => t.safety_flag === false && t.trends && (t.trends.status === 'approved' || t.trends.status === 'published'))
        .sort((a, b) => (b.originality_score || 0) - (a.originality_score || 0))
        .slice(0, 8);

      const unsafeTrends = allCuration
        .filter(t => t.safety_flag === true && t.trends && t.trends.status === 'rejected')
        .slice(0, 5);

      // Buscar contenido ya generado hoy para saber si la efeméride está lista
      const dailyContentRes = await axios.get(
        `${SUPABASE_URL}/rest/v1/daily_content?date=ilike.${calendarDate}*`,
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      const generatedPosts = dailyContentRes.data || [];
      const ephemGenerated = generatedPosts.some(p => {
         if (!p.ephemeris_text || !ephemEventText) return false;
         const cleanP = p.ephemeris_text.replace(/[^a-z0-9]/gi, '').substring(0, 40);
         const cleanE = ephemEventText.replace(/[^a-z0-9]/gi, '').substring(0, 40);
         return cleanP.includes(cleanE) || cleanE.includes(cleanP);
      });

      let msg = `🌟 <b>CATÁLOGO Y SELECCIÓN DE CONTENIDO (${calendarDate}):</b>\n\n`;
      msg += `📜 <b>1. Efeméride Histórica:</b> ${ephemGenerated ? '✅ <i>(Generada)</i>' : ''}\n<i>"${escapeHTML(ephemTitle)}"</i>\n\n`;
      msg += `📈 <b>2. Tendencias Virales Curadas (Por Originalidad):</b>\n`;
      
      const inlineKeyboard = [];
      
      // Botón principal para Efeméride Histórica
      if (!ephemGenerated) {
        inlineKeyboard.push([{ text: '📜 Generar Efeméride Histórica', callback_data: 'gen_ephem_today' }]);
      }

      const trendButtons = [];
      if (approvedTrends && approvedTrends.length) {
          approvedTrends.forEach((t, index) => {
              const isTrendGenerated = t.trends.status === 'published';
              msg += `${index + 1}. ${isTrendGenerated ? '✅ ' : ''}<b>${escapeHTML(t.trends.topic)}</b> (Score: <code>${t.originality_score}</code>)\n`;
              if (!isTrendGenerated) {
                trendButtons.push({
                  text: `🚀 Trend #${index + 1}`,
                  callback_data: `gen_tr_${t.trend_id.substring(0, 36)}`
                });
              }
          });
      } else {
          msg += `<i>No hay tendencias adicionales aprobadas aún.</i>\n`;
      }
      
      if (unsafeTrends && unsafeTrends.length) {
          msg += `\n⚠️ <b>Alertas y Noticias Delicadas (Descartadas por IA):</b>\n`;
          unsafeTrends.forEach((t) => {
              msg += `- 🚨 ${escapeHTML(t.trends.topic)} (<i>${escapeHTML(t.safety_reason || 'Tragedia/Sensible')}</i>)\n`;
          });
      }
      
      msg += `\n⏳ <b>Pendientes de curaduría:</b>\n`;
      if (pendingTrends && pendingTrends.length) {
          pendingTrends.forEach(t => {
              msg += `- ${escapeHTML(t.topic)} [${escapeHTML(t.source)}]\n`;
          });
      } else {
          msg += `No hay tendencias pendientes.\n`;
      }
      
      // Organizar botones de tendencias en filas de 2
      for (let i = 0; i < trendButtons.length; i += 2) {
          inlineKeyboard.push(trendButtons.slice(i, i + 2));
      }

      if (msg.length > 3900) {
          msg = msg.substring(0, 3900) + '\n\n... (Catálogo truncado por límite de caracteres de Telegram)';
      }

      await bot.sendMessage(targetChatId, msg, {
        parse_mode: 'HTML',
        reply_markup: inlineKeyboard.length > 0 ? { inline_keyboard: inlineKeyboard } : undefined
      });
    } catch(err) {
      await bot.sendMessage(targetChatId, '❌ Error obteniendo catálogo de tendencias: ' + err.message);
    }
  }

  bot.on('message', async (msg) => {
    log('📩', `Mensaje recibido de Chat ID: ${msg.chat.id} (Esperado CHAT_ID: ${CHAT_ID}). Texto: "${msg.text || ''}"`)
    if (msg.chat.id !== CHAT_ID) return;
    const text = (msg.text || '').toLowerCase().trim();
    
    // Sincronizar el "Post Activo" en cada mensaje (crea una línea de ensamblaje)
    await state.syncActivePost();
    
    if (!text) return;
    
  if (text === '/start' || text === '/ayuda') {
    await bot.sendMessage(CHAT_ID,
      `🤖 *Bot Almaniq Activo - Nivel PRO*\n\n` +
      `*Panel de Control Principal:*\n` +
      `🚀 */tendencias_hoy* — Ver catálogo de noticias y generar contenido\n` +
      `👁️ */preview* — Centro de Control del post activo (Imágenes, Audio, Video, Redes)\n` +
      `📊 */cola* — Ver la lista de producción (posts en espera)\n\n` +
      `*Configuración Adicional:*\n` +
      `✍️ */agregar_tendencia_manual [txt]* — Añade tendencia manual\n` +
      `⚠️ */estado_disclosure* — Verifica disclosure de IA\n` +
      `🏷️ */categoria [tema]* — Cambia la categoría de generación\n` +
      `⏱️ */duracion [corta|larga]* — Cambia el formato de monetización\n` +
      `💻 */estado_sistema* — Revisa el estado del servidor y del bot`,
      { parse_mode: 'Markdown' }
    )
    return
  }

  if (text.startsWith('/categoria')) {
    const parts = text.split(' ');
    if (parts.length < 2) {
      await bot.sendMessage(CHAT_ID, `🏷️ *Categoría actual:* ${state.TARGET_CATEGORY || 'Aleatoria/General'}\nPara cambiarla usa: /categoria [tecnologia|historia|ciencia|entretenimiento|random]`, { parse_mode: 'Markdown' });
      return;
    }
    const cat = parts[1].toLowerCase();
    if (cat === 'random' || cat === 'general' || cat === 'cualquiera') {
      state.TARGET_CATEGORY = null;
      await bot.sendMessage(CHAT_ID, `✅ Categoría restablecida a *Aleatoria/General*. La próxima generación elegirá el mejor tema disponible.`, { parse_mode: 'Markdown' });
    } else {
      state.TARGET_CATEGORY = cat;
      await bot.sendMessage(CHAT_ID, `✅ Categoría establecida a: *${cat}*.\nLa próxima vez que uses /generar_dia, la IA se enfocará en este tema.`, { parse_mode: 'Markdown' });
    }
    return;
  }

  if (text.startsWith('/duracion')) {
    const parts = text.split(' ');
    if (parts.length < 2) {
      await bot.sendMessage(CHAT_ID, `⏱️ *Duración actual:* ${state.TARGET_DURATION}\nPara cambiarla usa: /duracion [corta|larga]\n(Larga = >60s para Monetización TikTok, Corta = <30s para YT Shorts)`, { parse_mode: 'Markdown' });
      return;
    }
    const dur = parts[1].toLowerCase();
    if (dur === 'corta' || dur === 'larga') {
      state.TARGET_DURATION = dur;
      await bot.sendMessage(CHAT_ID, `✅ Duración de monetización establecida a: *${dur}*.\nEl próximo Mega-Prompt se ajustará para generar un video de esta longitud.`, { parse_mode: 'Markdown' });
    } else {
      await bot.sendMessage(CHAT_ID, `❌ Formato inválido. Usa /duracion corta o /duracion larga`);
    }
    return;
  }

  if (text === '/estado_sistema') {
    const uptimeBot = process.uptime();
    const hours = Math.floor(uptimeBot / 3600);
    const mins = Math.floor((uptimeBot % 3600) / 60);
    
    await bot.sendMessage(CHAT_ID, 
      `💻 *Estado del Sistema Almaniq:*\n\n` +
      `⏱️ *Uptime Bot:* ${hours}h ${mins}m\n` +
      `🎯 *Post Activo:* ${state.TODAY || 'Ninguno'}\n` +
      `🏷️ *Categoría:* ${state.TARGET_CATEGORY || 'General'}\n` +
      `⏱️ *Duración Video:* ${state.TARGET_DURATION}\n` +
      `🤖 *Motor de Voz:* ${state.motorVozActivo}\n\n` +
      `✅ El servidor y el Cron de PM2 están operativos.`,
      { parse_mode: 'Markdown' }
    );
    return;
  }

  if (text === '/ver_descripcion_post') {
    const txtPath = path.join(state.SCENES_DIR, `post_text_${state.TODAY}.txt`)
    if (fs.existsSync(txtPath)) {
      const desc = fs.readFileSync(txtPath, 'utf8')
      await safeSend('📝 *Descripción del post (Local):*', { parse_mode: 'Markdown' })
      await safeSend(`\`\`\`\n${desc}\n\`\`\``, { parse_mode: 'Markdown' })
    } else {
      await safeSend('🔍 Buscando la descripción del post en Drive...')
      try {
        const { google } = require('googleapis')
        const oauth2 = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET)
        oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })
        const drive = google.drive({ version: 'v3', auth: oauth2 })

        const folderSearch = await drive.files.list({
          q: `'${process.env.GOOGLE_DRIVE_FOLDER_ID}' in parents and name='${state.TODAY}' and mimeType='application/vnd.google-apps.folder'`,
          fields: 'files(id,name)'
        })
        const dayFolder = folderSearch.data.files[0]
        if (!dayFolder) throw new Error('Carpeta del día no encontrada en Drive.')

        const filesRes = await drive.files.list({
          q: `'${dayFolder.id}' in parents and name contains '05_social_media_post'`,
          fields: 'files(id,name)'
        })
        const descFile = filesRes.data.files[0]
        if (!descFile) throw new Error('No se encontró el archivo de la descripción en Drive.')

        const descRes = await drive.files.get({ fileId: descFile.id, alt: 'media' })
        const descContent = descRes.data

        await safeSend('📝 *Descripción del post (Drive):*', { parse_mode: 'Markdown' })
        await safeSend(`\`\`\`\n${String(descContent)}\n\`\`\``, { parse_mode: 'Markdown' })
      } catch (err) {
        log('❌', `Error obteniendo descripción: ${err.message}`)
        await safeSend(`❌ No se encontró la descripción local ni en Drive. Genera primero el día o usa /publicar_post para crearla. (${err.message})`)
      }
    }
    return
  }

  // /saltar_post — Marcar el post actual como completado/saltado para procesar el siguiente
  if (text === '/saltar_post') {
    if (!state.TODAY) return;
    try {
      await axios.patch(
        `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${state.TODAY}`,
        { status: 'publicado_todo' },
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      )
      await bot.sendMessage(CHAT_ID, `⏭️ *Post saltado:*\n${state.TODAY} ha sido marcado como publicado.\nEl bot pasará al siguiente en la línea de ensamblaje.`, { parse_mode: 'Markdown' });
      await state.syncActivePost(); // Resincronizar inmediatamente
    } catch (err) {
      await bot.sendMessage(CHAT_ID, `❌ Error al saltar post: ${err.message}`);
    }
    return;
  }

  // bot.mostrarCola — Función reutilizable para mostrar la cola de producción

  // /cola — Ver la lista de producción pendiente en la base de datos
  if (text === '/cola' || text === '/queue') {
    await bot.mostrarCola(CHAT_ID)
    return
  }

  if (text === '/parar') {
    state.cancelRequested = true;
    await bot.sendMessage(CHAT_ID, '🛑 Cancelación solicitada. Los procesos en curso se detendrán en breve.');
    return;
  }

  if (text === '/publicar_video') {
    // Buscar el mejor formato disponible para publicar
    const formatsToCheck = [
      { file: `${state.TODAY}_shorts_final.mp4`, label: '📱 Vertical 9:16 (Shorts)', platform: 'TikTok/Reels' },
      { file: `${state.TODAY}_vertical_9x16.mp4`, label: '📱 Vertical 9:16', platform: 'TikTok/Reels' },
      { file: `${state.TODAY}_final.mp4`,         label: '🎬 Master',         platform: 'General' },
      { file: `${state.TODAY}_master.mp4`,        label: '🎬 Master',         platform: 'General' },
    ]
    let videoPath = null
    let videoLabel = ''
    for (const f of formatsToCheck) {
      const p = path.join(state.SCENES_DIR, f.file)
      if (fs.existsSync(p)) { videoPath = p; videoLabel = f.label; break }
    }

    if (!videoPath) {
      await bot.sendMessage(CHAT_ID,
        `❌ No se encontró ningún video para hoy.\n` +
        `Asegúrate de haber ensamblado el video con *listo* primero.`,
        { parse_mode: 'Markdown' }
      )
      return
    }

    // Mostrar previsualización antes de publicar
    const sizeMB = (fs.statSync(videoPath).size / 1024 / 1024).toFixed(1)

    // Obtener texto del post para la descripción
    let postTextPreview = 'Sin descripción disponible.'
    try {
      const txtPath = path.join(state.SCENES_DIR, `post_text_${state.TODAY}.txt`)
      if (fs.existsSync(txtPath)) {
        postTextPreview = fs.readFileSync(txtPath, 'utf8').substring(0, 300)
      }
    } catch(_) {}

    await bot.sendMessage(CHAT_ID,
      `🎥 *Previsualización antes de publicar:*\n\n` +
      `📁 Archivo: \`${path.basename(videoPath)}\`\n` +
      `📦 Tamaño: *${sizeMB} MB*\n` +
      `🏷️ Formato: ${videoLabel}\n\n` +
      `📝 *Descripción:*\n${postTextPreview}...\n\n` +
      `¿Publicar en TikTok, Facebook Reels y YouTube Shorts?`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '✅ Publicar en todas las plataformas', callback_data: 'confirm_publish_video' }
            ],
            [
              { text: '❌ Cancelar', callback_data: 'cancel_publish_video' }
            ]
          ]
        }
      }
    )
    // Guardar la ruta del video en memoria para el callback
    bot._pendingVideoPath = videoPath
    return
  }

  // /publicar_short_directo — Re-publicar el video de Shorts generado sin volver a procesarlo
  if (text === '/publicar_short_directo') {
    const finalPath = path.join(state.SCENES_DIR, state.TODAY + '_shorts_final.mp4')
    if (!fs.existsSync(finalPath)) {
      await bot.sendMessage(CHAT_ID, `❌ No se encontró ningún video procesado de Shorts para hoy.\nSube uno primero con /subir_video_shorts.`)
      return
    }

    const sizeMB = (fs.statSync(finalPath).size / 1024 / 1024).toFixed(1)
    let postTextPreview = 'Sin descripción disponible. Usa /publicar_post si necesitas que la IA lo redacte.'
    try {
      const txtPath = path.join(state.SCENES_DIR, `post_text_${state.TODAY}.txt`)
      if (fs.existsSync(txtPath)) postTextPreview = fs.readFileSync(txtPath, 'utf8').substring(0, 300)
    } catch (_) {}

    await bot.sendMessage(CHAT_ID,
      `🎥 *Recuperación de Previsualización:*\n\n` +
      `📁 Archivo: \`${path.basename(finalPath)}\`\n` +
      `📦 Tamaño: *${sizeMB} MB*\n` +
      `🏷️ Formato: 📱 Vertical 9:16 (Shorts)\n\n` +
      `📝 *Descripción:*\n${postTextPreview}...\n\n` +
      `¿Publicar en TikTok, Facebook Reels y YouTube Shorts?`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Publicar en todas las plataformas', callback_data: 'confirm_publish_video' }],
            [{ text: '🔄 Regenerar post con IA', callback_data: 'regenerate_post' }],
            [{ text: '❌ Cancelar', callback_data: 'cancel_publish_video' }]
          ]
        }
      }
    )
    bot._pendingVideoPath = finalPath
    return
  }

  // /generar_dia — Generar la eféméride completa del día: TXTs, portada, y prompt Meta AI
  if (text === '/publicar_post') {
    const imgPath = path.join(state.SCENES_DIR, `ephemeris_${state.TODAY}.jpg`)
    const txtPath = path.join(state.SCENES_DIR, `post_text_${state.TODAY}.txt`)

    if (!fs.existsSync(imgPath)) {
      await bot.sendMessage(CHAT_ID,
        `❌ No encuentro la portada local de hoy.\n\n` +
        `Archivo esperado:\n\`${imgPath}\`\n\n` +
        `Primero usa /subir_portada y enviame la imagen como FOTO.`,
        { parse_mode: 'Markdown' }
      )
      return
    }

    // ── Intentar descargar el post de Drive primero si no existe localmente ─────────
    if (!fs.existsSync(txtPath)) {
      await bot.sendMessage(CHAT_ID, `🔍 Buscando el texto del post en Google Drive...`)
      try {
        const { google } = require('googleapis')
        const oauth2 = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET)
        oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })
        const drive = google.drive({ version: 'v3', auth: oauth2 })

        const folderSearch = await drive.files.list({
          q: `'${process.env.GOOGLE_DRIVE_FOLDER_ID}' in parents and name='${state.TODAY}' and mimeType='application/vnd.google-apps.folder'`,
          fields: 'files(id,name)'
        })
        const dayFolder = folderSearch.data.files[0]
        
        if (dayFolder) {
          const filesRes = await drive.files.list({
            q: `'${dayFolder.id}' in parents and name contains '05_social_media_post_'`,
            fields: 'files(id,name)'
          })
          const postFile = filesRes.data.files[0]
          
          if (postFile) {
            const postRes = await drive.files.get({ fileId: postFile.id, alt: 'media' })
            // Guardar localmente
            fs.writeFileSync(txtPath, String(postRes.data), 'utf8')
            await bot.sendMessage(CHAT_ID, `✅ <b>Post descargado desde Drive:</b> <code>${postFile.name}</code>`, { parse_mode: 'HTML' })
          } else {
            await bot.sendMessage(CHAT_ID, `⚠️ No encontré el archivo 05_social_media_post en Drive.`)
          }
        } else {
          await bot.sendMessage(CHAT_ID, `⚠️ No encontré la carpeta del día en Drive.`)
        }
      } catch (err) {
        log('⚠️', `Error buscando post en Drive: ${err.message}`)
        await bot.sendMessage(CHAT_ID, `⚠️ Error conectando a Drive: ${err.message}`)
      }
    }

    // ── Generar post profesional con Groq AI si aún no existe el archivo ─────────
    if (!fs.existsSync(txtPath)) {
      await bot.sendMessage(CHAT_ID,
        `🤖 <b>Generando post profesional con IA...</b>\n` +
        `No encontré texto guardado — voy a redactar uno ahora con Groq.`,
        { parse_mode: 'HTML' }
      )

      let generatedPost = null
      try {
        // Obtener la efeméride del día desde Supabase
        const ephemRes = await axios.get(
          `${SUPABASE_URL}/rest/v1/ephemerides?display_date=eq.${state.TODAY}&limit=1&select=event,historical_day,historical_month,historical_year`,
          { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
        )
        const monthNames = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
        let fechaHistorica = state.TODAY
        let eventoTexto = 'Efeméride tecnológica del día'

        if (Array.isArray(ephemRes.data) && ephemRes.data.length > 0) {
          const e = ephemRes.data[0]
          eventoTexto = e.event || eventoTexto
          if (e.historical_year && e.historical_month && e.historical_day) {
            fechaHistorica = `${e.historical_day} de ${monthNames[e.historical_month - 1]} de ${e.historical_year}`
          }
        }

        // Prompt profesional de Director de Contenido
        const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
        const promptPost = [
          'Actúa como Director de Contenido de Almaniq, una marca especializada en historia de la tecnología, programación, software, Internet, inteligencia artificial y ciberseguridad.',
          '',
          'Tu misión es crear una publicación profesional, formal, atractiva y potencialmente viral para Facebook, TikTok, Instagram, LinkedIn y YouTube Community.',
          '',
          `Datos de la efeméride:`,
          `Fecha: ${fechaHistorica}`,
          `Título: ${eventoTexto.split('.')[0]}`,
          `Resumen: ${eventoTexto}`,
          '',
          'Instrucciones:',
          '1. Mantén un tono profesional, educativo y periodístico.',
          '2. Genera un gancho inicial que despierte curiosidad.',
          '3. Explica el acontecimiento en 2 o 3 párrafos breves.',
          '4. Destaca por qué este hecho fue importante para la evolución de la tecnología.',
          '5. Relaciona el acontecimiento con el mundo digital actual.',
          '6. Utiliza emojis de forma moderada y elegante.',
          '7. Finaliza con una pregunta que invite al debate y aumente la interacción.',
          '8. Incluye una llamada a la acción para visitar Almaniq.',
          '9. Agrega hashtags estratégicos relacionados con tecnología, historia e innovación.',
          '10. El texto debe parecer escrito por un medio especializado en tecnología.',
          '',
          'Devuelve el resultado EXACTAMENTE con esta estructura (sin añadir texto extra fuera de ella):',
          '',
          '🚀 Almaniq | Efeméride Tecnológica del Día',
          '',
          `📅 ${fechaHistorica}`,
          '',
          '[TEXTO PRINCIPAL — 2 o 3 párrafos con gancho + explicación del evento]',
          '',
          '🔍 ¿Por qué es importante hoy?',
          '[REFLEXIÓN — 2-3 frases conectando el evento con el presente digital]',
          '',
          '🌍 Más historias tecnológicas:',
          'https://codehistory.atpdev.dev',
          '',
          '▶️ youtube.com/@Almaniq',
          '',
          '🎵 tiktok.com/@Almaniq',
          '',
          '📱 facebook.com/Almaniq',
          '',
          '💬 [PREGUNTA PARA LA COMUNIDAD — una pregunta atractiva que invite al debate]',
          '',
          '[15 HASHTAGS RELEVANTES separados por espacios — incluye siempre #Almaniq #HistoriaDelCódigo #ATPDev #Programacion #Tecnologia #Historia]',
        ].join('\n')

        const completion = await groq.chat.completions.create({
          messages: [{ role: 'user', content: promptPost }],
          model: 'llama-3.3-70b-versatile',
          temperature: 0.5,
          max_tokens: 1800,
        })
        generatedPost = completion.choices[0]?.message?.content?.trim()
        if (!generatedPost || generatedPost.length < 100) throw new Error('Respuesta vacía de Groq')

      } catch (aiErr) {
        log('⚠️', `Groq post generation failed: ${aiErr.message}`)
        generatedPost = null
      }

      // Usar post generado por IA o fallback mínimo
      const postToSave = generatedPost || (
        `🚀 Almaniq | Efeméride Tecnológica del Día\n\n` +
        `📅 ${state.TODAY}\n\n` +
        `Descubre la historia tecnológica de hoy en Almaniq.\n\n` +
        `🌍 Más historias tecnológicas:\nhttps://codehistory.atpdev.dev\n\n` +
        `▶️ youtube.com/@Almaniq\n\n` +
        `🎵 tiktok.com/@Almaniq\n\n` +
        `📱 facebook.com/Almaniq\n\n` +
        `#Almaniq #HistoriaDelCódigo #ATPDev #Tecnologia #Historia`
      )

      fs.writeFileSync(txtPath, postToSave, 'utf8')

      if (generatedPost) {
        await bot.sendMessage(CHAT_ID,
          `✅ <b>Post profesional generado con IA</b> y guardado en:\n<code>${txtPath}</code>`,
          { parse_mode: 'HTML' }
        )
      } else {
        await bot.sendMessage(CHAT_ID,
          `⚠️ No pude generar con IA — usando texto de respaldo básico.\nGuardado en: <code>${txtPath}</code>`,
          { parse_mode: 'HTML' }
        )
      }
    }

    // ── Leer el post y mostrarlo completo ────────────────────────────────────
    const fullPostText = fs.readFileSync(txtPath, 'utf-8')
    const sizeMB = (fs.statSync(imgPath).size / 1024 / 1024).toFixed(2)

    // Enviar primero la imagen con caption corto (límite 1024 chars en captions de foto)
    await bot.sendPhoto(CHAT_ID, imgPath, {
      caption:
        `📢 <b>Previsualización del Post Gráfico</b>\n\n` +
        `🖼️ Portada: <code>${path.basename(imgPath)}</code>\n` +
        `📦 Tamaño: <b>${sizeMB} MB</b>\n\n` +
        `El texto completo del post va en el siguiente mensaje. ⬇️`,
      parse_mode: 'HTML'
    })

    // Extraer partes para cada red social
    let fbText = fullPostText;
    let ttText = '';
    let ytText = '';
    
    if (fullPostText.includes('=== 📱 FACEBOOK ===')) {
      const parts = fullPostText.split('=== 📱 FACEBOOK ===');
      if (parts.length > 1) {
        const rest = parts[1];
        fbText = rest.split('=== 🎵 TIKTOK ===')[0].trim();
        
        if (rest.includes('=== 🎵 TIKTOK ===')) {
          const ttParts = rest.split('=== 🎵 TIKTOK ===')[1];
          ttText = ttParts.split('=== ▶️ YOUTUBE COMMUNITY ===')[0].trim();
          
          if (ttParts.includes('=== ▶️ YOUTUBE COMMUNITY ===')) {
            ytText = ttParts.split('=== ▶️ YOUTUBE COMMUNITY ===')[1].trim();
          }
        }
      }
    }

    const escapeHTML = (str) => (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    await bot.sendMessage(CHAT_ID, `📝 <b>Texto de Facebook (EL ÚNICO QUE SE PUBLICARÁ):</b>\n\n${escapeHTML(fbText)}`, { parse_mode: 'HTML' });
    
    if (ttText || ytText) {
      let otherText = '';
      if (ttText) otherText += `=== 🎵 TIKTOK ===\n${ttText}\n\n`;
      if (ytText) otherText += `=== ▶️ YOUTUBE COMMUNITY ===\n${ytText}`;
      
      const MAX_MSG = 4000;
      if (otherText.length <= MAX_MSG) {
        await bot.sendMessage(CHAT_ID, `📌 <b>Otros textos generados (para que los copies manualmente):</b>\n<pre>${escapeHTML(otherText)}</pre>`, { parse_mode: 'HTML' });
      }
    }

    // Botones de acción
    await bot.sendMessage(CHAT_ID,
      `¿Publicar <b>SÓLO EL TEXTO DE FACEBOOK</b> en tu página oficial?`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: '✅ Publicar en Facebook', callback_data: 'confirm_publish_post' }],
            [{ text: '🔄 Regenerar post con IA', callback_data: 'regenerate_post' }],
            [{ text: '❌ Cancelar', callback_data: 'cancel_publish_post' }]
          ]
        },
        parse_mode: 'HTML'
      }
    )
    return
  }


  // /generar_dia — Muestra el catálogo para elegir qué generar, o genera una fecha específica
  if (text.startsWith('/generar_dia')) {
    const parts = (msg.text || '').trim().split(' ')
    const specificDate = parts.length > 1 ? parts[1] : null
    if (specificDate) {
      await bot.generarContenidoCompleto(specificDate)
    } else if (typeof bot.mostrarCatalogo === 'function') {
      await bot.mostrarCatalogo(CHAT_ID)
    } else {
      await bot.generarContenidoCompleto(state.TODAY)
    }
    return
  }

  // /borrar o /eliminar — Eliminar un post de la cola por su fecha/slug
  if (text.startsWith('/borrar') || text.startsWith('/eliminar')) {
    const parts = text.trim().split(' ')
    if (parts.length < 2) {
      await bot.sendMessage(CHAT_ID, '⚠️ <b>Uso:</b> <code>/borrar &lt;fecha_o_slug&gt;</code>\nEjemplo: <code>/borrar 2026-07-20_3058</code>', { parse_mode: 'HTML' })
      return
    }
    const slugToDelete = parts[1].trim()
    try {
        // 1. Obtener el ephemeris_text para revertir la tendencia
        try {
          const dcRes = await axios.get(
            `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${encodeURIComponent(slugToDelete)}&select=ephemeris_text`,
            { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
          );
          if (dcRes.data && dcRes.data.length > 0 && dcRes.data[0].ephemeris_text) {
             const ephemerisText = dcRes.data[0].ephemeris_text;
             const baseTopic = ephemerisText.split('(Fuente')[0].trim();
             const searchTopic = baseTopic.substring(0, 40);
             if (searchTopic) {
               await axios.patch(
                 `${SUPABASE_URL}/rest/v1/trends?topic=ilike.*${encodeURIComponent(searchTopic)}*&status=eq.published`,
                 { status: 'approved' },
                 { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
               );
             }
          }
        } catch(err) {
          console.error("Error intentando revertir la tendencia", err.message);
        }

        await axios.delete(
          `${SUPABASE_URL}/rest/v1/daily_content?date=eq.${encodeURIComponent(slugToDelete)}`,
          { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
        )
        await bot.sendMessage(CHAT_ID, `🗑️ <b>Post eliminado de la cola (y devuelto al catálogo):</b>\n<code>${escapeHTML(slugToDelete)}</code>`, { parse_mode: 'HTML' })
      if (state.MANUAL_ACTIVE_POST === slugToDelete) {
        state.MANUAL_ACTIVE_POST = null
        await state.syncActivePost()
      }
      if (typeof bot.mostrarCola === 'function') {
        await bot.mostrarCola(CHAT_ID)
      }
    } catch (e) {
      await bot.sendMessage(CHAT_ID, `❌ Error al eliminar el post: ${e.message}`)
    }
    return
  }

  // /preview o /vista_previa — Ver la tarjeta de moderación del post activo
  if (text.startsWith('/preview') || text.startsWith('/vista_previa')) {
    const parts = text.trim().split(' ')
    const targetSlug = parts.length > 1 ? parts[1] : null
    await bot.mostrarPreview(targetSlug)
    return
  }

  // /escenas — Obtener las escenas (por defecto la más reciente, o la de una fecha específica)
  if (text.startsWith('/escenas')) {
    const parts = text.split(' ')
    const specificDate = parts.length > 1 ? parts[1] : null
    await bot.enviarEscenasDeHoy(specificDate)
    return
  }

  // /generar_escenas — Llamar a la API para generar las imágenes de las escenas con Pollinations
  if (text.startsWith('/generar_escenas')) {
    const parts = text.split(' ')
    const specificDate = parts.length > 1 ? parts[1] : null
    
    await bot.sendMessage(CHAT_ID, '⏳ Generando imágenes de escenas con Pollinations y subiendo a Drive. Esto puede tardar unos minutos...')
    
    try {
      const payload = {
        secret: process.env.CRON_SECRET || '',
        date: specificDate || state.TODAY
      }
      
      const appUrl = process.env.LOCAL_API_URL || 'http://localhost:3001'
      const res = await axios.post(`${appUrl}/api/daily-content/generate-images`, payload)
      
      if (res.data.success) {
        await bot.sendMessage(CHAT_ID, `✅ ¡Imágenes generadas exitosamente!\n${res.data.message}`)
      } else {
        await bot.sendMessage(CHAT_ID, `⚠️ Ocurrió algo inesperado: ${res.data.error}`)
      }
    } catch (err) {
      log('❌', `Error en /generar_escenas: ${err.message}`)
      await bot.sendMessage(CHAT_ID, `❌ Error al generar escenas: ${err.response?.data?.details || err.message}`)
    }
    return
  }
  // "listo" — Confirmar antes de ensamblar el video final
  if (text.toLowerCase() === 'listo') {
    if (state.isDownloading) {
      await bot.sendMessage(CHAT_ID, '⏳ *¡Aún estoy descargando los clips!*\nPor favor espera a que termine (te avisaré con un mensaje) antes de empezar el ensamblaje.', { parse_mode: 'Markdown' })
      return
    }
    const existingClips = fs.readdirSync(state.SCENES_DIR).filter(f => f.endsWith('.mp4') && !f.includes('final') && !f.includes('output') && !f.includes('proc_'))
    if (existingClips.length === 0) {
      await bot.sendMessage(CHAT_ID, '⚠️ No encontré ningún clip en disco. Reenvíame los videos de Meta AI primero.')
      return
    }

    // Detectar intro/outro
    const introFiles = fs.existsSync(INTRO_DIR) ? fs.readdirSync(INTRO_DIR).filter(f => f.endsWith('.mp4')).sort().reverse() : []
    const outroFiles = fs.existsSync(OUTRO_DIR) ? fs.readdirSync(OUTRO_DIR).filter(f => f.endsWith('.mp4')).sort().reverse() : []
    const hasScript = fs.existsSync(path.join(state.SCENES_DIR, 'script.json'))

    // Detectar narración completa
    const narracionFiles = fs.readdirSync(state.SCENES_DIR).filter(f => f.startsWith('narracion_completa') && /\.(mp3|ogg|m4a|wav|aac|opus)$/i.test(f))
    const hasNarracionCompleta = narracionFiles.length > 0

    // Contar audios subidos manualmente
    const audioDir = getAudioDir()
    const uploadedAudios = fs.existsSync(audioDir)
      ? fs.readdirSync(audioDir).filter(f => /\.(mp3|ogg|m4a|wav|aac|opus)$/i.test(f)).length
      : 0
    const ttsAudios = fs.readdirSync(state.SCENES_DIR).filter(f => f.startsWith('voiceover_') && f.endsWith('.mp3')).length
    const totalAudios = uploadedAudios + ttsAudios
    
    let audioStatus = `⚠️ Sin audios — el video tendrá silencio`
    if (hasNarracionCompleta) {
      audioStatus = `✅ Narración Completa cargada (se ajustará al video)`
    } else if (totalAudios > 0) {
      audioStatus = `✅ ${totalAudios} audios por fotograma listos`
    }

    const opts = {
      parse_mode: 'Markdown',
      reply_markup: {
        inline_keyboard: hasNarracionCompleta ? [
          [
            { text: '🎬 ¡Ensamblar con Narración Completa!', callback_data: 'confirm_ensamble' },
            { text: '❌ Cancelar', callback_data: 'cancel_ensamble' }
          ]
        ] : [
          [
            { text: `🗣️ Cambiar voz (actual: ${state.motorVozActivo.replace('es-MX-', '').replace('es-ES-', '').replace('Neural', '')})`, callback_data: 'pre_ensamble_voz' }
          ],
          [
            { text: '🎬 ¡Ensamblar con esta voz!', callback_data: 'confirm_ensamble' },
            { text: '❌ Cancelar', callback_data: 'cancel_ensamble' }
          ]
        ]
      }
    }
    
    await bot.sendMessage(CHAT_ID,
      `🎬 *Resumen antes de ensamblar:*\n\n` +
      `🎥 Clips: *${existingClips.length}*\n` +
      `🗣️ Voz TTS: ${hasNarracionCompleta ? 'Ignorada (usando audio completo)' : `*${state.motorVozActivo}*`}\n` +
      `🎙️ Guion/Audios: ${hasScript ? `✅ script.json cargado` : (hasNarracionCompleta ? `✅ Modo profesional` : (totalAudios > 0 ? `✅ audios subidos manualmente` : `⚠️ Sin guion (sin narración)`))}\n` +
      `📢 Estado audio: ${audioStatus}\n` +
      `🎬 Intro: ${introFiles.length > 0 ? `✅ \`${introFiles[0]}\`` : '⚠️ Sin intro'}\n` +
      `🏁 Salida: ${outroFiles.length > 0 ? `✅ \`${outroFiles[0]}\`` : '⚠️ Sin salida'}\n\n` +
      `👆 *Toca «Ensamblar» para continuar:*`,
      opts
    )
    return
  }

  // /subir_audio_text — Activar modo espera de texto narración F1-F25
  if (text === '/subir_audio_text') {
    state.pendingUploadMode = 'audio_text'
    await bot.sendMessage(CHAT_ID,
      `📝 *Modo: Subir NARRACIÓN en TEXTO activado*\n\n` +
      `Pega ahora el texto completo con el formato F1-F25 que te dio Meta AI.\n\n` +
      `*Formato aceptado:*\n` +
      `\`F1: En 1856, en un pequeño pueblo de Croacia...\`\n` +
      `\`F2: Nació Nikola Tesla, hijo de...\`\n` +
      `_(con o sin asteriscos *F1:*, tal como llega de Meta AI)_\n\n` +
      `🎙️ El bot parseará cada fotograma y generará el audio TTS de forma automática.`,
      { parse_mode: 'Markdown' }
    )
    return
  }

  // Detectar guion F1-F25 pegado como texto plano
  // Acepta: comando /guion, modo audio_text, o formato automático F1: (con o sin * o _)
  const rawText = msg.text || ''
  const isCommand = rawText.trim().startsWith('/') && !rawText.trim().startsWith('/guion')
  
  const looksLikeGuion = !isCommand && (
    text.startsWith('/guion') ||
    state.pendingUploadMode === 'audio_text' ||
    rawText.trim().startsWith('=== GUION') ||
    rawText.trim().startsWith('*NARRACIÓN') ||
    rawText.trim().startsWith('NARRACIÓN COMPLETA') ||
    /[_*]*[fF]1[_*]*\s*[:\-–—=]/.test(rawText)
  )

  if (looksLikeGuion) {
    try {
      // ── 1. Limpiar ruido de Meta AI ────────────────────────────────────────────
      let clean = rawText
        .replace(/\*?PARA GENERAR EL AUDIO[\s\S]*/i, '')
        .replace(/Si quieres que yo te genere[\s\S]*/i, '')
        .replace(/¿Qué hacemos ahora\?[\s\S]*/i, '')
        .replace(/O si prefieres grabarlo[\s\S]*/i, '')

      // ── 2. Parsear F1:, F2:... con o sin asteriscos/guiones bajos (_F1:_, *F1:*) ──
      const regex = /[_*]*[fF](\d+)[_*]*\s*[:\-–—=]\s*[_*]*(.+?)(?=\n\s*[_*]*[fF]\d+[_*]*\s*[:\-–—=]|$)/gs
      let match
      const framesData = []

      while ((match = regex.exec(clean)) !== null) {
        const frameNum = parseInt(match[1])
        const frameText = match[2]
          .replace(/^[_*\s]+|[_*\s]+$/g, '') // Quitar guiones bajos, asteriscos y espacios del inicio/fin
          .replace(/\s+/g, ' ')              // Normalizar espacios
          .trim()
        if (frameText.length > 2) {
          framesData.push({ frame: frameNum, text: frameText })
        }
      }

      if (framesData.length > 0) {
        framesData.sort((a, b) => a.frame - b.frame)
        fs.writeFileSync(path.join(state.SCENES_DIR, 'script.json'), JSON.stringify(framesData, null, 2), 'utf8')

        const escapeHTML = str => (str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        const preview = framesData.slice(0, 5)
          .map(f => `  <b>F${f.frame}:</b> ${escapeHTML(f.text.substring(0, 60))}${f.text.length > 60 ? '…' : ''}`)
          .join('\n')

        state.pendingUploadMode = null // Limpiar modo al recibir el texto
        await bot.sendMessage(CHAT_ID,
          `✅ <b>¡Guion detectado!</b> ${framesData.length} fotogramas F1-F25 parseados.\n\n` +
          `<b>Vista previa:</b>\n${preview}\n\n` +
          `🤖 <b>Limpiando y profesionalizando el guion con IA...</b>`,
          { parse_mode: 'HTML' }
        )
        await bot.sendMessage(CHAT_ID, `💡 <i>Tip: mientras proceso el guion, puedes seguir enviando los clips de Meta AI.</i>`, { parse_mode: 'HTML' })

        // ── 3. Generar TTS con texto limpiado por Groq ───────────────────────────
        ;(async () => {
          try {
            const { spawnSync } = require('child_process')
            // Limpiar con Groq primero
            const rawForGroq = framesData.map(f => f.text).join('\n')
            const groqCleaned = await cleanScriptWithAI(rawForGroq)
            const fullText = groqCleaned || framesData.map(f => f.text).join(' ')
            if (groqCleaned) {
              log('🤖', 'Groq limpio el guion: ' + groqCleaned.length + ' chars')
              await bot.sendMessage(CHAT_ID,
                `✅ <b>Guion limpiado con IA</b>\n` +
                `<i>${escapeHTML(groqCleaned.substring(0, 150))}...</i>\n\n` +
                `🎙️ <b>Generando audio TTS continuo...</b>`,
                { parse_mode: 'HTML' }
              )
            } else {
              await bot.sendMessage(CHAT_ID, `🎙️ <b>Generando audio TTS...</b>`, { parse_mode: 'HTML' })
            }
            const audioPath = path.join(state.SCENES_DIR, 'narracion_completa.mp3')
            const textPath = path.join(state.SCENES_DIR, 'temp_text_completo.txt')
            fs.writeFileSync(textPath, fullText, 'utf8')

            let exitoTTS = false
            const result = spawnSync('python', [
              '-m', 'edge_tts',
              '--voice', state.motorVozActivo,
              `--rate=${state.velocidadVozActiva}`,
              '-f', textPath,
              '--write-media', audioPath
            ], { encoding: 'utf8', timeout: 60000 })

            if (result.status === 0 && fs.existsSync(audioPath)) {
              exitoTTS = true
            } else {
              log('⚠️', `TTS falló para narración completa: ${result.stderr || 'error desconocido'}`)
            }

            // Detectar BGM inteligente basado en el texto del guion
            const bgmTag = selectBGMByContext(fullText)
            const bgmPath = findBGMByTag(bgmTag)

            await bot.sendMessage(CHAT_ID,
              `🎙️ <b>¡Audio TTS generado!</b>\n\n` +
              (exitoTTS ? `✅ <b>Narración Completa</b> lista sin cortes\n` : `⚠️ <b>Falló la generación de audio</b>\n`) +
              `\n🎵 <b>Música seleccionada:</b> ${bgmTag}` +
              (bgmPath ? ` → <code>${path.basename(bgmPath)}</code>` : ' (no encontrada, sin fondo)') +
              `\n\nEscribe <b>listo</b> cuando hayas enviado todos los clips de Meta AI para ensamblar el video.`,
              { parse_mode: 'HTML' }
            )
          } catch (bgErr) {
            log('❌', `Error en la generación TTS en background: ${bgErr.message}`)
            await bot.sendMessage(CHAT_ID, `❌ Error en generación TTS: ${bgErr.message}`)
          }
        })()

      } else {
        // Fallback: guardar texto completo limpio
        const cleanFallback = rawText
          .replace(/\*?PARA GENERAR[\s\S]*/i, '')
          .replace(/\*/g, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
        if (cleanFallback.length > 50) {
          fs.writeFileSync(path.join(state.SCENES_DIR, 'script.txt'), cleanFallback, 'utf8')
          await bot.sendMessage(CHAT_ID,
            `⚠️ <b>No detecté el formato F1:, F2: correctamente.</b>\n` +
            `Guardé el texto como fallback en <code>script.txt</code>.\n\n` +
            `💡 Envía el mensaje de Meta AI <b>sin modificar</b>, tal como lo recibes.`,
            { parse_mode: 'HTML' }
          )
        } else {
          await bot.sendMessage(CHAT_ID,
            `❌ No pude detectar ningún fotograma F1:...F25: en tu mensaje.\nEnvía el guion completo de Meta AI sin modificarlo.`
          )
        }
      }
    } catch (handlerErr) {
      log('❌', `Error procesando el guion: ${handlerErr.message}`)
      await bot.sendMessage(CHAT_ID, `❌ Error procesando el guion: ${handlerErr.message}`)
    }
    return
  }




  // /subir_musica — Subir pista de música de fondo personalizada
  if (text === '/subir_musica' || text.startsWith('/subir_musica ')) {
    const parts = (msg.text || '').trim().split(' ')
    const tagArg = parts[1] ? parts[1].toLowerCase() : null
    const validTags = ['tecnologico', 'inspiracional', 'epico', 'dramatico', 'cientifico', 'futuro', 'general']

    if (!tagArg || !validTags.includes(tagArg)) {
      await bot.sendMessage(CHAT_ID,
        '*🎵 Comando: /subir_musica [categoria]*\n\n' +
        'Envía el comando con la categoría donde guardar la música:\n\n' +
        '*/subir_musica tecnologico* — software, internet, código\n' +
        '*/subir_musica inspiracional* — inventores, pioneros, fundadores\n' +
        '*/subir_musica epico* — conquistas, batallas, NASA\n' +
        '*/subir_musica dramatico* — crisis, tragedias, fracasos\n' +
        '*/subir_musica cientifico* — descubrimientos, Nobel, laboratorio\n' +
        '*/subir_musica futuro* — IA, robots, blockchain\n' +
        '*/subir_musica general* — comodín para cualquier efeméride\n\n' +
        '💡 Ejemplo: */subir_musica epico* y luego envía el MP3\n' +
        'El bot reemplazará la pista anterior de esa categoría.',
        { parse_mode: 'Markdown' }
      )
      return
    }

    state.pendingUploadMode = 'musica_' + tagArg
    const musicDir = require('path').join(__dirname, '..', 'assets', 'audio', 'music')
    const existing = require('fs').existsSync(require('path').join(musicDir, tagArg + '.mp3'))

    await bot.sendMessage(CHAT_ID,
      '*🎵 Modo: Subir MÚSICA [' + tagArg.toUpperCase() + '] activado*\n\n' +
      'Envíame ahora el archivo MP3.\n\n' +
      (existing
        ? '♻️ _Ya tienes música para esta categoría. La nueva la reemplazará._'
        : '_No hay música para esta categoría aún._') +
      '\n\nLa música se usará automáticamente cuando el contexto de la efeméride coincida con *' + tagArg + '*.',
      { parse_mode: 'Markdown' }
    )
    return
  }

  // /subir_audio_completo — Subir audio completo de narración (se adapta al video)

  // /subir_video_shorts — Subir video ya editado o tomar de Drive automáticamente
  if (text === '/subir_video_shorts' || text.startsWith('/subir_video_shorts')) {
    const parts = (msg.text || '').trim().split(' ')
    const forceManual = parts[1] === 'manual'

    await bot.sendMessage(CHAT_ID,
      '🎬 *Comando: /subir_video_shorts*\n\n' +
      'Opciones:\n' +
      '1️⃣ *Envíame el video directamente* — el bot lo procesa y publica\n' +
      '2️⃣ *Escanear Drive automáticamente* — busca el video de hoy en la raíz de Drive\n\n' +
      '¿Qué prefieres?',
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '📁 Buscar en Drive automáticamente', callback_data: 'shorts_from_drive' },
            ],
            [
              { text: '📤 Voy a enviar el video ahora', callback_data: 'shorts_manual_upload' }
            ]
          ]
        }
      }
    )
    return
  }

  if (text === '/subir_audio_completo') {
    state.pendingUploadMode = 'audio_completo'
    const existing = path.join(state.SCENES_DIR, 'narracion_completa.mp3')
    const hasExisting = fs.existsSync(existing)
    await bot.sendMessage(CHAT_ID,
      `🎙️ *Modo: Subir NARRACIÓN COMPLETA activado*\n\n` +
      `Envíame el audio completo de narración (MP3, OGG, M4A, etc.).\n\n` +
      `✨ *El bot lo adaptará automáticamente:*\n` +
      `• Detecta la duración de tus 25 clips (ej: 125 segundos)\n` +
      `• Ajusta la velocidad del audio para que encaje exactamente\n` +
      `• Le añade la música de fondo al momento de ensamblar\n\n` +
      (hasExisting ? `♻️ _Ya tienes una narración cargada hoy. La nueva la reemplazará._` : `_Aún no tienes narración para hoy._`),
      { parse_mode: 'Markdown' }
    )
    return
  }

  // /subir_intro — Poner el bot en modo espera de video de intro
  if (text === '/subir_intro') {
    const existing = fs.existsSync(INTRO_DIR)
      ? fs.readdirSync(INTRO_DIR).filter(f => f.endsWith('.mp4')).sort().reverse()
      : []
    state.pendingUploadMode = 'intro'
    let msg2 = `🎬 *Modo: Subir INTRO activado*\n\nEnvíame ahora el video de intro (máx. 5 segundos).\nSe guardará con timestamp y se usará en todos los ensamblajes.\n\n`
    if (existing.length > 0) {
      msg2 += `📁 *Versiones guardadas (${existing.length}):*\n`
      existing.slice(0, 5).forEach((f, i) => { msg2 += `  ${i + 1}. \`${f}\`\n` })
      msg2 += `\n_El más reciente se usa automáticamente._`
    } else {
      msg2 += `_Aún no tienes ningún intro guardado._`
    }
    await bot.sendMessage(CHAT_ID, msg2, { parse_mode: 'Markdown' })
    return
  }

  // /subir_salida — Poner el bot en modo espera de video de outro/salida
  if (text === '/subir_salida') {
    const existing = fs.existsSync(OUTRO_DIR)
      ? fs.readdirSync(OUTRO_DIR).filter(f => f.endsWith('.mp4')).sort().reverse()
      : []
    state.pendingUploadMode = 'outro'
    let msg2 = `🏁 *Modo: Subir SALIDA activado*\n\nEnvíame ahora el video de cierre/despedida (máx. 5 segundos).\nSe guardará con timestamp y se usará en todos los ensamblajes.\n\n`
    if (existing.length > 0) {
      msg2 += `📁 *Versiones guardadas (${existing.length}):*\n`
      existing.slice(0, 5).forEach((f, i) => { msg2 += `  ${i + 1}. \`${f}\`\n` })
      msg2 += `\n_El más reciente se usa automáticamente._`
    } else {
      msg2 += `_Aún no tienes ninguna salida guardada._`
    }
    await bot.sendMessage(CHAT_ID, msg2, { parse_mode: 'Markdown' })
    return
  }

  // /subir_audio — Activar modo espera de archivos de audio (narración F1-F25)
  if (text === '/subir_audio') {
    const audioDir = getAudioDir()
    const existing = fs.readdirSync(audioDir).filter(f => /\.(mp3|ogg|m4a|wav|aac|opus)$/i.test(f)).sort()
    state.audioUploadCounter = existing.length > 0
      ? Math.max(...existing.map(f => detectFrameNumber(f) || 0))
      : 0
    state.pendingUploadMode = 'audio'
    let msg2 = `🎤 *Modo: Subir AUDIO activado*\n\n` +
      `Envíame los audios de narración uno a uno.\n\n` +
      `*El bot detecta el fotograma automáticamente:*\n` +
      `• Nombra el archivo con F: \`F1.mp3\`, \`audio_F5.ogg\`, \`F12.m4a\`\n` +
      `• O envíalos en orden y el bot los numera en secuencia.\n\n`
    if (existing.length > 0) {
      msg2 += `📁 *Audios cargados hoy (${existing.length}):*\n`
      existing.slice(0, 10).forEach(f => { msg2 += `  ✅ \`${f}\`\n` })
      if (existing.length > 10) msg2 += `  ...y ${existing.length - 10} más.\n`
      msg2 += `\n_Escribe /audio_estado para ver el resumen completo._`
    } else {
      msg2 += `_Aún no tienes audios para hoy. Empieza enviando F1._`
    }
    await bot.sendMessage(CHAT_ID, msg2, { parse_mode: 'Markdown' })
    return
  }

  // /audio_estado — Ver resumen de audios cargados
  if (text === '/audio_estado') {
    const audioDir = getAudioDir()
    const audioFiles = fs.existsSync(audioDir)
      ? fs.readdirSync(audioDir).filter(f => /\.(mp3|ogg|m4a|wav|aac|opus)$/i.test(f))
      : []
    if (audioFiles.length === 0) {
      await bot.sendMessage(CHAT_ID,
        `🎤 *Estado de Audios — ${state.TODAY}*\n\n` +
        `❌ No tienes ningún audio cargado para hoy.\n` +
        `Usa */subir_audio* para empezar a subir los audios F1-F25.`,
        { parse_mode: 'Markdown' }
      )
      return
    }
    // Mapear qué frames F tienen audio
    const frameMap = {}
    audioFiles.forEach(f => {
      const n = detectFrameNumber(f)
      if (n) frameMap[n] = f
    })
    const loaded = Object.keys(frameMap).map(Number).sort((a, b) => a - b)
    const missing = []
    for (let i = 1; i <= 25; i++) { if (!frameMap[i]) missing.push(i) }
    let msg3 = `🎤 *Estado de Audios — ${state.TODAY}*\n\n`
    msg3 += `✅ *Cargados (${loaded.length}/25):* ${loaded.map(n => `F${n}`).join(', ')}\n`
    if (missing.length > 0) {
      msg3 += `❌ *Faltantes:* ${missing.map(n => `F${n}`).join(', ')}\n`
    } else {
      msg3 += `🎉 *¡Todos los 25 fotogramas tienen audio!*\n`
    }
    msg3 += `\n💡 El ensamblador usará estos audios en lugar de generar voz TTS.`
    await bot.sendMessage(CHAT_ID, msg3, { parse_mode: 'Markdown' })
    return
  }

  // /estado — Ver clips guardados + intro/salida activos
  if (text === '/estado') {
    const existingClips = fs.existsSync(state.SCENES_DIR) ? fs.readdirSync(state.SCENES_DIR).filter(f => f.endsWith('.mp4') && !f.includes('final') && !f.includes('output') && !f.includes('proc_')) : []
    const introFiles = fs.existsSync(INTRO_DIR) ? fs.readdirSync(INTRO_DIR).filter(f => f.endsWith('.mp4')) : []
    const outroFiles = fs.existsSync(OUTRO_DIR) ? fs.readdirSync(OUTRO_DIR).filter(f => f.endsWith('.mp4')) : []
    
    await bot.sendMessage(CHAT_ID,
      `📊 *Estado actual (${state.TODAY}):*\n\n` +
      `🎥 Clips guardados: *${existingClips.length}*\n` +
      `🎬 Intro activo: ${introFiles.length > 0 ? '✅ Sí' : '❌ No'}\n` +
      `🏁 Salida activa: ${outroFiles.length > 0 ? '✅ Sí' : '❌ No'}\n` +
      `🗣️ Voz actual: *${state.motorVozActivo}*\n\n` +
      `Para ver el estado de los audios, usa /audio_estado.`,
      { parse_mode: 'Markdown' }
    )
    return
  }

  // /reset — Reiniciar el contador de hoy
  if (text === '/reset') {
    state.sceneCounter = 0
    state.audioUploadCounter = 0
    state.downloadQueue = []
    state.receivedScenes = []
    state.failedClips = []
    state.isDownloading = false
    await bot.sendMessage(CHAT_ID, '🔄 *Contadores reiniciados.*\n\nLa próxima escena que envíes se guardará como la #1.', { parse_mode: 'Markdown' })
    return
  }

  // /limpiar_mp4 — Borrar todos los clips del disco
  if (text === '/limpiar_mp4') {
    if (fs.existsSync(state.SCENES_DIR)) {
      // Solo borrar los videos (.mp4) generados de escenas para evitar borrar guiones o audios completos por error
      const files = fs.readdirSync(state.SCENES_DIR)
      let deleted = 0
      files.forEach(f => {
        if (f.endsWith('.mp4') && f.includes('escena')) {
          try {
            fs.unlinkSync(path.join(state.SCENES_DIR, f))
            deleted++
          } catch(e) {}
        }
      })
      state.sceneCounter = 0
      state.downloadQueue = []
      state.receivedScenes = []
      await bot.sendMessage(CHAT_ID, `🗑️ *Limpieza completada.*\n\nSe eliminaron ${deleted} clips de video de la carpeta de hoy. Los contadores fueron reiniciados.`, { parse_mode: 'Markdown' })
    } else {
      await bot.sendMessage(CHAT_ID, '⚠️ No hay ninguna carpeta para hoy todavía.')
    }
    return
  }

  // /voz — Cambiar el motor de voz para la narración
  if (text === '/voz') {
    const opts = {
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🇲🇽 Jorge (Hombre - México)', callback_data: 'voice_es-MX-JorgeNeural' },
            { text: '🇪🇸 Elvira (Mujer - España)', callback_data: 'voice_es-ES-ElviraNeural' }
          ],
          [
            { text: '🇲🇽 Dalia (Mujer - México)', callback_data: 'voice_es-MX-DaliaNeural' },
            { text: '🇪🇸 Álvaro (Hombre - España)', callback_data: 'voice_es-ES-AlvaroNeural' }
          ]
        ]
      }
    }
    await bot.sendMessage(CHAT_ID, `🗣️ *Selecciona la voz para el video:*\n\n_(Motor actual: ${state.motorVozActivo})_`, { parse_mode: 'Markdown', ...opts })
    return
  }

  // /publicar_video_16x9 — Publicar horizontal 16:9 (YouTube Video + Facebook Video)
  if (text === '/publicar_video_16x9') {
    const formatsToCheck = [
      { file: `${state.TODAY}_horizontal_16x9.mp4`, label: '🖥️ Horizontal 16:9' },
      { file: `${state.TODAY}_master.mp4`,        label: '🎬 Master (16:9 esperado)' },
    ]
    let horizPath = null
    let horizLabel = ''
    for (const f of formatsToCheck) {
      const p = path.join(state.SCENES_DIR, f.file)
      if (fs.existsSync(p)) { horizPath = p; horizLabel = f.label; break }
    }

    if (!horizPath) {
      await bot.sendMessage(CHAT_ID,
        `❌ No se encontró ningún video horizontal para hoy.\n` +
        `Asegúrate de haber ensamblado el video con *listo* y de que se haya generado la versión 16:9.`,
        { parse_mode: 'Markdown' }
      )
      return
    }

    const sizeMB = (fs.statSync(horizPath).size / 1024 / 1024).toFixed(1)
    
    let postTextPreview = 'Sin descripción disponible.'
    try {
      const txtPath = path.join(state.SCENES_DIR, `post_text_${state.TODAY}.txt`)
      if (fs.existsSync(txtPath)) postTextPreview = fs.readFileSync(txtPath, 'utf8').substring(0, 300)
    } catch(_) {}

    await bot.sendMessage(CHAT_ID,
      `🎥 *Previsualización antes de publicar (16:9):*\n\n` +
      `📁 Archivo: \`${path.basename(horizPath)}\`\n` +
      `📦 Tamaño: *${sizeMB} MB*\n` +
      `🏷️ Formato: ${horizLabel}\n\n` +
      `📝 *Descripción Base:*\n${postTextPreview}...\n\n` +
      `¿Publicar en YouTube Video (Largo) y Facebook Video?`,
      {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: '✅ Publicar en YouTube y FB (16:9)', callback_data: 'confirm_publish_16x9' }
            ],
            [
              { text: '❌ Cancelar', callback_data: 'cancel_publish_video' }
            ]
          ]
        }
      }
    )
    bot._pendingHorizPath = horizPath
    return
  }

  // bot.obtenerPromptPortada — Obtener el prompt de portada (local o de Drive)

  // /prompt_portada — Enviar el prompt de Copilot
  if (text === '/prompt_portada') {
    await bot.obtenerPromptPortada(null, CHAT_ID)
    return
  }

  // El comando '/ver_descripcion_post' ya está manejado en la línea 717.

  // /subir_portada — Poner el bot en modo espera de imagen de portada de Copilot
  if (text === '/subir_portada') {
    state.pendingUploadMode = 'portada'
    await bot.sendMessage(CHAT_ID, `🖼️ *Modo: Subir PORTADA activado*\n\nEnvíame la imagen que generaste en Copilot (asegúrate de enviarla como FOTO/IMAGEN, no como archivo).\nReemplazará la portada generada automáticamente para los posts de hoy.`, { parse_mode: 'Markdown' })
    return
  }

  // ── Almaniq Comandos ────────────────────────────────────
  if (text === '/tendencias_hoy' || text === '/opciones_hoy' || text === '/catalogo') {
    await bot.mostrarCatalogo(CHAT_ID);
    return;
  }

  if (text === '/scout_tendencias') {
    await bot.sendMessage(CHAT_ID, '🚀 *Iniciando rastreo de tendencias* (Google Trends & NewsAPI)...', { parse_mode: 'Markdown' });
    try {
      const newTrendsCount = await trendScout.runScout();
      await bot.sendMessage(CHAT_ID, `✅ Rastreo finalizado. Se procesaron *${newTrendsCount}* nuevas tendencias.\n\nUsa /tendencias_hoy para ver los resultados.`, { parse_mode: 'Markdown' });
    } catch(err) {
      await bot.sendMessage(CHAT_ID, '❌ Error en el rastreo de tendencias: ' + err.message);
    }
    return;
  }

  if (text.startsWith('/agregar_tendencia_manual ')) {
    const topic = text.replace('/agregar_tendencia_manual ', '').trim();
    if (!topic) return;
    try {
      await axios.post(
        `${SUPABASE_URL}/rest/v1/trends`,
        { source: 'manual', topic, status: 'pending' },
        { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } }
      );
      await bot.sendMessage(CHAT_ID, `✅ Tendencia manual añadida:\n"${topic}"\n\nSerá curada en la próxima pasada.`);
    } catch(err) {
      await bot.sendMessage(CHAT_ID, '❌ Error: ' + err.message);
    }
    return;
  }
  
  if (text === '/estado_disclosure') {
    await bot.sendMessage(CHAT_ID, '⚠️ El disclosure de IA es *OBLIGATORIO* en todas las publicaciones según política 2026. Al publicar el video, el sistema lo marcará automáticamente en YouTube y TikTok.');
    return;
  }

  // ── Recibir audio, imagen, video o documento ──────────────────────────────
  });
}
