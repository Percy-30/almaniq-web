/**
 * bot/state.js — Estado mutable en memoria del bot
 */
const path = require('path')
const fs   = require('fs')
const { SCENES_BASE_DIR, SUPABASE_URL, SUPABASE_KEY } = require('./config')
const axios = require('axios')

// Calcular la fecha actual en la zona horaria local (UTC-5 para Perú)
const offset = -5
const localDate = new Date(new Date().getTime() + offset * 3600 * 1000)

const state = {
  TODAY:       localDate.toISOString().split('T')[0],
  SCENES_DIR:  '',
  MANUAL_ACTIVE_POST: null, // Guarda el slug del post activado manualmente

  TARGET_CATEGORY: null, // Si es null, elige al azar. Si no: 'tecnologia', 'historia', etc.
  TARGET_DURATION: 'larga', // 'larga' (>60s) o 'corta' (<30s)

  sceneCounter:       0,
  totalScenes:        0,
  receivedScenes:     [],
  downloadQueue:      [],
  isDownloading:      false,
  savedAudioScript:   '',
  motorVozActivo:     'es-MX-JorgeNeural',
  velocidadVozActiva: '-10%',
  pendingUploadMode:  null,
  audioUploadCounter: 0,
  failedClips:        [],
  cancelRequested:    false,
}

// Inicializar SCENES_DIR
state.SCENES_DIR = path.join(SCENES_BASE_DIR, state.TODAY)
if (!fs.existsSync(state.SCENES_DIR)) fs.mkdirSync(state.SCENES_DIR, { recursive: true })

/**
 * Busca en Supabase el post activo más antiguo que aún no haya sido publicado
 * (o el seleccionado manualmente) y actualiza state.TODAY y state.SCENES_DIR.
 * Retorna true si encontró uno, false si no hay pendientes.
 */
state.syncActivePost = async function() {
  try {
    // 1. Si hay un post activo seleccionado manualmente, fijarlo directamente
    if (state.MANUAL_ACTIVE_POST) {
      state.TODAY = state.MANUAL_ACTIVE_POST
      state.SCENES_DIR = path.join(SCENES_BASE_DIR, state.TODAY)
      if (!fs.existsSync(state.SCENES_DIR)) fs.mkdirSync(state.SCENES_DIR, { recursive: true })
      return true
    }

    // 2. Fallback: buscar el post pendiente más antiguo (FIFO)
    const res = await axios.get(
      `${SUPABASE_URL}/rest/v1/daily_content?status=neq.publicado_todo&order=created_at.asc&limit=1`,
      { 
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
        timeout: 15000 
      }
    )
    if (res.data && res.data.length > 0) {
      const activePost = res.data[0]
      state.TODAY = activePost.date // "date" ahora contiene el uniqueSlug
      state.SCENES_DIR = path.join(SCENES_BASE_DIR, state.TODAY)
      if (!fs.existsSync(state.SCENES_DIR)) fs.mkdirSync(state.SCENES_DIR, { recursive: true })
      return true
    }
    return false
  } catch (err) {
    console.error('Error en syncActivePost:', err.message)
    return false
  }
}

// Inicializar archivo de configuración de ensamblaje
const CONFIG_FILE = path.join(SCENES_BASE_DIR, 'assembly_config.json')

state.getAssemblyConfig = function() {
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))
    } catch (_) {}
  }
  return { usePortada: true, useLogo: true, useOutro: true }
}

state.toggleAssemblyConfig = function(key) {
  const cfg = state.getAssemblyConfig()
  if (cfg.hasOwnProperty(key)) {
    cfg[key] = !cfg[key]
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2))
  }
  return cfg
}

module.exports = state
