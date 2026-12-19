import { z } from 'zod'
import { mobileProblem } from '../utils/mobileInput'
import { HEIGHT_CM, measureError, WEIGHT_KG } from '../domain/medical'
import { isMinor } from '../store/profile'

const digits = (s: string) => s.replace(/\D/g, '')

/** Accepts spaces and a +91 prefix; what matters is the 10 digits. */
const stripCountry = (s: string) => {
  const d = digits(s)
  return d.length === 12 && d.startsWith('91') ? d.slice(2) : d
}

/** The server's rule: 10 digits starting 6–9 (Indian mobile numbers). */

const requiredMobile = z.string().superRefine((s, ctx) => {
  const problem = mobileProblem(s)
  if (problem) ctx.addIssue({ code: 'custom', message: problem })
})

const optionalMobile = z.string().superRefine((s, ctx) => {
  const problem = s.trim() ? mobileProblem(s) : null
  if (problem) ctx.addIssue({ code: 'custom', message: problem })
})

const personName = z
  .string()
  .trim()
  .min(2, 'Enter the full name')
  .regex(/^[\p{L} .'-]+$/u, 'Use letters only')

export const normalizeMobile = stripCountry

export const formatMobile = (mobile: string) => {
  const d = stripCountry(mobile)
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`
}

export const maskMobile = (mobile: string) => {
  const d = stripCountry(mobile)
  return `+91 ${d.slice(0, 5)} •••• ${d.slice(8)}`
}

export const loginSchema = z.object({ mobile: requiredMobile })
export type LoginForm = z.infer<typeof loginSchema>

/** The sign-in code form for a code of `length` digits (the server's `auth.otpLength`). */
export const otpSchemaFor = (length: number) =>
  z.object({
    code: z.string().regex(new RegExp(`^\\d{${length}}$`), `Enter all ${length} digits of the code`),
  })
export const otpSchema = otpSchemaFor(6)
export type OtpForm = z.infer<typeof otpSchema>

export const profileSchema = z.object({
  name: personName,
  dob: z
    .string()
    .min(1, 'Select your date of birth')
    .refine((d) => !isMinor(d), 'KDC+ accounts are for people aged 18 or over. A parent or guardian can add you to theirs.'),
  gender: z.string().min(1, 'Select your gender'),
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
  bloodGroup: z.string(),
  mobileNetwork: z.string().min(1, 'Select your mobile network'),
  state: z.string().min(1, 'Select your state'),
  city: z.string().min(1, 'Select your city'),
  /** Typed when the city isn't listed ("Other city"). */
  cityOther: z.string(),
  /** Picked from the city's areas, or typed (a city whose areas aren't listed). */
  area: z.string().trim().min(2, 'Select or type your area'),
  /** Typed when the area isn't listed ("Other area"). */
  areaOther: z.string(),
  consent: z.boolean().refine(Boolean, 'Your consent is needed to store health information'),
}).superRefine((v, ctx) => {
  if (v.area.trim().length > 120) ctx.addIssue({ code: 'custom', path: ['area'], message: 'Keep it under 120 characters' })
  if (v.area === 'Other area') {
    const area = v.areaOther.trim()
    if (area.length < 2) ctx.addIssue({ code: 'custom', path: ['areaOther'], message: 'Enter your area' })
    else if (area.length > 120) ctx.addIssue({ code: 'custom', path: ['areaOther'], message: 'Keep it under 120 characters' })
  }
  if (v.city !== 'Other city') return
  const name = v.cityOther.trim()
  if (name.length < 2) ctx.addIssue({ code: 'custom', path: ['cityOther'], message: 'Enter your city' })
  else if (name.length > 80 || !/^[\p{L} .'-]+$/u.test(name)) ctx.addIssue({ code: 'custom', path: ['cityOther'], message: 'Use letters only' })
})
export type ProfileForm = z.infer<typeof profileSchema>

export const familySchema = z.object({
  name: personName,
  relation: z.string().min(1, 'Select a relationship'),
  dob: z.string().min(1, 'Select a date of birth'),
  gender: z.string().min(1, 'Select a gender'),
  blood: z.string(),
  mobile: optionalMobile,
  /** Needed for a child (under 18); already true when it was given before. */
  guardianConsent: z.boolean(),
}).refine((f) => !isMinor(f.dob) || f.guardianConsent, {
  path: ['guardianConsent'],
  message: 'Confirm that you are this child’s parent or legal guardian and consent to KDC+ storing their health information',
})
export type FamilyForm = z.infer<typeof familySchema>

export const nomineeSchema = z.object({
  name: personName.max(120, 'Keep it under 120 characters'),
  relation: z.string().trim().min(2, 'Enter how they are related to you').max(40, 'Keep it under 40 characters'),
  mobile: requiredMobile,
  email: z.union([z.literal(''), z.email('Enter a valid email address')]),
})
export type NomineeForm = z.infer<typeof nomineeSchema>

export const addressSchema = z.object({
  label: z.enum(['Home', 'Office', 'Other']),
  line: z.string().trim().min(5, 'Enter the flat, building and street'),
  area: z.string().trim().min(3, 'Enter the area or locality'),
  city: z.string().trim().min(2, 'Enter the city'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  phone: requiredMobile,
})
export type AddressForm = z.infer<typeof addressSchema>

export const upiSchema = z.object({
  upiId: z.string().trim().regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Enter a valid UPI ID, like name@bank'),
})
export type UpiForm = z.infer<typeof upiSchema>

const expiryIsFuture = (value: string, now = new Date()) => {
  const match = /^(\d{2})\/(\d{2})$/.exec(value)
  if (!match) return false
  const month = Number(match[1])
  if (month < 1 || month > 12) return false
  const lastMoment = new Date(2000 + Number(match[2]), month, 0, 23, 59, 59)
  return lastMoment >= now
}

export const cardSchema = z.object({
  number: z.string().refine((s) => digits(s).length === 16, 'Enter the 16-digit card number'),
  name: personName,
  expiry: z.string().refine((s) => expiryIsFuture(s), 'Enter a valid expiry, as MM/YY'),
  cvv: z.string().regex(/^\d{3}$/, 'Enter the 3-digit CVV'),
})
export type CardForm = z.infer<typeof cardSchema>

/**
 * Medical information. A new record starts empty, so every part is optional; what is entered
 * must be valid by the server's own limits (src/domain/medical), and an emergency contact needs
 * a name, a relationship and a mobile number together (the server requires all three).
 */
export const medicalSchema = z
  .object({
    bloodGroup: z.string(),
    height: z.string().superRefine((v, ctx) => {
      const error = measureError(v, HEIGHT_CM, 'cm')
      if (error) ctx.addIssue({ code: 'custom', message: error })
    }),
    weight: z.string().superRefine((v, ctx) => {
      const error = measureError(v, WEIGHT_KG, 'kg')
      if (error) ctx.addIssue({ code: 'custom', message: error })
    }),
    emergencyName: z.union([z.literal(''), personName]),
    emergencyRelation: z.string().trim(),
    emergencyMobile: optionalMobile,
  })
  .refine((f) => !f.emergencyName.trim() || f.emergencyMobile.trim(), { path: ['emergencyMobile'], message: 'Enter the contact’s mobile number' })
  .refine((f) => !f.emergencyMobile.trim() || f.emergencyName.trim(), { path: ['emergencyName'], message: 'Enter the contact’s name' })
  // Shown under the name: the relationship chips have no error line of their own.
  .refine((f) => !f.emergencyName.trim() || f.emergencyRelation.trim().length >= 2, { path: ['emergencyName'], message: 'Choose how this contact is related to you' })
export type MedicalForm = z.infer<typeof medicalSchema>
