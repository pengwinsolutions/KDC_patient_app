/** Indian mobile operators the patient can pick at registration, as shown in the app. */
export const MOBILE_NETWORKS = ['Jio', 'Airtel', 'Vi', 'BSNL', 'Other'] as const

const CODES: Record<string, string> = { Jio: 'jio', Airtel: 'airtel', Vi: 'vi', BSNL: 'bsnl', Other: 'other' }

/** The API code (jio, airtel, vi, bsnl, other) for a shown name, or undefined when none is picked. */
export function networkCode(label?: string): string | undefined {
  return label ? CODES[label] : undefined
}

/** The shown name for an API code; '' when the patient hasn't picked one. */
export function networkLabel(code?: string | null): string {
  if (!code) return ''
  return Object.keys(CODES).find((k) => CODES[k] === code) ?? ''
}
