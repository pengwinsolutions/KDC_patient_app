import { Btn, Div, Img, P, Span } from '../components/primitives/index'
import React from 'react'
import { Modal as NativeModal, ScrollView } from 'react-native'
import {
  FlaskConical,
  Maximize2,
  ZoomIn,
  FileText,
  Image as ImageIcon,
  Scan,
  Home,
  Building2,
  Clock,
  ShieldCheck,
  Check,
  Download,
  Share2,
  MapPin,
  Phone,
  Droplet,
  Activity,
  HeartPulse,
  Stethoscope,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
  CalendarDays,
  Microscope,
  KeyRound,
  Lock,
  Truck,
  FileCheck,
  CreditCard,
  Banknote,
  XCircle,
  LifeBuoy,
} from '../components/primitives/icons'
import { Screen, DEVICE } from '../components/ui/Screen'
import { ScreenHeader, BottomNav, HScroll } from '../components/ui/Nav'
import { SearchInput } from '../components/ui/Inputs'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import {
  Card,
  SectionHeader,
  StatusBadge,
  MetaChip,
  Divider,
  KeyValue,
  FilterChip,
} from '../components/ui/Display'
import { Banner, Modal, SheetModal, Skeleton, StateBlock, Timeline, type TimelineStep } from '../components/ui/Feedback'
import { SlotGroup, DateStrip } from '../components/ui/Scheduling'
import { TestCard, LabCard, AddressCard } from '../components/cards/index'
import { ReportPage, PAGE_W, PAGE_H } from '../components/ui/ReportPage'
import { rupee } from '../domain/money'
import { SCENE } from '../mock-data/media'
import { MemberDiscountLine, PlusTag } from '../components/ui/Membership'
import { useNav } from '../navigation/navigation'
import type { DiagnosticOrder, LabTest } from '../types'
import { getLab, getTest, getTestDetail, labReport, useCatalog } from '../store/catalog'
import { PREVIEW_BILLED_TEST, PREVIEW_DETAIL_TEST, useDiagnosticsDraft } from '../store/diagnosticsDraft'
import { diagnosticOrderById, useOrders } from '../store/orders'
import { useAddresses } from '../store/addresses'
import { usePayments } from '../store/payments'
import { showToast } from '../store/toast'
import { filePaths, openFileOrToast, useFileViewer } from '../flows/files'
import { useFeature } from '../store/appConfig'
import { PayNowCard } from '../components/ui/PayNowCard'
import { usePricing } from '../hooks/usePricing'
import { useNow } from '../hooks/useNow'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLabsFor, useTestDetail, useTestSearch } from '../hooks/queries'
import { cheapestLabPrice, labPriceFor, searchReports, sortLabs, type LabSort, type ReportFilter, type TestFilter } from '../domain/catalogue'
import { collectionWindow, diagnosticSlots, formatShort, from24h, istParts, MOCK_TODAY, MONTH_NAMES, toIso, type CalendarDate } from '../domain/schedule'
import { LIVE } from '../services/config'
import { errorMessage } from '../services/errors'
import { loadLabBooking, loadLabSlots, rescheduleLabBooking, slotGroups } from '../services/live/diagnostics'
import { api } from '../services/live/http'
import { loadReport, useReportDetails } from '../services/live/reports'
import { pincodeOf } from '../services/live/serviceability'
import { syncOne } from '../services/live/sync'
import '../services/live/sync-commerce'
import { currentStage, DIAGNOSTIC_STAGES, stageState } from '../domain/orderTracking'
import { REFUND_DAYS } from '../domain/pricing'
import { homeCollectionFee, labBookingPrice, labVisitSaving } from '../domain/labPrice'
import { ApiErrorBody, NoResultsBody } from './states'
import { hasCriticalResult, labFlag, type LabFlagKind } from '../domain/medical'
import { plural } from '../domain/plural'
import { ToastHost } from '../components/ui/ToastHost'

/** Demo-mode caption for the step in progress (live builds show the server's statusLabel). */
/** Short labels for the tracker in the tracking screen's hero. */
const TRACK_STEPS = ['Booked', 'Assigned', 'Collected', 'At lab', 'Report']

const STAGE_CAPTION = ['Booking confirmed', 'Technician assigned', 'Awaiting collection', 'Processing at lab', 'Report ready']

/** Whether a test needs fasting: a blank value (the test isn't loaded yet) says nothing either way. */
const needsFasting = (fasting: string) => Boolean(fasting.trim()) && fasting !== 'Not required'

/** Opens a test's page, and starts a booking for it, from any list. */
function useTestActions() {
  const nav = useNav()
  return (t: LabTest) => ({
    onClick: () => nav.navigate('test-detail', { params: { id: t.id } }),
    onBook: () => {
      useDiagnosticsDraft.getState().setTest(t.id)
      nav.navigate('lab-select')
    },
  })
}

/** Lab price of the booking's test (less the lab-visit discount) and the home-collection fee, as the server prices it. */
function useDraftPrice() {
  const testId = useDiagnosticsDraft((s) => s.testId)
  const labId = useDiagnosticsDraft((s) => s.labId)
  const method = useDiagnosticsDraft((s) => s.method)
  useCatalog((s) => s.labs)
  return labBookingPrice(getTest(testId ?? PREVIEW_BILLED_TEST), getLab(labId), method)
}

const CAT_ICON: Record<string, React.ComponentType<any>> = {
  'Full Body Checkup': Stethoscope,
  Diabetes: Droplet,
  Thyroid: Activity,
  Vitamin: FlaskConical,
  Cardiac: HeartPulse,
  Liver: Microscope,
  Kidney: Microscope,
  'Women’s Health': Activity,
}

/** Live: the catalogue's full-body packages, or its first tests when there are none. */
const healthPackages = (tests: LabTest[]) => {
  const packages = tests.filter((t) => t.category === 'Full Body Checkup')
  return (packages.length ? packages : tests).slice(0, 3)
}

/* =========================================== 35 — Diagnostics home ======== */

export function DiagnosticsHomeScreen() {
  const nav = useNav()
  const labTests = useCatalog((s) => s.labTests)
  const allCategories = useCatalog((s) => s.testCategories)
  // Live: a category with no tests yet would open an empty list, so it isn't shown.
  const testCategories = allCategories.filter((c) => !LIVE || c.tests > 0)
  const noTests = LIVE && allCategories.length > 0 && !testCategories.length && !labTests.length
  const hasPackages = labTests.some((t) => t.category === 'Full Body Checkup')
  const actions = useTestActions()
  React.useEffect(() => {
    if (LIVE) void syncOne('commerce-catalog').catch(() => undefined)
  }, [])
  return (
    <Screen background="bg-canvas" padBottom={false} onRefresh={LIVE ? () => syncOne('commerce-catalog') : undefined}>
      <Div className="pb-[112px]">
        <Div className="bg-white px-5 pb-4" style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop }}>
          <P className="pt-3 text-title-lg text-ink-900">Diagnostics made simple</P>
          <P className="mt-1 text-body text-ink-500">NABL-accredited labs, sample collected at home.</P>
          {!noTests && <Div className="mt-4">
            <SearchInput placeholder="Search tests" readOnly onClick={() => nav.navigate('test-search', { params: { q: '' } })} />
          </Div>}
        </Div>

        {noTests && (
          <Div className="px-5 pt-10">
            <StateBlock
              icon={<FlaskConical className="h-[30px] w-[30px]" strokeWidth={1.9} />}
              title="Lab tests are on their way"
              body="Our partner labs are adding their tests. Please check again soon."
            />
          </Div>
        )}

        {/* Home collection promo */}
        {!noTests && <Div className="px-5 pt-4">
          <Btn
            onPress={() => (LIVE ? nav.navigate('test-search', { params: { q: '' } }) : nav.navigate('collection-method'))}
            className="tap relative w-full overflow-hidden rounded-card text-left shadow-card"
          >
            <Img src={SCENE.homeCollection} alt="" className="h-[134px] w-full object-cover" />
            <Div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(90deg, rgba(6,20,36,.92) 0%, rgba(6,20,36,.72) 48%, rgba(6,20,36,.2) 100%)' }}
            />
            <Div className="absolute inset-0  flex-col justify-center px-4">
              <Span className="w-fit rounded-[6px] bg-vital-600 px-2 py-[3px] text-[9.5px] font-bold uppercase tracking-[.05em] text-white">
                Free
              </Span>
              <P className="mt-2 text-title-sm text-white">Home sample collection</P>
              <P className="mt-1 max-w-[220px] text-body-sm leading-[18px] text-white/75">
                A trained phlebotomist visits you.{LIVE ? '' : ' Reports in 12 hours.'}
              </P>
            </Div>
          </Btn>
        </Div>}

        {/* Categories */}
        {testCategories.length > 0 && <Div className="pt-6">
          <SectionHeader title="Popular categories" className="pb-3" />
          <Div className=" grid-cols-4 gap-2.5 px-5">
            {testCategories.map((c) => {
              const Icon = CAT_ICON[c.name] ?? FlaskConical
              return (
                <Btn
                  key={c.id}
                  onPress={() => nav.navigate('test-search', { params: { q: '', category: c.name } })}
                  className="tap  flex-col items-center gap-2 rounded-card bg-white px-1 py-3 shadow-tile"
                >
                  <Span className="flex-col h-[36px] w-[36px] items-center justify-center rounded-tile bg-brand-50">
                    <Icon className="h-[17px] w-[17px] text-brand-600" strokeWidth={2.1} />
                  </Span>
                  <Span className="text-center text-[10px] font-bold leading-[12px] text-ink-900">{c.name}</Span>
                </Btn>
              )
            })}
          </Div>
        </Div>}

        {/* Health packages (and frequently booked, below): hidden while the catalogue is empty */}
        {labTests.length > 0 && <Div className="pt-6">
          <SectionHeader
            title="Health packages"
            subtitle="Comprehensive screening"
            action="See all"
            onAction={() => nav.navigate('test-search', { params: { q: '', ...(hasPackages ? { category: 'Full Body Checkup' } : {}) } })}
            className="pb-3"
          />
          <HScroll>
            {(LIVE ? healthPackages(labTests) : [labTests[7], labTests[1], labTests[3]]).map((t) => (
              <Btn
                key={t.id}
                onPress={() => nav.navigate('test-detail', { params: { id: t.id } })}
                className="tap w-[250px] shrink-0 rounded-card bg-white p-4 text-left shadow-tile"
              >
                <Div className="flex-row items-start justify-between gap-2">
                  <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
                    <FlaskConical className="h-[18px] w-[18px] text-brand-600" strokeWidth={2} />
                  </Span>
                  {t.mrp > t.price && (
                    <StatusBadge tone="success">
                      {Math.round(((t.mrp - t.price) / t.mrp) * 100)}% off
                    </StatusBadge>
                  )}
                </Div>
                <P className="mt-3 text-title-sm leading-[21px] text-ink-900">{t.short}</P>
                <P className="mt-1 text-body-sm text-ink-500">{t.parameters} parameters</P>
                <Div className="mt-3 flex-row items-baseline gap-1.5 border-t border-ink-100 pt-3">
                  <Span className="text-title-sm text-ink-900">{rupee(t.price)}</Span>
                  {t.mrp > t.price && <Span className="text-caption text-ink-300 line-through">{rupee(t.mrp)}</Span>}
                </Div>
              </Btn>
            ))}
          </HScroll>
        </Div>}

        {/* Frequently booked */}
        {labTests.length > 0 && <Div className="pt-6">
          <SectionHeader title="Frequently booked tests" action="See all" onAction={() => nav.navigate('test-search', { params: { q: '' } })} className="pb-3" />
          <Div className="gap-2.5 px-5">
            {labTests.slice(0, 3).map((t) => (
              <TestCard key={t.id} test={t} {...actions(t)} />
            ))}
          </Div>
        </Div>}

        {/* Trust */}
        <Div className="px-5 pt-6">
          <Div className=" grid-cols-3 gap-2.5">
            {[
              { Icon: ShieldCheck, label: 'NABL accredited' },
              { Icon: Clock, label: 'Reports in 12 hrs' },
              { Icon: Home, label: 'Free collection' },
            ].map((a) => (
              <Div key={a.label} className=" flex-col items-center gap-1.5 rounded-tile bg-white px-2 py-3 shadow-tile">
                <a.Icon className="h-[16px] w-[16px] text-vital-600" strokeWidth={2.1} />
                <Span className="text-center text-[10.5px] font-semibold leading-[13px] text-ink-700">{a.label}</Span>
              </Div>
            ))}
          </Div>
        </Div>
      </Div>

      <BottomNav active="orders" />
    </Screen>
  )
}

/* ================================================ 36 — Test search ======== */

const TEST_FILTERS: TestFilter[] = ['All', 'Home collection', 'No fasting', 'Under ₹700', 'Same-day report']

export function TestSearchScreen() {
  const nav = useNav()
  const actions = useTestActions()
  const category: string | undefined = nav.params.category
  /* The first view previews a typed query over the whole catalogue. */
  const [text, setText] = React.useState<string | null>(nav.params.q ?? null)
  const [filter, setFilter] = React.useState<TestFilter>('All')
  const result = useTestSearch({ text: text ?? '', filter, category })
  const found = result.data ?? []
  return (
    <Screen background="bg-canvas" padBottom={false}>
      <Div className="sticky z-30 bg-white" style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop, top: -DEVICE.safeTop }}>
        <ScreenHeader embedded title="Search tests" subtitle={category} border={false} />
        <Div className="px-5 pb-3">
          <SearchInput placeholder="Search tests" value={text ?? (LIVE ? '' : 'profile')} onChange={setText} />
        </Div>
        <Div className="pb-3">
          <HScroll gap={8}>
            {TEST_FILTERS.map((f) => (
              <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f}
              </FilterChip>
            ))}
          </HScroll>
        </Div>
      </Div>

      <Div className="px-5 pb-[40px] pt-4">
        {found.length > 0 && <P className="mb-2.5 text-caption text-ink-400">{plural(found.length, 'test')} found</P>}
        <Div className="gap-2.5">
          {result.isPending ? (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-[150px] w-full" rounded={20} />)
          ) : found.length ? (
            found.map((t) => <TestCard key={t.id} test={t} {...actions(t)} />)
          ) : result.isError ? (
            <ApiErrorBody error={result.error} onRetry={() => void result.refetch()} />
          ) : text?.trim() ? (
            <NoResultsBody body="We couldn’t find that test. Check the spelling or browse the categories." />
          ) : (
            // Nothing searched and still nothing listed: the catalogue (or this category/filter) is empty, not a typo.
            <Div className="pt-6">
              <StateBlock
                icon={<FlaskConical className="h-[30px] w-[30px]" strokeWidth={1.9} />}
                title={filter !== 'All' ? 'No tests match this filter' : category ? `No ${category} tests yet` : 'Lab tests are on their way'}
                body={filter !== 'All' ? 'Clear the filter to see more tests.' : category ? 'Our partner labs haven’t added any here yet. See the other tests instead.' : 'Our partner labs are adding their tests. Please check again soon.'}
              />
              {(filter !== 'All' || category) && (
                <Div className="mt-5">
                  <Button variant="secondary" onClick={() => (filter !== 'All' ? setFilter('All') : nav.navigate('test-search', { replace: true, params: { q: '' } }))}>
                    {filter !== 'All' ? 'Clear filter' : 'See all tests'}
                  </Button>
                </Div>
              )}
            </Div>
          )}
        </Div>
      </Div>
    </Screen>
  )
}

/* ================================================ 37 — Test detail ======== */

export function TestDetailScreen() {
  const nav = useNav()
  const id: string = nav.params.id ?? (LIVE ? '' : PREVIEW_DETAIL_TEST)
  /* Live: the test's details and the labs that offer it load from the server; this re-renders when they arrive. */
  const loaded = useTestDetail(id)
  useLabsFor(id)
  useCatalog((s) => s.labTests)
  const t = getTest(id)
  const detail = getTestDetail(t.id)
  const labs = useCatalog((s) => s.labs)
  const { memberPrice } = usePricing()
  const off = t.mrp ? Math.round(((t.mrp - t.price) / t.mrp) * 100) : 0
  const startsFrom = nav.params.id ? cheapestLabPrice(t, labs) : 480
  // Live: until the test is known (or if it couldn't be loaded), never a blank page with a Book button.
  if (LIVE && !t.id) {
    return (
      <Screen background="bg-canvas">
        <ScreenHeader title="Test details" />
        <Div className="px-5 pt-4">
          {loaded.isError || !id ? (
            <ApiErrorBody error={loaded.error} onRetry={() => void loaded.refetch()} />
          ) : (
            <Skeleton className="h-[200px] w-full" rounded={20} />
          )}
        </Div>
      </Screen>
    )
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Test details" />

      <Div className="flex-1 pb-[130px]">
        <Div className="bg-white px-5 pb-5 pt-2">
          <Div className="flex-row items-start gap-3.5">
            <Span className="flex-col h-[48px] w-[48px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
              <FlaskConical className="h-[22px] w-[22px] text-brand-600" strokeWidth={2} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-title-md leading-[25px] text-ink-900">{t.name}</P>
              <P className="mt-1 text-body-sm text-ink-500">{t.parameters} parameters included</P>
            </Div>
          </Div>

          <Div className="mt-4 flex-row items-end justify-between">
            <Div className="flex-row items-baseline gap-2">
              <Span className="font-display text-[26px] font-extrabold tabular-nums text-ink-900">
                {rupee(memberPrice(t.price, 'diagnostics'))}
              </Span>
              <Span className="text-body text-ink-300 line-through">
                {rupee(memberPrice(t.price, 'diagnostics') !== t.price ? t.price : t.mrp)}
              </Span>
              {memberPrice(t.price, 'diagnostics') !== t.price ? (
                <PlusTag size="xs" />
              ) : (
                <Span className="text-body-sm font-bold text-vital-600">{off}% off</Span>
              )}
            </Div>
            <StatusBadge tone="brand" dot>
              {t.category}
            </StatusBadge>
          </Div>

          <Div className="mt-4  grid-cols-3 divide-x divide-ink-100 rounded-tile bg-ink-50 py-3">
            <Fact label="Fasting" value={t.fasting} />
            <Fact label="Report in" value={t.reportIn} />
            <Fact label="Collection" value={t.homeCollection ? 'Home / Lab' : 'Lab only'} />
          </Div>
        </Div>

        <Div className="mt-3 gap-3 px-5">
          <Card elevation="tile">
            <P className="mb-1.5 text-title-sm text-ink-900">What this test measures</P>
            <P className="text-body leading-[22px] text-ink-600">{t.description}</P>
          </Card>

          {/* Preparation is primary clinical content, not fine print */}
          {t.prep.length > 0 && (
          <Card elevation="tile" className="!bg-caution-50">
            <Div className="flex-row items-center gap-2.5">
              <AlertTriangle className="h-[17px] w-[17px] shrink-0 text-caution-700" strokeWidth={2.2} />
              <P className="text-title-sm text-caution-700">How to prepare</P>
            </Div>
            <Div className="mt-3 gap-2.5">
              {t.prep.map((p) => (
                <Div key={p} className="flex-row gap-2.5 text-body leading-[21px] text-caution-700/90">
                  <Span className="mt-[8px] h-[5px] w-[5px] shrink-0 rounded-full bg-caution-600" />
                  {p}
                </Div>
              ))}
            </Div>
          </Card>
          )}

          <Card elevation="tile">
            <P className="mb-2.5 text-title-sm text-ink-900">Parameters covered</P>
            <Div className="flex-row flex-wrap gap-1.5">
              {detail.covers.map((p) => (
                <MetaChip key={p}>{p}</MetaChip>
              ))}
            </Div>
          </Card>

          <Card elevation="tile">
            <P className="mb-2.5 text-title-sm text-ink-900">Who should take this test</P>
            <Div className="gap-2">
              {detail.audience.map((x) => (
                <Div key={x} className="flex-row gap-2.5 text-body leading-[21px] text-ink-600">
                  <Check className="mt-[4px] h-[14px] w-[14px] shrink-0 text-vital-600" strokeWidth={3} />
                  {x}
                </Div>
              ))}
            </Div>
          </Card>
        </Div>
      </Div>

      <StickyBar>
        <Div className="flex-row items-center gap-3">
          <Div className="min-w-0">
            <P className="text-caption text-ink-400">Starts from</P>
            <P className="text-title-sm text-ink-900">{rupee(startsFrom)}</P>
          </Div>
          <Button
            className="flex-1"
            onClick={() => {
              useDiagnosticsDraft.getState().setTest(t.id)
              nav.navigate('lab-select')
            }}
          >
            Book Test
          </Button>
        </Div>
      </StickyBar>
    </Screen>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Div className="px-2 text-center">
      <P className="text-[10px] font-semibold uppercase tracking-[.05em] text-ink-400">{label}</P>
      <P className="mt-1 text-[12.5px] font-bold leading-[16px] text-ink-900">{value}</P>
    </Div>
  )
}

/* =============================================== 38 — Lab selection ======= */

const LAB_SORTS: LabSort[] = ['Nearest', 'Lowest price', 'Highest rated', 'Fastest report']

export function LabSelectScreen() {
  const nav = useNav()
  const labs = useCatalog((s) => s.labs)
  const draft = useDiagnosticsDraft()
  const [sort, setSort] = React.useState<LabSort>('Nearest')
  const described = getTest(draft.testId ?? PREVIEW_DETAIL_TEST)
  const billed = getTest(draft.testId ?? PREVIEW_BILLED_TEST)
  const selected = getLab(draft.labId)
  /* Live: only the labs that price this test, as the server lists them; those that collect at home at the address's PIN first. */
  const pin = useCollectionPin()
  const city = useCollectionCity()
  const offered = useLabsFor(draft.testId, pin, city)
  const noHome = (l: (typeof labs)[number]) => LIVE && Boolean(pin) && l.homeAt?.[pin] === false
  const sorted = sortLabs(LIVE ? labs.filter((l) => billed.id in (l.testPrices ?? {})) : labs, sort).sort((a, b) => Number(noHome(a)) - Number(noHome(b)))
  // Labs in the patient's city first; labs elsewhere (a lab visit in another city) set apart.
  const cityKey = city.toLowerCase()
  const away = (l: (typeof labs)[number]) => Boolean(cityKey) && l.inCity?.[cityKey] === false
  const local = sorted.filter((l) => !away(l))
  const elsewhere = sorted.filter(away)
  const [showElsewhere, setShowElsewhere] = React.useState(false)
  const labCard = (l: (typeof labs)[number]) => (
    <LabCard
      key={l.id}
      lab={l}
      price={labPriceFor(billed, l)}
      noHomeAt={noHome(l) ? pin : undefined}
      selected={l.id === draft.labId}
      onClick={() => {
        draft.setLab(l.id)
        nav.navigate('collection-method')
      }}
    />
  )
  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Choose a lab" subtitle={described.name} />

      <Div className="flex-1 px-5 pb-[120px] pt-4">
        <Div className="mb-3.5">
          <HScroll gap={8} padX={0}>
            {LAB_SORTS.map((f) => (
              <FilterChip key={f} active={sort === f} onClick={() => setSort(f)}>
                {f}
              </FilterChip>
            ))}
          </HScroll>
        </Div>

        <Div className="gap-2.5">
          {LIVE && offered.isPending && [0, 1].map((i) => <Skeleton key={i} className="h-[120px] w-full" rounded={20} />)}
          {LIVE && !offered.isPending && sorted.length === 0 && (
            <NoResultsBody body={offered.isError ? errorMessage(offered.error) : 'No partner lab offers this test yet.'} />
          )}
          {LIVE && !offered.isPending && sorted.length > 0 && local.length === 0 && city ? (
            <Banner
              tone="caution"
              icon={<Building2 className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title={`No partner lab in ${city} offers this test yet`}
              body="The labs below are in other cities, so only a lab visit there is possible. Change the address if the test is for someone elsewhere."
            />
          ) : null}
          {local.map(labCard)}
        </Div>

        {elsewhere.length > 0 && (
          <Div className="mt-4">
            <Btn
              onPress={() => setShowElsewhere((v) => !v)}
              accessibilityLabel={`${showElsewhere ? 'Hide' : 'Show'} labs in other cities`}
              className="tap flex-row items-center justify-between rounded-tile bg-white px-4 py-3 shadow-tile"
            >
              <Div className="min-w-0 flex-1 items-start">
                <P className="text-left text-body-sm font-bold text-ink-900">Labs in other cities ({elsewhere.length})</P>
                <P className="text-left text-caption text-ink-500">Lab visit only{city ? `, not near ${city}` : ''}</P>
              </Div>
              {showElsewhere || local.length === 0 ? (
                <ChevronDown className="h-[17px] w-[17px] text-ink-300" strokeWidth={2.4} />
              ) : (
                <ChevronRight className="h-[17px] w-[17px] text-ink-300" strokeWidth={2.4} />
              )}
            </Btn>
            {(showElsewhere || local.length === 0) && <Div className="mt-2.5 gap-2.5">{elsewhere.map(labCard)}</Div>}
          </Div>
        )}

        {/* Live: only while every lab listed has a current NABL accreditation (a lapsed one comes without it). */}
        {sorted.every((l) => l.nabl) && (
        <Div className="mt-4">
          <Banner
            tone="brand"
            icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="All KDC+ partner labs are NABL accredited"
            body="Samples are processed under national quality standards and reviewed by a registered pathologist."
          />
        </Div>
        )}
      </Div>

      <StickyBar>
        <Div className="mb-3 flex-row items-center justify-between">
          <Span className="text-body-sm text-ink-500">
            {LIVE ? selected.name || 'Choose a lab' : `${selected.name} · ${selected.distanceKm} km`}
          </Span>
          <Span className="text-title-sm text-ink-900">{selected.id ? rupee(labPriceFor(billed, selected)) : ''}</Span>
        </Div>
        <Button disabled={LIVE && !selected.id} onClick={() => nav.navigate('collection-method')}>Continue</Button>
      </StickyBar>
    </Screen>
  )
}

/* =========================================== 39 — Collection method ======= */

/** Live: the PIN of the address the sample would be collected from ('' when none is chosen). */
function useCollectionPin(): string {
  const address = useAddresses((s) => s.items.find((a) => a.id === s.selectedId))
  return LIVE ? pincodeOf(address) : ''
}

/** Live: the collection address's city (labs there are offered first). */
function useCollectionCity(): string {
  const address = useAddresses((s) => s.items.find((a) => a.id === s.selectedId))
  return LIVE ? (address?.city ?? '').trim() : ''
}

/** The address the sample will be collected from. */
function CollectionAddress() {
  const nav = useNav()
  const address = useAddresses((s) => s.items.find((a) => a.id === s.selectedId))
  return (
    <>
      <SectionHeader title="Collection address" action="Change" onAction={() => nav.navigate('addresses')} className="!px-0 pb-2.5" />
      {address ? (
        <AddressCard a={address} selected onClick={() => nav.navigate('addresses')} />
      ) : (
        <Btn onPress={() => nav.navigate('addresses')} accessibilityLabel="Add a collection address" className="tap flex-row items-center gap-3 rounded-tile bg-white px-4 py-3.5 shadow-tile">
          <MapPin className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.2} />
          <P className="flex-1 text-left text-body-sm font-bold text-brand-600">Add a collection address</P>
          <ChevronRight className="h-[17px] w-[17px] text-ink-300" strokeWidth={2.4} />
        </Btn>
      )}
    </>
  )
}

export function CollectionMethodScreen() {
  const nav = useNav()
  const draft = useDiagnosticsDraft()
  const lab = getLab(draft.labId)
  // Live: home collection only while the admin offers it (config/public `diagnostics.home_collection`),
  // and only where this lab collects (its service areas: looked up again when the address changes).
  const homeOn = useFeature('diagnostics.home_collection')
  const pin = useCollectionPin()
  useLabsFor(draft.testId, pin)
  const notHere = useCatalog((s) => Boolean(pin) && s.labs.find((l) => l.id === draft.labId)?.homeAt?.[pin] === false)
  const options = [
    {
      id: 'Home Collection' as const,
      Icon: Home,
      title: 'Home collection',
      blurb: 'A trained phlebotomist visits your address and collects the sample.',
      price: homeCollectionFee() > 0 ? rupee(homeCollectionFee()) : 'Free',
      points: ['No travel, no waiting', 'Early-morning slots from 6:30 AM', 'Sealed, barcoded sample tubes'],
      tag: 'Recommended',
    },
    {
      id: 'Lab Visit' as const,
      Icon: Building2,
      title: 'Visit the lab',
      blurb: 'Walk in to the partner lab at a time that suits you.',
      price: `Save ${rupee(labVisitSaving())}`,
      points: ['No appointment needed', 'Report may be ready sooner', 'Open 7:00 AM – 9:00 PM'],
    },
  ].filter((o) => (homeOn && !notHere) || o.id !== 'Home Collection')
  const chosen = options.some((o) => o.id === draft.method)

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Collection method" subtitle={lab.name} />

      <Div className="flex-1 px-5 pb-[120px] pt-4">
        {notHere && homeOn && (
          <Div className="mb-3">
            <Banner
              tone="caution"
              icon={<Home className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title={`No home collection at ${pin}`}
              body={`${lab.name} doesn’t collect samples at home at this address. Visit the lab, or choose another address or lab.`}
            />
          </Div>
        )}
        <Div className="gap-3">
          {options.map((o) => {
            const selected = draft.method === o.id
            return (
            <Btn
              key={o.id}
              onPress={() => {
                draft.setMethod(o.id)
                nav.navigate('diagnostic-slot')
              }}
              className={`tap relative w-full overflow-hidden rounded-card bg-white p-4 text-left  ${
                selected ? 'ring-[1.5px] ring-inset  ring-brand-600 shadow-card' : 'shadow-tile'
              }`}
            >
              {o.tag && (
                <Span className="absolute right-0 top-0 rounded-bl-[12px] bg-brand-600 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[.05em] text-white">
                  {o.tag}
                </Span>
              )}
              <Div className="flex-row items-start gap-3.5">
                <Span
                  className={`flex-col h-[46px] w-[46px] shrink-0 items-center justify-center rounded-tile ${
                    selected ? 'bg-brand-600' : 'bg-brand-50'
                  }`}
                >
                  <o.Icon className={`h-[21px] w-[21px] ${selected ? 'text-white' : 'text-brand-600'}`} strokeWidth={2} />
                </Span>
                <Div className="min-w-0 flex-1 pr-14">
                  <P className="text-title-sm text-ink-900">{o.title}</P>
                  <P className="mt-1 text-body-sm leading-[19px] text-ink-500">{o.blurb}</P>
                </Div>
              </Div>

              <Div className="mt-3 gap-1.5">
                {o.points.map((p) => (
                  <Div key={p} className="flex-row gap-2 text-body-sm text-ink-600">
                    <Check className="mt-[3px] h-[13px] w-[13px] shrink-0 text-vital-600" strokeWidth={3} />
                    {p}
                  </Div>
                ))}
              </Div>

              <Div className="mt-3.5 flex-row items-center justify-between border-t border-ink-100 pt-3.5">
                <Span className="text-body-sm font-bold text-vital-700">{o.price}</Span>
                <ChevronRight className="h-[16px] w-[16px] text-ink-300" />
              </Div>
            </Btn>
            )
          })}
        </Div>

        {(draft.method === 'Home Collection' || notHere) && (
          <Div className="mt-4">
            <CollectionAddress />
          </Div>
        )}
      </Div>

      <StickyBar>
        <Button disabled={!chosen} onClick={() => nav.navigate('diagnostic-slot')}>Continue</Button>
      </StickyBar>
    </Screen>
  )
}

/* ============================================== 40 — Diagnostic slot ====== */

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Live: the next six days from today (IST), with each day's collection slots at the chosen lab. */
function useLiveSlotDays(enabled: boolean, labCode: string) {
  const dates: CalendarDate[] = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(MOCK_TODAY.year, MOCK_TODAY.month, MOCK_TODAY.day + i))
    return { year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate() }
  })
  const query = useQuery({
    queryKey: ['lab-slot-days', toIso(dates[0]), labCode],
    queryFn: () => Promise.all(dates.map((d) => loadLabSlots(toIso(d), labCode || undefined))),
    enabled,
    staleTime: 30_000,
  })
  return { dates, slots: query.data, pending: query.isPending, error: query.error, refetch: query.refetch }
}

export function DiagnosticSlotScreen() {
  const nav = useNav()
  const draft = useDiagnosticsDraft()
  const pricing = usePricing()
  const draftPrice = useDraftPrice()
  const price = draftPrice.base + draftPrice.homeFee
  const described = getTest(draft.testId ?? PREVIEW_DETAIL_TEST)
  const live = useLiveSlotDays(LIVE, draft.labId)
  // A lab visit is easy to pick by mistake: say plainly that nobody comes, and offer home
  // collection when this lab does collect at the patient's address.
  const lab = getLab(draft.labId)
  const pin = useCollectionPin()
  const homeOn = useFeature('diagnostics.home_collection')
  const homePossible = homeOn && (!LIVE || (Boolean(pin) && lab.homeAt?.[pin] === true))
  const liveIndex = live.dates.findIndex((d) => toIso(d) === toIso(draft.date))
  // Live: a date kept from an earlier visit may have passed (the draft is saved): start on tomorrow again.
  const setDraftDate = draft.setDate
  React.useEffect(() => {
    if (LIVE && liveIndex < 0) setDraftDate(live.dates[1])
  }, [liveIndex]) // eslint-disable-line react-hooks/exhaustive-deps
  const groups = LIVE ? slotGroups(live.slots?.[liveIndex] ?? [], draft.time) : diagnosticSlots(draft.date.day, draft.time)
  // Live: the chosen window must still be open at this lab (it may have filled or passed since it was picked).
  const timeOpen = !LIVE || Boolean(draft.time && live.slots?.[liveIndex]?.some((x) => x.available && from24h(x.time) === draft.time))
  const hasAddress = useAddresses((s) => s.items.some((a) => a.id === s.selectedId))
  const needsAddress = LIVE && draft.method === 'Home Collection' && !hasAddress
  const window = draft.time ? collectionWindow(draft.time) : null
  const member = pricing.memberPrice(draftPrice.base, 'diagnostics') + draftPrice.homeFee
  const days = LIVE
    ? live.dates.map((d, i) => {
        const free = live.slots?.[i]?.filter((x) => x.available).length ?? 0
        return { date: d.day, dow: DOW[new Date(Date.UTC(d.year, d.month, d.day)).getUTCDay()], slots: free, disabled: Boolean(live.slots) && free === 0 }
      })
    : [
        { date: 6, dow: 'Mon', slots: 3 },
        { date: 7, dow: 'Tue', slots: 8 },
        { date: 8, dow: 'Wed', slots: 6 },
        { date: 9, dow: 'Thu', slots: 0, disabled: true },
        { date: 10, dow: 'Fri', slots: 9 },
        { date: 11, dow: 'Sat', slots: 5 },
      ]
  const selectDay = (day: number) => {
    if (!LIVE) return draft.setDay(day)
    const date = live.dates.find((d) => d.day === day)
    if (date) draft.setDate(date)
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Pick a slot" subtitle={draft.method === 'Home Collection' ? 'Home collection' : 'Lab visit'} />

      <Div className="flex-1 pb-[140px] pt-3">
        {needsFasting(described.fasting) && (
          <Div className="mb-4 px-5">
            <Banner
              tone="caution"
              icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title={`This test needs ${described.fasting} of fasting`}
              body="Early-morning slots are recommended so you can fast overnight."
            />
          </Div>
        )}

        {draft.method === 'Lab Visit' && (
          <Div className="mb-4 px-5">
            <Banner
              tone="brand"
              icon={<Building2 className="h-[16px] w-[16px]" strokeWidth={2.2} />}
              title={`You’ll visit ${lab.name}`}
              body={`${lab.locality ? `${lab.locality}. ` : ''}Nobody comes to your home for a lab visit.${homePossible ? ' This lab can collect at your address instead.' : ''}`}
              action={homePossible ? 'Switch to home collection' : undefined}
              onAction={homePossible ? () => draft.setMethod('Home Collection') : undefined}
            />
          </Div>
        )}

        <SectionHeader title="Select date" className="pb-3" />
        <DateStrip days={days} selected={draft.date.day} onSelect={selectDay} />

        <Div className="mt-6 gap-6 px-5">
          {LIVE && live.pending && <Skeleton className="h-[140px] w-full" rounded={20} />}
          {LIVE && !live.pending && groups.every((g) => g.slots.every((x) => x.state === 'booked')) && (
            <NoResultsBody body={live.error ? errorMessage(live.error) : 'No collection slots left on this day. Try another day.'} />
          )}
          {groups.map((g) => (
            <SlotGroup key={g.period} period={g.period} slots={g.slots} onSelect={draft.setTime} />
          ))}
        </Div>

        {draft.method === 'Home Collection' && (
          <Div className="mt-6 px-5">
            <CollectionAddress />
          </Div>
        )}
      </Div>

      <StickyBar>
        <Div className="mb-3 flex-row items-center gap-2">
          <CalendarDays className="h-[15px] w-[15px] text-brand-600" strokeWidth={2.3} />
          <Span className="text-body-sm font-bold text-ink-900">
            {formatShort(draft.date)} · {(timeOpen && window?.tight) || 'Select a time'}
          </Span>
          <Span className="ml-auto inline-flex flex-row items-baseline gap-1.5">
            <Span className="text-body-sm font-bold text-ink-900">{rupee(member)}</Span>
            {member !== price && (
              <Span className="text-caption text-ink-300 line-through">{rupee(price)}</Span>
            )}
          </Span>
        </Div>
        <Button disabled={!needsAddress && (!draft.time || !timeOpen)} onClick={() => (needsAddress ? nav.navigate('addresses') : nav.navigate('payment', { from: 'diagnostics' }))}>
          {needsAddress ? 'Add a collection address' : 'Proceed to payment'}
        </Button>
      </StickyBar>
    </Screen>
  )
}

/* ========================================= 41 — Booking confirmation ====== */

export function DiagnosticConfirmScreen() {
  const nav = useNav()
  const orders = useOrders((s) => s.diagnostics)
  const lastId = useOrders((s) => s.lastDiagnosticId)
  const { memberPrice } = usePricing()
  const order = diagnosticOrderById(orders, lastId ?? undefined)
  const test = getTest(order.testId)
  const lab = getLab(order.labId)
  const listed = order.listed ?? test.price
  const paid = order.listed ? order.amount : memberPrice(test.price, 'diagnostics')
  const testName = order.testNames?.length ? order.testNames.join(', ') : test.name
  const cash = order.paymentType === 'cash'
  return (
    <Screen background="bg-white" padBottom={false}>
      <Div className="flex-1 px-6 pb-[150px]">
        <Div className=" flex-col items-center pt-9">
          <Div className="relative flex-col h-[88px] w-[88px] items-center justify-center">
            <Span className="absolute inset-0 animate-pulseRing rounded-full bg-vital-600/20" />
            <Span className="relative flex-col h-[64px] w-[64px] items-center justify-center rounded-full bg-vital-600 shadow-[0_10px_28px_-8px_rgba(48,152,64,.6)]">
              <Check className="h-[31px] w-[31px] text-white" strokeWidth={3.2} />
            </Span>
          </Div>
          <P className="mt-6 text-center font-display text-[25px] font-extrabold leading-[30px] tracking-[-0.5px] text-ink-900">
            Test booked
          </P>
          <P className="mt-2 text-center text-body-lg text-ink-500">Booking ID {order.id}</P>
        </Div>

        <Card elevation="card" padded={false} className="mt-6 overflow-hidden">
          <Div className="flex-row items-center gap-3.5 border-b border-ink-100 p-4">
            <Span className="flex-col h-[44px] w-[44px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
              <FlaskConical className="h-[20px] w-[20px] text-brand-600" strokeWidth={2} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="truncate text-title-sm text-ink-900">{testName}</P>
              {test.parameters > 0 && <P className="truncate text-body-sm text-ink-500">{test.parameters} parameters</P>}
            </Div>
          </Div>
          <Div className="gap-0 p-4">
            <KeyValue label="Lab" value={order.labName ?? lab.name} />
            <KeyValue label="Collection" value={order.method} />
            <KeyValue label="Date" value={order.date} />
            <KeyValue label="Slot" value={order.slot} />
            {order.collectionCode && <KeyValue label="Collection code" value={order.collectionCode} />}
            <Divider />
            <Div className="flex-row items-start justify-between gap-6 py-[7px]">
              <Span className="text-body text-ink-500">Address</Span>
              <Span className="max-w-[210px] text-right text-body-sm font-semibold leading-[18px] text-ink-900">
                {order.address}
              </Span>
            </Div>
            <Divider />
            {LIVE && order.bill ? (
              // Live: the server's own bill, line by line, so it adds up to what was charged.
              <>
                <KeyValue label="Test price" value={rupee(order.bill.subtotal)} />
                {order.bill.visitDiscount > 0 && <KeyValue label="Lab visit discount" value={`− ${rupee(order.bill.visitDiscount)}`} tone="success" />}
                {order.bill.memberSaving > 0 && <KeyValue label="KDC+ Plus" value={`− ${rupee(order.bill.memberSaving)}`} tone="success" />}
                {order.bill.homeFee > 0 && <KeyValue label="Home collection" value={rupee(order.bill.homeFee)} />}
              </>
            ) : (
              <MemberDiscountLine amount={listed} area="diagnostics" />
            )}
            <KeyValue label={cash ? (order.method === 'Lab Visit' ? 'Pay at the lab' : 'Pay at collection') : 'Amount paid'} value={rupee(paid)} strong />
          </Div>
        </Card>
        {order.collectionCode && (
          <P className="mt-3 text-center text-caption text-ink-400">Read the collection code out to the technician when they arrive.</P>
        )}

        {test.prep.length > 0 && (
        <Div className="mt-5 rounded-card bg-caution-50 p-4">
          <Div className="flex-row items-center gap-2.5">
            <AlertTriangle className="h-[16px] w-[16px] shrink-0 text-caution-700" strokeWidth={2.2} />
            <P className="text-body-sm font-bold text-caution-700">Before your collection</P>
          </Div>
          <Div className="mt-2.5 gap-2">
            {test.prep.map((p) => (
              <Div key={p} className="flex-row gap-2.5 text-body-sm leading-[19px] text-caution-700/90">
                <Span className="mt-[7px] h-[4px] w-[4px] shrink-0 rounded-full bg-caution-600" />
                {p}
              </Div>
            ))}
          </Div>
        </Div>
        )}
      </Div>

      <StickyBar>
        <Div className="gap-2.5">
          <Button onClick={() => nav.navigate('diagnostic-tracking', { params: { id: order.id } })}>Track booking</Button>
          <Button variant="tertiary" onClick={() => nav.resetTo('home', 'home')}>
            Back to home
          </Button>
        </Div>
      </StickyBar>
    </Screen>
  )
}

/* ============================================ 42 — Diagnostic tracking ==== */

/** The collection code as large digits, with when (and when not) to share it. */
function CollectionCodeCard({ code, onTheWay }: { code: string; onTheWay: boolean }) {
  return (
    <Card elevation="tile" className="ring-[1.5px] ring-inset ring-brand-200">
      <Div className="flex-row items-center gap-2">
        <KeyRound className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.3} />
        <P className="text-title-sm text-ink-900">Collection code</P>
        {onTheWay && (
          <Span className="ml-auto rounded-chip bg-vital-50 px-2.5 py-1 text-caption font-bold text-vital-700">Technician on the way</Span>
        )}
      </Div>
      <Div className="mt-3.5 flex-row justify-center gap-2.5" accessible accessibilityLabel={`Collection code ${code.split('').join(' ')}`}>
        {code.split('').map((d, i) => (
          <Span key={i} className="flex-col h-[58px] w-[50px] items-center justify-center rounded-[14px] bg-brand-50 text-[28px] font-extrabold tabular-nums text-brand-800 ring-1 ring-inset ring-brand-200">
            {d}
          </Span>
        ))}
      </Div>
      <P className="mt-3.5 text-center text-body-sm leading-[19px] text-ink-600">
        Tell this code to the technician when they arrive. They enter it in their app before taking your sample.
      </P>
      <P className="mt-1.5 text-center text-caption text-ink-400">Share it only at your door. KDC+ never asks for it by phone or message.</P>
    </Card>
  )
}

/** Live: move a lab booking to another collection window of the same lab (the server checks the window and the moves left). */
function LabRescheduleSheet({ booking, onClose }: { booking: DiagnosticOrder; onClose: () => void }) {
  const live = useLiveSlotDays(true, booking.labId)
  const [day, setDay] = React.useState(0)
  const [start, setStart] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  // Not the window it's already in (the server refuses a move to the same window).
  const current = (s: { time: string }) => toIso(live.dates[day]) === booking.slotDate && collectionWindow(from24h(s.time)).full === booking.slot
  const free = (live.slots?.[day] ?? []).filter((s) => s.available && !current(s))
  const days = live.dates.map((d, i) => {
    const n = live.slots?.[i]?.filter((x) => x.available).length ?? 0
    return { date: d.day, dow: DOW[new Date(Date.UTC(d.year, d.month, d.day)).getUTCDay()], slots: n, disabled: Boolean(live.slots) && n === 0 }
  })
  const confirm = async () => {
    if (!start || busy) return
    setBusy(true)
    try {
      useOrders.getState().upsertDiagnostic(await rescheduleLabBooking(booking.id, start))
    } catch (e) {
      setBusy(false)
      showToast(errorMessage(e, 'We could not move this booking. Please try another time.'), 'critical')
      void live.refetch?.()
      return
    }
    // The old window has room again and the new one has less.
    void queryClient.invalidateQueries({ queryKey: ['lab-slot-days'] })
    showToast('Collection rescheduled', 'success')
    onClose()
  }
  return (
    <SheetModal
      visible
      onClose={onClose}
      title="Choose a new time"
      subtitle={booking.reschedulesLeft !== undefined ? `${booking.reschedulesLeft} change${booking.reschedulesLeft === 1 ? '' : 's'} left for this booking` : undefined}
      footer={
        <Button disabled={!start} loading={busy} onClick={confirm}>
          Move collection
        </Button>
      }
    >
      <Div className="-mx-5">
        <DateStrip days={days} selected={live.dates[day]?.day ?? 0} onSelect={(d) => { setDay(Math.max(0, live.dates.findIndex((x) => x.day === d))); setStart(null) }} />
      </Div>
      <Div className="mt-4 flex-row flex-wrap gap-2 pb-2">
        {live.pending && <Skeleton className="h-[44px] w-full" rounded={14} />}
        {!live.pending && free.length === 0 && <P className="text-body-sm text-ink-500">{live.error ? errorMessage(live.error) : 'No collection windows left on this day. Try another day.'}</P>}
        {free.map((s) => (
          <Btn
            key={s.startsAt}
            onPress={() => setStart(s.startsAt)}
            className={`tap rounded-chip px-3.5 py-2.5 text-body-sm font-semibold ${start === s.startsAt ? 'bg-brand-600 text-white' : 'bg-ink-50 text-ink-800'}`}
          >
            {collectionWindow(from24h(s.time)).compact}
          </Btn>
        ))}
      </Div>
    </SheetModal>
  )
}

export function DiagnosticTrackingScreen() {
  const nav = useNav()
  const [confirming, setConfirming] = React.useState(false)
  const [moving, setMoving] = React.useState(false)
  const orders = useOrders((s) => s.diagnostics)
  const now = useNow(5000)
  const code: string | undefined = nav.params.id
  // Live: why a booking that isn't in the list yet (opened from a notification) couldn't be loaded.
  const [loadError, setLoadError] = React.useState<unknown>(null)
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    // Live: the server's stage, technician and history, reloaded while the screen is open.
    if (!LIVE || !code) return
    const reload = () =>
      void loadLabBooking(code).then(
        (o) => {
          setLoadError(null)
          useOrders.getState().upsertDiagnostic(o)
        },
        (e: unknown) => setLoadError(e),
      )
    reload()
    const timer = setInterval(reload, 20_000)
    return () => clearInterval(timer)
  }, [code, attempt])
  const b = diagnosticOrderById(orders, code)
  const queryClient = useQueryClient()
  // Live: the booked test's fasting rule, when the catalogue hasn't loaded that test.
  useTestDetail(LIVE && b.testId && !getTest(b.testId).id ? b.testId : null)
  useCatalog((s) => s.labTests)
  const test = getTest(b.testId)
  const lab = getLab(b.labId)
  const stage = currentStage(b, now)
  const finished = stage >= 4
  const cancelled = b.status === 'cancelled'
  // Live: every step reached is done and the next one is in progress (e.g. after collection,
  // "Sample collected" is ticked and "Processing at lab" is current). Demo keeps the blueprint.
  // An online booking still waiting for payment isn't confirmed yet: its first step is the one in progress (as on the pharmacy tracker).
  const awaitingPayment = LIVE && !cancelled && stage === 0 && (Boolean(b.paymentRequired) || (b.paymentType === 'online' && (b.paymentStatus ?? 'unpaid') === 'unpaid'))
  const stateFor = (i: number) =>
    LIVE
      ? awaitingPayment ? (i === 0 ? 'active' : 'pending') : i <= stage ? 'done' : i === stage + 1 && !cancelled ? 'active' : 'pending'
      : stageState(i, stage, finished)
  const collected = LIVE && stage >= 2
  const onTheWay = LIVE && stage === 1 && /on the way|collecting/i.test(b.statusLabel ?? '')
  const HeroIcon = cancelled ? XCircle : finished ? FileCheck : collected ? FlaskConical : onTheWay ? Truck : b.method === 'Lab Visit' ? Building2 : Home
  const tech = b.technician.name
  const initials = tech.split(' ').filter(Boolean).map((p) => p[0]).join('').toUpperCase()
  /* Seeded previews show the banner regardless, as the blueprint does. Live: only for tests that need fasting. */
  const needsFastingReminder = !cancelled && !finished && !collected && (needsFasting(test.fasting) || (!LIVE && b.fixedStage !== undefined))
  const paidOnline = !LIVE || b.paymentType === 'online'
  // Live: what the server says was paid; an online booking whose payment never completed isn't "Paid online".
  const paid = !LIVE || ['paid', 'partially_refunded', 'refunded', 'waived'].includes(b.paymentStatus ?? (b.paymentType === 'online' && !b.paymentRequired ? 'paid' : 'unpaid'))
  const unpaidOnline = LIVE && b.paymentType === 'online' && !b.paymentRequired && !paid
  const canCancel = LIVE ? Boolean(b.canCancel) : !cancelled && !finished
  // Live: what cancelling refunds comes from the server (cash collected at the door included), not from the payment type.
  const [refund, setRefund] = React.useState<number | null>(null)
  const [quoteFailed, setQuoteFailed] = React.useState(false)
  const [cancelling, setCancelling] = React.useState(false)
  React.useEffect(() => {
    if (!LIVE || !confirming || !code) return
    let live = true
    api
      .get<{ cancelRefund?: number | string | null; paymentStatus?: string; bill?: { total: number | string } }>(`patient/diagnostics/bookings/${encodeURIComponent(code)}`)
      .then((v) => {
        if (!live) return
        const quoted = v.cancelRefund ?? (v.paymentStatus === 'paid' || v.paymentStatus === 'partially_refunded' ? v.bill?.total : 0)
        setRefund(Number(quoted ?? 0) || 0)
      })
      .catch(() => {
        if (!live) return
        setRefund(null)
        setQuoteFailed(true)
      })
    return () => {
      live = false
    }
  }, [confirming, code])
  const refundText = (amount: number) => (b.paymentType === 'cash' ? `${rupee(amount)} you paid in cash will be refunded. Our team will contact you to return it.` : `${rupee(amount)} will be refunded to the original payment method within ${REFUND_DAYS}.`)
  const reportCode = b.reportCodes?.[0]
  // Several people tested on one booking: each has a report, so open the list of them.
  const openReport = () =>
    LIVE && (b.reportCodes?.length ?? 0) > 1 ? nav.navigate('lab-reports') : nav.navigate('lab-report', { params: { id: reportCode ?? b.id } })
  const cancelBooking = async () => {
    if (cancelling) return
    setCancelling(true)
    try {
      await useOrders.getState().cancelDiagnostic(b.id)
    } catch (e) {
      setCancelling(false)
      setConfirming(false)
      showToast(errorMessage(e, 'We could not cancel this booking. Please try again.'), 'critical')
      return
    }
    if (LIVE) {
      void syncOne('payments').catch(() => undefined)
      // Its collection window has room again.
      void queryClient.invalidateQueries({ queryKey: ['lab-slot-days'] })
    } else usePayments.getState().markRefunded(b.id)
    showToast('Booking cancelled', 'success', (LIVE ? (refund ?? 0) > 0 : paidOnline) ? 'Your refund is on its way' : undefined)
    nav.navigate('orders-home', { tab: 'orders' })
  }
  const steps: TimelineStep[] = [
    { title: DIAGNOSTIC_STAGES[0], time: b.stageTimes?.[0], body: `${lab.name} · ${b.method}`, state: stateFor(0) },
    {
      title: DIAGNOSTIC_STAGES[1],
      time: b.stageTimes?.[1],
      body: tech ? `${tech} will collect your sample` : b.method === 'Lab Visit' ? 'The lab collects your sample when you visit' : 'A technician will be assigned before your slot',
      state: stateFor(1),
    },
    {
      title: DIAGNOSTIC_STAGES[2],
      time: b.stageTimes?.[2],
      body: collected
        ? b.method === 'Lab Visit'
          ? 'Collected at the lab'
          : `Collected by ${tech || 'the technician'}`
        : onTheWay
          ? `${tech || 'Your technician'} is on the way · ${b.date}, ${b.slot}`
          : `Scheduled for ${b.date}, ${b.slot}`,
      state: stateFor(2),
    },
    {
      title: DIAGNOSTIC_STAGES[3],
      time: b.stageTimes?.[3],
      body: LIVE && stage === 2 ? 'Your sample is on its way to the lab for analysis' : 'Analysis and pathologist review',
      state: stateFor(3),
    },
    {
      title: DIAGNOSTIC_STAGES[4],
      time: b.stageTimes?.[4],
      body: finished ? 'Your report is ready to view' : LIVE ? 'We’ll tell you when your report is ready' : 'Expected within 12 hours of collection',
      state: stateFor(4),
      // Live: "Check status" only once the lab has opened a report to check (this screen already tracks the rest).
      meta: finished || !LIVE || reportCode ? (
        <Btn
          onPress={() => (finished ? openReport() : nav.navigate('st-report-pending', LIVE ? { params: { id: reportCode } } : undefined))}
          className="tap text-body-sm font-bold text-brand-600"
        >
          {finished ? 'View report →' : 'Check status →'}
        </Btn>
      ) : undefined,
    },
  ]

  // Live: not loaded yet (or it couldn't be): never the blank placeholder booking.
  if (LIVE && !b.id) {
    return (
      <Screen background="bg-canvas">
        <ScreenHeader title="Track booking" subtitle={code} />
        {loadError ? (
          <Div className="px-5">
            <ApiErrorBody error={loadError} onRetry={() => setAttempt((n) => n + 1)} />
          </Div>
        ) : (
          <Div className="gap-4 px-5 pt-4" testID="lab-booking-loading">
            <Skeleton className="h-[120px] w-full" rounded={20} />
            <Skeleton className="h-[220px] w-full" rounded={16} />
          </Div>
        )}
      </Screen>
    )
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Track booking" subtitle={b.id} />

      <Div className="flex-1 gap-4 px-5 pb-[112px] pt-4">
        {LIVE && b.paymentRequired && <PayNowCard code={b.id} amount={b.amount} holdExpiresAt={b.holdExpiresAt} what="booking" />}
        {/* Live: a missed window, or a sample to collect again, says so plainly (the server's facts). */}
        {LIVE && b.recollection && (
          <Banner
            tone="caution"
            icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title={`A new sample is needed${b.recollection.people.length ? ` for ${b.recollection.people.join(', ')}` : ''}`}
            body={`${b.recollection.reason ? `${b.recollection.reason}. ` : ''}New collection: ${b.recollection.when}. There’s no extra charge.`}
          />
        )}
        {LIVE && b.missed && !cancelled && !b.recollection && (
          <Banner
            tone="caution"
            icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title="The collection window was missed"
            body={b.canReschedule ? 'Choose a new time and we’ll collect then.' : 'Our team will contact you to arrange a new time.'}
            action={b.canReschedule ? 'Choose a new time' : undefined}
            onAction={b.canReschedule ? () => setMoving(true) : undefined}
          />
        )}
        {moving && <LabRescheduleSheet booking={b} onClose={() => setMoving(false)} />}
        {/* Hero: where the booking is now, with a labelled five-step tracker. */}
        <Div className="relative overflow-hidden rounded-card bg-gradient-to-br from-brand-600 to-brand-900 p-5 shadow-card">
          <Span className="pointer-events-none absolute -right-10 -top-12 h-[150px] w-[150px] rounded-full bg-white/10" />
          <Span className="pointer-events-none absolute -bottom-14 -left-8 h-[120px] w-[120px] rounded-full bg-white/5" />
          <Div className="flex-row items-center gap-3.5">
            <Span className="flex-col h-[52px] w-[52px] shrink-0 items-center justify-center rounded-[16px] bg-white/20 ring-1 ring-inset ring-white/25">
              <HeroIcon className="h-[24px] w-[24px] text-white" strokeWidth={2.1} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-[11px] font-bold uppercase tracking-[.1em] text-white/60">{cancelled ? 'Cancelled' : LIVE && b.statusLabel ? b.statusLabel : STAGE_CAPTION[stage]}</P>
              <P className="mt-0.5 text-title-md text-white">
                {cancelled ? 'Booking cancelled' : finished && LIVE ? 'Your report is ready' : collected ? 'Sample collected' : onTheWay ? 'Technician on the way' : `Collection on ${b.date}`}
              </P>
              <P className="mt-0.5 text-body-sm text-white/70">
                {cancelled
                  ? [b.date, b.slot].filter(Boolean).join(' · ')
                  : finished && LIVE
                    ? 'Open it below, and share it with your doctor'
                    : collected
                      ? `${b.stageTimes?.[2] ? `${b.stageTimes[2]} · ` : ''}${LIVE ? 'we’ll tell you when your report is ready' : 'report expected within 12 hours'}`
                      : [b.slot, tech].filter(Boolean).join(' · ')}
              </P>
            </Div>
          </Div>

          {!cancelled && (
            <Div className="mt-5 flex-row items-start">
              {TRACK_STEPS.map((label, i) => {
                const st = stateFor(i)
                return (
                  <Div key={label} className="flex-1 items-center">
                    <Div className="w-full flex-row items-center">
                      <Span className={`h-[2px] flex-1 ${i === 0 ? 'bg-transparent' : st !== 'pending' ? 'bg-white/80' : 'bg-white/25'}`} />
                      <Span
                        className={`flex-col h-[22px] w-[22px] items-center justify-center rounded-full ${
                          st === 'done' ? 'bg-white' : st === 'active' ? 'bg-white/25 ring-2 ring-white' : 'bg-white/15'
                        }`}
                      >
                        {st === 'done' ? <Check className="h-[12px] w-[12px] text-brand-700" strokeWidth={3.4} /> : <Span className={`h-[6px] w-[6px] rounded-full ${st === 'active' ? 'bg-white' : 'bg-white/40'}`} />}
                      </Span>
                      <Span className={`h-[2px] flex-1 ${i === TRACK_STEPS.length - 1 ? 'bg-transparent' : stateFor(i + 1) !== 'pending' ? 'bg-white/80' : 'bg-white/25'}`} />
                    </Div>
                    <P className={`mt-1.5 text-center text-[10.5px] leading-[13px] ${st === 'pending' ? 'text-white/45' : 'font-semibold text-white'}`}>{label}</P>
                  </Div>
                )
              })}
            </Div>
          )}

          <Div className="mt-4 flex-row flex-wrap gap-2">
            <Span className="flex-row items-center gap-1.5 rounded-chip bg-white/15 px-3 py-1.5">
              <CalendarDays className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} />
              <Span className="text-caption font-semibold text-white">{[b.date, b.slot].filter(Boolean).join(' · ')}</Span>
            </Span>
            <Span className="flex-row items-center gap-1.5 rounded-chip bg-white/15 px-3 py-1.5">
              {b.method === 'Lab Visit' ? <Building2 className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} /> : <Home className="h-[13px] w-[13px] text-white/85" strokeWidth={2.2} />}
              <Span className="text-caption font-semibold text-white">{b.method === 'Lab Visit' ? 'Lab visit' : 'Home collection'}</Span>
            </Span>
          </Div>
        </Div>

        {/* Who is coming: their own card, with where they are in the visit. */}
        {tech && !cancelled && b.method !== 'Lab Visit' ? (
          <Card elevation="tile">
            <Div className="flex-row items-center gap-3.5">
              <Span className="flex-col h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700">
                <Span className="text-body font-bold text-white">{initials}</Span>
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="truncate text-title-sm text-ink-900">{tech}</P>
                <P className="text-caption text-ink-500">Your phlebotomist</P>
                <P className="text-caption tabular-nums text-ink-400">ID {b.technician.id}</P>
              </Div>
              <Span className={`rounded-chip px-2.5 py-1 text-caption font-bold ${collected ? 'bg-vital-50 text-vital-700' : onTheWay ? 'bg-caution-50 text-caution-700' : 'bg-brand-50 text-brand-700'}`}>
                {collected ? 'Collected' : onTheWay ? 'On the way' : 'Assigned'}
              </Span>
              {!LIVE && (
                <IconButton size={36} tone="brand" label="Call technician" onClick={() => showToast(`Calling ${b.technician.name}`, 'info', b.technician.mobile)}>
                  <Phone className="h-[15px] w-[15px]" strokeWidth={2.3} />
                </IconButton>
              )}
            </Div>
          </Card>
        ) : null}

        {/* The code the technician asks for at the door: big, near the top, until the sample is taken. */}
        {!cancelled && !finished && b.codeLocked ? (
          <Card elevation="tile" className="ring-1 ring-inset ring-caution-200">
            <Div className="flex-row items-start gap-3">
              <Lock className="mt-[2px] h-[18px] w-[18px] shrink-0 text-caution-700" strokeWidth={2.2} />
              <Div className="min-w-0 flex-1">
                <P className="text-title-sm text-ink-900">Collection code locked</P>
                <P className="mt-1 text-body-sm leading-[19px] text-ink-600">Too many wrong codes were entered. Our operations team will issue a new code; it appears here as soon as they do.</P>
              </Div>
            </Div>
          </Card>
        ) : !cancelled && !finished && b.collectionCode ? (
          <CollectionCodeCard code={b.collectionCode} onTheWay={onTheWay} />
        ) : null}

        {needsFastingReminder && (
          <Banner
            tone="caution"
            icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
            title={LIVE ? `Fast for ${test.fasting} before your collection` : 'Fasting required from 9:00 PM tonight'}
            body={LIVE ? `Your collection is on ${b.date}, ${b.slot}. Water is permitted. Avoid tea, coffee and medication until the sample is drawn.` : 'Water is permitted. Avoid tea, coffee and medication until the sample is drawn.'}
          />
        )}

        {finished && !cancelled && (
          <Button onClick={openReport} icon={<FileCheck className="h-[18px] w-[18px]" strokeWidth={2.2} />}>
            {LIVE && (b.reportCodes?.length ?? 0) > 1 ? 'View reports' : 'View report'}
          </Button>
        )}

        <Card elevation="tile">
          <P className="mb-3.5 text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Progress</P>
          <Timeline steps={steps} />
        </Card>

        <Card elevation="tile">
          <P className="mb-1 text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Booking details</P>
          {[
            { Icon: FlaskConical, label: (b.testNames?.length ?? 0) > 1 ? 'Tests' : 'Test', value: b.testNames?.length ? b.testNames.join(', ') : test.short },
            { Icon: Building2, label: 'Lab', value: b.labName ?? lab.name },
            { Icon: MapPin, label: b.method === 'Lab Visit' ? 'Lab address' : 'Collection address', value: b.address },
          ].map((row) => (
            <Div key={row.label} className="flex-row items-start gap-3 border-b border-ink-100 py-3">
              <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-ink-50">
                <row.Icon className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.1} />
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="text-caption text-ink-400">{row.label}</P>
                <P className="mt-0.5 text-body-sm font-semibold leading-[19px] text-ink-900">{row.value}</P>
              </Div>
            </Div>
          ))}
          <Div className="flex-row items-center gap-3 pt-3">
            <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-ink-50">
              {paidOnline ? <CreditCard className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.1} /> : <Banknote className="h-[16px] w-[16px] text-ink-500" strokeWidth={2.1} />}
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-caption text-ink-400">{LIVE && b.paymentRequired ? 'To pay' : unpaidOnline ? 'Amount' : paidOnline || (LIVE && paid) ? 'Amount paid' : collected || finished ? 'Amount' : 'Pay at collection'}</P>
              <P className="mt-0.5 text-title-sm tabular-nums text-ink-900">{rupee(b.amount)}</P>
            </Div>
            <Span className={`rounded-chip px-2.5 py-1 text-caption font-bold ${paid && !(LIVE && b.paymentRequired) ? 'bg-vital-50 text-vital-700' : 'bg-caution-50 text-caution-700'}`}>
              {LIVE && b.paymentRequired
                ? 'Awaiting payment'
                : LIVE && b.paymentStatus === 'waived'
                  ? 'Nothing to pay'
                  : LIVE && b.paymentStatus === 'refunded'
                  ? 'Refunded'
                  : unpaidOnline
                    ? 'Not paid'
                    : paidOnline
                      ? cancelled && LIVE ? 'Online' : 'Paid online'
                      : LIVE && paid
                        ? 'Paid at collection'
                        : 'Cash / UPI at door'}
            </Span>
          </Div>
          {/* Cash for a person added at the door; the bill above doesn't include it. */}
          {LIVE && b.bill?.cashDue && (!cancelled || b.bill.cashDueCollected) ? (
            <Div className="mt-3 flex-row items-center justify-between gap-3 rounded-tile bg-caution-50 p-3">
              <Div className="min-w-0 flex-1">
                <P className="text-caption text-ink-500">Added at the visit</P>
                <P className="mt-0.5 text-title-sm tabular-nums text-ink-900">{rupee(b.bill.cashDue)}</P>
              </Div>
              <Span className={`text-caption font-bold ${b.bill.cashDueCollected ? 'text-vital-700' : 'text-caution-700'}`}>{b.bill.cashDueCollected ? 'Paid at collection' : `Pay the technician${b.bill.cashDueOutstanding ? ` ${rupee(b.bill.cashDueOutstanding)}` : ''}`}</Span>
            </Div>
          ) : null}
          {LIVE && cancelled && (b.refunded ?? 0) > 0 && (
            <P className="mt-3 text-body-sm leading-[19px] text-ink-600">
              {b.paymentType === 'cash' ? `${rupee(b.refunded!)} you paid in cash is being returned. Our team will contact you.` : `${rupee(b.refunded!)} refunded to the original payment method. It can take ${REFUND_DAYS} to show.`}
            </P>
          )}
          <P className="mt-3 text-caption tabular-nums text-ink-400">Booking ID {b.id}</P>
        </Card>

        <Btn onPress={() => nav.navigate('help')} accessibilityLabel="Get help with this booking" className="tap flex-row items-center gap-3 rounded-card bg-white px-4 py-3.5 shadow-tile">
          <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-brand-50">
            <LifeBuoy className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.2} />
          </Span>
          <Div className="min-w-0 flex-1 items-start">
            <P className="text-left text-body-sm font-bold text-ink-900">Need help with this booking?</P>
            <P className="text-left text-caption text-ink-500">Chat or call KDC+ support</P>
          </Div>
          <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
        </Btn>

        {LIVE && b.canReschedule && !b.missed && !cancelled && (
          <Button variant="secondary" onClick={() => setMoving(true)} icon={<CalendarDays className="h-[16px] w-[16px]" strokeWidth={2.2} />}>
            Reschedule collection
          </Button>
        )}

        {canCancel && (
          <Button variant="tertiary" className="!text-critical-600" onClick={() => setConfirming(true)} icon={<XCircle className="h-[16px] w-[16px] text-critical-600" strokeWidth={2.2} />}>
            Cancel booking
          </Button>
        )}
      </Div>

      {confirming && (
        <Modal
          tone="critical"
          icon={<AlertTriangle className="h-[26px] w-[26px]" strokeWidth={2} />}
          title="Cancel this collection?"
          onClose={() => setConfirming(false)}
          body={
            LIVE
              ? `${tech ? `${tech} is assigned for ${b.date}. ` : ''}${refund === null ? (quoteFailed ? 'We couldn’t check the refund just now. Anything you paid is refunded under the cancellation policy.' : 'Checking what will be refunded…') : refund > 0 ? refundText(refund) : 'Nothing has been charged.'}`
              : `${b.technician.name} is already assigned for ${b.date}. ${rupee(b.amount)} will be refunded to the original payment method within ${REFUND_DAYS}.`
          }
          actions={
            <>
              <Button variant="danger" loading={cancelling} onClick={cancelBooking}>
                Yes, cancel booking
              </Button>
              <Button variant="tertiary" onClick={() => setConfirming(false)}>
                Keep my booking
              </Button>
            </>
          }
        />
      )}

      <BottomNav active="orders" />
    </Screen>
  )
}

/* ================================================= 43 — Lab report ======== */

/**
 * A lab issues a document, not a data feed. This screen shows the file the lab
 * actually sent — paged, zoomable, downloadable, forwardable — rather than
 * re-typesetting values the app cannot be certain it parsed correctly.
 */
export function LabReportScreen() {
  return LIVE ? <LiveLabReportScreen /> : <DemoLabReportScreen />
}

/** Result value ink by flag: critical is the strongest tone; an unknown flag stays neutral (never "normal" green). */
const FLAG_TONE: Record<LabFlagKind, string> = {
  normal: 'text-vital-700',
  borderline: 'text-caution-700',
  low: 'text-critical-600',
  high: 'text-critical-600',
  critical: 'text-critical-700',
  unknown: 'text-ink-900',
}

/**
 * Live: the report as the lab published it on KDC+: its results, the pathologist's summary and
 * any doctor's review, and the lab's signed document (opened through flows/files.ts).
 */
function LiveLabReportScreen() {
  const nav = useNav()
  const bookings = useOrders((s) => s.diagnostics)
  const param: string = nav.params.id ?? ''
  // Opened from an order: the booking's (first) report.
  const code = bookings.find((b) => b.id === param)?.reportCodes?.[0] ?? param
  const summary = useCatalog((s) => s.labReports.find((x) => x.id === code))
  const detail = useReportDetails((s) => s.byCode[code])
  const query = useQuery({ queryKey: ['lab-report', code], queryFn: () => loadReport(code), enabled: Boolean(code) })
  const ready = (detail?.status ?? summary?.status) === 'ready'
  const opening = useFileViewer((s) => s.opening)
  const openReportFile = (fileId: number) => void openFileOrToast(filePaths.labReport(code, fileId), `${code}.pdf`, 'We couldn’t open the report. Please try again.')

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader title="Lab report" subtitle={code} />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        {!detail && query.isPending && <Skeleton className="h-[160px] w-full" rounded={20} />}
        {!detail && query.isError && <NoResultsBody body={errorMessage(query.error, 'We could not load this report.')} />}
        {detail && (
          <>
            <Card elevation="tile" padded={false}>
              <Div className="flex-row items-start gap-3.5 p-4">
                <Span className="flex-col h-[42px] w-[42px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
                  <FlaskConical className="h-[19px] w-[19px] text-brand-600" strokeWidth={2} />
                </Span>
                <Div className="min-w-0 flex-1">
                  <P className="text-title-sm leading-[21px] text-ink-900">{detail.name}</P>
                  {detail.person ? <P className="mt-0.5 text-body-sm font-semibold text-ink-800">For {detail.person}</P> : null}
                  <P className="mt-0.5 text-body-sm text-ink-500">{[detail.lab, detail.branch].filter(Boolean).join(' · ')}</P>
                </Div>
                <StatusBadge tone={ready ? 'success' : 'neutral'} dot={ready}>
                  {ready ? 'Ready' : 'Processing'}
                </StatusBadge>
              </Div>
              <Div className=" grid-cols-2 divide-x divide-ink-100 border-t border-ink-100">
                <Div className="px-4 py-3">
                  <P className="text-caption text-ink-400">Sample collected</P>
                  <P className="mt-0.5 text-body-sm font-semibold text-ink-900">{detail.collectedAt ? `${atDay(detail.collectedAt)}` : '—'}</P>
                </Div>
                <Div className="px-4 py-3">
                  <P className="text-caption text-ink-400">Reported</P>
                  <P className="mt-0.5 text-body-sm font-semibold text-ink-900">{detail.reportedAt ? `${atDay(detail.reportedAt)}` : '—'}</P>
                </Div>
              </Div>
            </Card>

            {hasCriticalResult(detail.results) && (
              <Banner
                tone="critical"
                icon={<AlertTriangle className="h-[16px] w-[16px]" strokeWidth={2.2} />}
                title="A result is at a critical level"
                body="Please contact your doctor today. If you feel unwell, get emergency care now."
              />
            )}

            {detail.results.length > 0 && (
              <Card elevation="tile">
                <P className="mb-2 text-title-sm text-ink-900">Results</P>
                {detail.results.map((x, i) => {
                  const flag = labFlag(x.flag)
                  return (
                    <Div key={`${x.name}-${i}`} className={`flex-row items-start gap-3 py-2 ${i ? 'border-t border-ink-100' : ''}`}>
                      <Div className="min-w-0 flex-1">
                        <P className="text-body-sm font-semibold text-ink-900">{x.name}</P>
                        {x.range && <P className="text-caption text-ink-400">Range {x.range}</P>}
                      </Div>
                      <Div className="shrink-0 items-end">
                        <P className={`text-body-sm font-bold ${FLAG_TONE[flag.kind]}`}>
                          {x.value} {x.unit ?? ''}
                        </P>
                        {flag.kind === 'critical' ? (
                          <Span className="mt-0.5 rounded-full bg-critical-600 px-2 py-[1px] text-caption font-bold text-white">{flag.label}</Span>
                        ) : (
                          flag.label && <P className={`text-caption ${flag.kind === 'unknown' ? 'text-ink-400' : FLAG_TONE[flag.kind]}`}>{flag.label}</P>
                        )}
                      </Div>
                    </Div>
                  )
                })}
              </Card>
            )}

            {(detail.summary || detail.pathologist) && (
              <Card elevation="tile">
                {detail.summary && <P className="text-body-sm leading-[20px] text-ink-700">{detail.summary}</P>}
                {detail.pathologist && <P className="mt-2 text-caption text-ink-400">Reported by {detail.pathologist}</P>}
                {detail.nabl && <P className="text-caption text-ink-400">{detail.nabl}</P>}
              </Card>
            )}

            {detail.reviews.map((rv) => (
              <Banner
                key={`${rv.doctor.code}-${rv.reviewedAt}`}
                tone="brand"
                icon={<ShieldCheck className="h-[16px] w-[16px]" strokeWidth={2.2} />}
                title={`Reviewed by ${rv.doctor.name}`}
                body={rv.note ?? ''}
              />
            ))}

            {detail.files.length > 0 && (
              <Div>
                <SectionHeader title="Report document" className="!px-0 pb-2.5" />
                <Card elevation="tile" padded={false} className="overflow-hidden">
                  {detail.files.map((f, i, arr) => (
                    <Btn
                      key={f.fileId}
                      onPress={() => openReportFile(f.fileId)}
                      disabled={Boolean(opening)}
                      className={`tap flex-row w-full items-center gap-3.5 px-4 py-3.5 text-left ${i < arr.length - 1 ? 'border-b-[0.5px] border-ink-900/10' : ''}`}
                    >
                      <FileText className="h-[17px] w-[17px] text-critical-600" strokeWidth={2.1} />
                      <Span className="min-w-0 flex-1 text-body-lg font-semibold text-ink-900">
                        {f.primary ? 'Signed report' : 'Attachment'} · {f.pages} {f.pages === 1 ? 'page' : 'pages'}
                      </Span>
                      <Span className="shrink-0 text-caption font-semibold text-brand-600">{opening === filePaths.labReport(code, f.fileId) ? 'Opening…' : 'Open'}</Span>
                    </Btn>
                  ))}
                </Card>
              </Div>
            )}
          </>
        )}
      </Div>

      <StickyBar>
        <Button onClick={() => nav.navigate('doctor-list', { tab: 'doctors' })}>Consult a doctor</Button>
      </StickyBar>
    </Screen>
  )
}

/** "5 Oct 2026, 7:20 AM" (IST) for a server timestamp. */
const atDay = (at: string) => {
  const { date, time } = istParts(at)
  return `${date.day} ${MONTH_NAMES[date.month].slice(0, 3)} ${date.year}, ${time}`
}

function DemoLabReportScreen() {
  const nav = useNav()
  const r = labReport
  const reports = useCatalog((s) => s.labReports)
  const report = reports.find((x) => x.id === nav.params.id)
  const [page, setPage] = React.useState<1 | 2 | 3>(1)
  const [fullScreen, setFullScreen] = React.useState(false)
  const download = (name: string) => showToast('Saved to Files', 'success', name)
  const share = () => showToast('Report link copied', 'success', r.id)
  const pdf = r.files[0]
  /* The preview keeps the blueprint's phone-width page, as the design shows it. */
  const scale = (Math.min(DEVICE.width, 402) - 40) / PAGE_W
  const thumb = 92 / PAGE_W

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <ScreenHeader
        title="Lab report"
        subtitle={report?.id ?? r.id}
        right={
          <>
            {/* Demo only: there's no report sharing link on the server yet (Download gives the PDF). */}
            {!LIVE && (
              <IconButton size={36} label="Share" onClick={share}>
                <Share2 className="h-[16px] w-[16px] text-ink-700" strokeWidth={2.2} />
              </IconButton>
            )}
            <IconButton size={36} label="Download" onClick={() => download(pdf.name)}>
              <Download className="h-[16px] w-[16px] text-ink-700" strokeWidth={2.2} />
            </IconButton>
          </>
        }
      />

      <Div className="flex-1 gap-3 px-5 pb-[130px] pt-4">
        {/* What this is */}
        <Card elevation="tile" padded={false}>
          <Div className="flex-row items-start gap-3.5 p-4">
            <Span className="flex-col h-[42px] w-[42px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
              <FlaskConical className="h-[19px] w-[19px] text-brand-600" strokeWidth={2} />
            </Span>
            <Div className="min-w-0 flex-1">
              <P className="text-title-sm leading-[21px] text-ink-900">{report?.name ?? r.test}</P>
              <P className="mt-0.5 text-body-sm text-ink-500">
                {report?.lab ?? r.lab} · {r.branch.split(',')[0]}
              </P>
            </Div>
            <StatusBadge tone="success" dot>
              Ready
            </StatusBadge>
          </Div>
          <Div className=" grid-cols-2 divide-x divide-ink-100 border-t border-ink-100">
            <Div className="px-4 py-3">
              <P className="text-caption text-ink-400">Sample collected</P>
              <P className="mt-0.5 text-body-sm font-semibold text-ink-900">{r.collected}</P>
            </Div>
            <Div className="px-4 py-3">
              <P className="text-caption text-ink-400">Reported</P>
              <P className="mt-0.5 text-body-sm font-semibold text-ink-900">{r.reported}</P>
            </Div>
          </Div>
        </Card>

        {/* The document itself */}
        <Div>
          <SectionHeader
            title="Report document"
            subtitle={`${pdf.pages} pages · ${pdf.size}`}
            className="!px-0 pb-2.5"
          />

          {/* Viewer chrome sits beside the page, never on top of it — nothing the
              lab printed should be hidden behind an app control. */}
          <Div className="overflow-hidden rounded-tile bg-white shadow-card border border-ink-100">
            <Div className="relative overflow-hidden" style={{ height: PAGE_H * scale }}>
              <Div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                <ReportPage page={page} />
              </Div>
            </Div>

            <Div className="flex-row items-center gap-2 border-t border-ink-100 bg-ink-50/70 px-3 py-2">
              <Span className="text-caption font-semibold tabular-nums text-ink-600">Page {page} of {pdf.pages}</Span>
              <Span className="flex-row items-center gap-1 text-caption text-ink-400">
                <ZoomIn className="h-[12px] w-[12px]" strokeWidth={2.2} />
                Pinch to zoom
              </Span>
              <Btn
                onPress={() => setFullScreen(true)}
                className="tap ml-auto flex-row items-center gap-1.5 rounded-chip bg-ink-900 px-2.5 py-1.5"
              >
                <Maximize2 className="h-[12px] w-[12px] text-white" strokeWidth={2.4} />
                <Span className="text-caption font-semibold text-white">Full screen</Span>
              </Btn>
            </Div>
          </Div>

          {/* Pages */}
          <Div className="mt-3">
            <HScroll gap={10} padX={0}>
              {([1, 2, 3] as const).map((n) => (
                <Btn
                  key={n}
                  onPress={() => setPage(n)}
                  className={`tap relative shrink-0 overflow-hidden rounded-[8px] bg-white  ${
                    n === page ? 'border-[1.5px] border-brand-600' : 'border border-ink-200'
                  }`}
                  style={{ width: 92, height: PAGE_H * thumb, justifyContent: 'flex-start' }}
                >
                  <Div style={{ transform: `scale(${thumb})`, transformOrigin: 'top left' }}>
                    <ReportPage page={n} />
                  </Div>
                  <Span className="absolute inset-x-0 bottom-0 bg-ink-900/70 py-[2px] text-center text-[9px] font-bold text-white">
                    {n}
                  </Span>
                </Btn>
              ))}
            </HScroll>
          </Div>
        </Div>

        {/* Everything the lab sent */}
        <Div>
          <SectionHeader title="Files" className="!px-0 pb-2.5" />
          <Card elevation="tile" padded={false} className="overflow-hidden">
            {r.files.map((f, i, arr) => (
              <Btn
                key={f.id}
                onPress={() => download(f.name)}
                className={`tap flex-row w-full items-center gap-3.5 px-4 py-3.5 text-left ${
                  i < arr.length - 1 ? 'border-b-[0.5px] border-ink-900/10' : ''
                }`}
              >
                <Span
                  className={`flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] ${
                    f.kind === 'pdf' ? 'bg-critical-50' : 'bg-ink-50'
                  }`}
                >
                  {f.kind === 'pdf' ? (
                    <FileText className="h-[17px] w-[17px] text-critical-600" strokeWidth={2.1} />
                  ) : (
                    <ImageIcon className="h-[17px] w-[17px] text-ink-500" strokeWidth={2.1} />
                  )}
                </Span>
                <Span className="min-w-0 flex-1">
                  <Span className="block truncate text-body-lg font-semibold text-ink-900">{f.name}</Span>
                  <Span className="block truncate text-caption uppercase tracking-[.04em] text-ink-400">
                    {f.kind} · {f.pages} {f.pages === 1 ? 'page' : 'pages'} · {f.size}
                  </Span>
                </Span>
                <Download className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.2} />
              </Btn>
            ))}
          </Card>
        </Div>

        <Div className="flex-row items-start gap-2.5 rounded-tile bg-brand-50 p-3.5">
          <ShieldCheck className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.2} />
          <P className="text-body-sm leading-[19px] text-brand-700">
            This is the original signed report from {r.lab}, stored unaltered. Share it with any doctor, inside KDC+ or
            outside it.
          </P>
        </Div>
      </Div>

      <StickyBar>
        <Div className="flex-row gap-2.5">
          <Button variant="tertiary" block={false} className="w-[54px] !px-0" aria-label="Download" onClick={() => download(pdf.name)}>
            <Download className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </Button>
          <Button className="flex-1" onClick={() => nav.navigate('doctor-list', { tab: 'doctors' })}>
            Share with Doctor
          </Button>
        </Div>
      </StickyBar>

      <NativeModal visible={fullScreen} animationType="slide" onRequestClose={() => setFullScreen(false)}>
        <Div className="flex-1 bg-ink-900" style={{ paddingTop: DEVICE.safeTop }}>
          <ScreenHeader embedded tone="dark" transparent title="Page" subtitle={`${page} of ${pdf.pages}`} onBack={() => setFullScreen(false)} />
          <ScrollView maximumZoomScale={3} minimumZoomScale={1} contentContainerStyle={{ alignItems: 'center' }}>
            <Div style={{ width: DEVICE.width, height: PAGE_H * (DEVICE.width / PAGE_W) }}>
              <Div style={{ transform: `scale(${DEVICE.width / PAGE_W})`, transformOrigin: 'top left' }}>
                <ReportPage page={page} />
              </Div>
            </Div>
          </ScrollView>
        </Div>
        <ToastHost />
      </NativeModal>
    </Screen>
  )
}

/* =============================================== 43a — Lab reports ======== */

/**
 * The collection behind "Lab Reports". Tapping a record class should land on
 * everything in it; a single report is a destination you choose from here.
 */
const REPORT_FILTERS: ReportFilter[] = ['All', 'Blood tests', 'Imaging', 'Needs attention', 'This year']

export function LabReportsScreen() {
  const nav = useNav()
  const labReports = useCatalog((s) => s.labReports)
  React.useEffect(() => {
    if (LIVE) void syncOne('reports').catch(() => undefined)
  }, [])
  const [text, setText] = React.useState('')
  const [filter, setFilter] = React.useState<ReportFilter>('All')
  const visible = searchReports(labReports, text, filter)
  const processing = visible.filter((r) => r.status === 'processing')
  const months = [...new Set(visible.map((r) => r.month))]

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <Div
        className="sticky z-30 bg-white"
        style={{ marginTop: -DEVICE.safeTop, paddingTop: DEVICE.safeTop, top: -DEVICE.safeTop }}
      >
        <ScreenHeader
          embedded
          title="Lab reports"
          subtitle={plural(labReports.length, 'report')}
          border={false}
          right={
            LIVE ? undefined : (
              <IconButton size={36} label="Share" onClick={() => showToast('Report list link copied')}>
                <Share2 className="h-[16px] w-[16px] text-ink-700" strokeWidth={2.2} />
              </IconButton>
            )
          }
        />
        <Div className="px-5 pb-3">
          <SearchInput placeholder="Search by test or lab" value={text} onChange={setText} />
        </Div>
        <Div className="pb-3">
          <HScroll gap={8}>
            {REPORT_FILTERS.map((f) => (
              <FilterChip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f}
              </FilterChip>
            ))}
          </HScroll>
        </Div>
      </Div>

      <Div className="flex-1 px-5 pb-[40px] pt-4">
        {processing.length > 0 && (
          <Div className="mb-4 flex-row items-start gap-3 rounded-tile bg-brand-50 p-3.5">
            <Clock className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.2} />
            <P className="text-body-sm leading-[19px] text-brand-700">
              <Span className="font-bold">{processing.length === 1 ? '1 report is' : `${processing.length} reports are`} still being prepared.</Span> We’ll notify you
              the moment {processing.length === 1 ? 'it is' : 'each is'} released.
            </P>
          </Div>
        )}

        {visible.length === 0 && (
          <NoResultsBody title={labReports.length ? undefined : 'No lab reports yet'} body={labReports.length ? 'No reports match this search. Try the test name or the lab.' : 'Reports from tests you book on KDC+ appear here once the lab releases them.'} />
        )}

        {months.map((m) => (
          <Div key={m} className="mb-5">
            <P className="mb-2.5 text-caption font-bold uppercase tracking-[.08em] text-ink-400">{m}</P>
            <Div className="gap-2.5">
              {visible
                .filter((r) => r.month === m)
                .map((r) => (
                  <Btn
                    key={r.id}
                    onPress={() =>
                      r.status === 'processing'
                        ? nav.navigate('st-report-pending', { params: { id: r.id } })
                        : nav.navigate('lab-report', { params: { id: r.id } })
                    }
                    className="tap flex-row w-full items-start gap-3.5 rounded-tile bg-white p-3.5 text-left shadow-tile"
                  >
                    <Span
                      className={`flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-tile ${
                        r.status === 'processing' ? 'bg-ink-50' : r.kind === 'imaging' ? 'bg-brand-50' : 'bg-vital-50'
                      }`}
                    >
                      {r.kind === 'imaging' ? (
                        <Scan
                          className={`h-[18px] w-[18px] ${r.status === 'processing' ? 'text-ink-400' : 'text-brand-600'}`}
                          strokeWidth={2}
                        />
                      ) : (
                        <FlaskConical
                          className={`h-[18px] w-[18px] ${r.status === 'processing' ? 'text-ink-400' : 'text-vital-600'}`}
                          strokeWidth={2}
                        />
                      )}
                    </Span>

                    <Div className="min-w-0 flex-1">
                      <Div className="flex-row items-start justify-between gap-2">
                        <P className="min-w-0 flex-1 text-body-lg font-semibold leading-[20px] text-ink-900">
                          {r.name}
                        </P>
                        <StatusBadge tone={r.status === 'processing' ? 'neutral' : 'success'} dot={r.status === 'ready'}>
                          {r.status === 'processing' ? 'Processing' : 'Ready'}
                        </StatusBadge>
                      </Div>
                      {r.person ? <P className="mt-0.5 truncate text-caption font-semibold text-ink-700">For {r.person}</P> : null}
                      <P className="mt-0.5 truncate text-caption text-ink-400">
                        {r.lab} · {r.date}
                      </P>

                      <Div className="mt-2 flex-row items-center gap-2.5">
                        {r.status === 'ready' ? (
                          <>
                            <Span className="flex-row items-center gap-1 text-caption text-ink-500">
                              <FileText className="h-[12px] w-[12px]" strokeWidth={2.2} />
                              PDF · {r.pages} {r.pages === 1 ? 'page' : 'pages'}
                            </Span>
                            {r.flagged > 0 && (
                              <Span className="flex-row items-center gap-1 text-caption font-semibold text-caution-700">
                                <AlertTriangle className="h-[12px] w-[12px]" strokeWidth={2.4} />
                                {r.flagged} {r.flagged === 1 ? 'value' : 'values'} to review
                              </Span>
                            )}
                          </>
                        ) : (
                          <Span className="text-caption text-ink-400">{LIVE ? 'We’ll notify you when it’s ready' : 'Expected today, 7:00 PM'}</Span>
                        )}
                      </Div>
                    </Div>
                  </Btn>
                ))}
            </Div>
          </Div>
        ))}

        <Div className="mt-6 flex-row items-start gap-2.5 rounded-tile bg-white p-3.5 shadow-tile">
          <ShieldCheck className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.2} />
          <P className="text-body-sm leading-[19px] text-ink-600">
            Reports booked through KDC+ arrive here automatically. You can also upload a report from an outside lab.
          </P>
        </Div>

        {/* Live: outside reports are added under Health records (documents), not here. */}
        {!LIVE && <Btn
          onPress={() => nav.navigate('rx-upload')}
          className="tap mt-2.5 flex-row w-full items-center justify-center gap-2 rounded-tile border border-dashed border-ink-200 bg-white/60 py-3.5 text-body font-semibold text-brand-600"
        >
          Upload a report
        </Btn>}
      </Div>
    </Screen>
  )
}
