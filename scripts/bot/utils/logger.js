/**
 * bot/utils/logger.js — Logger estructurado para Supabase pipeline_logs y consola
 */
const axios = require('axios')
const config = require('../config')
const { SUPABASE_URL, SUPABASE_KEY } = config

async function logPipelineEvent({ action, status, duration_ms = 0, details = null, date = null }) {
  const timestamp = new Date().toISOString()
  const icon = status === 'success' ? '✅' : (status === 'error' ? '❌' : 'ℹ️')
  
  console.log(`[${timestamp}] ${icon} [${action}] (${duration_ms}ms) ${details ? (typeof details === 'object' ? JSON.stringify(details) : details) : ''}`)

  if (!SUPABASE_URL || !SUPABASE_KEY) return

  try {
    const payload = {
      action,
      status,
      duration_ms,
      details: typeof details === 'object' ? details : { message: String(details || '') },
      date: date || new Date().toISOString().split('T')[0],
      created_at: timestamp
    }

    await axios.post(
      `${SUPABASE_URL}/rest/v1/pipeline_logs`,
      payload,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        timeout: 5000
      }
    )
  } catch (err) {
    // Si la tabla pipeline_logs no existiera aún en Supabase, no romper el flujo principal
    console.warn(`[Logger] Warning registrando en pipeline_logs: ${err.message}`)
  }
}

module.exports = { logPipelineEvent }
