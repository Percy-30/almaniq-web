/**
 * bot/utils/retry.js — Helper de reintentos con Backoff Exponencial para resiliencia
 */

async function withRetry(fn, options = {}) {
  const maxRetries = options.maxRetries || 3
  const initialDelay = options.initialDelay || 1500
  const factor = options.factor || 2
  const name = options.name || 'Operación'

  let lastError
  let delay = initialDelay

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      const isLast = attempt === maxRetries
      const errMsg = err.response?.data?.error?.message || err.message || String(err)
      
      console.warn(`[Retry] ${name} — Intento ${attempt}/${maxRetries} falló: ${errMsg}`)
      
      if (isLast) break

      await new Promise(r => setTimeout(r, delay))
      delay *= factor
    }
  }

  throw lastError
}

module.exports = { withRetry }
