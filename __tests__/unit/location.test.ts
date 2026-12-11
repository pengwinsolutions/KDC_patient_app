import Geolocation from '@react-native-community/geolocation'
import { currentPin, LocationError } from '../../src/location/current'

/** "Use my current location": GPS, then the network location, and a clear reason when neither works. */
const get = Geolocation.getCurrentPosition as jest.Mock
const fix = (lat: number, lng: number) => (ok: (p: unknown) => void) => ok({ coords: { latitude: lat, longitude: lng } })
const fail = (code: number) => (_ok: unknown, err: (e: unknown) => void) => err({ code, message: `code ${code}` })

afterEach(() => get.mockReset())

describe('currentPin', () => {
  it('pins the GPS fix, rounded to 6 decimals', async () => {
    get.mockImplementationOnce(fix(17.43261234, 78.40719876))
    await expect(currentPin()).resolves.toEqual({ lat: 17.432612, lng: 78.407199 })
    expect(get.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: true })
  })

  it('falls back to the network location when GPS times out indoors', async () => {
    get.mockImplementationOnce(fail(3)).mockImplementationOnce(fix(17.46, 78.357))
    await expect(currentPin()).resolves.toEqual({ lat: 17.46, lng: 78.357 })
    expect(get.mock.calls[1][2]).toMatchObject({ enableHighAccuracy: false })
  })

  it('says so, with the way to fix it, when the phone’s location is off', async () => {
    get.mockImplementationOnce(fail(2))
    const e = (await currentPin().catch((x: unknown) => x)) as LocationError
    expect(e).toBeInstanceOf(LocationError)
    expect(e.message).toMatch(/location is off/)
    expect(e.fix).toBe('location-settings')
    expect(get).toHaveBeenCalledTimes(1) // no point asking the network then
  })

  it('points to Settings when location access is refused', async () => {
    get.mockImplementationOnce(fail(1))
    const e = (await currentPin().catch((x: unknown) => x)) as LocationError
    expect(e.fix).toBe('app-settings') // jest runs as iOS: a refusal there can only be changed in Settings
  })

  it('asks to move near a window when neither GPS nor the network finds it', async () => {
    get.mockImplementationOnce(fail(3)).mockImplementationOnce(fail(3))
    const e = (await currentPin().catch((x: unknown) => x)) as LocationError
    expect(e.message).toMatch(/near a window/)
    expect(e.fix).toBeUndefined()
  })
})
