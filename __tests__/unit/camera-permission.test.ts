import { PermissionsAndroid, Platform } from 'react-native'
import { launchCamera } from 'react-native-image-picker'
import { services } from '../../src/services'

const camera = launchCamera as jest.Mock

describe('taking a photo on Android', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android')
    camera.mockReset().mockResolvedValue({ assets: [{ fileName: 'a.jpg', uri: 'u' }] })
  })
  afterEach(() => jest.restoreAllMocks())

  it('asks for the camera, then opens it', async () => {
    const ask = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted')
    expect(await services.documents.pickFromCamera()).toMatchObject({ status: 'picked' })
    expect(ask).toHaveBeenCalledWith('android.permission.CAMERA')
  })

  it.each(['denied', 'never_ask_again'] as const)('does not open the camera when the answer is %s', async (answer) => {
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(answer)
    expect(await services.documents.pickFromCamera()).toEqual({ status: 'denied' })
    expect(camera).not.toHaveBeenCalled()
  })
})
