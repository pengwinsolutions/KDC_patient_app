import { Btn, Div, Img, P, Span, TextField } from '../components/primitives/index'
import React from 'react'
import { mobileInput, mobileProblem } from '../utils/mobileInput'
import { BackHandler, StatusBar } from 'react-native'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import {
  Video,
  Building2,
  Lock,
  ShieldCheck,
  EyeOff,
  ChevronRight,
  Camera,
  Check,
  UserPlus,
  BadgeCheck,
  ChevronLeft,
  HeartPulse,
  UserRound,
} from '../components/primitives/icons'
import { Screen, DEVICE, solidBarInset } from '../components/ui/Screen'
import { ScreenHeader } from '../components/ui/Nav'
import { Logo, EcgLine } from '../components/ui/Logo'
import { Button, IconButton, StickyBar } from '../components/ui/Button'
import { Field, OtpInput, Checkbox } from '../components/ui/Inputs'
import { BLOOD_GROUPS, ChoiceChips, FormDate, FormInput, FormSelect } from '../components/forms/Fields'
import { StateBlock } from '../components/ui/Feedback'
import { ProgressDots, StepBar, Avatar } from '../components/ui/Display'
import { SCENE } from '../mock-data/media'
import { devLaunch, useNav } from '../navigation/navigation'
import { services } from '../services'
import { InvalidOtpError } from '../services/auth'
import { LIVE } from '../services/config'
import { useAppConfig } from '../store/appConfig'
import { errorMessage, ServiceError } from '../services/errors'
import { restoreFailureMessage, restoreSession } from '../services/live/http'
import { OFFLINE_BODY, OFFLINE_TITLE, OfflineState } from '../components/ui/Offline'
import { deviceOffline, onReconnect } from '../store/connectivity'
import { loadConsentNotice, loadMe, saveProfile, type ConsentNotice } from '../services/live/me'
import { syncAll } from '../services/live/sync'
import {
  formatMobile,
  loginSchema,
  maskMobile,
  normalizeMobile,
  otpSchemaFor,
  profileSchema,
  type LoginForm,
  type OtpForm,
  type ProfileForm,
} from '../validation/schemas'
import { useSession } from '../store/session'
import { logout } from '../store/reset'
import { ageFromDob, useProfile } from '../store/profile'
import { useCountdown } from '../hooks/useCountdown'
import { showToast } from '../store/toast'
import { openLegal } from '../domain/legal'
import { pickPhoto } from '../flows/photo'
import type { PickedFile } from '../services/documents'
import { MOBILE_NETWORKS } from '../domain/mobileNetwork'
import { OTHER_CITY, STATES, cityOf, cityOptions, placeFields } from '../domain/cities'
import { areaFields, areaOf, areaOptions, OTHER_AREA } from '../domain/areas'

/* ===================================================== 01 — Splash ======== */

const SPLASH_MS = 2400

/**
 * Live: where a signed-in patient lands. Everything is loaded from the server first;
 * a patient who hasn't finished onboarding completes their profile.
 */
export async function enterApp(nav: ReturnType<typeof useNav>) {
  const me = await loadMe()
  if (!me.profileCompleted) {
    nav.resetTo('profile-setup')
    return
  }
  await syncAll()
  nav.resetTo('home', 'home')
}

const LIVE_SPLASH_MS = 900

export function SplashScreen() {
  const nav = useNav()
  const [offline, setOffline] = React.useState(false)
  const advance = React.useCallback(() => {
    nav.navigate(useSession.getState().onboarded ? 'login' : 'onboarding-1', { replace: true })
  }, [nav])
  const restore = React.useCallback(async (retries = 1): Promise<void> => {
    setOffline(false)
    // One blip (a slow first request) shouldn't stop the launch: try once more quietly, unless the phone is offline.
    const failed = () => (retries > 0 && !deviceOffline() ? new Promise<void>((r) => setTimeout(r, 1500)).then(() => restore(retries - 1)) : setOffline(true))
    const [state] = await Promise.all([restoreSession(), new Promise<void>((r) => setTimeout(r, LIVE_SPLASH_MS))])
    if (state === 'signed-out') return advance()
    if (state === 'offline') return failed()
    try {
      await enterApp(nav)
    } catch (e) {
      // A bug while loading (not a connection problem) would otherwise hide behind the offline message.
      if (__DEV__ && !(e instanceof ServiceError)) console.error('Splash: loading the app failed', e)
      if (!(e instanceof ServiceError && e.code === 'session_ended')) return failed()
    }
  }, [advance, nav])
  React.useEffect(() => {
    if (devLaunch.active) return
    if (LIVE) {
      void restore()
      return
    }
    const timer = setTimeout(advance, SPLASH_MS)
    return () => clearTimeout(timer)
  }, [advance, restore])
  // Live: stuck for want of a connection, the splash tries again by itself once the phone is back online.
  React.useEffect(() => (LIVE && offline ? onReconnect(() => void restore()) : undefined), [offline, restore])
  if (offline) {
    return (
      <Screen background="bg-white">
        <Div className="flex-1 justify-center">
          <OfflineState
            title={deviceOffline() ? OFFLINE_TITLE : 'Can’t connect'}
            body={deviceOffline() ? OFFLINE_BODY : restoreFailureMessage()}
            onRetry={() => void restore(0)}
          />
        </Div>
      </Screen>
    )
  }
  return (
    <Screen background="bg-white" padTop={false} padBottom={false}>
      <Btn
        onPress={LIVE ? undefined : advance}
        className="relative  h-full w-full flex-col items-center justify-center bg-clinical"
      >
        {/* Faint concentric vitals rings — brand texture, not decoration */}
        <Div className="pointer-events-none absolute inset-0 flex-col items-center justify-center">
          {[300, 430, 560].map((s, i) => (
            <Span
              key={s}
              className="absolute rounded-full border border-brand-600/[0.07]"
              style={{ width: s, height: s, animationDelay: `${i * 0.9}s` }}
            />
          ))}
        </Div>

        <Div className="relative  flex-col items-center">
          <Logo variant="wordmark" width={218} className="animate-riseIn" />
          <Div className="mt-2 h-[26px]">
            <EcgLine animate width={268} height={26} stroke="#0068C8" />
          </Div>
          <P
            className="mt-1 animate-riseIn font-display text-[17px] font-semibold tracking-[-0.2px] text-vital-600"
            style={{ animationDelay: '.35s' }}
          >
            Your health in your hands
          </P>
        </Div>


        <Div className="absolute inset-x-0  flex-col items-center gap-3" style={{ bottom: DEVICE.safeBottom + 28 }}>
          <Span className="flex-row items-center gap-1.5 text-caption font-medium text-ink-400">
            <ShieldCheck className="h-[13px] w-[13px] text-vital-600" strokeWidth={2.3} />
            Secure healthcare platform
          </Span>
          <P className="text-micro font-medium uppercase tracking-[.12em] text-ink-300">KDC Healthcare · India</P>
        </Div>
      </Btn>
    </Screen>
  )
}

/* ============================================== 02–04 — Onboarding ======== */

function OnboardingLayout({
  index,
  image,
  eyebrow,
  headline,
  body,
  children,
  next,
  cta = 'Next',
}: {
  index: number
  image: string
  eyebrow: string
  headline: React.ReactNode
  body: string
  children?: React.ReactNode
  next: string
  cta?: string
}) {
  const nav = useNav()
  const finish = () => {
    useSession.getState().markOnboarded()
    // Login starts fresh: back from it leaves the app instead of replaying the intro.
    nav.resetTo('login')
  }
  return (
    <Screen background="bg-white" padTop={false} padBottom={false}>
      <Div className="relative h-full w-full">
        {/* Imagery — fixed 1:1.08 crop shared by every onboarding screen */}
        <Div className="absolute inset-x-0 top-0 h-[404px] overflow-hidden">
          <Img src={image} alt="" className="h-full w-full object-cover" />
          <Div className="absolute inset-0 bg-gradient-to-b from-ink-900/25 via-transparent to-white" />
          <Div className="absolute inset-x-0 bottom-0 h-[120px] bg-gradient-to-b from-transparent to-white" />
        </Div>

        <Div className="absolute inset-x-0 flex-row items-center justify-end px-5" style={{ top: DEVICE.safeTop + 4 }}>
          <Btn
            onPress={finish}
            className="tap rounded-full bg-white/85 px-3.5 py-[7px] text-body-sm font-semibold text-ink-700 "
          >
            Skip
          </Btn>
        </Div>

        {/* Content sheet */}
        <Div className="absolute inset-x-0 bottom-0  flex-col px-6" style={{ top: 356, paddingBottom: DEVICE.safeBottom + 16 }}>
          <P className="text-micro font-bold uppercase tracking-[.14em] text-brand-600">{eyebrow}</P>
          <P className="mt-2.5  font-display text-[29px] font-extrabold leading-[34px] tracking-[-0.7px] text-ink-900">
            {headline}
          </P>
          <P className="mt-3 text-body-lg leading-[23px] text-ink-500">{body}</P>

          <Div className="mt-5 flex-1">{children}</Div>

          <Div className="flex-row items-center justify-between pt-5">
            <ProgressDots total={2} index={index} />
            <Button
              block={false}
              onClick={() => (next === 'login' ? finish() : nav.navigate(next))}
              className="px-7"
              iconRight={<ChevronRight className="h-[18px] w-[18px]" />}
            >
              {cta}
            </Button>
          </Div>
        </Div>
      </Div>
    </Screen>
  )
}

export function Onboarding1() {
  return (
    <OnboardingLayout
      index={0}
      image={SCENE.telehealth}
      eyebrow="Care without the wait"
      headline="Healthcare, whenever you need it."
      body="Connect with trusted doctors through convenient digital consultations — from home, from work, from anywhere."
      next="onboarding-2"
    >
      <Div className="flex-row items-center gap-4 rounded-tile bg-ink-50 px-4 py-3.5">
        <Div className="flex-row">
          {['A', 'P', 'K'].map((c, i) => (
            <Span
              key={c}
              className="flex-col h-[30px] w-[30px] items-center justify-center rounded-full bg-brand-600 text-caption font-bold text-white ring-2 ring-white"
              style={{ zIndex: 3 - i, opacity: 1 - i * 0.12, marginLeft: i ? -10 : 0 }}
            >
              {c}
            </Span>
          ))}
        </Div>
        <P className="text-body-sm leading-[18px] text-ink-600">
          {/* Live: no counts before sign-in (the directory isn't loaded); the demo quotes the blueprint's. */}
          <Span className="font-bold text-ink-900">{LIVE ? 'Verified specialists' : '540+ verified specialists'}</Span>{' '}
          {LIVE ? 'across many departments' : 'across 24 departments'}
        </P>
      </Div>
    </OnboardingLayout>
  )
}

export function Onboarding2() {
  const modes = [
    { Icon: Video, label: 'Video consultation', sub: 'See your doctor face to face' },
    { Icon: Building2, label: 'In-person consultation', sub: 'Book a visit at the clinic' },
  ]
  return (
    <OnboardingLayout
      index={1}
      image={SCENE.clinician}
      eyebrow="Three ways to consult"
      headline="Talk to the right doctor"
      body="Choose the format that suits the problem — and the day."
      next="login"
      cta="Get Started"
    >
      <Div className="gap-2">
        {modes.map((m) => (
          <Div key={m.label} className="flex-row items-center gap-3.5 rounded-tile bg-ink-50 px-3.5 py-3">
            <Span className="flex-col h-[36px] w-[36px] shrink-0 items-center justify-center rounded-[11px] bg-white text-brand-600 shadow-tile">
              <m.Icon className="h-[17px] w-[17px]" strokeWidth={2.1} />
            </Span>
            <Div className="min-w-0">
              <P className="text-body-lg font-semibold text-ink-900">{m.label}</P>
              <P className="truncate text-caption text-ink-500">{m.sub}</P>
            </Div>
          </Div>
        ))}
      </Div>
    </OnboardingLayout>
  )
}

/* ======================================================= 06 — Login ======= */

export function LoginScreen() {
  const nav = useNav()
  const { control, handleSubmit, watch, formState } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { mobile: LIVE ? '' : '98490 42187' },
    // The error shows once the field is left (or on Continue), then clears live as it is fixed.
    mode: 'onTouched',
  })
  const valid = !mobileProblem(watch('mobile') ?? '')
  const otpLength = useAppConfig((s) => (LIVE ? s.otpLength : 6))
  /* One number-and-code flow for both: a new number becomes an account once verified. The
     choice sets the wording, so someone new knows they are in the right place. */
  const [mode, setMode] = React.useState<'signin' | 'register'>('signin')
  const registering = mode === 'register'
  const submit = handleSubmit(async ({ mobile }) => {
    const normalized = normalizeMobile(mobile)
    try {
      const sent = await services.auth.requestOtp(normalized)
      // The code screen's Resend waits as long as the server says (it can be minutes after several codes).
      sentWait = typeof sent?.resendAfterSeconds === 'number' ? sent.resendAfterSeconds : null
    } catch (e) {
      // Back from the code screen to the same number: the code already sent still works.
      const sameNumber = useSession.getState().pendingMobile === normalized
      if (!(sameNumber && e instanceof ServiceError && e.code === 'rate_limited')) {
        showToast(errorMessage(e, 'We could not send the code. Please try again.'), 'critical')
        return
      }
    }
    useSession.getState().setPendingMobile(normalized)
    nav.navigate('otp')
  })
  const assurances = [
    { Icon: Lock, label: 'Encrypted' },
    { Icon: EyeOff, label: 'Never shared' },
    { Icon: ShieldCheck, label: 'No spam' },
  ]

  return (
    <Screen background="bg-white" padBottom={false}>
      <Div className=" flex-1 flex-col px-6">
        {/* Brand kept quiet — the number field is the subject of this screen */}
        <Div className="flex-row items-center justify-between pt-5">
          <Logo variant="wordmark" width={78} />
          <Btn
            onPress={() => nav.navigate('help')}
            className="tap text-body-sm font-semibold text-brand-600"
          >
            Need help?
          </Btn>
        </Div>

        {/* Sign in or create an account */}
        <Div className="mt-6 flex-row rounded-[14px] bg-ink-50 p-1">
          {(['signin', 'register'] as const).map((m) => (
            <Btn
              key={m}
              onPress={() => setMode(m)}
              accessibilityLabel={m === 'signin' ? 'Sign in' : 'Create account'}
              className={`tap flex-1 items-center rounded-[11px] py-2.5 ${mode === m ? 'bg-white shadow-tile' : ''}`}
            >
              <Span className={`text-body-sm font-bold ${mode === m ? 'text-ink-900' : 'text-ink-500'}`}>{m === 'signin' ? 'Sign in' : 'Create account'}</Span>
            </Btn>
          ))}
        </Div>

        <P className="mt-6 font-display text-[30px] font-extrabold leading-[35px] tracking-[-0.7px] text-ink-900">
          {registering ? 'Create your account' : 'Welcome back'}
        </P>
        <P className="mt-2.5 text-body-lg leading-[23px] text-ink-500">
          {registering
            ? `Enter your mobile number. We’ll text you a ${otpLength}-digit code, then you set up your profile in 3 quick steps.`
            : `Sign in with your mobile number. We’ll text you a ${otpLength}-digit code to verify it’s you.`}
        </P>

        {/* Entry */}
        <Div className="mt-8">
          <P className="block text-body-sm font-semibold text-ink-600">Mobile number</P>
          <Field error={formState.errors.mobile?.message}>
          <Div className={`mt-2 flex-row h-[58px] items-center rounded-ctl bg-white px-4 ring-[1.5px] ring-inset ${formState.errors.mobile ? 'ring-critical-500' : 'ring-brand-600'}`}>
            <Btn
              onPress={() => showToast('KDC+ is available in India only', 'info')}
              className="tap mr-3 flex-row shrink-0 items-center gap-1.5 border-r border-ink-200 pr-3"
            >
              <Span className="font-display text-[17px] font-bold text-ink-900">+91</Span>
              <ChevronRight className="h-[14px] w-[14px] rotate-90 text-ink-400" strokeWidth={2.4} />
            </Btn>
            <Controller
              control={control}
              name="mobile"
              render={({ field }) => (
                <TextField
                  inputMode="numeric"
                  keyboardType="number-pad"
                  value={field.value}
                  // Digits only, 10 at most (an Indian mobile number without +91).
                  onChangeText={(t: string) => field.onChange(mobileInput(t))}
                  // Hard stop: the keypad can't take an 11th digit.
                  maxLength={10}
                  onBlur={field.onBlur}
                  placeholder="10-digit mobile number"
                  className="h-full min-w-0 flex-1 bg-transparent font-display text-[19px] font-bold tracking-[0.5px] text-ink-900  placeholder:font-sans placeholder:text-[17px] placeholder:font-normal placeholder:tracking-normal placeholder:text-ink-300"
                />
              )}
            />
            {valid ? (
              <Span className="flex-col h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full bg-vital-600">
                <Check className="h-[13px] w-[13px] text-white" strokeWidth={3.4} />
              </Span>
            ) : watch('mobile') ? (
              // How far along: "7/10" while typing.
              <Span className="shrink-0 text-caption font-semibold tabular-nums text-ink-400">{normalizeMobile(watch('mobile')).length}/10</Span>
            ) : null}
          </Div>
          </Field>

          <Button className="mt-4" loading={formState.isSubmitting} onClick={submit}>
            {registering ? 'Create account' : 'Continue'}
          </Button>
        </Div>

        {registering ? (
          <Div className="mt-6 flex-row items-start gap-3 rounded-tile bg-brand-50 p-3.5">
            <UserPlus className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.1} />
            <P className="flex-1 text-body-sm leading-[19px] text-ink-600">
              Already on KDC+ with this number? You’ll simply be signed in.{' '}
              <Span onPress={() => setMode('signin')} className="font-bold text-brand-600">Sign in instead</Span>
            </P>
          </Div>
        ) : (
          <Btn onPress={() => setMode('register')} className="tap mt-6 flex-row items-center gap-3 rounded-tile bg-ink-50 p-3.5" accessibilityLabel="New to KDC+? Create an account">
            <UserPlus className="h-[16px] w-[16px] shrink-0 text-ink-500" strokeWidth={2.1} />
            <P className="flex-1 text-body-sm leading-[19px] text-ink-600">
              <Span className="font-semibold text-ink-900">New to KDC+?</Span> Create an account
            </P>
            <ChevronRight className="h-[16px] w-[16px] shrink-0 text-ink-400" strokeWidth={2.4} />
          </Btn>
        )}

        {/* What the number is actually used for */}
        <Div className="mt-auto pb-4 pt-8" style={{ paddingBottom: 16 + solidBarInset() }}>
          <Div className="flex-row items-center justify-center gap-5">
            {assurances.map((a) => (
              <Span key={a.label} className="flex-row items-center gap-1.5 text-caption font-medium text-ink-500">
                <a.Icon className="h-[13px] w-[13px] text-vital-600" strokeWidth={2.3} />
                {a.label}
              </Span>
            ))}
          </Div>
          <P className="mt-4 px-2 text-center text-caption leading-[17px] text-ink-400">
            Your number is used only to verify you and to send appointment updates. By continuing you agree to our{' '}
            <Span className="font-semibold text-ink-600 underline" accessibilityRole="link" onPress={() => openLegal('terms')}>Terms & Conditions</Span> and{' '}
            <Span className="font-semibold text-ink-600 underline" accessibilityRole="link" onPress={() => openLegal('privacy')}>Privacy Policy</Span>.
          </P>
        </Div>
      </Div>
    </Screen>
  )
}

/* ========================================================= 07 — OTP ======= */

const OTP_RESEND_SECONDS = 24
/** The server's wait before another code, from the request the Login screen just made (null: the config default). */
let sentWait: number | null = null

/** "01:05" for 65 seconds (the server's resend wait can be up to 5 minutes). */
export const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

export function OtpScreen() {
  const nav = useNav()
  const pendingMobile = useSession((s) => s.pendingMobile)
  // Live: the code's length and resend wait come from the server (config/public `auth`).
  const otpLength = useAppConfig((s) => (LIVE ? s.otpLength : 6))
  const resendSeconds = useAppConfig((s) => (LIVE ? s.otpResendSeconds : OTP_RESEND_SECONDS))
  const schema = React.useMemo(() => otpSchemaFor(otpLength), [otpLength])
  const { remaining, restart } = useCountdown(LIVE && sentWait !== null ? sentWait : resendSeconds)
  const [resending, setResending] = React.useState(false)
  const [rejected, setRejected] = React.useState<string | null>(null)
  const { control, handleSubmit, setValue, formState, clearErrors } = useForm<OtpForm>({
    resolver: zodResolver(schema),
    defaultValues: { code: LIVE ? '' : '4821' },
  })
  const error = rejected ?? formState.errors.code?.message

  /* Live: the code is spent once verified. If loading the account then fails, Verify retries
     loading instead of sending the used code again (which the server would reject as expired). */
  const verified = React.useRef(false)
  const verify = handleSubmit(async ({ code }) => {
    setRejected(null)
    try {
      if (LIVE && verified.current && useSession.getState().token) {
        await enterApp(nav)
        return
      }
      const { token, mobile } = await services.auth.verifyOtp(pendingMobile ?? (LIVE ? '' : '9849042187'), code)
      const session = useSession.getState()
      session.signIn(token, mobile)
      if (LIVE) {
        verified.current = true
        await enterApp(nav)
        return
      }
      const { profile, setProfile } = useProfile.getState()
      setProfile({ ...profile, mobile: formatMobile(mobile), mobileMasked: maskMobile(mobile) })
      if (session.profileComplete) nav.resetTo('home', 'home')
      else nav.resetTo('profile-setup')
    } catch (e) {
      setRejected(
        e instanceof InvalidOtpError || e instanceof ServiceError ? e.message : 'We could not verify the code. Please try again.',
      )
    }
  })

  const resend = async () => {
    if (resending) return
    setResending(true)
    setRejected(null)
    clearErrors()
    setValue('code', '')
    try {
      const { resendAfterSeconds } = await services.auth.requestOtp(pendingMobile ?? (LIVE ? '' : '9849042187'))
      restart(resendAfterSeconds)
      showToast('A new code is on its way')
    } catch (e) {
      showToast(errorMessage(e, 'We could not send a new code. Please try again.'), 'critical')
    } finally {
      setResending(false)
    }
  }

  return (
    <Screen background="bg-white">
      <Div className=" flex-1 flex-col px-6">
        <Btn
          onPress={nav.back}
          accessibilityLabel="Back"
          hitSlop={4}
          className="tap -ml-1 mt-2 flex-col h-[40px] w-[40px] items-center justify-center rounded-full bg-ink-50"
        >
          <ChevronRight className="h-[20px] w-[20px] rotate-180 text-ink-700" strokeWidth={2.4} />
        </Btn>

        <StepBar step={2} total={3} className="mt-6" />

        <P className="mt-5 font-display text-[29px] font-extrabold leading-[34px] tracking-[-0.7px] text-ink-900">
          Verification code
        </P>
        <P className="mt-2.5 text-body-lg leading-[23px] text-ink-500">
          We sent a {otpLength}-digit code to <Span className="font-semibold text-ink-900">{maskMobile(pendingMobile ?? (LIVE ? '' : '9849042187'))}</Span>
        </P>
        <Btn onPress={nav.back} className="tap mt-2 self-start text-body-sm font-bold text-brand-600">
          Change mobile number
        </Btn>

        <Div className="mt-8">
          <Field error={error}>
          <Controller
            control={control}
            name="code"
            render={({ field }) => (
              <OtpInput
                length={otpLength}
                value={field.value}
                error={Boolean(rejected)}
                onChange={(code) => {
                  setRejected(null)
                  field.onChange(code)
                }}
              />
            )}
          />
          </Field>
        </Div>

        <Div className="mt-5 flex-row items-center justify-between">
          <Span className="text-body-sm text-ink-400">
            Resend code in{' '}
            <Span className="font-bold tabular-nums text-ink-800">{clock(remaining)}</Span>
          </Span>
          <Btn
            onPress={resend}
            className={`text-body-sm font-bold ${remaining > 0 ? 'text-ink-300' : 'text-brand-600'}`}
            disabled={remaining > 0 || resending}
          >
            Resend
          </Btn>
        </Div>

        <Div className="mt-7">
          <Button loading={formState.isSubmitting} onClick={verify}>
            Verify &amp; Continue
          </Button>
        </Div>

        <Div className="mt-6 flex-row items-start gap-2.5 rounded-tile bg-brand-50 p-3.5">
          <ShieldCheck className="mt-[1px] h-[16px] w-[16px] shrink-0 text-brand-600" strokeWidth={2.2} />
          <P className="text-body-sm leading-[19px] text-brand-700">
            KDC+ will never ask for this code over a call, SMS or email. Do not share it with anyone.
          </P>
        </Div>
      </Div>
    </Screen>
  )
}

/* =============================================== 08 — Profile setup ======= */

const DEMO_NOTICE: ConsentNotice = {
  version: 'demo',
  title: 'What you are agreeing to',
  intro: 'KDC+ needs your consent to store and use this information.',
  items: [
    { data: 'Name, date of birth, gender and contact details', purpose: 'to run your account and identify you to your doctor' },
    { data: 'Medical information, prescriptions and reports', purpose: 'to provide your care' },
  ],
  rights: ['You can download a copy of your data or delete your account at any time in Settings.'],
}

export function ProfileSetupScreen() {
  const nav = useNav()
  const profile = useProfile((s) => s.profile)
  /* A new account starts without a photo, as the blueprint shows; live editing starts from the saved one. */
  const [photo, setPhoto] = React.useState<string | undefined>(LIVE ? profile.photo : undefined)
  const [photoFile, setPhotoFile] = React.useState<PickedFile | null>(null)
  const choosePhoto = () => pickPhoto((uri, file) => { setPhoto(uri); setPhotoFile(file) })
  /* First time (after the OTP) it is a registration, step by step; later it edits the profile on one page.
     Fixed when the screen opens: the first save marks the profile complete before Home has loaded,
     and the wizard must not turn into the edit page meanwhile (or if loading then fails). */
  const [registering] = React.useState(() => !useSession.getState().profileComplete)
  const [step, setStep] = React.useState<1 | 2 | 3>(1)
  // Never refetched while the screen is open: the version sent must be the one the patient read.
  const noticeQuery = useQuery({ queryKey: ['consent-notice'], queryFn: loadConsentNotice, enabled: LIVE && registering, staleTime: Infinity })
  const notice = LIVE ? noticeQuery.data : DEMO_NOTICE
  const { control, handleSubmit, watch, setValue, setError, formState, trigger } = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: profile.name,
      dob: profile.dob,
      gender: profile.gender,
      email: profile.email,
      bloodGroup: profile.bloodGroup,
      mobileNetwork: profile.mobileNetwork ?? '',
      ...placeFields(profile.state, profile.city),
      ...areaFields(profile.city, profile.area),
      consent: !LIVE || !registering,
    },
  })
  const name = watch('name')

  // Android back goes one step back inside the registration.
  React.useEffect(() => {
    if (!registering || step === 1) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s))
      return true
    })
    return () => sub.remove()
  }, [registering, step])

  const next = async () => {
    if (step === 1 && !(await trigger(['name', 'dob', 'gender', 'mobileNetwork', 'state', 'city', 'cityOther', 'area', 'areaOther']))) return
    if (step === 2 && !(await trigger(['email']))) return
    setStep((s) => (s < 3 ? ((s + 1) as 2 | 3) : s))
  }

  /** A field on an earlier step is wrong: go back to it. */
  const showStepOf = (errors: Partial<Record<string, unknown>>) => {
    if (!registering) return
    if (errors.name || errors.dob || errors.gender || errors.mobileNetwork || errors.state || errors.city || errors.cityOther || errors.area || errors.areaOther) setStep(1)
    else if (errors.email) setStep(2)
  }

  const save = handleSubmit(
    async (form) => {
      if (LIVE) {
        const firstSave = registering
        if (firstSave && !notice) return
        try {
          await saveProfile({ name: form.name, dob: form.dob, gender: form.gender, email: form.email, bloodGroup: form.bloodGroup, mobileNetwork: form.mobileNetwork, state: form.state, city: cityOf(form), area: areaOf(form) }, firstSave && notice ? notice.version : null, photoFile)
          if (firstSave) await syncAll()
        } catch (e) {
          if (e instanceof ServiceError && e.field && e.field in form) {
            setError(e.field as keyof ProfileForm, { message: e.message })
            showStepOf({ [e.field]: true })
          }
          showToast(errorMessage(e, 'We could not save your profile. Please try again.'), 'critical')
          return
        }
        if (firstSave) nav.resetTo('home', 'home')
        else {
          showToast('Profile updated')
          nav.back()
        }
        return
      }
      const saved = await services.profile.save({
        ...profile,
        name: form.name.trim(),
        firstName: form.name.trim().split(' ')[0],
        dob: form.dob,
        age: ageFromDob(form.dob),
        gender: form.gender,
        email: form.email,
        bloodGroup: form.bloodGroup,
        mobileNetwork: form.mobileNetwork,
        state: form.state,
        city: cityOf(form),
        area: areaOf(form),
        photo: photo ?? profile.photo,
      })
      useProfile.getState().setProfile(saved)
      const session = useSession.getState()
      if (!registering) {
        showToast('Profile updated')
        nav.back()
      } else {
        session.completeProfile()
        nav.resetTo('home', 'home')
      }
    },
    showStepOf,
  )

  const aboutFields = (
    <>
      <FormInput control={control} name="name" label="Full name" required placeholder="As per government ID" />
      <Div className=" grid-cols-2 gap-3">
        <FormDate control={control} name="dob" label="Date of birth" required hint="Accounts are for people aged 18 or over" />
        <FormSelect control={control} name="gender" label="Gender" required options={['Male', 'Female', 'Other']} />
      </Div>
      <FormSelect
        control={control}
        name="mobileNetwork"
        label="Mobile network"
        required
        placeholder="Select your network"
        hint="The network of the number you signed in with, so our codes and updates reach you"
        options={[...MOBILE_NETWORKS]}
      />
      <FormSelect
        control={control}
        name="state"
        label="State"
        required
        searchable
        placeholder="Select your state"
        hint="Where you live, so we show doctors, pharmacies and labs near you"
        options={STATES}
        // A city from the old state doesn't belong to the new one.
        onPicked={(s) => {
          if (watch('city') && watch('city') !== OTHER_CITY && !cityOptions(s).includes(watch('city'))) {
            setValue('city', '')
            setValue('area', '')
          }
        }}
      />
      <FormSelect
        control={control}
        name="city"
        label="City"
        required
        searchable
        disabled={!watch('state')}
        placeholder={watch('state') ? 'Select your city' : 'Select your state first'}
        options={cityOptions(watch('state'))}
        // Areas belong to a city: a new city starts with none picked.
        onPicked={(c) => {
          if (c !== watch('city')) {
            setValue('area', '')
            setValue('areaOther', '')
          }
        }}
      />
      {watch('city') === OTHER_CITY && <FormInput control={control} name="cityOther" label="Your city" required placeholder="Type your city or town" />}
      {areaOptions(cityOf({ city: watch('city'), cityOther: watch('cityOther') })).length ? (
        <FormSelect
          control={control}
          name="area"
          label="Area"
          required
          searchable
          placeholder="Select your area"
          hint="We show the doctors closest to you first"
          options={areaOptions(cityOf({ city: watch('city'), cityOther: watch('cityOther') }))}
        />
      ) : (
        <FormInput
          control={control}
          name="area"
          label="Area"
          required
          editable={!!watch('city')}
          placeholder={watch('city') ? 'Your area or locality' : 'Select your city first'}
          hint="We show the doctors closest to you first"
        />
      )}
      {watch('area') === OTHER_AREA && <FormInput control={control} name="areaOther" label="Your area" required placeholder="Type your area or locality" />}
    </>
  )
  const healthFields = (
    <>
      <Field label="Blood group" hint="Optional. Shown to doctors during emergencies.">
        <Div className="flex-row flex-wrap gap-2">
          <ChoiceChips
            options={BLOOD_GROUPS}
            value={watch('bloodGroup')}
            onChange={(b) => setValue('bloodGroup', b)}
            chipClass="tap h-[40px] w-[58px] rounded-chip text-body-sm font-bold "
          />
        </Div>
      </Field>
      <FormInput
        control={control}
        name="email"
        label="Email address"
        placeholder="you@example.com"
        hint="Optional. For receipts, invoices and lab reports."
        inputMode="email"
        autoCapitalize="none"
      />
    </>
  )
  const consentField = !notice ? (
    noticeQuery.isError ? (
      <StateBlock
        compact
        icon={<ShieldCheck className="h-[24px] w-[24px]" strokeWidth={1.9} />}
        title="Couldn’t load the consent notice"
        body={errorMessage(noticeQuery.error)}
        primary={<Button variant="secondary" loading={noticeQuery.isFetching} onClick={() => void noticeQuery.refetch()}>Try again</Button>}
      />
    ) : (
      <P className="text-body-sm text-ink-500">Loading the consent notice…</P>
    )
  ) : (
    <Div className="gap-3">
      <P className="text-body font-semibold text-ink-900">{notice.title}</P>
      <P className="text-body-sm leading-[19px] text-ink-600">{notice.intro}</P>
      {notice.items.map((i) => (
        <P key={i.data} className="text-body-sm leading-[19px] text-ink-600">
          • <Span className="font-semibold text-ink-900">{i.data}</Span>: {i.purpose}
        </P>
      ))}
      <P className="text-body-sm font-semibold text-ink-900">Your rights</P>
      {notice.rights.map((r) => (
        <P key={r} className="text-body-sm leading-[19px] text-ink-600">• {r}</P>
      ))}
      <Controller
        control={control}
        name="consent"
        render={({ field, fieldState }) => (
          <Field error={fieldState.error?.message}>
            <Checkbox
              checked={field.value}
              onClick={() => field.onChange(!field.value)}
              label={<>I consent to KDC+ storing my health information securely for the purpose of providing care.</>}
            />
          </Field>
        )}
      />
    </Div>
  )

  /* ------------------------------------------------- editing later: one page */
  if (!registering) {
    return (
      <Screen background="bg-white" padBottom={false}>
        <ScreenHeader title="Edit profile" border={false} />
        <Div className="flex-1 px-6 pb-[150px]">
          <P className="mt-2 font-display text-[27px] font-extrabold leading-[32px] tracking-[-0.6px] text-ink-900">Your profile</P>
          <P className="mt-2 text-body leading-[21px] text-ink-500">This helps doctors give you safer, more accurate advice.</P>
          <Div className="mt-7  flex-col items-center">
            <Div className="relative">
              <Avatar src={photo} name={name || profile.name} size={96} radius={32} />
              <IconButton size={32} tone="brand" label="Change photo" onClick={choosePhoto} className="absolute -bottom-1 -right-1 ring-[3px] ring-white">
                <Camera className="h-[15px] w-[15px]" strokeWidth={2.2} />
              </IconButton>
            </Div>
            <P className="mt-2.5 text-body-sm font-semibold text-brand-600">{photo ? 'Change photo' : 'Add profile photo (optional)'}</P>
          </Div>
          <Div className="mt-7 gap-4">
            {aboutFields}
            {healthFields}
          </Div>
        </Div>
        <StickyBar>
          <Button loading={formState.isSubmitting} onClick={save} icon={<Check className="h-[18px] w-[18px]" strokeWidth={2.6} />}>
            Save changes
          </Button>
        </StickyBar>
      </Screen>
    )
  }

  /* ------------------------------------------------- registration: step by step */
  const STEP = REG_STEPS[step - 1]
  return (
    <Screen background="bg-canvas" padTop={false} padBottom={false} statusBackdrop="bg-brand-800">
      <StatusBar barStyle="light-content" />
      <Div className="bg-brand-800 px-5 pb-6" style={{ paddingTop: DEVICE.safeTop + 10 }}>
        <Div className="flex-row items-center justify-between">
          {step > 1 ? (
            <IconButton size={38} tone="glass" label="Back" onClick={() => setStep((step - 1) as 1 | 2)}>
              <ChevronLeft className="h-[20px] w-[20px] text-white" strokeWidth={2.4} />
            </IconButton>
          ) : (
            // A wrong number, or someone else's half-finished sign-up on this phone: sign out and start again.
            <Btn
              onPress={() => {
                logout()
                nav.resetTo('login')
              }}
              accessibilityLabel="Use another mobile number"
              className="tap h-[38px] flex-row items-center gap-1.5 rounded-chip bg-white/10 px-3"
            >
              <ChevronLeft className="h-[16px] w-[16px] text-white" strokeWidth={2.4} />
              <Span className="text-body-sm font-semibold text-white">Use another number</Span>
            </Btn>
          )}
          <Span className="rounded-chip bg-white/10 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[.12em] text-white/85">Almost there</Span>
        </Div>
        <P className="mt-5 text-[11px] font-bold uppercase tracking-[.14em] text-brand-200">Step {step} of 3</P>
        <P className="mt-1 font-display text-[26px] font-extrabold leading-[31px] text-white">Create your profile</P>
        <P className="mt-1 text-body-sm leading-[19px] text-white/70">{STEP.hint}</P>
        <Div className="mt-5 flex-row items-start">
          {REG_STEPS.map((s, i) => {
            const n = (i + 1) as 1 | 2 | 3
            const done = n < step
            const current = n === step
            return (
              <React.Fragment key={s.title}>
                <Btn
                  onPress={() => done && setStep(n)}
                  className="w-[72px] flex-col items-center gap-1.5"
                  accessibilityLabel={`Step ${n}: ${s.title}${done ? ', done' : current ? ', current' : ''}`}
                >
                  <Span
                    className={`flex-col h-[34px] w-[34px] items-center justify-center rounded-full ${
                      done ? 'bg-vital-500' : current ? 'bg-white' : 'border border-white/30 bg-white/5'
                    }`}
                  >
                    {done ? (
                      <Check className="h-[16px] w-[16px] text-white" strokeWidth={3} />
                    ) : (
                      <Span className={`text-[13px] font-bold ${current ? 'text-brand-700' : 'text-white/55'}`}>{n}</Span>
                    )}
                  </Span>
                  <Span className={`text-[11.5px] font-semibold ${current || done ? 'text-white' : 'text-white/50'}`}>{s.title}</Span>
                </Btn>
                {i < REG_STEPS.length - 1 && <Span className={`mt-[16px] h-[2px] flex-1 rounded-full ${n < step ? 'bg-vital-500' : 'bg-white/20'}`} />}
              </React.Fragment>
            )
          })}
        </Div>
      </Div>

      <Div className="flex-1 gap-4 px-5 pb-[150px] pt-5">
        <Div className="flex-row items-start gap-3">
          <Span className="flex-col h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[12px] bg-brand-50">
            <STEP.Icon className="h-[19px] w-[19px] text-brand-600" strokeWidth={2.2} />
          </Span>
          <Div className="min-w-0 flex-1">
            <P className="text-title-md text-ink-900">{STEP.heading}</P>
            <P className="mt-0.5 text-body-sm leading-[19px] text-ink-500">{STEP.body}</P>
          </Div>
        </Div>

        {step === 1 && (
          <Div className="gap-4 rounded-card bg-white p-4 shadow-tile">
            <Div className="flex-col items-center pb-1">
              <Div className="relative">
                <Avatar src={photo} name={name || profile.name} size={84} radius={28} />
                <IconButton size={30} tone="brand" label="Change photo" onClick={choosePhoto} className="absolute -bottom-1 -right-1 ring-[3px] ring-white">
                  <Camera className="h-[14px] w-[14px]" strokeWidth={2.2} />
                </IconButton>
              </Div>
              <P className="mt-2 text-caption font-semibold text-brand-600">{photo ? 'Change photo' : 'Add a profile photo (optional)'}</P>
            </Div>
            {aboutFields}
          </Div>
        )}
        {step === 2 && <Div className="gap-4 rounded-card bg-white p-4 shadow-tile">{healthFields}</Div>}
        {step === 3 && (
          <>
            <Div className="rounded-card bg-white p-4 shadow-tile">
              <P className="mb-1 text-[11px] font-bold uppercase tracking-[.1em] text-ink-500">Your details</P>
              <SummaryLine label="Name" value={watch('name')} onEdit={() => setStep(1)} />
              <SummaryLine label="Date of birth" value={watch('dob')} onEdit={() => setStep(1)} />
              <SummaryLine label="Gender" value={watch('gender')} onEdit={() => setStep(1)} />
              <SummaryLine label="Mobile network" value={watch('mobileNetwork')} onEdit={() => setStep(1)} />
              <SummaryLine label="Location" value={[areaOf({ area: watch('area'), areaOther: watch('areaOther') }), cityOf({ city: watch('city'), cityOther: watch('cityOther') }), watch('state')].filter(Boolean).join(', ')} onEdit={() => setStep(1)} />
              <SummaryLine label="Blood group" value={watch('bloodGroup') || 'Not added'} onEdit={() => setStep(2)} />
              <SummaryLine label="Email" value={watch('email') || 'Not added'} onEdit={() => setStep(2)} last />
            </Div>
            <Div className="gap-3 rounded-card bg-white p-4 shadow-tile">
              {[
                { Icon: Lock, text: 'Your records are private. We share them only with the doctors, labs and pharmacies you use.' },
                { Icon: EyeOff, text: 'KDC+ never sells or shares your health data for advertising.' },
                { Icon: ShieldCheck, text: 'You can download a copy of your data or delete your account at any time in Settings.' },
              ].map(({ Icon, text }) => (
                <Div key={text} className="flex-row items-start gap-2.5">
                  <Icon className="mt-[2px] h-[15px] w-[15px] shrink-0 text-vital-600" strokeWidth={2.3} />
                  <P className="flex-1 text-body-sm leading-[19px] text-ink-600">{text}</P>
                </Div>
              ))}
              <Div className="mt-1">{consentField}</Div>
            </Div>
          </>
        )}
      </Div>

      <StickyBar>
        {step < 3 ? (
          <Button onClick={next} icon={<ChevronRight className="h-[18px] w-[18px]" strokeWidth={2.6} />}>
            {step === 2 && !watch('email') && !watch('bloodGroup') ? 'Skip for now' : 'Continue'}
          </Button>
        ) : (
          <Button loading={formState.isSubmitting} disabled={!notice} onClick={save} icon={<Check className="h-[18px] w-[18px]" strokeWidth={2.6} />}>
            Create my account
          </Button>
        )}
      </StickyBar>
    </Screen>
  )
}

const REG_STEPS = [
  { title: 'About you', hint: 'Takes about a minute. Doctors see this before your consultation.', heading: 'About you', body: 'Your name as on a government ID, so prescriptions and reports carry it correctly.', Icon: UserRound },
  { title: 'Health', hint: 'Optional details that help in an emergency.', heading: 'Health and contact', body: 'Both are optional and can be added later from your profile.', Icon: HeartPulse },
  { title: 'Consent', hint: 'Check your details and agree to secure storage.', heading: 'Review and consent', body: 'Your consent lets KDC+ keep your health records for your care.', Icon: BadgeCheck },
] as const

function SummaryLine({ label, value, onEdit, last }: { label: string; value: string; onEdit: () => void; last?: boolean }) {
  return (
    <Div className={`flex-row items-center gap-3 py-2.5 ${last ? '' : 'border-b border-ink-100'}`}>
      <P className="w-[104px] text-body-sm text-ink-500">{label}</P>
      <P className="min-w-0 flex-1 truncate text-body-sm font-semibold text-ink-900">{value || '—'}</P>
      <Btn onPress={onEdit} className="tap" accessibilityLabel={`Edit ${label}`}>
        <Span className="text-body-sm font-bold text-brand-600">Edit</Span>
      </Btn>
    </Div>
  )
}
