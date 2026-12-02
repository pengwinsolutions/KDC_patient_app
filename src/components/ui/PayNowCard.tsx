import React from 'react'
import { Div, P } from '../primitives/index'
import { Timer } from '../primitives/icons'
import { Button } from './Button'
import { Card } from './Display'
import { useNow } from '../../hooks/useNow'
import { rupee } from '../../mock-data/mock'
import { showToast } from '../../store/toast'
import { payPending } from '../../services/live/flows-payment'
import { syncOne } from '../../services/live/sync'

/** "4:05" left until `until` (ISO), or null once it has passed. */
export function holdLeft(until: string | null | undefined, now: number): string | null {
  if (!until) return null
  const ms = new Date(until).getTime() - now
  if (!Number.isFinite(ms) || ms <= 0) return null
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Live: an online order, lab booking or consultation slot the server is holding until it's paid (pending_payment).
 * "Complete payment" pays the same purchase; the countdown shows how long the hold lasts.
 */
export function PayNowCard({ code, amount, holdExpiresAt, what }: { code: string; amount: number; holdExpiresAt?: string | null; what: 'order' | 'booking' | 'appointment' }) {
  const now = useNow(1000)
  const left = holdLeft(holdExpiresAt, now)
  const [paying, setPaying] = React.useState(false)
  const sync = what === 'order' ? ['orders'] : what === 'appointment' ? ['appointments'] : ['orders', 'reports']
  const lapsed = Boolean(holdExpiresAt) && !left
  const reloaded = React.useRef(false)
  React.useEffect(() => {
    // The server releases the hold at expiry: reload once so the screen shows what happened.
    if (lapsed && !reloaded.current) {
      reloaded.current = true
      void syncOne(...sync).catch(() => undefined)
    }
  }, [lapsed]) // eslint-disable-line react-hooks/exhaustive-deps

  const pay = async () => {
    setPaying(true)
    try {
      const r = await payPending(code, sync)
      if (r.ok) (require('../../flows/payment') as typeof import('../../flows/payment')).settledElsewhere(code)
      if (r.ok) showToast('Payment received', 'success', what === 'order' ? 'Your order is placed' : what === 'appointment' ? 'Your appointment is confirmed' : 'Your booking is confirmed')
      else showToast(r.reason, r.cancelled ? 'info' : r.pending ? 'caution' : 'critical')
    } finally {
      setPaying(false)
    }
  }

  return (
    <Card elevation="tile" className="!bg-caution-50">
      <Div className="flex-row items-start gap-3">
        <Timer className="mt-0.5 h-[18px] w-[18px] text-caution-700" strokeWidth={2.2} />
        <Div className="min-w-0 flex-1">
          <P className="text-title-sm text-ink-900">{lapsed ? 'Payment time is up' : 'Complete your payment'}</P>
          <P className="mt-0.5 text-body-sm leading-[19px] text-ink-600">
            {lapsed
              ? `This ${what} wasn’t paid in time, so it was released. Nothing was charged.`
              : left
                ? `We’re holding this ${what} for ${left} more. Pay ${rupee(amount)} to confirm it.`
                : `Pay ${rupee(amount)} to confirm this ${what}.`}
          </P>
        </Div>
      </Div>
      {!lapsed && (
        <Div className="mt-3">
          <Button loading={paying} onClick={pay}>
            {`Pay ${rupee(amount)} now`}
          </Button>
        </Div>
      )}
    </Card>
  )
}
