import { Btn, Div, Img, P, Span } from '../components/primitives/index'
import React from 'react'
import { useIsFocused } from '@react-navigation/native'
import { Button } from '../components/ui/Button'
import {
  Bell,
  Video,
  Phone,
  Building2,
  Stethoscope,
  Pill,
  FlaskConical,
  FileText,
  ChevronRight,
  Sparkles,
  Activity,
  Droplet,
  HeartPulse,
  ArrowUpRight,
  Clock,
  Home as HomeIcon,
  Upload,
} from '../components/primitives/icons'
import { Screen } from '../components/ui/Screen'
import { Deferred } from '../components/ui/Deferred'
import { Logo } from '../components/ui/Logo'
import { SearchInput } from '../components/ui/Inputs'
import { Avatar, Card, SectionHeader, StatusBadge, MetaChip } from '../components/ui/Display'
import { BottomNav } from '../components/ui/Nav'
import { AppointmentCard, DoctorCard } from '../components/cards/index'
import { rupee } from '../domain/money'
import { isNearby, nearbyFirst } from '../domain/nearby'
import { planById } from '../mock-data/membership'
import { useNav } from '../navigation/navigation'
import { getDoctor, getLab, getTest, useCatalog } from '../store/catalog'
import { upcomingOf, useAppointments } from '../store/appointments'
import { useProfile } from '../store/profile'
import { diagnosticOrderById, useOrders } from '../store/orders'
import { membershipEntryScreen, totalSaved, useMembership } from '../store/membership'
import { useUnreadCount } from '../store/notifications'
import { useBooking } from '../store/booking'
import { useDiscovery } from '../store/discovery'
import { orderPrescription } from '../flows/prescriptions'
import { openDirections } from '../flows/directions'
import { StateBlock } from '../components/ui/Feedback'
import { LIVE } from '../services/config'
import { featureOn, modeOn, useAppConfig } from '../store/appConfig'
import { Linking } from 'react-native'
import { useBanners } from '../hooks/queries'
import { services } from '../services'
import { bannerTarget, type Banner } from '../services/content'
import { AssistantFab } from './assistant-card'

/** "Good morning / afternoon / evening" by the phone's clock (it said "Good morning" all day). */
export function greeting(now: Date = new Date()): string {
  const h = now.getHours()
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/* -------------------------------------------------- Admin banners */

/** Published home banners (Admin → Content). Nothing shows while loading, when there are none, or on failure. */
function HomeBanners() {
  const nav = useNav()
  const banners = useBanners('home_hero').data ?? []
  if (!banners.length) return null
  const open = (b: Banner) => {
    void services.content.bannerClicked(b.id).catch(() => {})
    const target = bannerTarget(b.link)
    if (target && 'url' in target) void Linking.openURL(target.url).catch(() => {})
    else if (target) nav.navigate(target.screen)
  }
  return (
    <Div className="mt-5 gap-2.5 px-5">
      {banners.slice(0, 3).map((b) => (
        <Btn key={b.id} onPress={() => open(b)} accessibilityLabel={b.title} className="tap flex-row items-center gap-3 overflow-hidden rounded-card bg-white p-3.5 shadow-tile">
          {b.imageUrl ? (
            <Img src={b.imageUrl} alt="" className="h-[48px] w-[48px] shrink-0 rounded-tile object-cover" />
          ) : (
            <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-tile bg-brand-50">
              <Sparkles className="h-[18px] w-[18px] text-brand-600" strokeWidth={2.2} />
            </Span>
          )}
          <Span className="min-w-0 flex-1">
            <Span className="block text-body font-bold text-ink-900">{b.title}</Span>
            {b.subtitle ? <Span className="mt-0.5 block text-caption leading-[16px] text-ink-500">{b.subtitle}</Span> : null}
          </Span>
          <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-400" />
        </Btn>
      ))}
    </Div>
  )
}

/* -------------------------------------------------- Consultation launcher */

const SERVICES = [
  {
    id: 'video' as const,
    label: 'Video consult',
    sub: 'See a doctor from home',
    cta: 'Book video',
    Icon: Video,
    card: 'bg-gradient-to-br from-brand-600 to-brand-800',
    tag: 'Popular',
    dark: true,
  },
  { id: 'audio' as const, label: 'Audio call', sub: 'Talk to a doctor', cta: 'Book call', Icon: Phone, card: 'bg-white', dark: false },
  { id: 'clinic' as const, label: 'Clinic visit', sub: 'Meet your doctor in person', cta: 'Book visit', Icon: Building2, card: 'bg-white', dark: false },
]

const QUICK = [
  { label: 'Doctors', sub: LIVE ? 'Verified doctors' : '540+ verified', Icon: Stethoscope, screen: 'doctor-search' },
  { label: 'Records', sub: 'All in one place', Icon: FileText, screen: 'records' },
  { label: 'Lab Reports', sub: 'Your results', Icon: Activity, screen: 'lab-reports', feature: 'diagnostics' },
  { label: 'Upload Rx', sub: 'Order from it', Icon: Upload, screen: 'rx-upload', feature: 'pharmacy' },
]

export function HomeScreen() {
  const nav = useNav()
  // Back on Home, a type picked here earlier no longer applies: a booking started elsewhere asks for it.
  const focused = useIsFocused()
  React.useEffect(() => {
    if (focused) useBooking.getState().clearPresetMode()
  }, [focused])
  const appointments = useAppointments((s) => s.items)
  const upcoming = upcomingOf(appointments)[0]
  // A consultation the doctor is running right now: the patient can rejoin it from the top of Home.
  const liveCall = appointments.find((a) => a.callLive && a.mode !== 'clinic')
  const prescription = useCatalog((s) => s.prescription)
  const doctors = useCatalog((s) => s.doctors)
  const rxDoctor = getDoctor(prescription.doctorId)
  const rxActive = useCatalog((s) => s.prescriptionHistory.find((p) => p.rxId === s.prescription.id)?.status === 'active')
  const patient = useProfile((s) => s.profile)
  const place = { city: patient.city, state: patient.state, area: patient.area }
  const topDoctors = nearbyFirst(doctors, place).slice(0, 4)
  const anyNearby = topDoctors.some((d) => isNearby(d, place))
  const unread = useUnreadCount()
  const diagnostics = useOrders((s) => s.diagnostics)
  /* Live: the patient's next active lab booking, if any. */
  // Live: still to be collected (not missed, not already collected), the soonest booked first.
  const todayIso = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10)
  const nextTest = LIVE
    ? diagnostics
        .filter((o) => o.status === 'active' && !o.missed && (o.fixedStage ?? 0) < 2 && (!o.slotDate || o.slotDate >= todayIso))
        .sort((a, b) => (a.slotDate ?? '').localeCompare(b.slotDate ?? ''))[0]
    : diagnosticOrderById(diagnostics, undefined)
  const membership = useMembership()
  const plan = planById(membership.planId)
  const saved = totalSaved(membership.ledger)
  const active = membership.status === 'active'
  // Live: entry points an admin has switched off are hidden (config/public features).
  const features = useAppConfig((s) => s.features)
  const modes = SERVICES.filter((s) => modeOn(s.id, features))
  const quick = QUICK.filter((q) => !q.feature || featureOn(q.feature, features))
  const membershipOn = featureOn('membership', features)
  const labOn = featureOn('diagnostics', features)
  const pharmacyOn = featureOn('pharmacy', features)
  const openDoctor = (id: string) => {
    useBooking.getState().selectDoctor(id)
    nav.navigate('doctor-profile')
  }

  return (
    <Screen background="bg-canvas" padBottom={false}>
      <Div className="pb-[112px]">
        {/* ---------------------------------------------------------- Header */}
        <Div className="bg-clinical pb-5">
          <Div className="flex-row items-center gap-3 px-5 pt-2">
            <Btn onPress={() => nav.navigate('profile', { tab: 'profile' })} className="tap">
              <Avatar src={patient.photo} name={patient.name} size={44} radius={15} />
            </Btn>
            <Div className="min-w-0 flex-1">
              <P className="text-caption font-medium text-ink-400">{greeting()}</P>
              <P className="truncate text-title-sm text-ink-900">{patient.name}</P>
            </Div>
            <Logo variant="wordmark" width={62} className="opacity-90" />
            <Btn
              onPress={() => nav.navigate('notifications')}
              className="tap relative flex-col h-[42px] w-[42px] items-center justify-center rounded-full bg-white shadow-tile"
            >
              <Bell className="h-[19px] w-[19px] text-ink-700" strokeWidth={2} />
              {unread > 0 && (
                <Span className="absolute right-[10px] top-[10px] h-[8px] w-[8px] rounded-full bg-critical-600 ring-2 ring-white" />
              )}
            </Btn>
          </Div>

          <Div className="mt-4 px-5">
            <SearchInput
              placeholder="Search doctors, specialties, tests…"
              readOnly
              onClick={() => nav.navigate('doctor-search', { tab: 'doctors' })}
              className="!bg-white shadow-tile"
            />
          </Div>
        </Div>

        {/* ------------------------------------------- Call in progress */}
        {liveCall && (
          <Div className="-mt-1 mb-5 px-5">
            <Btn
              onPress={() => nav.navigate('waiting-room', { params: { id: liveCall.id } })}
              accessibilityLabel={`Rejoin your consultation with ${getDoctor(liveCall.doctorId).name}`}
              className="tap flex-row items-center gap-3 rounded-card bg-vital-600 p-4 shadow-card"
            >
              <Span className="flex-col h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[14px] bg-white/20">
                {liveCall.mode === 'audio' ? <Phone className="h-[21px] w-[21px] text-white" strokeWidth={2.2} /> : <Video className="h-[21px] w-[21px] text-white" strokeWidth={2.2} />}
              </Span>
              <Div className="min-w-0 flex-1 items-start">
                <Div className="flex-row items-center gap-1.5">
                  <Span className="h-[7px] w-[7px] animate-pulse rounded-full bg-white" />
                  <P className="text-[11px] font-bold uppercase tracking-[.08em] text-white/85">Consultation in progress</P>
                </Div>
                <P className="mt-0.5 truncate text-left text-body-lg font-bold text-white">{getDoctor(liveCall.doctorId).name} is on the call</P>
              </Div>
              <Span className="shrink-0 rounded-chip bg-white px-3.5 py-2 text-body-sm font-bold text-vital-700">Rejoin</Span>
            </Btn>
          </Div>
        )}

        {/* ------------------------------------------ Consultation launcher */}
        <Div className="-mt-1 px-5">
          <P className="text-title-md text-ink-900">How can we help you today?</P>
          <P className="mt-1 text-body-sm text-ink-500">Choose how you would like to consult a doctor.</P>

          {/* One card per offered mode, side by side in equal columns (two modes: half and half). */}
          <Div className={`mt-3.5 items-stretch gap-2.5 grid-cols-${Math.min(Math.max(modes.length, 1), 3)}`}>
            {modes.map((s) => (
              <Btn
                key={s.id}
                accessibilityLabel={`${s.label}: ${s.sub}`}
                onPress={() => {
                  useBooking.getState().chooseMode(s.id)
                  nav.navigate('doctor-search', { tab: 'doctors' })
                }}
                className={`tap relative min-h-[164px] flex-col overflow-hidden rounded-card p-4 text-left ${s.card} ${s.dark ? 'shadow-card' : 'border border-ink-100 shadow-tile'}`}
              >
                <Span className={`pointer-events-none absolute -right-8 -top-8 h-[104px] w-[104px] rounded-full ${s.dark ? 'bg-white/10' : 'bg-brand-50'}`} />
                <Span className={`pointer-events-none absolute -bottom-10 -left-6 h-[84px] w-[84px] rounded-full ${s.dark ? 'bg-white/5' : 'bg-brand-50/60'}`} />
                <Div className="flex-row items-start justify-between">
                  <Span className={`flex-col h-[44px] w-[44px] items-center justify-center rounded-[13px] ${s.dark ? 'bg-white/20' : 'bg-gradient-to-br from-brand-50 to-brand-100'}`}>
                    <s.Icon className={`h-[21px] w-[21px] ${s.dark ? 'text-white' : 'text-brand-700'}`} strokeWidth={2.2} />
                  </Span>
                  {s.tag ? (
                    <Span className="rounded-chip bg-white/20 px-2 py-[3px] text-[9.5px] font-bold uppercase tracking-[.06em] text-white">{s.tag}</Span>
                  ) : null}
                </Div>
                <P className={`mt-3 text-body-lg font-bold leading-[21px] ${s.dark ? 'text-white' : 'text-ink-900'}`}>{s.label}</P>
                {/* Two lines reserved so side-by-side cards stay the same height. */}
                <P numberOfLines={2} className={`mt-1 min-h-[32px] text-caption leading-[16px] ${s.dark ? 'text-white/80' : 'text-ink-500'}`}>{s.sub}</P>
                <Span className="min-h-[12px] flex-1" />
                <Span className={`mt-auto flex-row items-center gap-1 self-start rounded-chip px-3 py-[7px] text-caption font-bold ${s.dark ? 'bg-white text-brand-700' : 'bg-brand-600 text-white'}`}>
                  {s.cta} <ChevronRight className={`h-[14px] w-[14px] ${s.dark ? 'text-brand-700' : 'text-white'}`} strokeWidth={2.8} />
                </Span>
              </Btn>
            ))}
          </Div>
        </Div>

        {/* ----------------------------------------- Lab tests & medicines */}
        {(labOn || pharmacyOn) && (
          <Div className="mt-6 px-5">
            <P className="text-title-md text-ink-900">Tests & medicines</P>
            <P className="mt-1 text-body-sm text-ink-500">Lab tests at home and genuine medicines.</P>
            <Div className={`mt-3.5 gap-2.5 ${labOn && pharmacyOn ? 'grid-cols-2 items-stretch' : ''}`}>
              {labOn && (
                <Btn
                  onPress={() => nav.navigate('diagnostics')}
                  accessibilityLabel="Book a lab test"
                  className="tap relative min-h-[178px] flex-col overflow-hidden rounded-card bg-gradient-to-br from-vital-600 to-vital-700 p-4 text-left shadow-card"
                >
                  <Span className="pointer-events-none absolute -right-8 -top-8 h-[110px] w-[110px] rounded-full bg-white/10" />
                  <Span className="pointer-events-none absolute -bottom-10 -left-6 h-[90px] w-[90px] rounded-full bg-white/5" />
                  <Span className="flex-col h-[42px] w-[42px] items-center justify-center rounded-[13px] bg-white/20">
                    <FlaskConical className="h-[21px] w-[21px] text-white" strokeWidth={2.2} />
                  </Span>
                  <P className="mt-3 text-body-lg font-bold leading-[21px] text-white">Book a lab test</P>
                  <P className="mt-1 text-caption leading-[16px] text-white/80">Home sample collection, reports online</P>
                  <Span className="min-h-[14px] flex-1" />
                  <Span className="mt-auto flex-row items-center gap-1 self-start rounded-chip bg-white px-3 py-[7px] text-caption font-bold text-vital-700">
                    Book now <ChevronRight className="h-[14px] w-[14px] text-vital-700" strokeWidth={2.8} />
                  </Span>
                </Btn>
              )}
              {pharmacyOn && (
                <Btn
                  onPress={() => nav.navigate('pharmacy')}
                  accessibilityLabel="Order medicines"
                  className="tap relative min-h-[178px] flex-col overflow-hidden rounded-card bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-left shadow-card"
                >
                  <Span className="pointer-events-none absolute -right-8 -top-8 h-[110px] w-[110px] rounded-full bg-white/10" />
                  <Span className="pointer-events-none absolute -bottom-10 -left-6 h-[90px] w-[90px] rounded-full bg-white/5" />
                  <Span className="flex-col h-[42px] w-[42px] items-center justify-center rounded-[13px] bg-white/20">
                    <Pill className="h-[21px] w-[21px] text-white" strokeWidth={2.2} />
                  </Span>
                  <P className="mt-3 text-body-lg font-bold leading-[21px] text-white">Order medicines</P>
                  <P className="mt-1 text-caption leading-[16px] text-white/80">Genuine medicines from trusted pharmacies</P>
                  <Span className="min-h-[14px] flex-1" />
                  <Span className="mt-auto flex-row items-center gap-1 self-start rounded-chip bg-white px-3 py-[7px] text-caption font-bold text-brand-700">
                    Order now <ChevronRight className="h-[14px] w-[14px] text-brand-700" strokeWidth={2.8} />
                  </Span>
                </Btn>
              )}
            </Div>
            {pharmacyOn && (
              <Btn
                onPress={() => nav.navigate('rx-upload')}
                accessibilityLabel="Upload a prescription to order medicines"
                className="tap mt-2.5 flex-row items-center gap-3 rounded-card bg-white px-4 py-3 shadow-tile"
              >
                <Span className="flex-col h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] bg-brand-50">
                  <Upload className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.2} />
                </Span>
                <Div className="min-w-0 flex-1 items-start">
                  <P className="text-left text-body-sm font-bold text-ink-900">Have a prescription?</P>
                  <P className="text-left text-caption text-ink-500">Upload it and we’ll prepare your order</P>
                </Div>
                <ChevronRight className="h-[17px] w-[17px] shrink-0 text-ink-300" strokeWidth={2.4} />
              </Btn>
            )}
          </Div>
        )}

        {/* ------------------------------------------------------ Membership */}
        {/* A member's entry point reports what the plan has returned; it is a
            statement of value, not an advertisement. */}
        {membershipOn && (
        <Div className="mt-6 px-5">
          <Btn
            onPress={() => nav.navigate(membershipEntryScreen(membership.status))}
            className="tap relative w-full overflow-hidden rounded-card bg-ink-900 p-4 text-left shadow-card"
          >
            <Span className="pointer-events-none absolute -right-10 -top-10 h-[140px] w-[140px] rounded-full bg-gold-500/15 blur-2xl" />
            <Span className="relative flex-row items-center gap-3">
              <Span className="flex-col h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[12px] bg-gold-500">
                <Sparkles className="h-[18px] w-[18px] text-white" strokeWidth={2.4} />
              </Span>
              <Span className="min-w-0 flex-1">
                <Span className="flex-row items-center gap-2">
                  <Span className="text-body-lg font-bold text-white">KDC+ Plus</Span>
                  <Span className="rounded-[5px] bg-white/15 px-1.5 py-[1px] text-[9.5px] font-bold uppercase tracking-[.08em] text-white/80">
                    {active ? 'Active' : plan.discount ? `${plan.discount}% off` : 'Subscribe'}
                  </Span>
                </Span>
                <Span className="mt-0.5 block text-caption leading-[16px] text-white/60">
                  {active
                    ? `${rupee(saved)} saved so far${plan.discount ? ` · ${plan.discount}% off every bill` : ''}`
                    : 'Save on every consultation, medicine and test'}
                </Span>
              </Span>
              <ChevronRight className="h-[17px] w-[17px] shrink-0 text-white/40" strokeWidth={2.4} />
            </Span>
          </Btn>
        </Div>
        )}

        <HomeBanners />

        {/* -------------------------------------------- Upcoming appointment */}
        <Div className="mt-6 px-5">
          <SectionHeader
            title="Your next appointment"
            action="All"
            onAction={() => nav.navigate('appointments', { tab: 'appointments' })}
            className="!px-0 pb-3"
          />
          {upcoming ? (
            <AppointmentCard
              appointment={upcoming}
              variant="hero"
              onClick={() => nav.navigate('appointment-detail', { params: { id: upcoming.id } })}
              onPrimary={() =>
                upcoming.paymentRequired
                  ? nav.navigate('appointment-detail', { params: { id: upcoming.id } })
                  : upcoming.mode === 'clinic'
                  ? void openDirections(upcoming.location)
                  : nav.navigate('waiting-room', { params: { id: upcoming.id } })
              }
            />
          ) : (
            <StateBlock
              compact
              tone="brand"
              icon={<Clock className="h-[26px] w-[26px]" strokeWidth={1.9} />}
              title="No upcoming appointments"
              body="Consult a verified doctor by video or at the clinic."
              primary={
                <Button size="md" onClick={() => nav.navigate('doctor-search', { tab: 'doctors' })}>
                  Book a consultation
                </Button>
              }
            />
          )}
        </Div>

        {/* ----------------------------------------------------- Quick grid */}
        <Div className="mt-6 px-5">
          <Div className=" grid-cols-4 gap-2.5">
            {quick.map((q) => (
              <Btn
                key={q.label}
                onPress={() => nav.navigate(q.screen)}
                className="tap  flex-col items-center gap-2 rounded-card bg-white px-1.5 py-3.5 shadow-tile"
              >
                <Span className="flex-col h-[40px] w-[40px] items-center justify-center rounded-tile bg-brand-50">
                  <q.Icon className="h-[19px] w-[19px] text-brand-600" strokeWidth={2} />
                </Span>
                <Span className="text-center text-[11.5px] font-bold leading-[14px] text-ink-900">{q.label}</Span>
              </Btn>
            ))}
          </Div>
        </Div>

        {/* Below the first screen: drawn right after it (src/components/ui/Deferred). */}
        <Deferred minHeight={900}>
        {/* ------------------------------------------------- Health snapshot */}
        {/* Live: hidden. These are the blueprint's sample readings; the app has no source for real ones yet. */}
        {!LIVE && <Div className="mt-7">
          <SectionHeader
            title="Recent health activity"
            action="Timeline"
            onAction={() => nav.navigate('health-timeline')}
            className="pb-3"
          />
          <Div className="px-5">
            <Card elevation="tile" padded={false} className="overflow-hidden">
              <Div className=" grid-cols-3 divide-x divide-ink-100">
                <Vital Icon={HeartPulse} label="Blood pressure" value="138/88" unit="mmHg" tone="caution" />
                <Vital Icon={Droplet} label="HbA1c" value="5.4" unit="%" tone="success" />
                <Vital Icon={Activity} label="Cholesterol" value="214" unit="mg/dL" tone="critical" />
              </Div>
              <Btn
                onPress={() => nav.navigate('lab-report')}
                className="tap flex-row w-full items-center gap-2.5 border-t border-ink-100 bg-ink-50/60 px-4 py-3 text-left"
              >
                <FlaskConical className="h-[15px] w-[15px] shrink-0 text-ink-500" strokeWidth={2.1} />
                <Span className="min-w-0 flex-1 truncate text-body-sm text-ink-600">
                  Last updated from <Span className="font-semibold text-ink-900">Lipid Profile</Span> · 28 Sep
                </Span>
                <ChevronRight className="h-[16px] w-[16px] shrink-0 text-ink-300" />
              </Btn>
            </Card>
          </Div>
        </Div>}

        {/* ------------------------------------------- Latest prescription */}
        {(!LIVE || prescription.id !== '') && <Div className="mt-6 px-5">
          <SectionHeader title="Latest prescription" className="!px-0 pb-3" />
          <Card onClick={() => nav.navigate('prescription', { params: { rxId: prescription.id } })} elevation="tile" padded={false} className="overflow-hidden">
            <Div className="flex-row items-center gap-3.5 p-4">
              <Avatar src={rxDoctor.photo} name={rxDoctor.name} size={46} radius={15} />
              <Div className="min-w-0 flex-1">
                <P className="truncate text-title-sm text-ink-900">{rxDoctor.name}</P>
                <P className="truncate text-body-sm text-ink-500">
                  {rxDoctor.specialty} · {LIVE ? prescription.date : '22 Sep 2025'}
                </P>
              </Div>
              {(!LIVE || rxActive) && <StatusBadge tone="success">Active</StatusBadge>}
            </Div>
            <Div className="flex-row flex-wrap gap-1.5 px-4 pb-3.5">
              {prescription.medicines.map((m) => (
                <MetaChip key={m.name}>{m.name.replace(' Tablet', '')}</MetaChip>
              ))}
            </Div>
            <Div
              className="flex-row items-center justify-between border-t border-ink-100 bg-brand-50/60 px-4 py-3"
              onPress={(e: any) => {
                e.stopPropagation()
                orderPrescription(prescription, rxDoctor.name)
                nav.navigate('cart')
              }}
            >
              <Span className="text-body-sm font-semibold text-brand-700">Reorder these medicines</Span>
              <ArrowUpRight className="h-[16px] w-[16px] text-brand-600" strokeWidth={2.4} />
            </Div>
          </Card>
        </Div>}

        {/* --------------------------------------- Upcoming diagnostic test */}
        {nextTest && <Div className="mt-6 px-5">
          <SectionHeader title="Upcoming diagnostic test" className="!px-0 pb-3" />
          <Card onClick={() => nav.navigate('diagnostic-tracking', { params: { id: nextTest.id } })} elevation="tile">
            <Div className="flex-row items-start gap-3.5">
              <Span className="flex-col h-[44px] w-[44px] shrink-0 items-center justify-center rounded-tile bg-vital-50">
                <HomeIcon className="h-[19px] w-[19px] text-vital-600" strokeWidth={2} />
              </Span>
              <Div className="min-w-0 flex-1">
                <P className="text-title-sm text-ink-900" numberOfLines={2}>{LIVE && nextTest.title ? nextTest.title : `${getTest(nextTest.testId).short} test`}</P>
                <StatusBadge className="mt-1 self-start" tone={nextTest.paymentRequired ? 'caution' : 'brand'} dot>
                  {nextTest.paymentRequired ? 'Awaiting payment' : LIVE && nextTest.statusLabel ? nextTest.statusLabel : 'Confirmed'}
                </StatusBadge>
                <P className="mt-0.5 truncate text-body-sm text-ink-500">
                  {[nextTest.method === 'Home Collection' ? 'Home collection' : 'Lab visit', nextTest.labName || getLab(nextTest.labId).name].filter(Boolean).join(' · ')}
                </P>
                <Div className="mt-2 flex-row items-center gap-1.5 whitespace-nowrap text-caption font-semibold text-ink-700">
                  <Clock className="h-[13px] w-[13px] shrink-0 text-ink-400" strokeWidth={2.2} />
                  {`${nextTest.date.replace(/ \d{4}$/, '')} · ${nextTest.slotCompact}`}
                </Div>
              </Div>
            </Div>
          </Card>
        </Div>}

        {/* ---------------------------------------------------- Top doctors (none listed yet: no empty section) */}
        {topDoctors.length > 0 && <Div className="mt-7">
          <SectionHeader
            title={anyNearby ? 'Doctors near you' : 'Top doctors for you'}
            subtitle={anyNearby ? `Closest first, in and around ${patient.area || patient.city}` : LIVE ? 'Highest rated on KDC+' : 'Based on your care history'}
            action="See all"
            onAction={() => {
              useDiscovery.getState().showAll()
              nav.navigate('doctor-list', { tab: 'doctors' })
            }}
            className="pb-3"
          />
          {/* One doctor per row, full width: name, rating, fee and Book at a glance (the Find a doctor card). */}
          <Div className="gap-3 px-5">
            {topDoctors.map((d) => (
              <DoctorCard
                key={d.id}
                doctor={d}
                onView={() => openDoctor(d.id)}
                onBook={() => {
                  useBooking.getState().selectDoctor(d.id)
                  nav.navigate('consult-type')
                }}
              />
            ))}
          </Div>
        </Div>}

        {/* ------------------------------------------------------ Assurance */}
        <Div className="mt-7 px-5">
          <Div className="flex-row items-center gap-3 rounded-card bg-white px-4 py-3.5 shadow-tile">
            <Logo variant="wordmark" width={48} />
            <Div className="h-[26px] w-px bg-ink-100" />
            <P className="text-body-sm leading-[18px] text-ink-500">
              Verified doctors · Licensed pharmacy · <Span className="font-semibold text-ink-800">NABL labs</Span>
            </P>
          </Div>
        </Div>
        </Deferred>
      </Div>

      <AssistantFab />
      <BottomNav active="home" />
    </Screen>
  )
}

function Vital({
  Icon,
  label,
  value,
  unit,
  tone,
}: {
  Icon: React.ComponentType<any>
  label: string
  value: string
  unit: string
  tone: 'success' | 'caution' | 'critical'
}) {
  const color = { success: 'text-vital-600', caution: 'text-caution-600', critical: 'text-critical-600' }[tone]
  const dot = { success: 'bg-vital-600', caution: 'bg-caution-600', critical: 'bg-critical-600' }[tone]
  return (
    <Div className="px-3 py-3.5">
      <Div className="flex-row items-center gap-1.5">
        <Icon className={`h-[14px] w-[14px] ${color}`} strokeWidth={2.2} />
        <Span className={`h-[5px] w-[5px] rounded-full ${dot}`} />
      </Div>
      <P className="mt-2 text-title-md leading-none tabular-nums text-ink-900">{value}</P>
      <P className="mt-1 text-[10.5px] font-medium text-ink-400">{unit}</P>
      <P className="mt-1.5 text-[11px] leading-[14px] text-ink-500">{label}</P>
    </Div>
  )
}
