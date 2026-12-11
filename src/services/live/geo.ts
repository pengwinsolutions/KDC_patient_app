/**
 * Live: address auto-fill (GET /geo/reverse, /geo/pincode/:pin) through the server's Google Maps.
 * Only when GET /config/public says `addressAutofill`; errors carry a message to show as it is.
 */
import { api } from './http'

export interface FoundAddress {
  line: string
  area: string
  city: string
  state: string
  pincode: string
  lat: number
  lng: number
  formatted: string
  areas?: string[]
}

export const addressAt = (lat: number, lng: number) => api.get<FoundAddress>(`geo/reverse?lat=${lat}&lng=${lng}`)
export const addressOfPincode = (pincode: string) => api.get<FoundAddress>(`geo/pincode/${pincode}`)
