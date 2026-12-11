import Geolocation from '@react-native-community/geolocation'
import { Linking, PermissionsAndroid, Platform } from 'react-native'

export interface Pin {
  lat: number
  lng: number
}

/** Where the patient can fix it: the app's permissions, or the phone's location switch. */
export type LocationFix = 'app-settings' | 'location-settings'

/** Why the address couldn't be pinned, in words the address form shows as they are. */
export class LocationError extends Error {
  constructor(
    message: string,
    readonly fix?: LocationFix,
  ) {
    super(message)
  }
}

/** Opens the settings screen that fixes `fix`. */
export function openLocationFix(fix: LocationFix): void {
  if (fix === 'location-settings' && Platform.OS === 'android') void Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => Linking.openSettings())
  else void Linking.openSettings()
}

const DENIED = new LocationError('Allow location access to pin this address.')
const BLOCKED = new LocationError('Location access is off for KDC+. Turn it on in Settings → Permissions → Location.', 'app-settings')
const SWITCHED_OFF = new LocationError('Your phone’s location is off. Turn it on and try again.', 'location-settings')
const NOT_FOUND = new LocationError('Couldn’t find your location. Move near a window or step outside, then try again.')

/**
 * The phone's location for a delivery address (orders go to the pharmacy nearest it). Android asks
 * for permission here; iOS asks by itself the first time (the reason is in Info.plist). GPS first;
 * indoors it often can't get a fix in time, so then the network (Wi-Fi / cell) location.
 * Rejects with a LocationError.
 */
export async function currentPin(): Promise<Pin> {
  if (Platform.OS === 'android') {
    const r = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION, PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION])
    const results = Object.values(r)
    if (!results.includes(PermissionsAndroid.RESULTS.GRANTED)) throw results.includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) ? BLOCKED : DENIED
  }
  try {
    return await locate({ enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 })
  } catch (e) {
    const code = (e as { code?: number }).code
    if (code === 1) throw Platform.OS === 'ios' ? BLOCKED : DENIED
    if (code === 2) throw SWITCHED_OFF
    try {
      return await locate({ enableHighAccuracy: false, timeout: 15_000, maximumAge: 5 * 60_000 })
    } catch (e2) {
      throw (e2 as { code?: number }).code === 2 ? SWITCHED_OFF : NOT_FOUND
    }
  }
}

type Options = { enableHighAccuracy: boolean; timeout: number; maximumAge: number }
const locate = (options: Options) =>
  new Promise<Pin>((resolve, reject) =>
    Geolocation.getCurrentPosition((p) => resolve({ lat: Math.round(p.coords.latitude * 1e6) / 1e6, lng: Math.round(p.coords.longitude * 1e6) / 1e6 }), reject, options),
  )
