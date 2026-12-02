/**
 * Back: Android's hardware back closes an overlay before it leaves a screen (and only on the
 * screen in front), and the header back on a screen with no history lands on Home.
 */
import React from 'react'
import { BackHandler, Text } from 'react-native'
import ReactTestRenderer, { act } from 'react-test-renderer'
import { NavigationContainer, createNavigationContainerRef, CommonActions } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { useHardwareBack } from '../../src/hooks/useHardwareBack'
import { MAIN, routes, useNav } from '../../src/navigation/navigation'
import { useSession } from '../../src/store/session'

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default)

/* The listeners, newest first, as Android runs them. */
const listeners: ((...a: any[]) => boolean | null | undefined)[] = []
beforeEach(() => {
  listeners.length = 0
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, fn) => {
    listeners.unshift(fn)
    return { remove: () => listeners.splice(listeners.indexOf(fn), 1) }
  })
})
afterEach(() => jest.restoreAllMocks())
const pressBack = () => listeners.some((fn) => fn())

function Overlay({ onClose }: { onClose: (() => void) | null }) {
  useHardwareBack(onClose)
  return null
}

test('an open overlay takes the back press; a closed one leaves it alone', () => {
  const close = jest.fn()
  let tree!: ReactTestRenderer.ReactTestRenderer
  act(() => {
    tree = ReactTestRenderer.create(<Overlay onClose={close} />)
  })
  expect(pressBack()).toBe(true)
  expect(close).toHaveBeenCalledTimes(1)
  act(() => tree.update(<Overlay onClose={null} />))
  expect(pressBack()).toBe(false)
  expect(close).toHaveBeenCalledTimes(1)
  act(() => tree.unmount())
})

test('an overlay on a screen that is no longer in front does not take the back press', async () => {
  const close = jest.fn()
  const Stack = createNativeStackNavigator()
  const ref = createNavigationContainerRef<any>()
  const Under = () => <Overlay onClose={close} />
  const Top = () => <Text>Top</Text>
  let tree!: ReactTestRenderer.ReactTestRenderer
  await act(async () => {
    tree = ReactTestRenderer.create(
      <NavigationContainer ref={ref}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="under" component={Under} />
          <Stack.Screen name="top" component={Top} />
        </Stack.Navigator>
      </NavigationContainer>,
    )
  })
  await act(async () => ref.navigate('top'))
  await act(async () => {
    pressBack()
  })
  expect(close).not.toHaveBeenCalled()
  // The stack took it instead.
  expect(ref.getCurrentRoute()?.name).toBe('under')
  act(() => tree.unmount())
})

test('header back with no history goes Home once signed in', async () => {
  routes.tabRoots = new Set(['home'])
  useSession.setState({ token: 't', profileComplete: true } as never)
  const Stack = createNativeStackNavigator()
  const Tab = createBottomTabNavigator()
  const ref = createNavigationContainerRef<any>()
  let back!: () => void
  const Detail = () => {
    back = useNav().back
    return <Text>Detail</Text>
  }
  const Home = () => <Text>Home</Text>
  const Main = () => (
    <Tab.Navigator tabBar={() => null} screenOptions={{ headerShown: false }}>
      <Tab.Screen name="home" component={Home} />
    </Tab.Navigator>
  )
  let tree!: ReactTestRenderer.ReactTestRenderer
  await act(async () => {
    tree = ReactTestRenderer.create(
      <NavigationContainer ref={ref}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name={MAIN} component={Main} />
          <Stack.Screen name="detail" component={Detail} />
        </Stack.Navigator>
      </NavigationContainer>,
    )
  })
  // Opened on its own (a reset or a link): nothing underneath.
  await act(async () => ref.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'detail' }] })))
  expect(ref.getCurrentRoute()?.name).toBe('detail')
  await act(async () => back())
  expect(ref.getCurrentRoute()?.name).toBe('home')
  act(() => tree.unmount())
})
