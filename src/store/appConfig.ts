/**
 * Live: what the server says about this app (GET /config/public?app=patient), loaded on launch
 * and refreshed with every sync. Until it loads, or when it can't be loaded, the defaults below
 * apply: every feature on, no maintenance, no minimum version, 6-digit codes, the published
 * support line. The server still enforces all of it; this only keeps the app from offering
 * what it would refuse.
 */
import { create } from 'zustand'
import { LIVE } from '../services/config'

export interface AppConfig {
  loaded: boolean
  /** Feature switches by key (`pharmacy`, `diagnostics.home_collection`, `payments.cash`…). A missing key is on. */
  features: Record<string, boolean>
  maintenance: { enabled: boolean; message: string }
  /** The oldest app version the server accepts (semver); null: no minimum. */
  minVersion: string | null
  otpLength: number
  otpResendSeconds: number
  supportPhone: string
  supportEmail: string | null
  websiteUrl: string | null
  /** Can the patient pay online (Cashfree)? Off when the server's `payments` is null. */
  onlinePayments: boolean
  /** Address forms fill themselves from the map pin / PIN code (GET /geo/*): the server has Google Maps set up. */
  addressAutofill: boolean
}

export const DEFAULT_SUPPORT_PHONE = '1800 000 5532'

export const DEFAULT_APP_CONFIG: AppConfig = {
  loaded: false,
  features: {},
  maintenance: { enabled: false, message: '' },
  minVersion: null,
  otpLength: 6,
  otpResendSeconds: 24,
  supportPhone: DEFAULT_SUPPORT_PHONE,
  supportEmail: null,
  websiteUrl: null,
  onlinePayments: true,
  addressAutofill: false,
}

export const useAppConfig = create<AppConfig>(() => ({ ...DEFAULT_APP_CONFIG }))

/** The server's response body, as far as the app reads it. */
export interface PublicConfigBody {
  app?: { supportPhone?: string | null; supportEmail?: string | null; websiteUrl?: string | null; minVersion?: string | null }
  maintenance?: { enabled?: boolean; message?: string }
  auth?: { otpLength?: number; otpResendSeconds?: number }
  features?: Record<string, boolean>
  /** Online payments: the provider and its environment, or null when none is available. */
  payments?: { provider: 'cashfree' | string; environment: 'sandbox' | 'production' | string } | null
  addressAutofill?: boolean
}

/** An https:// link the app may open, else null (never another scheme: intent:, file:, a deep link…). */
export function httpsUrl(value: unknown): string | null {
  const url = typeof value === 'string' ? value.trim() : ''
  return /^https:\/\/[^\s/?#]+[^\s]*$/i.test(url) ? url : null
}

/** Adopts a /config/public body; anything missing or malformed keeps its default. */
export function adoptPublicConfig(body: PublicConfigBody) {
  const d = DEFAULT_APP_CONFIG
  const otp = body.auth?.otpLength
  const resend = body.auth?.otpResendSeconds
  useAppConfig.setState({
    loaded: true,
    features: body.features && typeof body.features === 'object' ? { ...body.features } : {},
    maintenance: { enabled: body.maintenance?.enabled === true, message: body.maintenance?.message || 'KDC+ is undergoing scheduled maintenance. Please try again shortly.' },
    minVersion: typeof body.app?.minVersion === 'string' && body.app.minVersion ? body.app.minVersion : null,
    otpLength: Number.isInteger(otp) && otp! >= 4 && otp! <= 8 ? otp! : d.otpLength,
    otpResendSeconds: Number.isInteger(resend) && resend! > 0 ? resend! : d.otpResendSeconds,
    supportPhone: body.app?.supportPhone?.trim() || d.supportPhone,
    supportEmail: body.app?.supportEmail?.trim() || null,
    websiteUrl: httpsUrl(body.app?.websiteUrl),
    // A server that doesn't send `payments` keeps the default; null means no online payments.
    onlinePayments: body.payments === undefined ? d.onlinePayments : body.payments !== null && typeof body.payments === 'object',
    addressAutofill: body.addressAutofill === true,
  })
}

/**
 * Is a feature on? Off when the switch or any parent is off (`diagnostics.home_collection`
 * needs `diagnostics`). Demo builds have every feature.
 */
export function featureOn(key: string, features: Record<string, boolean> = useAppConfig.getState().features): boolean {
  if (!LIVE) return true
  const parts = key.split('.')
  return parts.every((_, i) => features[parts.slice(0, i + 1).join('.')] !== false)
}

/** `featureOn` for a component: re-renders when the switches change. */
export function useFeature(key: string): boolean {
  const features = useAppConfig((s) => s.features)
  return featureOn(key, features)
}

/** The admin's switch for each consultation mode. */
export const MODE_FEATURE = { video: 'consultations.video', audio: 'consultations.audio', clinic: 'consultations.clinic' } as const

/** Is this consultation mode offered? */
/** Audio consultations are no longer offered (video and in-person only); past audio visits still open. */
export const modeOn = (mode: keyof typeof MODE_FEATURE, features?: Record<string, boolean>) => mode !== 'audio' && featureOn(MODE_FEATURE[mode], features)

/** Can the patient choose to pay in cash (on delivery, or at collection)? */
export const cashAllowed = () => featureOn('payments.cash')

/** Can the patient pay online now? Re-renders when the config changes. Demo builds always can. */
export function useOnlinePayments(): boolean {
  const on = useAppConfig((s) => s.onlinePayments)
  return !LIVE || on
}

/** -1, 0 or 1, comparing dotted numeric versions ("1.10.0" > "1.9"); missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((x) => parseInt(x, 10) || 0)
  const pb = b.split(/[.+-]/).map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

/** Must this build be updated before it can be used? */
export const isOutdated = (appVersion: string, minVersion: string | null) => Boolean(minVersion) && compareVersions(appVersion, minVersion!) < 0
