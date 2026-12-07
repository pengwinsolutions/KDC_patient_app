/** "Get directions": opens the clinic in the phone's maps app (Google Maps search URL). */
import { Linking } from 'react-native'
import { showToast } from '../store/toast'

export const mapsUrl = (place: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.trim())}`

export async function openDirections(place: string | undefined): Promise<boolean> {
  if (!place?.trim()) {
    showToast('Clinic address not available', 'caution')
    return false
  }
  try {
    await Linking.openURL(mapsUrl(place))
    return true
  } catch {
    showToast('Couldn’t open maps', 'critical', place)
    return false
  }
}
