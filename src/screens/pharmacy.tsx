import { Btn, Div, Img, P, Span } from '../components/primitives/index'
import React from 'react'
import { Linking } from 'react-native'
import {
  Upload,
  Camera,
  Image as ImageIcon,
  FileText,
  ShoppingCart,
  Truck,
  ShieldCheck,
  Pill,
  ChevronRight,
  Tag,
  Clock,
  MapPin,
  Phone,
  Info,
  Check,
  Package,
  BadgeIndianRupee,
  X,
  AlertTriangle,
  Lock,
  Minus,
  Plus,
  BadgeCheck,
  Banknote,
  Building2,
  CalendarDays,
  CreditCard,
  Hourglass,
  KeyRound,
  LifeBuoy,
  XCircle,
} from '../components/primitives/icons'
import { Screen, DEVICE } from '../components/ui/Screen'
import { ScreenHeader, BottomNav, HScroll } from '../components/ui/Nav'
import { Field, RadioRow, SearchInput, TextArea } from '../components/ui/Inputs'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import {
  Card,
  SectionHeader,
  StatusBadge,
  MetaChip,
  Divider,
  KeyValue,
  Stepper,
  FilterChip,
  ProgressBar,
  StepBar,
} from '../components/ui/Display'
import { Banner, SheetModal, Skeleton, StateBlock, Timeline, Toast, type TimelineStep } from '../components/ui/Feedback'
import { Loader } from '../components/ui/Loader'
import { MedicineCard, AddressCard, PaymentMethodRow } from '../components/cards/index'
import { AddressFormSheet, MemberChoice } from '../components/forms/Sheets'
import { rupee } from '../domain/money'
import { SCENE } from '../mock-data/media'
import { MemberDiscountLine, PlusTag, PlusUpsell } from '../components/ui/Membership'
import { useNav } from '../navigation/navigation'
import type { CartLine, Medicine, PharmacyOrder as PharmacyOrderT } from '../types'
import { getDoctor, getMedicine, getMedicineDetail, reorderLines, useCatalog } from '../store/catalog'
import { useCart } from '../store/cart'
import { formatAddress, useAddresses } from '../store/addresses'
import { CASH_ON_DELIVERY, PAY_ONLINE, usePayments } from '../store/payments'
import { pharmacyOrderById, useOrders } from '../store/orders'
import { completedUploads, useUploads } from '../store/uploads'
import { showToast } from '../store/toast'
import { openInvoiceFor } from '../flows/files'
import { useFeature, useOnlinePayments } from '../store/appConfig'
import { useFamily } from '../store/family'
import { PayNowCard } from '../components/ui/PayNowCard'
import { services } from '../services'
import type { PickResult } from '../services/documents'
import { orderPrescription, reorderSummary } from '../flows/prescriptions'
import { useCheckout } from '../flows/payment'
import { usePricing } from '../hooks/usePricing'
import { useMedicineDetail, useMedicineSearch } from '../hooks/queries'
import { LIVE } from '../services/config'
import { cancelPharmacyOrder, deliveryWindow, loadMedicine, loadPharmacyOrder, quotePharmacyCart, type CartQuote } from '../services/live/pharmacy'
import { checkServiceable, pincodeOf, useServiceability } from '../services/live/serviceability'
import { atToDay, atToTime } from '../services/live/map'
import { careRules, pharmacyMode } from '../services/live/doctors'
import { pharmacyDelivery } from '../domain/pricing'
import '../services/live/sync-commerce'
import { syncOne } from '../services/live/sync'
import { useNow } from '../hooks/useNow'
import { cartSubtotal, MAX_QTY_PER_ITEM, rxCoverage, type MedicineFilter } from '../domain/catalogue'
import {
  awaitsRxCheck,
  canPatientCancel,
  CANCEL_REASONS,
  isRxRejected,
  isNotCollected,
  notCollectedReason,
  rxRejectionNote,
  canRequestReturn,
  CHANGE_ACTION_LABEL,
  changeLineText,
  changeTimeLeft,
  currentStage,
  lastFailedAttempt,
  MAX_DELIVERY_ATTEMPTS,
  MAX_RETURN_PHOTOS,
  openChange,
  paiseRupees,
  PHARMACY_STAGES,
  RETURN_NOTE_MAX,
  RETURN_REASONS,
  returnStatusLabel,
  RETURN_STATUS_TONE,
  returnableQty,
  returnDraftErrors,
  returnReason,
  returnSteps,
  signedRupees,
  stageState,
  type OrderChange,
  type ReturnReason,
  type ReturnView,
} from '../domain/orderTracking'
import { acceptChange, cancelReturn, deleteReturnPhoto, loadOrderChanges, loadOrderReturns, newReturnKey, rejectChange, requestReturn, uploadReturnPhoto, useAfterSales } from '../services/live/returns'
import { errorMessage, ServiceError } from '../services/errors'
import type { DeliveryAttempt } from '../types'
import { EmptyCartScreen, NoResultsBody } from './states'
import { plural } from '../domain/plural'

/** Add and quantity handlers shared by every medicine list. */
function useMedicineCardActions() {
  const nav = useNav()
  const cart = useCart.getState()
  return (m: Medicine) => ({
    onClick: () => nav.navigate('medicine-detail', { params: { id: m.id } }),
    onAdd: () => {
      cart.add(m.id)
      showToast('Added to cart', 'success', m.name)
    },
    onQty: (qty: number) => cart.setQty(m.id, qty),
  })
}

function useSubtotal(lines: CartLine[]) {
  const medicines = useCatalog((s) => s.medicines)
  return cartSubtotal(lines, medicines)
}

/* ============================================== 28 — Pharmacy home ======== */

export function PharmacyHomeScreen() {
  const nav = useNav()
  const medicines = useCatalog((s) => s.medicines)
  // Live: a category with no medicines yet would open an empty list, so it isn't shown.
  const categories = useCatalog((s) => s.pharmacyCategories).filter((c) => !LIVE || c.items > 0)
  const prescription = useCatalog((s) => s.prescription)
  const cartLines = useCart((s) => s.lines)
  const { memberPrice } = usePricing()
  const actions = useMedicineCardActions()
  const lines = reorderLines()
  const rxDoctor = getDoctor(prescription.doctorId)
  /* Live: only when the latest KDC+ prescription is still valid and has medicines in stock in the catalogue. */
  const showReorder = !LIVE || (lines.length > 0 && prescription.active !== false)
  const reorderTotal = memberPrice(useSubtotal(lines), 'pharmacy')
  const [adding, setAdding] = React.useState(false)
  // The catalogue loads at app start; opening the shop again picks up medicines added since.
  React.useEffect(() => {
    if (LIVE) void syncOne('commerce-catalog').catch(() => undefined)
  }, [])
  const addAll = async () => {
    if (adding) return
    setAdding(true)
    const result = await orderPrescription(prescription, getDoctor(prescription.doctorId).name).finally(() => setAdding(false))
    const said = reorderSummary(result, prescription.medicines.length)
    showToast(said.title, said.tone, said.body)
    nav.navigate('cart')
  }
  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={LIVE ? () => syncOne('commerce-catalog') : undefined}>
      <Div className="pb-[112px]">
        <Div className="bg-white px-5 pb-4" style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop }}>
          <Div className="flex-row items-start justify-between pt-3">
            <Div>
              <P className="text-title-lg text-ink-900">Medicines made simple</P>
              <P className="mt-1 text-body text-ink-500">Genuine medicines from trusted pharmacies.</P>
            </Div>
            <IconButton size={40} label="Cart" onClick={() => nav.navigate('cart')} className="relative">
              <ShoppingCart className="h-[18px] w-[18px] text-ink-700" strokeWidth={2.1} />
              <Span className="absolute -right-0.5 -top-0.5 flex-col h-[17px] min-w-[17px] items-center justify-center rounded-full bg-critical-600 px-1 text-[9.5px] font-bold text-white ring-2 ring-white">
                {cartLines.length}
              </Span>
            </IconButton>
          </Div>
          <Div className="mt-4">
            <SearchInput placeholder="Search medicines" onClick={() => nav.navigate('medicine-search', { params: { q: '' } })} readOnly />
          </Div>
        </Div>

        {/* Upload prescription — the primary pharmacy action */}
        <Div className="px-5 pt-4">
          <Btn
            onPress={() => nav.navigate('rx-upload')}
            className="tap relative w-full overflow-hidden rounded-card bg-brand-900 p-4 text-left shadow-card"
          >
            <Div className="flex-row items-center gap-3.5">
              <Span className="flex-col h-[46px] w-[46px] shrink-0 items-center justify-center rounded-tile bg-white/15 ring-1 ring-inset  ring-white/20">
                <Upload className="h-[21px] w-[21px] text-white" strokeWidth={2.1} />
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="text-title-sm text-white">Upload prescription</P>
                <P className="mt-0.5 text-body-sm text-white/70">Attach it, then add your medicines</P>
              </Div>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-white/60" />
            </Div>
          </Btn>
        </Div>

        {/* Assurance strip */}
        <Div className="px-5 pt-3">
          <Div className=" grid-cols-3 gap-2.5">
            {[
              { Icon: ShieldCheck, label: '100% genuine' },
              { Icon: Truck, label: 'Same-day delivery' },
              { Icon: BadgeIndianRupee, label: 'Up to 25% off' },
            ].map((a) => (
              <Div key={a.label} className=" flex-col items-center gap-1.5 rounded-tile bg-white px-2 py-3 shadow-tile">
                <a.Icon className="h-[16px] w-[16px] text-vital-600" strokeWidth={2.1} />
                <Span className="text-center text-[10.5px] font-semibold leading-[13px] text-ink-700">{a.label}</Span>
              </Div>
            ))}
          </Div>
        </Div>

        {/* Reorder */}
        {showReorder && <Div className="pt-6">
          <SectionHeader
            title="Reorder from your prescription"
            subtitle={LIVE ? [rxDoctor.name, prescription.date].filter(Boolean).join(' · ') : 'Dr. Arjun Mehta · 22 Sep'}
            className="pb-3"
          />
          <Div className="px-5">
            <Card elevation="tile" padded={false} className="overflow-hidden">
              <Div className="gap-2.5 p-4">
                {lines.map((l) => {
                  const m = getMedicine(l.medicineId)
                  return (
                    <Div key={m.id} className="flex-row items-center gap-3">
                      <Img src={m.photo} alt="" className="h-[38px] w-[38px] rounded-[10px] object-cover" />
                      <Div className="min-w-0 flex-1">
                        <P className="truncate text-body-sm font-semibold text-ink-900">{m.name}</P>
                        <P className="truncate text-caption text-ink-400">{m.generic}</P>
                      </Div>
                      <Span className="shrink-0 text-body-sm font-bold text-ink-900">
                        {rupee(memberPrice(m.price, 'pharmacy'))}
                      </Span>
                    </Div>
                  )
                })}
              </Div>
              <Btn
                onPress={addAll}
                disabled={adding}
                className="flex-row w-full items-center justify-between border-t border-ink-100 bg-brand-50/60 px-4 py-3"
              >
                <Span className="text-body-sm font-bold text-brand-700">{adding ? 'Adding…' : `Add all ${LIVE ? lines.length : 3} to cart`}</Span>
                <Span className="text-body-sm font-bold text-brand-700">{rupee(reorderTotal)}</Span>
              </Btn>
            </Card>
          </Div>
        </Div>}

        {/* Categories */}
        <Div className="pt-6">
          <SectionHeader
            title="Shop by category"
            action="See all"
            onAction={() => nav.navigate('medicine-search', { params: { q: '' } })}
            className="pb-3"
          />
          <Div className=" grid-cols-2 gap-2.5 px-5">
            {categories.map((c) => (
              <Btn
                key={c.id}
                onPress={() => nav.navigate('medicine-search', { params: { q: '', category: c.name } })}
                className="tap flex-row items-center gap-3 rounded-card bg-white p-3.5 text-left shadow-tile"
              >
                <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[11px] bg-brand-50">
                  <Pill className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.1} />
                </Span>
                <Div className="min-w-0">
                  <P className="truncate text-[12.5px] font-bold leading-[16px] text-ink-900">{c.name}</P>
                  <P className="text-[10.5px] text-ink-400">{plural(c.items, 'product')}</P>
                </Div>
              </Btn>
            ))}
          </Div>
        </Div>

        {/* Frequently bought */}
        <Div className="pt-6">
          <SectionHeader title="Frequently bought" action="See all" onAction={() => nav.navigate('medicine-search', { params: { q: '' } })} className="pb-3" />
          <Div className="gap-2.5 px-5">
            {(LIVE ? medicines.slice(0, 4) : medicines.slice(3, 6)).map((m) => (
              <MedicineCard key={m.id} medicine={m} {...actions(m)} />
            ))}
          </Div>
        </Div>
      </Div>

      <BottomNav active="orders" />
    </Screen>
  )
}

/* ============================================= 29 — Medicine search ======= */

const MEDICINE_FILTERS: MedicineFilter[] = ['All', 'Prescription', 'Over the counter', 'In stock', 'Under ₹200']

export function MedicineSearchScreen() {
  const nav = useNav()
  const actions = useMedicineCardActions()
  const category: string | undefined = nav.params.category
  const [text, setText] = React.useState<string>(nav.params.q ?? (LIVE ? '' : 'tab'))
  const [filter, setFilter] = React.useState<MedicineFilter>('All')
  const result = useMedicineSearch({ text, filter, category })
  const found = result.data ?? []
  return (
    <Screen background="bg-canvas" padBottom={false} safeBottom>
      <Div className="sticky z-30 bg-white" style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop, top: -DEVICE.safeTop }}>
        <ScreenHeader embedded title="Search medicines" subtitle={category} border={false} />
        <Div className="px-5 pb-3">
          <SearchInput placeholder="Search medicines" value={text} onChange={setText} />
        </Div>
        <Div className="pb-3">
          <HScroll gap={8}>
            {MEDICINE_FILTERS.map((f) => (
              <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f}
              </FilterChip>
            ))}
          </HScroll>
        </Div>
      </Div>

      <Div className="px-5 pb-6 pt-4">
        {/* No count while the first results load ("0 results" over the placeholders). */}
        {!result.isError && !result.isPending && (
          <P className="mb-2.5 text-caption text-ink-400">
            {plural(found.length, 'result')}{text.trim() ? ` for “${text.trim()}”` : ''}
          </P>
        )}
        <Div className="gap-2.5">
          {result.isPending ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-[112px] w-full" rounded={20} />)
          ) : result.isError && !found.length ? (
            <Div className="pt-6">
              <StateBlock
                icon={<AlertTriangle className="h-[30px] w-[30px]" strokeWidth={1.9} />}
                title="We couldn’t load medicines"
                body={errorMessage(result.error, 'Check your connection and try again.')}
              />
              <Div className="mt-5">
                <Button variant="secondary" onClick={() => void result.refetch()}>
                  Try again
                </Button>
              </Div>
            </Div>
          ) : found.length ? (
            found.map((m) => <MedicineCard key={m.id} medicine={m} {...actions(m)} />)
          ) : text.trim() ? (
            <NoResultsBody body="We couldn’t find that medicine. Check the spelling or try the generic name." />
          ) : (
            // Nothing searched and still nothing listed: the catalogue (or this category/filter) is empty, not a typo.
            <Div className="pt-6">
              <StateBlock
                icon={<Pill className="h-[30px] w-[30px]" strokeWidth={1.9} />}
                title={filter === 'All' && !category ? 'Medicines are on their way' : 'Nothing here yet'}
                body={filter === 'All' && !category ? 'Our partner pharmacies are adding their medicines. Please check again soon.' : 'Try another filter or category, or upload your prescription.'}
              />
              <Div className="mt-5">
                <Button variant="secondary" onClick={() => nav.navigate('rx-upload')}>
                  Upload a prescription
                </Button>
              </Div>
            </Div>
          )}
        </Div>
      </Div>
      <CartBar />
    </Screen>
  )
}

/** Once something is in the cart: what's in it and the way to it, without going back. */
function CartBar() {
  const nav = useNav()
  const { lines, bill } = useCartBill()
  const count = lines.reduce((n, l) => n + l.qty, 0)
  if (!count) return null
  return (
    <StickyBar>
      <Div className="flex-row items-center gap-3">
        <Div className="min-w-0 flex-1">
          <P className="text-caption text-ink-500">{plural(count, 'item')} in your cart</P>
          <P className="text-title-sm tabular-nums text-ink-900">{rupee(bill.total)}</P>
        </Div>
        <Button className="flex-1" onClick={() => nav.navigate('cart')} icon={<ShoppingCart className="h-[17px] w-[17px]" strokeWidth={2.2} />}>
          View cart
        </Button>
      </Div>
    </StickyBar>
  )
}
// Pinned to the bottom of its Screen like the StickyBar it renders (not the end of the scrolling list).
;(CartBar as any).overlay = true
;(CartBar as any).footerBar = true

/* ============================================= 30 — Medicine detail ======= */

export function MedicineDetailScreen() {
  const nav = useNav()
  const id: string = nav.params.id ?? (LIVE ? '' : 'm1')
  /* Live: the page's price, stock and details come from the server; this re-renders when they arrive. */
  const detail = useMedicineDetail(id)
  useCatalog((s) => s.medicines)
  const m = getMedicine(id)
  const info = getMedicineDetail(m)
  const { memberPrice } = usePricing()
  const inCart = useCart((s) => s.lines.find((l) => l.medicineId === id)?.qty ?? 0)
  const [qty, setQty] = React.useState(1)
  const off = m.mrp > m.price ? Math.round(((m.mrp - m.price) / m.mrp) * 100) : 0
  const member = memberPrice(m.price, 'pharmacy')
  // Struck through: the price before the member rate, else the MRP when there's a discount on it.
  const was = member !== m.price ? m.price : off > 0 ? m.mrp : null
  const room = Math.max(0, MAX_QTY_PER_ITEM - inCart)

  // Live: not in the loaded catalogue yet (opened from a link), or the server doesn't have it.
  if (LIVE && !m.id) {
    return (
      <Screen background="bg-canvas">
        <ScreenHeader title="Medicine" />
        <Div className="flex-1 justify-center px-5">
          {detail.isError ? (
            <StateBlock
              icon={<Pill className="h-[30px] w-[30px]" strokeWidth={1.9} />}
              title="We couldn’t open this medicine"
              body={detail.error instanceof ServiceError && detail.error.code === 'not_found' ? 'It’s no longer sold on KDC+. Search for an alternative.' : 'Check your connection and try again.'}
            />
          ) : (
            <Loader size="lg" label="Opening medicine…" />
          )}
          {detail.isError && (
            <Div className="mt-6 gap-2.5">
              {!(detail.error instanceof ServiceError && detail.error.code === 'not_found') && <Button onClick={() => void detail.refetch()}>Try again</Button>}
              <Button variant="secondary" onClick={() => nav.navigate('medicine-search', { params: { q: '' } })}>
                Search medicines
              </Button>
            </Div>
          )}
        </Div>
      </Screen>
    )
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Medicine" />

      <Div className="flex-1 pb-[130px]">
        <Div className="bg-white px-5 pb-5 pt-2">
          <Div className="mx-auto flex-col h-[190px] w-full items-center justify-center overflow-hidden rounded-card bg-ink-50">
            <Img src={m.photo} alt={m.name} className="h-full w-full object-cover" />
          </Div>

          <Div className="mt-4 flex-row items-start gap-2">
            <P className="min-w-0 flex-1 text-title-md text-ink-900">{m.name}</P>
            {m.rx && <StatusBadge tone="critical">Rx required</StatusBadge>}
          </Div>
          <P className="mt-1 text-body-lg text-ink-500">{m.generic}</P>
          <P className="mt-0.5 text-body-sm text-ink-400">
            By {m.brand} · {m.pack}
          </P>

          <Div className="mt-4 flex-row items-end justify-between">
            <Div className="flex-row items-baseline gap-2">
              <Span className="font-display text-[26px] font-extrabold tabular-nums text-ink-900">
                {rupee(member)}
              </Span>
              {was !== null && <Span className="text-body text-ink-300 line-through">{rupee(was)}</Span>}
              {member !== m.price && <PlusTag size="xs" />}
              {off > 0 && <Span className="text-body-sm font-bold text-vital-600">{off}% off</Span>}
            </Div>
            <StatusBadge tone={m.inStock ? 'success' : 'critical'} dot>
              {m.inStock ? 'In stock' : 'Out of stock'}
            </StatusBadge>
          </Div>

          <Div className="mt-3 flex-row items-center gap-2 rounded-tile bg-vital-50 px-3.5 py-2.5">
            <Truck className="h-[15px] w-[15px] shrink-0 text-vital-600" strokeWidth={2.2} />
            <P className="text-body-sm font-semibold text-vital-700">
              {LIVE ? (m.inStock ? 'In stock · choose a delivery slot at checkout' : 'Out of stock right now') : 'Delivery by today, 7:30 PM to 500034'}
            </P>
          </Div>
        </Div>

        <Div className="mt-3 gap-3 px-5">
          {(!LIVE || info.about) && (
            <Card elevation="tile">
              <P className="mb-1.5 text-title-sm text-ink-900">About this medicine</P>
              <P className="text-body leading-[22px] text-ink-600">{info.about}</P>
            </Card>
          )}

          <Card elevation="tile">
            <P className="mb-2.5 text-title-sm text-ink-900">Key information</P>
            <KeyValue label="Composition" value={m.generic} />
            <KeyValue label="Manufacturer" value={m.brand} />
            {LIVE ? (
              <>
                {m.pack ? <KeyValue label="Pack" value={m.pack} /> : null}
                {m.category ? <KeyValue label="Category" value={m.category} /> : null}
                <KeyValue label="MRP" value={rupee(m.mrp || m.price)} />
              </>
            ) : (
              <>
                <KeyValue label="Storage" value="Below 30°C, dry place" />
                <KeyValue label="Expiry" value="Mar 2028" />
              </>
            )}
          </Card>

          {m.rx && (
            <Banner
              tone="caution"
              icon={<Info className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title="Prescription required"
              body="This is a scheduled medicine. Upload a valid prescription at checkout; our pharmacist will verify it before dispatch."
            />
          )}

          <Card elevation="tile">
            {info.sideEffects.length > 0 && <P className="mb-2 text-title-sm text-ink-900">Common side effects</P>}
            {info.sideEffects.length > 0 && <Div className="flex-row flex-wrap gap-1.5">
              {info.sideEffects.map((s) => (
                <MetaChip key={s}>{s}</MetaChip>
              ))}
            </Div>}
            <P className="mt-3 text-caption leading-[17px] text-ink-400">
              This information is for guidance only and does not replace medical advice. Speak to your doctor before
              changing any medication.
            </P>
          </Card>
        </Div>
      </Div>

      <StickyBar>
        <Div className="flex-row items-center gap-3">
          {m.inStock && room > 0 && <Stepper value={Math.min(qty, room)} onChange={setQty} max={room} />}
          <Button
            className="flex-1"
            disabled={!m.inStock || room === 0}
            onClick={() => {
              useCart.getState().add(m.id, Math.min(qty, room))
              nav.navigate('cart')
            }}
            icon={<ShoppingCart className="h-[17px] w-[17px]" strokeWidth={2.2} />}
          >
            {!m.inStock ? 'Out of stock' : room === 0 ? `${MAX_QTY_PER_ITEM} in cart (the most per order)` : inCart ? `Add ${Math.min(qty, room)} more` : 'Add to cart'}
          </Button>
        </Div>
      </StickyBar>
    </Screen>
  )
}

/* ========================================== 31 — Prescription upload ====== */

export function UploadScreen() {
  const nav = useNav()
  const uploads = useUploads((s) => s.items)
  const history = useCatalog((s) => s.prescriptionHistory)
  const lines = useCart((s) => s.lines)
  const attached = useCart((s) => s.prescription)
  const medicines = useCatalog((s) => s.medicines)
  const prescription = useCatalog((s) => s.prescription)
  const [uploadedHere, setUploadedHere] = React.useState(false)
  const uploadStore = useUploads.getState()

  const receive = async (result: PickResult) => {
    if (result.status === 'picked') {
      setUploadedHere(true)
      await uploadStore.upload(result.file)
    } else if (result.status === 'denied') {
      showToast('Allow camera and photo access in Settings', 'caution')
    } else if (result.status === 'error') {
      showToast(result.message, 'critical')
    }
  }
  const sources = [
    { Icon: Camera, title: 'Take a photo', body: 'Use the camera to capture the prescription', pick: services.documents.pickFromCamera },
    { Icon: ImageIcon, title: 'Choose from gallery', body: 'Select an existing image from your phone', pick: services.documents.pickFromGallery },
    /* Live: there's no document picker yet, so a PDF can't be chosen; photos of the prescription work. */
    ...(LIVE ? [] : [{ Icon: FileText, title: 'Upload a PDF', body: 'Attach a PDF prescription, up to 10 MB', pick: services.documents.pickPdf }]),
  ]
  const latestRx = history[0]
  const latestRxDoctor = getDoctor(latestRx?.doctorId ?? '')

  const finish = () => {
    const needsPrescription = !rxCoverage(lines, medicines, attached, prescription.medicines).covered
    const latest = completedUploads(uploads).at(-1)
    if (uploads.some((u) => u.status === 'uploading')) {
      showToast('Wait for your upload to finish', 'caution')
      return
    }
    const empty = !lines.length
    if (latest && (uploadedHere || needsPrescription || (empty && !attached))) {
      useCart.getState().attachPrescription({ source: 'upload', label: latest.name, uploadId: latest.id })
    } else if (needsPrescription || (empty && !attached)) {
      showToast('Add a prescription to continue', 'caution')
      return
    }
    // An order needs its medicines listed, and the empty cart only leads back here.
    if (empty) {
      showToast('Prescription attached', 'success', 'Now add the medicines you need.')
      nav.navigate('medicine-search', { params: { q: '' } })
      return
    }
    nav.navigate('cart')
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Upload prescription" />

      <Div className="flex-1 px-5 pb-[130px] pt-4">
        <Div className="gap-2.5">
          {sources.map((s) => (
            <Btn
              key={s.title}
              onPress={async () => receive(await s.pick())}
              className="tap flex-row w-full items-center gap-3.5 rounded-card bg-white p-4 text-left shadow-tile"
            >
              <Span className="flex-col h-[44px] w-[44px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
                <s.Icon className="h-[20px] w-[20px] text-brand-600" strokeWidth={2} />
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="text-title-sm text-ink-900">{s.title}</P>
                <P className="mt-0.5 truncate text-body-sm text-ink-500">{s.body}</P>
              </Div>
              <ChevronRight className="h-[18px] w-[18px] shrink-0 text-ink-300" />
            </Btn>
          ))}
        </Div>

        {(!LIVE || latestRx) && <Div className="mt-4">
          <SectionHeader title="Or use a KDC+ prescription" className="!px-0 pb-2.5" />
          <Btn
            onPress={() => nav.navigate('prescription', { params: { rxId: latestRx.rxId } })}
            className="tap flex-row w-full items-center gap-3.5 rounded-card bg-white p-4 text-left shadow-tile"
          >
            <Span className="flex-col h-[44px] w-[44px] shrink-0 items-center justify-center rounded-tile bg-vital-50">
              <FileText className="h-[20px] w-[20px] text-vital-600" strokeWidth={2} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-title-sm text-ink-900">
                {LIVE ? `${latestRxDoctor.name} — ${latestRx.date}` : 'Dr. Arjun Mehta — 22 Sep'}
              </P>
              <P className="mt-0.5 truncate text-body-sm text-ink-500">
                {LIVE ? `${latestRx.specialty} · ${latestRx.items} ${latestRx.items === 1 ? 'medicine' : 'medicines'}` : 'Cardiologist · 3 medicines'}
              </P>
            </Div>
            {(!LIVE || latestRx.status === 'active') && <StatusBadge tone="success">Active</StatusBadge>}
          </Btn>
        </Div>}

        {/* Uploaded preview */}
        {uploads.length > 0 && (
          <Div className="mt-5">
            <SectionHeader title={`Uploaded (${uploads.length})`} className="!px-0 pb-2.5" />
            <Div className="gap-2.5">
              {uploads.map((u) => (
                <Div key={u.id} className="flex-row items-center gap-3.5 rounded-card bg-white p-3.5 shadow-tile">
                  <Div className="flex-col h-[54px] w-[44px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-ink-50">
                    {u.uri ? (
                      <Img src={u.uri} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <FileText className="h-[20px] w-[20px] text-ink-400" strokeWidth={2} />
                    )}
                  </Div>
                  <Div className="min-w-0 flex-1">
                    <P className="truncate text-body-lg font-semibold text-ink-900">{u.name}</P>
                    <P className="text-caption text-ink-400">
                      {u.size} ·{' '}
                      {u.status === 'done' ? 'Uploaded just now' : u.status === 'failed' ? 'Upload failed' : `Uploading ${Math.round(u.progress)}%`}
                    </P>
                    {u.status === 'failed' && (
                      <P className="text-caption text-critical-700">{u.error ?? 'Check your connection, remove it and try again.'}</P>
                    )}
                    <Div className="mt-2">
                      <ProgressBar pct={u.progress} tone={u.status === 'done' ? 'success' : u.status === 'failed' ? 'caution' : 'brand'} />
                    </Div>
                  </Div>
                  <IconButton size={30} label="Remove" onClick={() => uploadStore.remove(u.id)}>
                    <X className="h-[15px] w-[15px] text-ink-500" strokeWidth={2.4} />
                  </IconButton>
                </Div>
              ))}
            </Div>
          </Div>
        )}

        <Div className="mt-5">
          <Banner
            tone="brand"
            icon={<Info className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="What makes a valid prescription"
            body="It must show the doctor’s name and registration number, the date, your name, and the medicines with dosage."
          />
        </Div>
      </Div>

      <StickyBar>
        <Button onClick={finish}>Continue</Button>
      </StickyBar>
    </Screen>
  )
}

/* ====================================================== 32 — Cart ========= */

function useCartBill() {
  const lines = useCart((s) => s.lines)
  const subtotal = useSubtotal(lines)
  const pricing = usePricing()
  return { lines, subtotal, pricing, bill: pricing.bill(subtotal, 'pharmacy') }
}

/** Server quotes by cart contents, so the cart's quote is there at once on checkout. */
const quotes = new Map<string, CartQuote>()
const QUOTE_DEBOUNCE_MS = 400

/**
 * Live: the cart as the server prices it (patient/pharmacy/orders/quote), re-asked a moment after
 * the lines change. Null while that's loading or when it can't be had (offline): the local
 * estimate stands in meanwhile.
 */
function useCartQuote(lines: CartLine[]): CartQuote | null {
  const key = lines.map((l) => `${l.medicineId}:${l.qty}`).join(',')
  const [, setTick] = React.useState(0)
  React.useEffect(() => {
    if (!LIVE || !key) return
    let live = true
    const timer = setTimeout(() => {
      quotePharmacyCart(key.split(',').map((x) => ({ medicineId: x.slice(0, x.lastIndexOf(':')), qty: Number(x.slice(x.lastIndexOf(':') + 1)) })))
        .then((q) => {
          quotes.set(key, q)
          if (live) setTick((n) => n + 1)
        })
        .catch(() => undefined)
    }, QUOTE_DEBOUNCE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [key])
  return LIVE && key ? quotes.get(key) ?? null : null
}

/** The server's bill: item total, the KDC+ Plus saving, delivery, and the total it will charge. */
function QuotedBill({ quote, count, totalLabel }: { quote: CartQuote; count: number; totalLabel: string }) {
  const { bill } = quote
  return (
    <>
      <KeyValue label={`Item total (${count})`} value={rupee(bill.subtotal)} />
      {bill.memberSaving > 0 && <KeyValue label="KDC+ Plus saving" value={`− ${rupee(bill.memberSaving)}`} tone="success" />}
      {bill.deliveryFee > 0 ? <KeyValue label="Delivery fee" value={rupee(bill.deliveryFee)} /> : <KeyValue label="Delivery fee" value="FREE" tone="success" />}
      {bill.deliveryFee > 0 && quote.freeDeliveryAbove > 0 && bill.subtotal - bill.memberSaving < quote.freeDeliveryAbove && (
        <P className="mt-1 text-caption text-brand-700">Add {rupee(Math.ceil(quote.freeDeliveryAbove - (bill.subtotal - bill.memberSaving)))} more for free delivery</P>
      )}
      <Divider className="my-2.5" />
      <KeyValue label={totalLabel} value={rupee(bill.total)} strong />
    </>
  )
}

/** Lines the server can't sell as asked ("Only 2 left in stock"): left out of its bill, and placing would fail. */
function QuoteProblems({ quote }: { quote: CartQuote | null }) {
  if (!quote?.flagged.length) return null
  const f = quote.flagged
  return (
    <Banner
      tone="critical"
      icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
      title={f.length === 1 ? `${f[0].name} can’t be ordered as it is` : `${f.length} medicines can’t be ordered as they are`}
      body={`${f.map((l) => `${l.name}: ${l.problem}`).join('. ')}. Change the quantity or remove it to continue.`}
    />
  )
}

function useRxCoverage() {
  const lines = useCart((s) => s.lines)
  const attached = useCart((s) => s.prescription)
  const medicines = useCatalog((s) => s.medicines)
  const prescription = useCatalog((s) => s.prescription)
  return { attached, ...rxCoverage(lines, medicines, attached, prescription.medicines) }
}

/**
 * Live: the cart's medicines as the server has them now (price, stock), so the bill is what the
 * order will be charged and a medicine that sold out since it was added is flagged before checkout.
 */
function useFreshCartMedicines() {
  const codes = useCart((s) => s.lines.map((l) => l.medicineId).join(','))
  React.useEffect(() => {
    if (!LIVE || !codes) return
    for (const code of codes.split(',')) void loadMedicine(code).catch(() => undefined)
    // Once per visit (and when other medicines are added), not on every quantity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export function CartScreen() {
  const nav = useNav()
  const { lines, subtotal, pricing, bill } = useCartBill()
  const coverage = useRxCoverage()
  const cart = useCart.getState()
  const quote = useCartQuote(lines)
  const total = quote ? quote.bill.total : bill.total
  const saved = quote ? quote.bill.memberSaving : bill.discount
  useFreshCartMedicines()
  const medicines = useCatalog((s) => s.medicines)
  const soldOut = lines.map((l) => medicines.find((m) => m.id === l.medicineId)).filter((m): m is Medicine => Boolean(m && !m.inStock))
  // The server's flags for lines the catalogue still shows in stock (sold-out ones have their own banner).
  const flagged = quote?.flagged.filter((f) => !soldOut.some((m) => m.id === f.medicineId)) ?? []
  const reorder = coverage.attached?.source === 'kdc' ? coverage.attached : null
  const notAdded = [...(reorder?.notFound ?? []), ...(reorder?.unavailable ?? [])]

  if (lines.length === 0) return <EmptyCartScreen />

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Cart" subtitle={plural(lines.length, 'item')} />

      <Div className="flex-1 gap-3 px-5 pb-[170px] pt-4">
        <StepBar step={1} total={2} />
        {coverage.required && coverage.covered && (
          <Div className="flex-row items-center gap-3 rounded-card bg-vital-50 p-3.5">
            <ShieldCheck className="h-[18px] w-[18px] shrink-0 text-vital-600" strokeWidth={2.2} />
            <Div className="min-w-0 flex-1">
              <P className="text-body-sm font-bold text-vital-700">
                {coverage.attached?.source === 'upload' ? 'Prescription uploaded' : 'Prescription verified'}
              </P>
              <P className="truncate text-caption text-vital-700/80">{coverage.attached?.label}</P>
            </Div>
            <Check className="h-[16px] w-[16px] shrink-0 text-vital-600" strokeWidth={3} />
          </Div>
        )}
        {coverage.required && !coverage.covered && (
          <Banner
            tone="critical"
            icon={<Info className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="Prescription required"
            body={`Upload a prescription covering ${coverage.missing.map((m) => m.name).join(', ')} to continue.`}
            action="Upload"
            onAction={() => nav.navigate('rx-upload')}
          />
        )}

        {soldOut.length > 0 && (
          <Banner
            tone="critical"
            icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title={soldOut.length === 1 ? `${soldOut[0].name} is out of stock` : `${soldOut.length} medicines are out of stock`}
            body="Remove it to continue. You can order it again when it’s back."
          />
        )}
        <QuoteProblems quote={flagged.length ? { ...quote!, flagged } : null} />
        {notAdded.length > 0 && (
          <Banner
            tone="caution"
            icon={<Info className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title={`Couldn’t add ${plural(notAdded.length, 'medicine')} from your prescription`}
            body={[
              reorder?.notFound?.length ? `Not sold on KDC+: ${reorder.notFound.join(', ')}.` : '',
              reorder?.unavailable?.length ? `Out of stock: ${reorder.unavailable.join(', ')}.` : '',
              'Search for an alternative, or ask your doctor.',
            ].filter(Boolean).join(' ')}
            action="Search"
            onAction={() => nav.navigate('medicine-search', { params: { q: '' } })}
          />
        )}

        <Div className="gap-2.5">
          {lines.map((l) => {
            const m = getMedicine(l.medicineId)
            return (
              // The line's own id: a delisted medicine isn't in the catalogue (m.id is ''), yet must stay removable.
              <MedicineCard
                key={l.medicineId}
                medicine={m}
                qty={l.qty}
                onClick={() => m.id && nav.navigate('medicine-detail', { params: { id: m.id } })}
                onQty={(qty) => cart.setQty(l.medicineId, qty)}
              />
            )
          })}
        </Div>

        <Btn
          onPress={() => nav.navigate('medicine-search', { params: { q: '' } })}
          className="tap flex-row w-full items-center justify-center gap-2 rounded-card border border-dashed border-ink-200 bg-white/60 py-3.5 text-body font-semibold text-brand-600"
        >
          Add more medicines
        </Btn>

        {/* Live: no coupons exist on the server; only the member rate is shown. */}
        {(!LIVE || pricing.active) && <Card elevation="tile">
          <Div className="flex-row items-center gap-3">
            <Tag className="h-[17px] w-[17px] shrink-0 text-vital-600" strokeWidth={2.2} />
            <Div className="min-w-0 flex-1">
              <Div className="flex-row items-center gap-2">
                <P className="text-body-sm font-bold text-ink-900">
                  {pricing.active ? 'Subscriber rate applied' : 'HEALTH15 applied'}
                </P>
                {pricing.active && <PlusTag size="xs" />}
              </Div>
              {bill.discount > 0 && (
                <P className="text-caption text-vital-700">You saved {rupee(bill.discount)}</P>
              )}
            </Div>
            {!LIVE && <Span className="text-body-sm font-semibold text-brand-600">Change</Span>}
          </Div>
        </Card>}

        {/* The offer belongs where a non-member is about to pay full price. */}
        {!pricing.active && (
          <PlusUpsell amount={subtotal} area="pharmacy" onJoin={() => nav.navigate('membership')} />
        )}

        <Card elevation="tile">
          <P className="mb-1.5 text-title-sm text-ink-900">Bill summary</P>
          {quote ? (
            <QuotedBill quote={quote} count={lines.length} totalLabel="Total payable" />
          ) : (
            <>
              <KeyValue label={`Item total (${lines.length})`} value={rupee(subtotal)} />
              <MemberDiscountLine amount={subtotal} area="pharmacy" />
              {LIVE ? (
                <KeyValue label="Delivery fee" value="At checkout" />
              ) : (
                <KeyValue label="Delivery fee" value="FREE" tone="success" />
              )}
              <Divider className="my-2.5" />
              <KeyValue label={LIVE ? 'Total before delivery' : 'Total payable'} value={rupee(total)} strong />
            </>
          )}
        </Card>

        <Div className="flex-row items-center gap-3 rounded-card bg-white p-3.5 shadow-tile">
          <Truck className="h-[17px] w-[17px] shrink-0 text-brand-600" strokeWidth={2.2} />
          <P className="min-w-0 flex-1 text-body-sm text-ink-600">
            {LIVE ? (
              'Choose a delivery slot at checkout'
            ) : (
              <>
                Delivery by <Span className="font-bold text-ink-900">today, 7:30 PM</Span>
              </>
            )}
          </P>
        </Div>
      </Div>

      <StickyBar>
        <Div className="mb-3 flex-row items-end justify-between">
          <Div>
            <P className="text-caption text-ink-400">Total</P>
            <P className="font-display text-[21px] font-extrabold leading-none tabular-nums text-ink-900">{rupee(total)}</P>
          </Div>
          {saved > 0 && (
            <Span className="text-caption font-semibold text-vital-700">Saved {rupee(saved)}</Span>
          )}
        </Div>
        <Button
          onClick={() =>
            soldOut.length
              ? showToast('Remove out-of-stock medicines first', 'caution', soldOut.map((m) => m.name).join(', '))
              : flagged.length
                ? showToast('Change or remove the flagged medicines first', 'caution', flagged.map((f) => `${f.name}: ${f.problem}`).join(', '))
              : coverage.covered
                ? nav.navigate('pharmacy-checkout')
                : showToast('Upload your prescription first', 'caution')
          }
        >
          Proceed to checkout
        </Button>
      </StickyBar>
    </Screen>
  )
}

/* ================================================= 33 — Checkout ========== */

/**
 * Delivery windows as the server knows them (KDC_backend pharmacy/delivery-slots.ts). Today's are
 * offered only until an hour before they start (time to pack and send; the server refuses later
 * with a 422), so tomorrow morning is always there. "Today" is India's today, as on the server,
 * whatever the phone's time zone. The order is tracked with the actual date.
 */
const DELIVERY_WINDOWS: { value: string; day: string; time: string; startHour: number | null }[] = [
  { value: 'Today, 2–5 PM', day: 'Today', time: '2–5 PM', startHour: 14 },
  { value: 'Today, 5–8 PM', day: 'Today', time: '5–8 PM', startHour: 17 },
  // Sent as the original value, which every server version accepts; shown with the correct wording.
  { value: 'Tomorrow, 9–12 PM', day: 'Tomorrow', time: '9 AM–12 PM', startHour: null },
]
const windowOf = (value: string) => DELIVERY_WINDOWS.find((w) => w.value === value)!
const SLOT_CUTOFF_MS = 60 * 60_000
/** India Standard Time, the server's clock for delivery windows (UTC+5:30, no daylight saving). */
const IST_OFFSET_MS = 330 * 60_000

export function openDeliverySlots(now: Date = new Date(), leadMs = SLOT_CUTOFF_MS): string[] {
  const ist = new Date(now.getTime() + IST_OFFSET_MS)
  const startOf = (hour: number) => Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hour) - IST_OFFSET_MS
  return DELIVERY_WINDOWS.filter((w) => w.startHour === null || startOf(w.startHour) - now.getTime() >= Math.max(SLOT_CUTOFF_MS, leadMs)).map((w) => w.value)
}

export function CheckoutScreen() {
  const nav = useNav()
  const { lines, subtotal, bill } = useCartBill()
  const quote = useCartQuote(lines)
  // Store pickup (no delivery partner yet): no delivery fee; the nearest pharmacy with everything in stock gets it.
  const pickup = LIVE && pharmacyMode.pickup
  const delivery = LIVE && !pickup ? pharmacyDelivery(bill.total, careRules.pharmacyDeliveryFee, careRules.pharmacyFreeDeliveryAbove) : { fee: 0, toFree: 0 }
  // The server's total once it has priced the cart; the local estimate until then (or offline).
  const payable = quote ? quote.bill.total : bill.total + delivery.fee
  const coverage = useRxCoverage()
  const addresses = useAddresses((s) => s.items)
  const selectedAddressId = useAddresses((s) => s.selectedId)
  const selectAddress = useAddresses((s) => s.select)
  const methods = usePayments((s) => s.methods)
  const selectedMethod = usePayments((s) => s.selectedMethodId)
  const selectMethod = usePayments((s) => s.select)
  // Re-checked every half minute: a window that closes while the patient is on this screen goes, and
  // a selection that has closed moves to the first open one (never one the server would refuse).
  const clock = useNow(30_000)
  const slots = openDeliverySlots(new Date(clock), (careRules.pharmacyPackLeadMinutes || 60) * 60_000)
  const [chosenSlot, setSlot] = React.useState(slots[0])
  const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0]
  const placing = React.useRef(0)
  const [addingAddress, setAddingAddress] = React.useState(false)
  const [checking, setChecking] = React.useState(false)
  const address = addresses.find((a) => a.id === selectedAddressId)
  // Live: cash on delivery only while the admin allows cash (config/public `payments.cash`).
  const cashOn = useFeature('payments.cash')
  // Live: online payment only while the server offers it (config/public `payments` isn't null).
  const onlineOn = useOnlinePayments()
  React.useEffect(() => {
    if (!onlineOn && cashOn) selectMethod(CASH_ON_DELIVERY.id)
  }, [onlineOn, cashOn, selectMethod])
  const cod = cashOn && selectedMethod === CASH_ON_DELIVERY.id
  // Live: whose medicines these are (a family member's id); '' is the account holder.
  const family = useFamily((s) => s.members)
  const [forMember, setForMember] = React.useState('')
  const forMemberId = family.find((m) => m.id === forMember && !m.primary)?.id

  // Live: can medicines be delivered to each saved address's pincode? (A failed lookup stays
  // unknown; the server checks again when the order is placed.)
  const served = useServiceability((s) => s.byPin)
  const pincodes = addresses.map(pincodeOf).filter(Boolean).join(',')
  React.useEffect(() => {
    if (!LIVE) return
    for (const pin of new Set(pincodes.split(',').filter(Boolean))) checkServiceable(pin).catch(() => undefined)
  }, [pincodes])
  const unserved = (a: { area: string }) => LIVE && served[pincodeOf(a)]?.ok === false
  const pin = pincodeOf(address)
  const blocked = Boolean(address && unserved(address))
  const alternative = blocked ? addresses.find((a) => a.id !== address?.id && served[pincodeOf(a)]?.ok === true) : undefined
  // While the chosen address can't be served, show every address so another can be picked.
  const shownAddresses = blocked ? addresses : addresses.filter((a, i) => i < 2 || a.id === selectedAddressId)

  const placeOrder = async () => {
    // One order per tap: a second tap while this one is starting (or just started) does nothing.
    if (Date.now() - placing.current < 3000) return
    placing.current = Date.now()
    // Stopped before paying (no address, a pincode we don't serve): the next tap tries again at once.
    const started = await startOrder().catch(() => false)
    if (!started) placing.current = 0
  }
  const startOrder = async () => {
    if (!coverage.covered) {
      showToast('Upload your prescription first', 'caution')
      nav.navigate('rx-upload')
      return false
    }
    if (!address) {
      showToast('Add a delivery address first', 'caution')
      return false
    }
    if (blocked) {
      showToast(`We don’t deliver medicines to ${pin} yet`, 'critical', 'Choose another address or add a new one.')
      return false
    }
    // The server's flags (sold out, not enough stock, needs a prescription) stop the order here, as on the Cart.
    if (LIVE && quote?.flagged.length) {
      showToast('Change or remove the flagged medicines first', 'caution', quote.flagged.map((f) => `${f.name}: ${f.problem}`).join(', '))
      nav.navigate('cart')
      return false
    }
    if (LIVE && pin) {
      // Ask again just before placing (delivery areas change); the server has the last word.
      setChecking(true)
      const now = await checkServiceable(pin, { fresh: true }).catch(() => null)
      setChecking(false)
      if (now && !now.ok) {
        showToast(`We don’t deliver medicines to ${pin} yet`, 'critical', 'Choose another address or add a new one.')
        return false
      }
    }
    useCheckout.getState().start({
      kind: 'pharmacy',
      amount: payable,
      title: 'Medicine order',
      subtitle: `${plural(lines.length, 'item')} · ${windowOf(slot).day}, ${windowOf(slot).time}`,
      lines,
      address: formatAddress(address),
      slot,
      bill,
      itemCount: lines.length,
      ...(LIVE && forMemberId ? { memberId: forMemberId } : {}),
    })
    nav.navigate('st-payment-processing')
    return true
  }
  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Checkout" />

      <Div className="flex-1 gap-5 px-5 pb-[140px] pt-4">
        <StepBar step={2} total={2} />
        {pickup ? (
          <Banner
            tone="brand"
            icon={<Building2 className="h-[16px] w-[16px]" strokeWidth={2.3} />}
            title="Store pickup"
            body="Collect your medicines from the KDC+ partner pharmacy nearest your address. Once it's packed we'll send you the store's address and a pickup code. No delivery fee."
          />
        ) : null}
        <Div>
          <SectionHeader title={pickup ? 'Your address (to find the nearest store)' : 'Delivery address'} action="Add new" onAction={() => setAddingAddress(true)} className="!px-0 pb-2.5" />
          <Div className="gap-2.5">
            {blocked && (
              <Div className="gap-2">
                <Banner
                  tone="critical"
                  icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.3} />}
                  title={`We don’t deliver medicines to ${pin} yet`}
                  body="Choose another address or add a new one. Your cart is kept."
                />
                <Div className="flex-row flex-wrap gap-2">
                  {alternative && (
                    <Button size="sm" onClick={() => selectAddress(alternative.id)}>
                      {`Deliver to ${alternative.label} (${pincodeOf(alternative)})`}
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => setAddingAddress(true)}>
                    Add another address
                  </Button>
                </Div>
              </Div>
            )}
            {shownAddresses.map((a) => (
              <Div key={a.id} className="gap-1">
                <AddressCard a={a} selected={a.id === selectedAddressId} onClick={() => selectAddress(a.id)} />
                {unserved(a) && (
                  <P className="px-1 text-caption font-medium text-critical-700">No medicine delivery to {pincodeOf(a)} yet</P>
                )}
              </Div>
            ))}
          </Div>
        </Div>

        <Div>
          <SectionHeader title={pickup ? 'Collect between' : 'Delivery slot'} className="!px-0 pb-2.5" />
          <Div className=" grid-cols-3 gap-2.5">
            {slots.map((s) => {
              const on = s === slot
              return (
                <Btn
                  key={s}
                  onPress={() => setSlot(s)}
                  className={`tap rounded-tile px-2 py-3 text-center  ${
                    on ? 'bg-brand-600 text-white shadow-cta' : 'bg-white text-ink-700 ring-1 ring-inset  ring-ink-100'
                  }`}
                >
                  <Clock className={`mx-auto h-[15px] w-[15px] ${on ? 'text-white/80' : 'text-ink-400'}`} strokeWidth={2.2} />
                  <P className="mt-1.5 text-[11px] font-bold leading-[14px]">{windowOf(s).day}</P>
                  <P className={`text-[10.5px] ${on ? 'text-white/75' : 'text-ink-400'}`}>{windowOf(s).time}</P>
                </Btn>
              )
            })}
          </Div>
        </Div>

        {LIVE && <MemberChoice members={family} selectedId={forMember} onSelect={setForMember} label="Medicines for" title="Whose medicines are these?" />}

        <Div>
          <SectionHeader title="Payment method" className="!px-0 pb-2.5" />
          <Div className="gap-2">
            {/* Live: online payment goes through Cashfree checkout, which offers the saved and other methods itself. */}
            {(LIVE ? (onlineOn || !cashOn ? [PAY_ONLINE] : []) : methods).map((p) => (
              <PaymentMethodRow key={p.id} pm={p} selected={LIVE ? !cod : p.id === selectedMethod} onClick={() => selectMethod(p.id)} />
            ))}
            {cashOn && <Btn
              onPress={() => selectMethod(CASH_ON_DELIVERY.id)}
              className={`tap flex-row w-full items-center gap-3.5 rounded-tile bg-white p-3.5 ${
                cod ? 'ring-[1.5px] ring-inset ring-brand-600' : 'ring-1 ring-inset ring-ink-100'
              }`}
            >
              <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-ink-50">
                <BadgeIndianRupee className="h-[17px] w-[17px] text-ink-600" strokeWidth={2.1} />
              </Span>
              <Span className="min-w-0 flex-1 text-left">
                <Span className="block text-body-lg font-semibold text-ink-900">{pickup ? 'Pay at the store' : 'Cash on delivery'}</Span>
                <Span className="block text-caption text-ink-400">{pickup ? 'Pay the pharmacy when you collect' : 'Pay the delivery partner directly'}</Span>
              </Span>
              <Span
                className={`flex-col h-[21px] w-[21px] shrink-0 items-center justify-center rounded-full ${
                  cod ? 'bg-brand-600' : 'ring-1 ring-inset ring-ink-300'
                }`}
              >
                {cod && <Span className="h-[7px] w-[7px] rounded-full bg-white" />}
              </Span>
            </Btn>}
          </Div>
        </Div>

        <Card elevation="tile">
          <P className="mb-1.5 text-title-sm text-ink-900">Order summary</P>
          {quote ? (
            // The server's own bill: what you see is what you pay.
            <QuotedBill quote={quote} count={lines.length} totalLabel="Total payable" />
          ) : (
            <>
              <KeyValue label={`Item total (${lines.length})`} value={rupee(subtotal)} />
              <MemberDiscountLine amount={subtotal} area="pharmacy" />
              {delivery.fee > 0 ? (
                <KeyValue label="Delivery fee" value={rupee(delivery.fee)} />
              ) : (
                <KeyValue label="Delivery fee" value="FREE" tone="success" />
              )}
              {delivery.toFree > 0 && (
                <P className="mt-1 text-caption text-brand-700">Add {rupee(delivery.toFree)} more for free delivery</P>
              )}
              <Divider className="my-2.5" />
              <KeyValue label="Total payable" value={rupee(payable)} strong />
            </>
          )}
        </Card>
        <QuoteProblems quote={quote} />
      </Div>

      <StickyBar>
        <Button onClick={placeOrder} loading={checking}>
          {blocked ? 'Choose a delivery address' : `Place order · ${rupee(payable)}`}
        </Button>
      </StickyBar>

      <AddressFormSheet visible={addingAddress} onClose={() => setAddingAddress(false)} />
    </Screen>
  )
}

/* =========================================== 34 — Order tracking ========== */

const NOW_REFRESH_MS = 5000
/** How often an open order is re-read: often while it's on its way, less before, never once it's closed. */
const TRACK_REFRESH_MS = { out: 10_000, active: 20_000 }
const CLOSED_STATUSES = ['delivered', 'cancelled', 'returned']

/** The five steps as the hero's stepper labels them (short; the timeline has the full names). */
const trackLabels = (rx: boolean, pickup?: boolean) => ['Placed', rx ? 'Rx verified' : 'Confirmed', 'Packed', ...(pickup ? ['Ready', 'Collected'] : ['On the way', 'Delivered'])]

export function OrderTrackingScreen() {
  const nav = useNav()
  const [saved, setSaved] = React.useState(false)
  const orders = useOrders((s) => s.pharmacy)
  const now = useNow(NOW_REFRESH_MS)
  const code: string | undefined = nav.params.id
  const order = pharmacyOrderById(orders, code)
  // Live: the server's stage and status history, reloaded while the screen is open (and on pull).
  const [loadError, setLoadError] = React.useState<unknown>(null)
  const reload = React.useCallback(async () => {
    if (!LIVE || !code) return
    try {
      useOrders.getState().upsertPharmacy(await loadPharmacyOrder(code))
      setLoadError(null)
    } catch (e) {
      setLoadError(e)
    }
  }, [code])
  const closed = CLOSED_STATUSES.includes(order.status ?? '')
  const pollMs = order.status === 'out_for_delivery' ? TRACK_REFRESH_MS.out : TRACK_REFRESH_MS.active
  React.useEffect(() => {
    if (!LIVE || !code) return
    void reload()
    if (closed) return
    const timer = setInterval(() => void reload(), pollMs)
    return () => clearInterval(timer)
  }, [code, reload, closed, pollMs])
  useAfterSalesRefresh(code, order.status)
  const stage = currentStage(order, now)
  const finished = stage >= 4
  const riderInitials = order.rider.name.split(' ').filter(Boolean).map((p) => p[0]).join('').slice(0, 2).toUpperCase()
  const stageTime = (i: number) => order.stageTimes?.[i]
  /** Live: the rider couldn't deliver it; it goes out again or back to the pharmacy. */
  const failed = order.status === 'delivery_failed'
  const returned = order.status === 'returned'
  const cancelled = Boolean(order.cancelled) && !returned
  const closedEarly = Boolean(order.cancelled)
  const rejected = isRxRejected(order)
  const rejectionNote = rxRejectionNote(order.cancelReason)
  const uncollected = isNotCollected(order)
  const out = order.status === 'out_for_delivery'
  const unpaid = order.status === 'pending_payment'
  const checkingRx = LIVE && awaitsRxCheck(order)
  const cod = order.payment === 'Cash on delivery'
  const pickup = Boolean(order.pickup)
  const stages: readonly string[] = pickup ? [...PHARMACY_STAGES.slice(0, 3), 'Ready for pickup', 'Collected'] : PHARMACY_STAGES
  const codLabel = pickup ? (order.status === 'delivered' ? 'Paid at the store' : 'Pay at the store') : 'Cash on delivery'
  const attempts = order.deliveryAttempts ?? []
  /** Live: the patient can cancel it themselves until the pharmacy packs it. */
  const cancellable = LIVE && canPatientCancel(order)
  const [cancelling, setCancelling] = React.useState(false)
  const lastFail = lastFailedAttempt(attempts)
  const failReason = lastFail?.reason ?? 'the rider couldn’t complete it'
  const retryLeft = Math.max(0, MAX_DELIVERY_ATTEMPTS - attempts.length)
  // Live: reaching a status ticks its step and the next one is in progress (as on the lab tracker),
  // except out for delivery: the rider is on the way, so "On the way" is the step in progress and
  // "Delivered" waits for the delivery code. Demo keeps the blueprint's states.
  const activeStep = out ? stage : stage + 1
  const stateFor = (i: number): TimelineStep['state'] =>
    failed && i === 3 ? 'failed' : LIVE ? (i < activeStep && !(unpaid && i === 0) ? 'done' : i === activeStep || (unpaid && i === 0) ? 'active' : 'pending') : stageState(i, stage, finished)
  // A KDC+ fleet agent's number is never shared (mobile null): no Call, their agent code instead.
  const riderMobile = order.rider.mobile?.trim() || null
  const riderRole = riderMobile || !order.rider.agentCode ? 'Delivery partner' : `KDC+ agent ${order.rider.agentCode}`
  const partnerName = order.partner && !order.partner.startsWith('a KDC+') ? order.partner : null
  const callRider = () => {
    if (!riderMobile) return
    if (!LIVE) return showToast(`Calling ${order.rider.name}`, 'info', riderMobile)
    const digits = riderMobile.replace(/\D/g, '').slice(-10)
    Linking.openURL(`tel:+91${digits}`).catch(() => showToast('Calling isn’t available on this device', 'critical', riderMobile))
  }
  const orderAgain = () => {
    const cart = useCart.getState()
    order.lines.forEach((l) => cart.add(l.medicineId, l.qty))
    nav.navigate('cart')
  }
  /** A rejected prescription: the same medicines back in the cart, and a new prescription for them. */
  const uploadAgain = () => {
    const cart = useCart.getState()
    order.lines.forEach((l) => !cart.lines.some((c) => c.medicineId === l.medicineId) && cart.add(l.medicineId, l.qty))
    nav.navigate('rx-upload')
  }
  const paidNote = LIVE ? (cod ? codLabel : order.paymentRequired ? 'Waiting for payment' : 'Payment received') : 'Payment received'
  const rxNote = LIVE
    ? !order.rxRequired
      ? partnerName
        ? `${partnerName} confirms your order`
        : 'No prescription needed'
      : order.rxVerified === false
        ? `Being checked by the pharmacist${partnerName ? ` at ${partnerName}` : ''}`
        : 'Checked by a registered pharmacist'
    : 'Reviewed by Dr. Nandini R., Registered Pharmacist'
  const windowText = order.eta ? deliveryWindowLabel(order.eta) : ''
  const stepOneTitle = LIVE && !order.rxRequired ? 'Confirmed by pharmacy' : PHARMACY_STAGES[1]
  const progress: TimelineStep[] = [
    { title: PHARMACY_STAGES[0], time: stageTime(0), body: `${paidNote} · ${order.id}`, state: stateFor(0) },
    { title: stepOneTitle, time: stageTime(1), body: rxNote, state: stateFor(1) },
    { title: PHARMACY_STAGES[2], time: stageTime(2), body: partnerName ? `At ${partnerName}` : order.partner, state: stateFor(2) },
    {
      title: failed ? 'Delivery attempt failed' : stages[3],
      time: failed && lastFail?.endedAt ? when(lastFail.endedAt) : stageTime(3),
      body: failed
        ? `We couldn’t deliver it: ${failReason}. ${retryLeft ? 'We’ll try again, or call you to arrange a better time.' : 'The pharmacy will call you about what happens next.'}`
        : pickup ? (out || finished ? `Your medicines are ready at ${partnerName ?? 'the store'}` : 'We’ll send you a pickup code when it’s ready')
        : order.rider.name ? `${order.rider.name} is on the way with your order` : 'A delivery partner brings your order',
      state: stateFor(3),
    },
    { title: stages[4], time: stageTime(4), body: finished ? order.etaWhen : pickup ? 'Give your pickup code at the counter' : `Expected ${(LIVE ? windowText : order.eta).replace('Today by ', 'by ')}`, state: stateFor(4) },
  ]
  // Closed early: the steps it reached, then how it ended.
  const steps: TimelineStep[] = closedEarly
    ? [
        ...progress.slice(0, 4).filter((_, i) => i === 0 || stageTime(i)).map((st) => ({ ...st, state: 'done' as const })),
        {
          title: returned ? 'Returned to pharmacy' : rejected ? 'Prescription not accepted' : uncollected ? 'Not collected' : 'Order cancelled',
          time: order.cancelledAt,
          body: returned ? returnReason(order.cancelReason) ?? 'We couldn’t deliver it' : rejected ? rejectionNote ?? 'The pharmacist couldn’t accept the prescription' : uncollected ? 'It wasn’t collected from the store, so it was cancelled' : order.cancelReason ?? undefined,
          state: 'failed',
        },
      ]
    : progress

  const HeroIcon = closedEarly ? XCircle : failed ? AlertTriangle : finished ? BadgeCheck : out && !pickup ? Truck : unpaid ? Hourglass : checkingRx ? ShieldCheck : Package
  const caption = closedEarly ? (returned ? 'Returned' : uncollected ? 'Not collected' : 'Cancelled') : order.statusLabel ?? stages[stage]
  const title = rejected
    ? 'Prescription not accepted'
    : returned
      ? 'Returned to the pharmacy'
      : uncollected
        ? 'Order not collected'
        : cancelled
        ? 'Order cancelled'
        : failed
          ? 'Delivery attempt failed'
          : finished
            ? stages[4]
            : unpaid
              ? 'Waiting for your payment'
              : stage === 3
                ? pickup ? stages[3] : 'On its way to you'
                : stage === 2
                  ? pickup ? 'Packed at the pharmacy' : 'Packed and ready to go'
                  : LIVE && stage < 1 && !partnerName
                    ? 'Finding a pharmacy'
                    : checkingRx
                      ? 'Checking your prescription'
                      : stage >= 1
                        ? 'Being prepared'
                        : 'Order placed'
  const subtitle = closedEarly
    ? order.cancelledAt
      ? `${returned ? 'Returned' : 'Cancelled'} ${order.cancelledAt}`
      : `Placed ${order.placed}`
    : failed
      ? `Attempt ${attempts.length || 1} of ${MAX_DELIVERY_ATTEMPTS} didn’t go through · ${retryLeft ? 'we’ll try again' : 'the pharmacy will call you'}`
      : checkingRx
        ? `Being checked by the pharmacist${partnerName ? ` at ${partnerName}` : ''}`
        : order.etaWhen
  const heroTone = closedEarly ? 'from-ink-600 to-ink-800' : failed ? 'from-caution-600 to-caution-700' : finished ? 'from-vital-600 to-vital-700' : 'from-brand-600 to-brand-900'
  const labels = trackLabels(order.rxRequired !== false, pickup)
  // The step in progress, as the tracker shows it (live: the one after the last completed step).
  const current = LIVE && !finished ? Math.min(activeStep, labels.length - 1) : Math.min(stage, labels.length - 1)

  // Live: the order hasn't loaded yet (a link or notification opened it), or it can't be found.
  if (LIVE && !order.id) {
    const gone = loadError instanceof ServiceError && (loadError.code === 'not_found' || loadError.code === 'forbidden')
    return (
      <Screen background="bg-canvas">
        <ScreenHeader title="Track order" subtitle={code} />
        <Div className="flex-1 justify-center px-5">
          {loadError ? (
            <>
              <StateBlock
                icon={<Package className="h-[30px] w-[30px]" strokeWidth={1.9} />}
                title={gone ? 'We couldn’t find this order' : 'We couldn’t load this order'}
                body={gone ? 'It may belong to another account. Your orders are all in the Orders tab.' : errorMessage(loadError, 'Check your connection and try again.')}
              />
              <Div className="mt-6 gap-2.5">
                {!gone && <Button onClick={() => void reload()}>Try again</Button>}
                <Button variant="secondary" onClick={() => nav.navigate('orders-home', { tab: 'orders' })}>
                  Go to my orders
                </Button>
              </Div>
            </>
          ) : (
            <Loader size="lg" label="Loading your order…" />
          )}
        </Div>
      </Screen>
    )
  }

  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={LIVE ? reload : undefined}>
      <ScreenHeader title="Track order" subtitle={order.id} />

      <Div className="flex-1 gap-4 px-5 pb-[112px] pt-4">
        {LIVE && order.paymentRequired && <PayNowCard code={order.id} amount={order.amount} holdExpiresAt={order.holdExpiresAt} what="order" />}

        {/* Hero: where the order is now, with a labelled five-step tracker. */}
        <Div className={`relative overflow-hidden rounded-card bg-gradient-to-br ${heroTone} p-5 shadow-card`}>
          <Span className="pointer-events-none absolute -right-10 -top-12 h-[150px] w-[150px] rounded-full bg-white/10" />
          <Span className="pointer-events-none absolute -bottom-14 -left-8 h-[120px] w-[120px] rounded-full bg-white/5" />
          <Div className="flex-row items-center gap-3.5">
            <Span className="flex-col h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[16px] bg-white/20 ring-1 ring-inset ring-white/25">
              <HeroIcon className="h-[24px] w-[24px] text-white" strokeWidth={2.1} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-[11px] font-bold uppercase tracking-[.1em] text-white/60">{caption}</P>
              <P className="mt-0.5 text-title-md text-white">{title}</P>
              <P className="mt-0.5 text-body-sm text-white/70">{subtitle}</P>
            </Div>
          </Div>

          {!closedEarly && (
            <Div className="mt-5 flex-row items-start" accessibilityLabel={`Step ${current + 1} of 5 · ${labels[current]}`}>
              {labels.map((label, i) => {
                const st = stateFor(i)
                const next = i < labels.length - 1 ? stateFor(i + 1) : 'pending'
                return (
                  <Div key={label} className="flex-1 items-center">
                    <Div className="w-full flex-row items-center">
                      <Span className={`h-[2px] flex-1 ${i === 0 ? 'bg-transparent' : st !== 'pending' ? 'bg-white/80' : 'bg-white/25'}`} />
                      <Span
                        className={`flex-col h-[22px] w-[22px] items-center justify-center rounded-full ${
                          st === 'done' ? 'bg-white' : st === 'failed' ? 'bg-white ring-2 ring-white' : st === 'active' ? 'bg-white/25 ring-2 ring-white' : 'bg-white/15'
                        }`}
                      >
                        {st === 'done' ? (
                          <Check className="h-[12px] w-[12px] text-brand-700" strokeWidth={3.4} />
                        ) : st === 'failed' ? (
                          <X className="h-[12px] w-[12px] text-caution-700" strokeWidth={3.4} />
                        ) : (
                          <Span className={`h-[6px] w-[6px] rounded-full ${st === 'active' ? 'bg-white' : 'bg-white/40'}`} />
                        )}
                      </Span>
                      <Span className={`h-[2px] flex-1 ${i === labels.length - 1 ? 'bg-transparent' : next !== 'pending' ? 'bg-white/80' : 'bg-white/25'}`} />
                    </Div>
                    <P className={`mt-1.5 text-center text-[10.5px] leading-[13px] ${st === 'pending' ? 'text-white/45' : 'font-semibold text-white'}`}>{label}</P>
                  </Div>
                )
              })}
            </Div>
          )}
          {!closedEarly && !failed && !finished && (
            <P className="mt-3 text-caption text-white/60">{LIVE && activeStep > stage ? `Next: ${labels[current]}` : `Step ${current + 1} of 5 · ${labels[current]}`}</P>
          )}

          <Div className="mt-4 flex-row flex-wrap gap-2">
            {windowText && !closedEarly && !finished ? (
              <Span className="flex-row items-center gap-1.5 rounded-chip bg-white/15 px-3 py-1.5">
                <CalendarDays className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} />
                <Span className="text-caption font-semibold text-white">{windowText}</Span>
              </Span>
            ) : null}
            <Span className="flex-row items-center gap-1.5 rounded-chip bg-white/15 px-3 py-1.5">
              <Package className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} />
              <Span className="text-caption font-semibold text-white">{plural(order.lines.length, 'item')} · {rupee(order.trackedTotal ?? order.amount)}</Span>
            </Span>
            <Span className="flex-row items-center gap-1.5 rounded-chip bg-white/15 px-3 py-1.5">
              {cod ? <Banknote className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} /> : <CreditCard className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} />}
              <Span className="text-caption font-semibold text-white">{cod ? codLabel : order.paymentRequired ? 'Payment pending' : 'Paid online'}</Span>
            </Span>
          </Div>
        </Div>

        {/* Closed before delivery: why, and what happens to the money and the medicines. */}
        {LIVE && cancelled ? (
          <Card elevation="tile" className={rejected ? 'ring-1 ring-inset ring-critical-100' : ''}>
            <Div className="flex-row items-start gap-3">
              <Span className="flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] bg-critical-50">
                {rejected ? <FileText className="h-[17px] w-[17px] text-critical-600" strokeWidth={2.2} /> : <XCircle className="h-[17px] w-[17px] text-critical-600" strokeWidth={2.2} />}
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="text-title-sm text-ink-900">{rejected ? 'Your prescription wasn’t accepted' : uncollected ? 'This order wasn’t collected' : 'This order was cancelled'}</P>
                <P className="mt-1 text-body-sm leading-[19px] text-ink-600">
                  {rejected
                    ? `The pharmacist${partnerName ? ` at ${partnerName}` : ''} couldn’t accept it${rejectionNote ? `: ${rejectionNote}` : ''}. Your order was cancelled.`
                    : uncollected
                      ? `It wasn’t collected from ${partnerName || 'the store'}${notCollectedReason(order.cancelReason) ? ` (${notCollectedReason(order.cancelReason)})` : ''}, so it was cancelled.`
                      : order.cancelReason
                      ? `Reason: ${order.cancelReason}.`
                      : 'Your order was cancelled.'}{' '}
                  {order.refundAmount
                    ? `${rupee(order.refundAmount)} is being refunded to your original payment method; it usually arrives in 5–7 working days.`
                    : order.pickup
                      ? 'You were to pay at the store, so nothing was charged.'
                      : cod
                      ? 'It was cash on delivery, so nothing was charged.'
                      : 'Nothing was charged.'}
                </P>
              </Div>
            </Div>
            <Div className="mt-3.5">
              {rejected ? (
                <Button onClick={uploadAgain} icon={<Upload className="h-[16px] w-[16px]" strokeWidth={2.2} />}>
                  Upload a new prescription
                </Button>
              ) : (
                <Button variant="secondary" onClick={orderAgain}>
                  Order again
                </Button>
              )}
            </Div>
          </Card>
        ) : null}

        {returned ? (
          <Card elevation="tile">
            <P className="text-title-sm text-ink-900">Your order went back to the pharmacy</P>
            <P className="mt-1 text-body-sm leading-[19px] text-ink-600">
              We couldn’t deliver it{returnReason(order.cancelReason) ? `: ${returnReason(order.cancelReason)}` : ''}, so the order was cancelled.{' '}
              {order.refundAmount
                ? `${rupee(order.refundAmount)} is being refunded to your original payment method; it usually arrives in 5–7 working days.`
                : cod
                  ? 'It was cash on delivery, so nothing was charged.'
                  : 'Nothing was charged.'}
            </P>
            <Div className="mt-3">
              <Button variant="secondary" onClick={orderAgain}>
                Order again
              </Button>
            </Div>
          </Card>
        ) : null}

        <OrderChangeCard code={order.id} status={order.status} cod={cod} pickup={pickup} />

        {/* The code the rider asks for at the door: big, near the top, while it's on the way. */}
        {order.pickup && order.store && !order.cancelled ? <PickupStoreCard store={order.store} ready={out} /> : null}
        {out && order.deliveryOtp ? <DeliveryCodeCard code={order.deliveryOtp} pickup={order.pickup} /> : null}
        {out && order.deliveryCodeLocked ? (
          <Banner
            tone="caution"
            icon={<Lock className="h-[16px] w-[16px] text-caution-700" strokeWidth={2.2} />}
            title={`Your ${pickup ? 'pickup' : 'delivery'} code is locked`}
            body="A wrong code was entered too many times. Contact KDC+ support and we’ll send you a new code."
            action="Help"
            onAction={() => nav.navigate('help')}
          />
        ) : null}

        {/* Who has it: the rider while it's on the way, the pharmacy before that. */}
        {stage === 3 && !failed && order.rider.name ? (
          <Card elevation="tile">
            <Div className="flex-row items-center gap-3.5">
              <Span className="flex-col h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700">
                <Span className="text-body font-bold text-white">{riderInitials}</Span>
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="truncate text-title-sm text-ink-900">{order.rider.name}</P>
                <P className="truncate text-caption text-ink-500">{riderRole}</P>
                {partnerName ? <P className="truncate text-caption text-ink-400">From {partnerName}</P> : null}
              </Div>
              <Span className="rounded-chip bg-caution-50 px-2.5 py-1 text-caption font-bold text-caution-700">On the way</Span>
              {riderMobile && (
                <IconButton size={36} tone="brand" label="Call rider" onClick={callRider}>
                  <Phone className="h-[15px] w-[15px]" strokeWidth={2.3} />
                </IconButton>
              )}
            </Div>
          </Card>
        ) : LIVE && partnerName && !closedEarly && !finished ? (
          <Card elevation="tile">
            <Div className="flex-row items-center gap-3.5">
              <Span className="flex-col h-[48px] w-[48px] shrink-0 items-center justify-center rounded-[14px] bg-brand-50">
                <Building2 className="h-[22px] w-[22px] text-brand-600" strokeWidth={2.1} />
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="truncate text-title-sm text-ink-900">{partnerName}</P>
                <P className="truncate text-caption text-ink-500">{order.partnerLocality ? `Partner pharmacy · ${order.partnerLocality}` : 'Your partner pharmacy'}</P>
              </Div>
              <Span className={`rounded-chip px-2.5 py-1 text-caption font-bold ${checkingRx ? 'bg-caution-50 text-caution-700' : 'bg-brand-50 text-brand-700'}`}>
                {checkingRx ? 'Checking Rx' : order.status === 'packed' ? 'Packed' : failed ? 'Retrying' : 'Preparing'}
              </Span>
            </Div>
          </Card>
        ) : null}

        {failed ? (
          <Banner
            tone="caution"
            icon={<AlertTriangle className="h-[16px] w-[16px] text-caution-700" strokeWidth={2.2} />}
            title="We couldn’t deliver your order"
            body={`Reason: ${failReason}. ${
              retryLeft
                ? `We’ll try again: the pharmacy will send it out again or call you to arrange a better time. You’ll get a new delivery code when it’s on the way (${plural(retryLeft, 'attempt')} left).`
                : 'This was the last attempt. The pharmacy will call you; if it can’t be delivered it goes back and any online payment is refunded.'
            }`}
            action="Help"
            onAction={() => nav.navigate('help')}
          />
        ) : null}

        <Card elevation="tile">
          <P className="mb-3.5 text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Progress</P>
          <Timeline steps={steps} />
        </Card>

        {attempts.length > 1 || lastFail ? <DeliveryAttemptsCard attempts={attempts} /> : null}

        <Card elevation="tile">
          <P className="mb-1 text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">{pickup ? 'Pickup details' : 'Delivery details'}</P>
          {[
            { Icon: MapPin, label: pickup ? 'Your address' : 'Delivery address', value: order.address },
            ...(windowText && !closedEarly ? [{ Icon: CalendarDays, label: pickup ? 'Collect between' : 'Delivery window', value: windowText }] : []),
            { Icon: Building2, label: 'Pharmacy', value: partnerName ? [partnerName, order.partnerLocality && !partnerName.toLowerCase().includes(order.partnerLocality.toLowerCase()) ? order.partnerLocality : null].filter(Boolean).join(' · ') : LIVE ? 'Assigned to a KDC+ partner pharmacy shortly' : order.partner },
          ]
            .filter((row) => row.value)
            .map((row, i, rows) => (
              <Div key={row.label} className={`flex-row items-start gap-3 py-3 ${i < rows.length - 1 ? 'border-b border-ink-100' : ''}`}>
                <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-ink-50">
                  <row.Icon className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.1} />
                </Span>
                <Div className="min-w-0 flex-1">
                  <P className="text-caption text-ink-400">{row.label}</P>
                  <P className="mt-0.5 text-body-sm font-semibold leading-[19px] text-ink-900">{row.value}</P>
                </Div>
              </Div>
            ))}
        </Card>

        <Card elevation="tile" padded={false}>
          <Div className="p-4">
            <P className="mb-2.5 text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Items in this order</P>
            <Div className="gap-2.5">
              {order.lines.map((l) => {
                const m = getMedicine(l.medicineId)
                return (
                  <Div key={l.medicineId} className="flex-row items-center gap-3">
                    <Img src={m.photo || SCENE.blister} alt="" className="h-[36px] w-[36px] rounded-[10px] object-cover" />
                    <Div className="min-w-0 flex-1">
                      <P className="truncate text-body-sm font-semibold text-ink-900">{l.name ?? m.name}</P>
                      <P className="text-caption text-ink-400">Qty {l.qty}</P>
                    </Div>
                    <Span className="text-body-sm font-bold text-ink-900">{rupee((l.price ?? m.price) * l.qty)}</Span>
                  </Div>
                )
              })}
            </Div>
            {order.bill ? (
              <Div className="mt-3 border-t border-ink-100 pt-2">
                <KeyValue label="Item total" value={rupee(order.bill.subtotal)} />
                {order.bill.memberSaving > 0 && <KeyValue label="Member saving" value={`− ${rupee(order.bill.memberSaving)}`} tone="success" />}
                {!pickup && <KeyValue label="Delivery fee" value={order.bill.deliveryFee > 0 ? rupee(order.bill.deliveryFee) : 'FREE'} tone={order.bill.deliveryFee > 0 ? 'default' : 'success'} />}
                <KeyValue label={cod && !finished ? (pickup ? 'To pay at the store' : 'To pay on delivery') : 'Total'} value={rupee(order.bill.total)} strong />
              </Div>
            ) : null}
          </Div>
          {/* Live: the server issues the invoice once the order is delivered (flows/files.ts opens it); a returned order never gets one. */}
          {(!LIVE || order.status === 'delivered') && <Btn
            onPress={() => (LIVE ? void openInvoiceFor(order.id) : setSaved(true))}
            className="tap flex-row w-full items-center justify-center gap-2 border-t border-ink-100 py-3 text-body-sm font-semibold text-brand-600"
          >
            Download invoice
          </Btn>}
        </Card>

        <OrderReturnsCard code={order.id} status={order.status} lines={order.lines} />

        {cancellable && (
          <Button variant="secondary" onClick={() => setCancelling(true)} icon={<XCircle className="h-[16px] w-[16px]" strokeWidth={2.2} />}>
            Cancel order
          </Button>
        )}

        <Btn onPress={() => nav.navigate('help')} accessibilityLabel="Get help with this order" className="tap flex-row items-center gap-3 rounded-card bg-white px-4 py-3.5 shadow-tile">
          <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-brand-50">
            <LifeBuoy className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.2} />
          </Span>
          <Div className="min-w-0 flex-1 items-start">
            <P className="text-left text-body-sm font-bold text-ink-900">Need help with this order?</P>
            <P className="text-left text-caption text-ink-500">
              {!closed && !out && !failed && !cancellable ? 'To change or cancel it, chat or call KDC+ support' : 'Chat or call KDC+ support'}
            </P>
          </Div>
          <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
        </Btn>
      </Div>

      {saved && (
        <Div className="pointer-events-none absolute inset-x-5 z-50" style={{ bottom: 128 }}>
          <Toast tone="success" title="Invoice saved to Files" body={`${order.id}.pdf`} />
        </Div>
      )}

      {LIVE && (
        <CancelOrderSheet
          visible={cancelling}
          onClose={() => setCancelling(false)}
          code={order.id}
          refund={!cod && !order.paymentRequired && order.status !== 'pending_payment' ? order.bill?.total ?? order.amount : 0}
        />
      )}

      <BottomNav active="orders" />
    </Screen>
  )
}

/**
 * "Cancel order?": an optional reason, what happens to the money, then the server cancels it (before
 * packing only). Once packed it answers 409 with its message, shown here with a way to KDC+ support.
 */
function CancelOrderSheet({ visible, onClose, code, refund }: { visible: boolean; onClose: () => void; code: string; refund: number }) {
  const nav = useNav()
  const [reason, setReason] = React.useState<(typeof CANCEL_REASONS)[number] | null>(null)
  const [other, setOther] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [refused, setRefused] = React.useState<string | null>(null)
  const close = () => {
    if (busy) return
    setRefused(null)
    onClose()
  }
  const cancel = async () => {
    if (busy) return
    setBusy(true)
    try {
      const said = reason === 'Other' ? other.trim() : reason ?? undefined
      const order = await cancelPharmacyOrder(code, said)
      useOrders.getState().upsertPharmacy(order)
      showToast('Order cancelled', 'success', order.refundAmount ? `${rupee(order.refundAmount)} is being refunded to your original payment method.` : 'Nothing has been charged.')
      setBusy(false)
      onClose()
    } catch (e) {
      setBusy(false)
      if (e instanceof ServiceError && e.code === 'conflict') setRefused(e.message)
      else showToast(errorMessage(e, 'We couldn’t cancel your order. Please try again.'), 'critical')
      reloadOrder(code)
    }
  }
  return (
    <SheetModal
      visible={visible}
      onClose={close}
      title="Cancel this order?"
      subtitle={refund > 0 ? `${rupee(refund)} will be refunded to your original payment method` : 'Nothing has been charged'}
      footer={
        refused ? (
          <Button variant="secondary" onClick={close}>
            Close
          </Button>
        ) : (
          <Button variant="danger" loading={busy} onClick={() => void cancel()}>
            Yes, cancel order
          </Button>
        )
      }
    >
      {refused ? (
        <Banner
          tone="caution"
          icon={<AlertTriangle className="h-[16px] w-[16px] text-caution-700" strokeWidth={2.2} />}
          title="This order can’t be cancelled in the app"
          body={refused}
          action="Help"
          onAction={() => {
            setRefused(null)
            onClose()
            nav.navigate('help')
          }}
        />
      ) : (
        <Div className="gap-3.5">
          <P className="text-body-sm leading-[19px] text-ink-600">
            {refund > 0
              ? `The pharmacy is told to stop, and ${rupee(refund)} goes back to your original payment method in full (usually 5–7 working days).`
              : 'The pharmacy is told to stop. Nothing has been charged, so there’s nothing to refund.'}
          </P>
          <Div>
            <P className="mb-2 text-caption font-semibold text-ink-500">Why are you cancelling? (optional)</P>
            <Div className="flex-row flex-wrap gap-2">
              {CANCEL_REASONS.map((r) => (
                <FilterChip key={r} active={reason === r} onClick={() => setReason((v) => (v === r ? null : r))}>
                  {r}
                </FilterChip>
              ))}
            </Div>
          </Div>
          {reason === 'Other' && (
            <Field label="Tell us more (optional)">
              <TextArea value={other} onChangeText={setOther} maxLength={255} placeholder="e.g. The doctor changed my medicines" />
            </Field>
          )}
        </Div>
      )}
    </SheetModal>
  )
}

/** A stored delivery window as the hero says it ("Tomorrow · 9 AM–12 PM"); live orders carry the dated label. */
const deliveryWindowLabel = (eta: string) => (LIVE ? deliveryWindow(eta) : eta)

/** A server timestamp as the tracking steps show it ("25 Nov 2026, 5:30 PM", IST). */
const when = (at: string) => `${atToDay(at)}, ${atToTime(at)}`

/** Where a store-pickup order is collected: the pharmacy, its address and phone, and directions. */
function PickupStoreCard({ store, ready }: { store: NonNullable<PharmacyOrderT['store']>; ready: boolean }) {
  const [lat, lng] = [Number(store.lat), Number(store.lng)]
  const phone = store.phone?.replace(/[^\d+]/g, '') ?? ''
  const directions = () =>
    void Linking.openURL(
      store.lat !== null && store.lng !== null && Number.isFinite(lat) && Number.isFinite(lng)
        ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${store.name}, ${store.address}`)}`,
    )
  return (
    <Card elevation="tile" className={ready ? 'ring-[1.5px] ring-inset ring-success-200' : ''}>
      <Div className="flex-row items-center gap-2">
        <Building2 className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.3} />
        <P className="text-title-sm text-ink-900">{ready ? 'Ready to collect' : 'Collect from'}</P>
      </Div>
      <P className="mt-2 text-body-lg font-semibold text-ink-900">{store.name}</P>
      <P className="mt-0.5 text-body-sm leading-[19px] text-ink-600">{store.address}</P>
      <Div className="mt-3 flex-row gap-2.5">
        <Button size="sm" variant="secondary" onClick={directions}>
          Directions
        </Button>
        {phone ? (
          <Button size="sm" variant="secondary" onClick={() => void Linking.openURL(`tel:${phone}`)}>
            {`Call ${phone}`}
          </Button>
        ) : null}
      </Div>
    </Card>
  )
}

/** Out for delivery (or ready for pickup): the 4-digit code the patient gives the rider at the door, or the pharmacy at the counter. */
function DeliveryCodeCard({ code, pickup }: { code: string; pickup?: boolean }) {
  const label = pickup ? 'Pickup code' : 'Delivery code'
  return (
    <Card elevation="tile" className="ring-[1.5px] ring-inset ring-brand-200">
      <Div className="flex-row items-center gap-2">
        <KeyRound className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.3} />
        <P className="text-title-sm text-ink-900">{label}</P>
      </Div>
      <Div className="mt-3.5 flex-row justify-center gap-2.5" accessible accessibilityLabel={`${label} ${code.split('').join(' ')}`} testID="delivery-code">
        {code.split('').map((d, i) => (
          <Span key={i} className="flex-col h-[58px] w-[50px] items-center justify-center rounded-[14px] bg-brand-50 text-[28px] font-extrabold tabular-nums text-brand-800 ring-1 ring-inset ring-brand-200">
            {d}
          </Span>
        ))}
      </Div>
      <P className="mt-3.5 text-center text-body-sm leading-[19px] text-ink-600">{pickup ? 'Give this code at the pharmacy counter when you collect your medicines.' : 'Share this code with the delivery partner only when you receive your order.'}</P>
      <P className="mt-1.5 text-center text-caption text-ink-400">KDC+ never asks for it by phone or message.</P>
    </Card>
  )
}

const ATTEMPT_OUTCOME: Record<string, { label: string; tone: 'success' | 'caution' | 'brand' }> = {
  delivered: { label: 'Delivered', tone: 'success' },
  failed: { label: 'Not delivered', tone: 'caution' },
  out: { label: 'On the way', tone: 'brand' },
}

/** Each time the order went out, and how it ended. */
function DeliveryAttemptsCard({ attempts }: { attempts: DeliveryAttempt[] }) {
  return (
    <Card elevation="tile">
      <P className="mb-2.5 text-title-sm text-ink-900">Delivery attempts</P>
      <Div className="gap-3">
        {[...attempts]
          .sort((a, b) => a.attempt - b.attempt)
          .map((a) => {
            const o = ATTEMPT_OUTCOME[a.outcome] ?? { label: a.outcome, tone: 'brand' as const }
            return (
              <Div key={a.attempt} className="flex-row items-start gap-2.5">
                <Div className="min-w-0 flex-1">
                  <P className="text-body-sm font-semibold text-ink-900">
                    Attempt {a.attempt}
                    {a.outAt ? ` · out ${when(a.outAt)}` : ''}
                  </P>
                  {a.outcome === 'failed' && <P className="text-caption text-ink-500">{a.reason ? `Reason: ${a.reason}` : 'The rider couldn’t complete it'}</P>}
                </Div>
                <StatusBadge tone={o.tone} dot={a.outcome === 'out'}>
                  {o.label}
                </StatusBadge>
              </Div>
            )
          })}
      </Div>
    </Card>
  )
}

/* ============================ 34b — Returns and proposed changes (Wave 5) == */

const AFTER_SALES_REFRESH_MS = 20_000
const STOPPED = ['cancelled', 'returned', 'pending_payment']

/** Live: the order's returns (once delivered) or the pharmacy's proposals (before that), reloaded while open. */
function useAfterSalesRefresh(code: string | undefined, status: string | undefined) {
  React.useEffect(() => {
    if (!LIVE || !code || !status || STOPPED.includes(status)) return
    const load = () => void (status === 'delivered' ? loadOrderReturns(code) : loadOrderChanges(code)).catch(() => undefined)
    load()
    const timer = setInterval(load, AFTER_SALES_REFRESH_MS)
    return () => clearInterval(timer)
  }, [code, status])
}

/** After a decision the order itself may have changed (lines, total, cancelled). */
const reloadOrder = (code: string) => {
  if (!LIVE) return
  void loadPharmacyOrder(code).then((o) => useOrders.getState().upsertPharmacy(o)).catch(() => undefined)
  void loadOrderChanges(code).catch(() => undefined)
}

/** The pharmacy's proposal on this order, waiting for the patient; or, after a decision, what happened. */
function OrderChangeCard({ code, status, cod, pickup }: { code: string; status?: string; cod: boolean; pickup?: boolean }) {
  const changes = useAfterSales((s) => s.changes[code])
  const open = changes ? openChange(changes) : null
  const latest = changes?.[0] ?? null
  if (open) return <ProposalCard key={open.code} code={code} change={open} cod={cod} pickup={pickup} />
  if (!latest || latest.status === 'proposed') return null
  const accepted = latest.status === 'accepted'
  if (!accepted && (status === 'delivered' || STOPPED.includes(status ?? ''))) return null
  return (
    <Banner
      tone={accepted ? 'success' : 'brand'}
      icon={accepted ? <Check className="h-[16px] w-[16px] text-vital-700" strokeWidth={2.6} /> : <Info className="h-[16px] w-[16px] text-brand-700" strokeWidth={2.2} />}
      title={{ accepted: 'You accepted the pharmacy’s change', rejected: 'You rejected the pharmacy’s change', expired: 'The pharmacy’s proposed change expired', withdrawn: 'The pharmacy withdrew its proposed change' }[latest.status]}
      body={accepted ? `New total ${paiseRupees(latest.newTotalPaise)}${latest.refundPaise ? ` · ${paiseRupees(latest.refundPaise)} refunded to your original payment method` : ''}.` : 'Your order stays as you placed it.'}
    />
  )
}

function ProposalCard({ code, change: c, cod, pickup }: { code: string; change: OrderChange; cod: boolean; pickup?: boolean }) {
  const now = useNow(1000)
  const [sheet, setSheet] = React.useState<'accept' | 'reject' | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [note, setNote] = React.useState('')
  const [cancelOrder, setCancelOrder] = React.useState(false)
  const left = changeTimeLeft(c.expiresAt, now)
  const dearer = c.differencePaise > 0
  const decide = async (accept: boolean) => {
    if (busy) return
    setBusy(true)
    try {
      if (accept) {
        const r = await acceptChange(code, c.code)
        showToast('Change accepted', 'success', r.refundPaise ? `Your order is updated. ${paiseRupees(r.refundPaise)} is being refunded.` : 'Your order is updated.')
      } else {
        const n = note.trim()
        await rejectChange(code, c.code, { ...(n.length >= 2 ? { note: n } : {}), ...(cancelOrder ? { cancelOrder: true } : {}) })
        showToast(cancelOrder ? 'Change rejected and order cancelled' : 'Change rejected', 'success', cancelOrder ? (cod ? 'Nothing was charged.' : 'Your online payment is refunded in full.') : 'The pharmacy sends the order as placed, or hands it to another pharmacy.')
      }
      setSheet(null)
    } catch (e) {
      showToast(errorMessage(e), 'critical')
      setSheet(null)
    } finally {
      setBusy(false)
      reloadOrder(code)
    }
  }
  return (
    <Card elevation="card" className="bg-caution-50 ring-1 ring-inset ring-caution-100">
      <Div className="flex-row items-start gap-3">
        <AlertTriangle className="mt-[2px] h-[18px] w-[18px] shrink-0 text-caution-700" strokeWidth={2.2} />
        <Div className="min-w-0 flex-1">
          <P className="text-title-sm text-ink-900">The pharmacy needs your OK to change this order</P>
          <P className="mt-0.5 text-body-sm leading-[19px] text-ink-600">{c.note ? `“${c.note}”` : 'Some medicines can’t be sent exactly as ordered.'}</P>
        </Div>
      </Div>
      <Div className="mt-2.5 flex-row">
        <StatusBadge tone={left ? 'caution' : 'neutral'} icon={<Clock className="h-[12px] w-[12px] text-caution-700" strokeWidth={2.4} />}>
          {left ? `${left} left` : 'Expired'}
        </StatusBadge>
      </Div>
      <Div className="mt-3 gap-2.5">
        {c.lines.map((l) => (
          <Div key={l.orderItemId} className="flex-row items-start gap-3 rounded-tile bg-white p-3">
            <Div className="min-w-0 flex-1">
              <P className="text-caption font-bold uppercase tracking-[.06em] text-caution-700">{CHANGE_ACTION_LABEL[l.action]}</P>
              <P className="mt-0.5 text-body-sm leading-[19px] text-ink-800">{changeLineText(l)}</P>
            </Div>
            <Span className={`shrink-0 text-body-sm font-bold tabular-nums ${l.differencePaise > 0 ? 'text-critical-700' : l.differencePaise < 0 ? 'text-vital-700' : 'text-ink-500'}`}>{signedRupees(l.differencePaise)}</Span>
          </Div>
        ))}
      </Div>
      <Div className="mt-3 gap-1.5">
        <KeyValue label="Was" value={paiseRupees(c.oldTotalPaise)} />
        <KeyValue label="New total" value={paiseRupees(c.newTotalPaise)} />
        <KeyValue label="Difference" value={signedRupees(c.differencePaise)} />
        {c.refundPaise ? <KeyValue label="Refund" value={`${paiseRupees(c.refundPaise)} to your payment method`} /> : null}
      </Div>
      {dearer && cod ? <P className="mt-2 text-caption text-caution-700">It costs more: you’d pay {paiseRupees(c.newTotalPaise)} {pickup ? 'at the store' : 'on delivery'}.</P> : null}
      <P className="mt-3 text-caption leading-[17px] text-ink-500">
        {left ? `If you don’t answer in time, the pharmacy sends the order as placed or hands it to another pharmacy.` : 'This proposal has expired.'}
      </P>
      <Div className="mt-3 flex-row gap-2.5">
        <Div className="flex-1">
          <Button variant="tertiary" size="md" disabled={!left} onClick={() => left && setSheet('reject')}>
            Reject
          </Button>
        </Div>
        <Div className="flex-1">
          <Button variant="success" size="md" disabled={!left} onClick={() => left && setSheet('accept')}>
            Accept change
          </Button>
        </Div>
      </Div>

      <SheetModal
        visible={sheet === 'accept'}
        onClose={() => !busy && setSheet(null)}
        title="Accept the change?"
        subtitle={`New total ${paiseRupees(c.newTotalPaise)}${c.refundPaise ? ` · ${paiseRupees(c.refundPaise)} refunded` : cod ? (pickup ? ' · paid at the store' : ' · paid on delivery') : ''}`}
        footer={
          <Button variant="success" loading={busy} onClick={() => void decide(true)}>
            Yes, accept change
          </Button>
        }
      >
        <P className="text-body-sm leading-[19px] text-ink-600">
          Your order is updated as shown{c.refundPaise ? ` and ${paiseRupees(c.refundPaise)} goes back to your original payment method (usually 5–7 working days)` : ''}.
        </P>
      </SheetModal>

      <SheetModal
        visible={sheet === 'reject'}
        onClose={() => !busy && setSheet(null)}
        title="Reject the change?"
        subtitle="Your order stays as you placed it."
        footer={
          <Button variant="danger" loading={busy} onClick={() => void decide(false)}>
            {cancelOrder ? 'Reject and cancel order' : 'Reject change'}
          </Button>
        }
      >
        <Div className="gap-3.5">
          <P className="text-body-sm leading-[19px] text-ink-600">The pharmacy sends it as placed if it can, or hands it to another KDC+ pharmacy. That may take a little longer.</P>
          <Field label="Reason (optional)">
            <TextArea value={note} onChangeText={setNote} maxLength={255} placeholder="e.g. I’d rather wait for the original brand" />
          </Field>
          <Btn onPress={() => setCancelOrder((v) => !v)} accessibilityLabel="Cancel the whole order instead" className="tap flex-row items-start gap-3 rounded-tile bg-ink-50 p-3 text-left">
            <Span className={`mt-[1px] flex-col h-[21px] w-[21px] shrink-0 items-center justify-center rounded-[7px] ${cancelOrder ? 'bg-brand-600' : 'bg-white ring-1 ring-inset ring-ink-300'}`}>
              {cancelOrder && <Check className="h-[13px] w-[13px] text-white" strokeWidth={3.4} />}
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-body-sm font-semibold text-ink-900">Cancel the whole order instead</P>
              <P className="text-caption text-ink-500">{cod ? 'Nothing is charged.' : 'Your online payment is refunded in full.'}</P>
            </Div>
          </Btn>
        </Div>
      </SheetModal>
    </Card>
  )
}

/** A delivered order's returns, and "Return or report a problem" while the return window is open. */
function OrderReturnsCard({ code, status, lines }: { code: string; status?: string; lines: { medicineId: string; qty: number; name?: string; price?: number }[] }) {
  const returns = useAfterSales((s) => s.returns[code])
  const deliveredAt = useAfterSales((s) => s.deliveredAt[code])
  const now = useNow(60_000)
  const [flow, setFlow] = React.useState(false)
  const [withdrawing, setWithdrawing] = React.useState<ReturnView | null>(null)
  const [busy, setBusy] = React.useState(false)
  const can = canRequestReturn(status, deliveredAt, now, careRules.pharmacyReturnWindowDays)
  // The returns didn't load (the screen's own load failed): say so and offer a retry, rather than hiding the button.
  const [returnsFailed, setReturnsFailed] = React.useState(false)
  const retryReturns = () => {
    setReturnsFailed(false)
    loadOrderReturns(code).catch(() => setReturnsFailed(true))
  }
  React.useEffect(() => {
    if (!LIVE || status !== 'delivered' || returns) return
    const t = setTimeout(() => {
      if (!useAfterSales.getState().returns[code]) loadOrderReturns(code).catch(() => setReturnsFailed(true))
    }, 4000)
    return () => clearTimeout(t)
  }, [code, status, returns])
  const left = returnableQty(lines.map((l) => ({ name: l.name ?? getMedicine(l.medicineId).name, qty: l.qty })), returns ?? [])
  const any = left.some((n) => n > 0)
  if (status !== 'delivered' || (!can && !returns?.length)) return null
  const withdraw = async () => {
    if (!withdrawing || busy) return
    setBusy(true)
    try {
      await cancelReturn(withdrawing.code)
      showToast('Return withdrawn', 'success')
      setWithdrawing(null)
    } catch (e) {
      showToast(errorMessage(e), 'critical')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card elevation="tile">
      <P className="text-title-sm text-ink-900">Returns</P>
      <P className="mt-0.5 text-body-sm leading-[19px] text-ink-500">
        {can ? (returns?.length ? 'Your returns on this order.' : 'Something wrong with a medicine? Tell us and the pharmacy will sort it out.') : 'The return window for this order has closed.'}
      </P>
      {can && !returns && returnsFailed ? (
        <Btn onPress={retryReturns} className="tap mt-3 self-start">
          <P className="text-body-sm text-critical-700">We couldn’t load your returns. <Span className="font-bold">Try again</Span></P>
        </Btn>
      ) : null}
      {can && returns && any ? (
        <Div className="mt-3">
          <Button variant="secondary" size="md" icon={<Package className="h-[16px] w-[16px] text-brand-700" strokeWidth={2.2} />} onClick={() => setFlow(true)}>
            Return or report a problem
          </Button>
        </Div>
      ) : null}
      {(returns ?? []).map((r) => (
        <Div key={r.code} className="mt-3.5 rounded-tile bg-ink-50/60 p-3.5">
          <Div className="flex-row items-start justify-between gap-2">
            <Div className="min-w-0 flex-1">
              <P className="text-body-sm font-semibold text-ink-900">{r.lines.map((l) => `${l.name} × ${l.qty}`).join(', ')}</P>
              <P className="text-caption tabular-nums text-ink-400">{r.code}</P>
            </Div>
            <StatusBadge tone={RETURN_STATUS_TONE[r.status]} dot={r.status === 'requested' || r.status === 'approved' || r.status === 'received'}>
              {returnStatusLabel(r)}
            </StatusBadge>
          </Div>
          <Div className="mt-3">
            <Timeline steps={returnSteps(r, when)} />
          </Div>
          {r.status === 'requested' ? (
            <Div className="mt-2">
              <Button variant="text" size="sm" block={false} className="!text-critical-600" onClick={() => setWithdrawing(r)}>
                Withdraw return
              </Button>
            </Div>
          ) : null}
        </Div>
      ))}
      {can && returns?.length && !any ? <P className="mt-2 text-caption text-ink-400">Every pack on this order is already in a return.</P> : null}

      {flow ? <ReturnSheet code={code} lines={lines} left={left} onClose={() => setFlow(false)} /> : null}
      <SheetModal
        visible={Boolean(withdrawing)}
        onClose={() => !busy && setWithdrawing(null)}
        title="Withdraw this return?"
        subtitle="The pharmacy won’t act on it."
        footer={
          <Button variant="danger" loading={busy} onClick={() => void withdraw()}>
            Yes, withdraw
          </Button>
        }
      >
        <P className="text-body-sm leading-[19px] text-ink-600">You can ask again while the order is within its return window.</P>
      </SheetModal>
    </Card>
  )
}

const RETURN_STEPS = ['Medicines', 'What happened', 'Review'] as const

/** Picking the medicines and packs, the reason, a note and photos, then sending the return (one sheet, three steps). */
function ReturnSheet({ code, lines, left, onClose }: { code: string; lines: { medicineId: string; qty: number; name?: string; price?: number }[]; left: number[]; onClose: () => void }) {
  const [step, setStep] = React.useState(0)
  const [qty, setQty] = React.useState<number[]>(() => lines.map(() => 0))
  const [reason, setReason] = React.useState<ReturnReason | null>(null)
  const [note, setNote] = React.useState('')
  const [photos, setPhotos] = React.useState<{ id: number; uri?: string; name: string }[]>([])
  const [uploading, setUploading] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [key] = React.useState(newReturnKey)
  const nameOf = (l: (typeof lines)[number]) => l.name ?? getMedicine(l.medicineId).name
  const priceOf = (l: (typeof lines)[number]) => l.price ?? getMedicine(l.medicineId).price
  const picked = lines.map((l, i) => ({ l, q: qty[i] })).filter((x) => x.q > 0)
  const value = picked.reduce((t, x) => t + priceOf(x.l) * x.q, 0)
  const meta = RETURN_REASONS.find((r) => r.id === reason)
  const draft = { qty, reason, note, photos: photos.length, uploading }

  const close = () => {
    if (busy) return
    // Photos not sent with a return are removed (the server would delete them after a day anyway).
    photos.forEach((p) => void deleteReturnPhoto(p.id))
    onClose()
  }
  const next = () => {
    const e = returnDraftErrors(draft, step === 0 ? 0 : 1)
    setErrors(e)
    if (!Object.keys(e).length) setStep((s) => Math.min(2, s + 1))
  }
  const setLine = (i: number, n: number) => setQty((q) => q.map((v, j) => (j === i ? Math.max(0, Math.min(left[i], n)) : v)))
  const addPhoto = async (pick: () => Promise<PickResult>) => {
    if (photos.length + uploading >= MAX_RETURN_PHOTOS) return showToast(`Up to ${MAX_RETURN_PHOTOS} photos per return`, 'caution')
    const result = await pick()
    if (result.status === 'denied') return showToast('Allow camera and photo access in Settings', 'caution')
    if (result.status === 'error') return showToast(result.message, 'critical')
    if (result.status !== 'picked') return
    setUploading((n) => n + 1)
    try {
      const id = await uploadReturnPhoto(result.file)
      setPhotos((p) => [...p, { id, uri: result.file.uri, name: result.file.name }])
      setErrors(({ photos: _p, ...rest }) => rest)
    } catch (e) {
      showToast(errorMessage(e), 'critical')
    } finally {
      setUploading((n) => n - 1)
    }
  }
  const removePhoto = (id: number) => {
    setPhotos((p) => p.filter((x) => x.id !== id))
    void deleteReturnPhoto(id)
  }
  const submit = async () => {
    const e = returnDraftErrors(draft, 1)
    setErrors(e)
    if (Object.keys(e).length || !reason || busy) return
    setBusy(true)
    try {
      const n = note.trim()
      await requestReturn(code, { reason, ...(n ? { note: n } : {}), lines: picked.map((x) => ({ medicineCode: x.l.medicineId, qty: x.q })), ...(photos.length ? { photoFileIds: photos.map((p) => p.id) } : {}) }, key)
      showToast('Return requested', 'success', 'The pharmacy will review it. We’ll let you know.')
      onClose()
    } catch (err) {
      const field = err instanceof ServiceError ? err.field : undefined
      if (field?.startsWith('lines')) setStep(0)
      else if (field === 'photoFileIds' || field === 'note' || field === 'reason') setStep(1)
      if (field) setErrors({ [field.startsWith('lines') ? 'lines' : field === 'photoFileIds' ? 'photos' : field]: errorMessage(err) })
      showToast(errorMessage(err), 'critical')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetModal
      visible
      onClose={close}
      title="Return or report a problem"
      subtitle={`Step ${step + 1} of 3 · ${RETURN_STEPS[step]}`}
      footer={
        <Div className="flex-row gap-2.5">
          {step > 0 ? (
            <Div className="flex-1">
              <Button variant="tertiary" size="md" disabled={busy} onClick={() => setStep((s) => s - 1)}>
                Back
              </Button>
            </Div>
          ) : null}
          <Div className="flex-1">
            {step < 2 ? (
              <Button size="md" onClick={next}>
                Continue
              </Button>
            ) : (
              <Button size="md" loading={busy} onClick={() => void submit()}>
                Send return request
              </Button>
            )}
          </Div>
        </Div>
      }
    >
      {step === 0 ? (
        <Div className="gap-2.5">
          <P className="text-body-sm text-ink-500">Choose each medicine with a problem and how many packs to return.</P>
          {lines.map((l, i) => (
            <Div key={l.medicineId} className={`flex-row items-center gap-3 rounded-tile bg-white p-3 ring-1 ring-inset ${qty[i] ? 'ring-brand-600' : 'ring-ink-100'}`}>
              <Div className="min-w-0 flex-1">
                <P className="truncate text-body-sm font-semibold text-ink-900">{nameOf(l)}</P>
                <P className="text-caption text-ink-400">{left[i] ? `${l.qty} delivered${left[i] < l.qty ? ` · ${left[i]} can be returned` : ''}` : 'Already in a return'}</P>
              </Div>
              {left[i] ? (
                <Div className="flex-row h-[32px] items-center gap-0.5 rounded-[10px] bg-brand-50 p-0.5">
                  <Btn onPress={() => setLine(i, qty[i] - 1)} disabled={!qty[i]} accessibilityLabel={`One less ${nameOf(l)}`} className="tap flex-col h-[28px] w-[28px] items-center justify-center rounded-[8px] text-brand-700 disabled:opacity-40">
                    <Minus className="h-[14px] w-[14px] text-brand-700" strokeWidth={2.6} />
                  </Btn>
                  <Span className="w-[22px] text-center text-body-sm font-bold tabular-nums text-ink-900">{qty[i]}</Span>
                  <Btn onPress={() => setLine(i, qty[i] + 1)} disabled={qty[i] >= left[i]} accessibilityLabel={`Return one more ${nameOf(l)}`} className="tap flex-col h-[28px] w-[28px] items-center justify-center rounded-[8px] bg-white text-brand-700 shadow-tile disabled:opacity-40">
                    <Plus className="h-[14px] w-[14px] text-brand-700" strokeWidth={2.6} />
                  </Btn>
                </Div>
              ) : null}
            </Div>
          ))}
          {errors.lines ? <P className="text-caption text-critical-600">{errors.lines}</P> : null}
        </Div>
      ) : null}

      {step === 1 ? (
        <Div className="gap-3.5">
          <Div className="gap-2">
            {RETURN_REASONS.map((r) => (
              <RadioRow key={r.id} selected={reason === r.id} title={r.label} subtitle={r.hint} onClick={() => setReason(r.id)} />
            ))}
            {errors.reason ? <P className="text-caption text-critical-600">{errors.reason}</P> : null}
          </Div>
          <Field label={reason === 'other' ? 'Tell us what happened' : 'Anything to add? (optional)'} required={reason === 'other'} error={errors.note} hint={`${note.trim().length}/${RETURN_NOTE_MAX}`}>
            <TextArea value={note} onChangeText={setNote} maxLength={RETURN_NOTE_MAX} placeholder="e.g. The strip was crushed and two tablets were broken" />
          </Field>
          <Div className="gap-2">
            <P className="text-body-sm font-semibold text-ink-600">
              {meta?.photo ? 'Photos' : 'Photos (optional)'} · {photos.length}/{MAX_RETURN_PHOTOS}
            </P>
            <P className="text-caption text-ink-400">Show the pack, the problem and the label with the batch and expiry.</P>
            {photos.length || uploading ? (
              <Div className="flex-row flex-wrap gap-2">
                {photos.map((p) => (
                  <Div key={p.id} className="relative h-[64px] w-[64px] overflow-hidden rounded-tile bg-ink-50">
                    <Img src={p.uri || SCENE.blister} alt={p.name} className="h-[64px] w-[64px] object-cover" />
                    <Btn onPress={() => removePhoto(p.id)} accessibilityLabel={`Remove ${p.name}`} className="tap absolute right-[3px] top-[3px] flex-col h-[22px] w-[22px] items-center justify-center rounded-full bg-ink-900/70">
                      <X className="h-[12px] w-[12px] text-white" strokeWidth={2.8} />
                    </Btn>
                  </Div>
                ))}
                {Array.from({ length: uploading }, (_, i) => (
                  <Div key={`u${i}`} className="flex-col h-[64px] w-[64px] items-center justify-center rounded-tile bg-ink-50">
                    <Loader size="sm" />
                  </Div>
                ))}
              </Div>
            ) : null}
            {photos.length + uploading < MAX_RETURN_PHOTOS ? (
              <Div className="flex-row gap-2.5">
                <Div className="flex-1">
                  <Button variant="tertiary" size="sm" icon={<Camera className="h-[15px] w-[15px] text-ink-700" strokeWidth={2.2} />} onClick={() => void addPhoto(services.documents.pickFromCamera)}>
                    Take a photo
                  </Button>
                </Div>
                <Div className="flex-1">
                  <Button variant="tertiary" size="sm" icon={<ImageIcon className="h-[15px] w-[15px] text-ink-700" strokeWidth={2.2} />} onClick={() => void addPhoto(services.documents.pickFromGallery)}>
                    From gallery
                  </Button>
                </Div>
              </Div>
            ) : null}
            {errors.photos ? <P className="text-caption text-critical-600">{errors.photos}</P> : null}
          </Div>
        </Div>
      ) : null}

      {step === 2 ? (
        <Div className="gap-3">
          <Div className="gap-1.5">
            {picked.map((x) => (
              <KeyValue key={x.l.medicineId} label={nameOf(x.l)} value={`${x.q} ${x.q === 1 ? 'pack' : 'packs'}`} />
            ))}
          </Div>
          <Divider />
          <KeyValue label="Reason" value={meta?.label ?? ''} />
          {note.trim() ? <P className="text-body-sm text-ink-500">“{note.trim()}”</P> : null}
          <KeyValue label="Photos" value={photos.length ? String(photos.length) : 'None'} />
          <KeyValue label="Up to" value={rupee(value)} />
          <P className="text-caption leading-[17px] text-ink-500">
            The pharmacy checks the packs when they come back; the refund is what it accepts, on a credit note. The delivery fee isn’t refunded. Keep the medicines in their packs until they’re collected.
          </P>
        </Div>
      ) : null}
    </SheetModal>
  )
}
