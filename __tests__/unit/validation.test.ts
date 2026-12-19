import {
  addressSchema,
  cardSchema,
  familySchema,
  formatMobile,
  loginSchema,
  maskMobile,
  medicalSchema,
  normalizeMobile,
  otpSchema,
  profileSchema,
  upiSchema,
} from '../../src/validation/schemas'
import { isMinor } from '../../src/store/profile'

const errorOf = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? null : r.error?.issues[0].message

describe('mobile', () => {
  it('accepts exactly 10 digits, with spaces', () => {
    expect(loginSchema.safeParse({ mobile: '98490 42187' }).success).toBe(true)
    expect(loginSchema.safeParse({ mobile: '9849042187' }).success).toBe(true)
  })

  it('rejects too few or too many digits', () => {
    expect(errorOf(loginSchema.safeParse({ mobile: '' }))).toBe('Enter your 10-digit mobile number')
    expect(errorOf(loginSchema.safeParse({ mobile: '98490' }))).toBe('Enter all 10 digits — 5 entered')
    expect(errorOf(loginSchema.safeParse({ mobile: '984904218712' }))).toBe('Enter only 10 digits')
  })

  it('needs an Indian mobile starting 6–9, as the server does', () => {
    expect(errorOf(loginSchema.safeParse({ mobile: '5849042187' }))).toBe('Indian mobile numbers start with 6, 7, 8 or 9')
    expect(loginSchema.safeParse({ mobile: '+91 61234 56789' }).success).toBe(true)
  })

  it('normalizes, formats and masks', () => {
    expect(normalizeMobile('+91 98490 42187')).toBe('9849042187')
    expect(formatMobile('9849042187')).toBe('+91 98490 42187')
    expect(maskMobile('9849042187')).toBe('+91 98490 •••• 87')
  })
})

describe('otp', () => {
  it('needs six digits', () => {
    expect(otpSchema.safeParse({ code: '123456' }).success).toBe(true)
    expect(otpSchema.safeParse({ code: '1234' }).success).toBe(false)
    expect(otpSchema.safeParse({ code: 'abcdef' }).success).toBe(false)
  })
})

describe('profile', () => {
  const valid = { name: 'Aarav Sharma', dob: '14 Mar 1991', gender: 'Male', email: 'a@b.co', bloodGroup: 'O+', mobileNetwork: 'Jio', state: 'Telangana', city: 'Hyderabad', cityOther: '', area: 'Miyapur', areaOther: '', consent: true }

  it('accepts a complete profile and a blank email', () => {
    expect(profileSchema.safeParse(valid).success).toBe(true)
    expect(profileSchema.safeParse({ ...valid, email: '' }).success).toBe(true)
  })

  it('asks for the city, and for its name when it is not listed', () => {
    expect(profileSchema.safeParse({ ...valid, state: '' }).error?.issues[0]?.message).toBe('Select your state')
    expect(profileSchema.safeParse({ ...valid, city: '' }).error?.issues[0]?.message).toBe('Select your city')
    expect(profileSchema.safeParse({ ...valid, city: 'Other city', cityOther: ' ' }).error?.issues[0]?.message).toBe('Enter your city')
    expect(profileSchema.safeParse({ ...valid, city: 'Other city', cityOther: 'Siddipet 2' }).error?.issues[0]?.message).toBe('Use letters only')
    expect(profileSchema.safeParse({ ...valid, city: 'Other city', cityOther: 'Siddipet' }).success).toBe(true)
    // The area: picked, or typed when it isn't listed.
    expect(profileSchema.safeParse({ ...valid, area: '' }).error?.issues[0]?.message).toBe('Select or type your area')
    expect(profileSchema.safeParse({ ...valid, area: 'Other area', areaOther: '' }).error?.issues[0]?.message).toBe('Enter your area')
    expect(profileSchema.safeParse({ ...valid, area: 'Other area', areaOther: 'Hafeezpet' }).success).toBe(true)
  })

  it('asks for the mobile network', () => {
    const r = profileSchema.safeParse({ ...valid, mobileNetwork: '' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('Select your mobile network')
  })

  it('requires consent, a valid email and date', () => {
    expect(profileSchema.safeParse({ ...valid, consent: false }).success).toBe(false)
    expect(profileSchema.safeParse({ ...valid, email: 'nope' }).success).toBe(false)
    expect(profileSchema.safeParse({ ...valid, dob: '' }).success).toBe(false)
  })

  it('is for people aged 18 or over', () => {
    expect(errorOf(profileSchema.safeParse({ ...valid, dob: `1 Jan ${new Date().getFullYear() - 10}` }))).toBe('KDC+ accounts are for people aged 18 or over. A parent or guardian can add you to theirs.')
  })

  it('rejects digits in a name', () => {
    expect(profileSchema.safeParse({ ...valid, name: 'A1' }).success).toBe(false)
  })
})

describe('family member', () => {
  const valid = { name: 'Priya S', relation: 'Spouse', dob: '02 Jun 1994', gender: 'Female', blood: '', mobile: '', guardianConsent: false }

  it('allows an empty optional mobile', () => {
    expect(familySchema.safeParse(valid).success).toBe(true)
  })

  it('needs a guardian’s consent for a child, until the 18th birthday', () => {
    const child = { ...valid, dob: `1 Jan ${new Date().getFullYear() - 10}` }
    expect(familySchema.safeParse(child).error?.issues[0]).toMatchObject({ path: ['guardianConsent'] })
    expect(familySchema.safeParse({ ...child, guardianConsent: true }).success).toBe(true)
    const today = new Date(2026, 11, 19)
    expect(isMinor('20 Dec 2008', today)).toBe(true)
    expect(isMinor('19 Dec 2008', today)).toBe(false)
  })

  it('rejects a partial mobile', () => {
    expect(familySchema.safeParse({ ...valid, mobile: '123' }).success).toBe(false)
  })

  it('requires dob and gender', () => {
    expect(familySchema.safeParse({ ...valid, dob: '' }).success).toBe(false)
    expect(familySchema.safeParse({ ...valid, gender: '' }).success).toBe(false)
  })
})

describe('address', () => {
  const valid = { label: 'Home', line: 'Flat 402, Lotus', area: 'Banjara Hills', city: 'Hyderabad', pincode: '500034', phone: '9849042187' }

  it('needs a 6-digit PIN and full line', () => {
    expect(addressSchema.safeParse(valid).success).toBe(true)
    expect(addressSchema.safeParse({ ...valid, pincode: '5000' }).success).toBe(false)
    expect(addressSchema.safeParse({ ...valid, pincode: '050034' }).success).toBe(false)
    expect(addressSchema.safeParse({ ...valid, line: 'A' }).success).toBe(false)
    expect(addressSchema.safeParse({ ...valid, city: '' }).success).toBe(false) // the city routes the order
  })
})

describe('payment details', () => {
  it('validates UPI IDs', () => {
    expect(upiSchema.safeParse({ upiId: 'aarav@okhdfc' }).success).toBe(true)
    expect(upiSchema.safeParse({ upiId: 'fail@upi' }).success).toBe(true)
    expect(upiSchema.safeParse({ upiId: 'no-at-sign' }).success).toBe(false)
  })

  it('validates card number, expiry and cvv', () => {
    const card = { number: '4111 1111 1111 1111', name: 'Aarav Sharma', expiry: '12/99', cvv: '123' }
    expect(cardSchema.safeParse(card).success).toBe(true)
    expect(cardSchema.safeParse({ ...card, number: '4111' }).success).toBe(false)
    expect(cardSchema.safeParse({ ...card, expiry: '01/20' }).success).toBe(false)
    expect(cardSchema.safeParse({ ...card, expiry: '13/99' }).success).toBe(false)
    expect(cardSchema.safeParse({ ...card, cvv: '12' }).success).toBe(false)
  })
})

describe('medical', () => {
  const valid = { bloodGroup: 'O+', height: '176 cm', weight: '74 kg', emergencyName: 'Priya Sharma', emergencyRelation: 'Spouse', emergencyMobile: '+91 98661 20945' }

  it('accepts the seeded medical record and rejects bad values', () => {
    expect(medicalSchema.safeParse(valid).success).toBe(true)
    expect(medicalSchema.safeParse({ ...valid, height: 'tall' }).success).toBe(false)
    expect(medicalSchema.safeParse({ ...valid, emergencyMobile: '123' }).success).toBe(false)
  })

  it('allows an empty record, uses the server’s ranges, and needs a contact’s name and mobile together', () => {
    const empty = { bloodGroup: '', height: '', weight: '', emergencyName: '', emergencyRelation: '', emergencyMobile: '' }
    expect(medicalSchema.safeParse(empty).success).toBe(true)
    expect(medicalSchema.safeParse({ ...empty, height: '300' }).success).toBe(false)
    expect(medicalSchema.safeParse({ ...empty, weight: '0' }).success).toBe(false)
    expect(medicalSchema.safeParse({ ...empty, emergencyName: 'Asha Rao' }).success).toBe(false)
  })

  it('needs the contact’s relationship, which the server requires', () => {
    const noRelation = medicalSchema.safeParse({ ...valid, emergencyRelation: '' })
    expect(noRelation.success).toBe(false)
    expect(noRelation.error?.issues[0]).toMatchObject({ path: ['emergencyName'], message: 'Choose how this contact is related to you' })
  })
})
