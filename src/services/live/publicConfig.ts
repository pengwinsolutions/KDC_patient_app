/** GET /config/public?app=patient: feature switches, maintenance, minimum version, OTP and support details, booking rules. */
import { adoptPublicConfig, type PublicConfigBody } from '../../store/appConfig'
import { api } from './http'

let inflight: Promise<void> | null = null

/** Loads and adopts the public config (one request at a time). Throws when it can't; the defaults then stay. */
export function loadPublicConfig(): Promise<void> {
  inflight ??= (async () => {
    try {
      const cfg = await api.pub<PublicConfigBody & { rules?: Record<string, unknown> }>('config/public?app=patient')
      adoptPublicConfig(cfg ?? {})
      // Booking rules live with the doctors service (lazy: avoids an import cycle).
      ;(require('./doctors') as typeof import('./doctors')).applyCareRules(cfg?.rules)
    } finally {
      inflight = null
    }
  })()
  return inflight
}
