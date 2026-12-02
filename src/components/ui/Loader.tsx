import React from 'react'
import LoaderKitView from 'react-native-loader-kit'
import { Div, P } from '../primitives/index'
import { colors } from '../primitives/tokens'

export type LoaderSize = 'sm' | 'md' | 'lg'

/** sm: inside buttons and inline rows · md: a section waiting for data · lg: a whole page. */
const SIZES: Record<LoaderSize, number> = { sm: 20, md: 36, lg: 56 }

/**
 * The app's one loading indicator: a native LoaderKit animation in the brand blue. A full page
 * uses `size="lg"` with a `label` under it; buttons and rows use `sm`. Lists and cards keep their
 * skeleton placeholders: this is for spinners and blank "loading" moments.
 */
export function Loader({
  size = 'md',
  color = colors['brand-600'],
  label,
  sub,
  className = '',
}: {
  size?: LoaderSize
  color?: string
  /** Shown under the indicator (full-page use). */
  label?: string
  sub?: string
  className?: string
}) {
  const px = SIZES[size]
  return (
    <Div
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label ?? 'Loading'}
      accessibilityState={{ busy: true }}
      className={`flex-col items-center ${className}`}
    >
      <LoaderKitView name="BallPulseSync" color={color} style={{ width: px, height: px }} />
      {label ? (
        <P className={`${size === 'lg' ? 'mt-6 text-title-sm text-ink-900' : 'mt-3 text-body font-medium text-ink-500'} text-center`}>{label}</P>
      ) : null}
      {sub ? <P className="mt-1.5 max-w-[270px] text-center text-body text-ink-500">{sub}</P> : null}
    </Div>
  )
}
