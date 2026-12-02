import { Btn, Div, P, Span } from '../components/primitives/index'
import React from 'react'
import { Pill, FlaskConical, ChevronRight, Clock, Check, Plus, Upload } from '../components/primitives/icons'
import { Screen, DEVICE } from '../components/ui/Screen'
import { BottomNav } from '../components/ui/Nav'
import { Card, Segmented, StatusBadge } from '../components/ui/Display'
import { SheetModal, StateBlock } from '../components/ui/Feedback'
import { Button } from '../components/ui/Button'
import { rupee } from '../mock-data/mock'
import { useNav } from '../navigation/navigation'
import { syncOne } from '../services/live/sync'
import '../services/live/sync-commerce'
import { useOrders } from '../store/orders'
import { getLab, getMedicine, getTest } from '../store/catalog'
import { useNow } from '../hooks/useNow'
import { diagnosticRow, orderTestTitle, paiseRupees, pharmacyRow, RETURN_STATUS_LABEL, RETURN_STATUS_TONE, type OrderRow } from '../domain/orderTracking'
import { loadMyReturns, useAfterSales } from '../services/live/returns'
import { LIVE } from '../services/config'
import { useFeature } from '../store/appConfig'

/* ======================================== 34a — Orders (pharmacy + labs) == */

/**
 * The Orders tab needs a hub. A patient can have a medicine order and a lab
 * booking running at once; sending the tab straight to one order's tracking
 * screen hides the other.
 */

export function OrdersScreen() {
  const nav = useNav()
  const [newOrder, setNewOrder] = React.useState(false)
  // Close the sheet first, then open the store (or the prescription upload).
  const go = (screen: string) => {
    setNewOrder(false)
    nav.navigate(screen)
  }
  const pharmacy = useOrders((s) => s.pharmacy)
  const diagnostics = useOrders((s) => s.diagnostics)
  const now = useNow(5000)
  const pharmacyOn = useFeature('pharmacy')
  const diagnosticsOn = useFeature('diagnostics')
  const [segment, setSegment] = React.useState<'all' | 'meds' | 'tests'>('all')
  useLiveOrdersRefresh()
  const returns = useAfterSales((s) => s.mine) ?? []
  React.useEffect(() => {
    if (LIVE) void loadMyReturns().catch(() => undefined)
  }, [])
  const pharmacyRows = pharmacy.map((o) => pharmacyRow(o, (id) => getMedicine(id).name, now))
  const testRows = diagnostics.map((o) =>
    diagnosticRow(o, o.title || orderTestTitle(getTest(o.testId)), o.labName ?? getLab(o.labId).name, now),
  )
  const showing = (r: OrderRow) => segment === 'all' || (segment === 'meds' ? r.kind === 'pharmacy' : r.kind === 'diagnostics')
  const active = [...pharmacyRows, ...testRows].filter((o) => o.live && showing(o))
  const past = [...testRows, ...pharmacyRows].filter((o) => !o.live && showing(o))
  const open = (o: OrderRow) => nav.navigate(o.screen, { params: { id: o.id } })

  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={LIVE ? () => syncOne('orders') : undefined}>
      <Div
        className="sticky z-30 bg-white"
        style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop, top: -DEVICE.safeTop }}
      >
        <Div className="flex-row items-center justify-between px-5 pb-3 pt-4">
          <P className="text-title-lg text-ink-900">Orders</P>
          {(pharmacyOn || diagnosticsOn) && (
            <Btn
              onPress={() => setNewOrder(true)}
              accessibilityLabel="New order"
              className="tap flex-row h-[38px] items-center gap-1.5 rounded-chip bg-brand-600 pl-3 pr-4 shadow-cta"
            >
              <Plus className="h-[17px] w-[17px] text-white" strokeWidth={2.6} />
              <Span className="text-body-sm font-bold text-white">New order</Span>
            </Btn>
          )}
        </Div>
        <Div className="px-5 pb-3.5">
          <Segmented
            options={[
              { id: 'all', label: 'All', count: pharmacyRows.length + testRows.length },
              { id: 'meds', label: 'Medicines', count: pharmacyRows.length },
              { id: 'tests', label: 'Lab tests', count: testRows.length },
            ]}
            value={segment}
            onChange={(id) => setSegment(id as typeof segment)}
          />
        </Div>
      </Div>

      <Div className="gap-5 px-5 pb-[112px] pt-4">
        {active.length > 0 && (
          <Div>
            <P className="mb-2.5 text-caption font-bold uppercase tracking-[.08em] text-ink-400">In progress</P>
            <Div className="gap-2.5">
              {active.map((o) => (
                <OrderCard key={o.id} order={o} onClick={() => open(o)} />
              ))}
            </Div>
          </Div>
        )}

        {past.length > 0 && (
          <Div>
            <P className="mb-2.5 text-caption font-bold uppercase tracking-[.08em] text-ink-400">Completed</P>
            <Div className="gap-2.5">
              {past.map((o) => (
                <OrderCard key={o.id} order={o} onClick={() => open(o)} />
              ))}
            </Div>
          </Div>
        )}

        {returns.length > 0 && segment !== 'tests' && (
          <Div>
            <P className="mb-2.5 text-caption font-bold uppercase tracking-[.08em] text-ink-400">My returns</P>
            <Card elevation="tile" padded={false} className="overflow-hidden">
              {returns.map((r, i) => {
                const packs = r.lines.reduce((t, l) => t + l.qty, 0)
                const money = r.refund ? `${paiseRupees(r.refund.amountPaise)} refunded` : r.creditNote ? `${paiseRupees(r.creditNote.totalPaise)} to refund` : null
                return (
                  <Btn
                    key={r.code}
                    onPress={() => nav.navigate('order-tracking', { params: { id: r.orderCode } })}
                    accessibilityLabel={`Return ${r.code}`}
                    className={`tap flex-row w-full items-center gap-3 px-4 py-3 text-left ${i ? 'border-t border-ink-100' : ''}`}
                  >
                    <Div className="min-w-0 flex-1">
                      <P className="truncate text-body-sm font-semibold text-ink-900">
                        {r.reasonLabel} · {packs} {packs === 1 ? 'pack' : 'packs'}
                      </P>
                      <P className="truncate text-caption tabular-nums text-ink-400">
                        {r.orderCode}
                        {money ? ` · ${money}` : ''}
                      </P>
                    </Div>
                    <StatusBadge tone={RETURN_STATUS_TONE[r.status]}>{RETURN_STATUS_LABEL[r.status]}</StatusBadge>
                    <ChevronRight className="h-[16px] w-[16px] shrink-0 text-ink-300" />
                  </Btn>
                )
              })}
            </Card>
          </Div>
        )}

        {!active.length && !past.length && !(returns.length > 0 && segment !== 'tests') && (
          <Div className="pt-10">
            <StateBlock
              icon={segment === 'tests' ? <FlaskConical className="h-[30px] w-[30px]" strokeWidth={1.9} /> : <Pill className="h-[30px] w-[30px]" strokeWidth={1.9} />}
              title={segment === 'tests' ? 'No lab tests yet' : segment === 'meds' ? 'No medicine orders yet' : 'No orders yet'}
              body={segment === 'tests' ? 'Book a test and track the collection here.' : 'Order medicines or book a lab test, and track them here.'}
            />
            {(pharmacyOn || diagnosticsOn) && (
              <Div className="mt-6 items-center">
                <Button block={false} className="px-6" onClick={() => setNewOrder(true)} icon={<Plus className="h-[16px] w-[16px]" strokeWidth={2.4} />}>
                  New order
                </Button>
              </Div>
            )}
          </Div>
        )}
      </Div>

      {/* New order: hidden until asked for, then medicines or a lab test (the branded cards from Home). */}
      <SheetModal visible={newOrder} title="New order" subtitle="What would you like to order?" onClose={() => setNewOrder(false)}>
        <Div className="gap-2.5 pb-2">
          <Div className={`gap-2.5 ${pharmacyOn && diagnosticsOn ? 'grid-cols-2' : ''}`}>
            {pharmacyOn && (
              <Btn
                onPress={() => go('pharmacy')}
                accessibilityLabel="Order medicines"
                className="tap relative min-h-[150px] flex-col overflow-hidden rounded-card bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-left shadow-card"
              >
                <Span className="pointer-events-none absolute -right-7 -top-7 h-[96px] w-[96px] rounded-full bg-white/10" />
                <Div className="flex-row items-center justify-between">
                  <Span className="flex-col h-[40px] w-[40px] items-center justify-center rounded-[12px] bg-white/20">
                    <Pill className="h-[20px] w-[20px] text-white" strokeWidth={2.2} />
                  </Span>
                  <Span className="flex-col h-[28px] w-[28px] items-center justify-center rounded-full bg-white">
                    <ChevronRight className="h-[15px] w-[15px] text-brand-700" strokeWidth={2.8} />
                  </Span>
                </Div>
                <Span className="min-h-[10px] flex-1" />
                <P className="text-body-lg font-bold leading-[20px] text-white">Order medicines</P>
                <P className="mt-0.5 text-caption leading-[16px] text-white/80">Delivered to your door</P>
              </Btn>
            )}
            {diagnosticsOn && (
              <Btn
                onPress={() => go('diagnostics')}
                accessibilityLabel="Book a lab test"
                className="tap relative min-h-[150px] flex-col overflow-hidden rounded-card bg-gradient-to-br from-vital-600 to-vital-700 p-4 text-left shadow-card"
              >
                <Span className="pointer-events-none absolute -right-7 -top-7 h-[96px] w-[96px] rounded-full bg-white/10" />
                <Div className="flex-row items-center justify-between">
                  <Span className="flex-col h-[40px] w-[40px] items-center justify-center rounded-[12px] bg-white/20">
                    <FlaskConical className="h-[20px] w-[20px] text-white" strokeWidth={2.2} />
                  </Span>
                  <Span className="flex-col h-[28px] w-[28px] items-center justify-center rounded-full bg-white">
                    <ChevronRight className="h-[15px] w-[15px] text-vital-700" strokeWidth={2.8} />
                  </Span>
                </Div>
                <Span className="min-h-[10px] flex-1" />
                <P className="text-body-lg font-bold leading-[20px] text-white">Book a test</P>
                <P className="mt-0.5 text-caption leading-[16px] text-white/80">Collected at home</P>
              </Btn>
            )}
          </Div>
          {pharmacyOn && (
            <Btn
              onPress={() => go('rx-upload')}
              accessibilityLabel="Upload a prescription"
              className="tap flex-row items-center gap-3 rounded-card bg-white px-4 py-3 ring-1 ring-inset ring-ink-100"
            >
              <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-brand-50">
                <Upload className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.2} />
              </Span>
              <Div className="min-w-0 flex-1 items-start">
                <P className="text-left text-body-sm font-bold text-ink-900">Upload a prescription</P>
                <P className="text-left text-caption text-ink-500">We’ll prepare the order from it</P>
              </Div>
              <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
            </Btn>
          )}
        </Div>
      </SheetModal>

      <BottomNav active="orders" />
    </Screen>
  )
}

/** Live: the server's orders, reloaded when the screen opens and every 30 seconds while it's showing. */
export function useLiveOrdersRefresh() {
  React.useEffect(() => {
    if (!LIVE) return
    const reload = () => void syncOne('orders').catch(() => undefined)
    reload()
    const timer = setInterval(reload, 30_000)
    return () => clearInterval(timer)
  }, [])
}

function OrderCard({ order, onClick }: { order: OrderRow; onClick?: () => void }) {
  const Icon = order.kind === 'pharmacy' ? Pill : FlaskConical
  return (
    <Card onClick={onClick} elevation="tile" padded={false} className="overflow-hidden">
      <Div className="flex-row items-start gap-3.5 p-4">
        <Span
          className={`flex-col h-[42px] w-[42px] shrink-0 items-center justify-center rounded-tile ${
            order.kind === 'pharmacy' ? 'bg-brand-50' : 'bg-vital-50'
          }`}
        >
          <Icon
            className={`h-[19px] w-[19px] ${order.kind === 'pharmacy' ? 'text-brand-600' : 'text-vital-600'}`}
            strokeWidth={2}
          />
        </Span>
        <Div className="min-w-0 flex-1">
          {/* A long status ("Pharmacist checking prescription") wraps under the title instead of squeezing it away. */}
          <Div className="flex-row flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <P className="max-w-full shrink-0 truncate text-title-sm text-ink-900">{order.title}</P>
            <StatusBadge tone={order.tone} dot={order.live}>
              {order.status}
            </StatusBadge>
          </Div>
          <P className="mt-0.5 truncate text-body-sm text-ink-500">{order.sub}</P>
          <P className="mt-1.5 truncate text-caption tabular-nums text-ink-400">{order.id}</P>
        </Div>
      </Div>

      <Div className="flex-row items-center gap-2 border-t border-ink-100 bg-ink-50/60 px-4 py-2.5">
        {order.live ? (
          <Clock className="h-[14px] w-[14px] shrink-0 text-brand-600" strokeWidth={2.2} />
        ) : (
          <Check className="h-[14px] w-[14px] shrink-0 text-vital-600" strokeWidth={2.6} />
        )}
        <Span className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink-800">{order.when}</Span>
        <Span className="shrink-0 text-body-sm font-bold tabular-nums text-ink-900">{rupee(order.amount)}</Span>
        <ChevronRight className="h-[16px] w-[16px] shrink-0 text-ink-300" />
      </Div>
    </Card>
  )
}





