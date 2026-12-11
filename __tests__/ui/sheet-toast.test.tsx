import React from 'react'
import ReactTestRenderer from 'react-test-renderer'
import { Text } from 'react-native'
import { render, textOf } from '../../test-utils/harness'
import { SheetModal } from '../../src/components/ui/Feedback'
import { showToast } from '../../src/store/toast'

/** A sheet is a native modal (a window above the app): a toast raised while it is open must show in it, not behind it. */
it('shows a toast raised while a sheet is open inside the sheet', async () => {
  const r = await render(
    <SheetModal visible onClose={() => {}} title="Add a new address">
      <Text>Form</Text>
    </SheetModal>,
  )
  await ReactTestRenderer.act(async () => showToast('Location not pinned', 'caution', 'Your phone’s location is off.'))
  const modal = r.root.findByProps({ transparent: true, visible: true })
  expect(textOf(modal)).toContain('Location not pinned')
  expect(textOf(modal)).toContain('Your phone’s location is off.')
})
