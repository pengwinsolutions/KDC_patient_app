/* Models shared by the service layer, the stores and the screens. */

export type ConsultMode = 'video' | 'audio' | 'clinic'
export type BenefitArea = 'consultations' | 'pharmacy' | 'diagnostics'
export type Gender = 'Male' | 'Female' | 'Other'

/* ----------------------------------------------------------------- Patient */

export interface Profile {
  id: string
  /** Live: the patient code (KDC-P-…) shown on the profile. */
  code?: string
  name: string
  firstName: string
  mobile: string
  mobileMasked: string
  email: string
  /** Display form, e.g. "14 Mar 1991". */
  dob: string
  age: number
  gender: string
  bloodGroup: string
  photo?: string
  city: string
  /** The state or union territory, as listed in domain/cities (STATES). */
  state?: string
  /** The area or locality in the city (Miyapur): the closest doctors come first. */
  area?: string
  /** The mobile operator of the registered number, as shown: Jio, Airtel, Vi, BSNL or Other. */
  mobileNetwork?: string
}

export interface FamilyMember {
  id: string
  name: string
  relation: string
  age: number
  dob: string
  gender: string
  blood: string
  photo?: string
  primary?: boolean
  records: number
  mobile?: string
  /** When a parent or guardian consented for this child; unset until they do. */
  guardianConsentAt?: string | null
}

export interface MedicalInfo {
  bloodGroup: string
  allergies: string[]
  conditions: string[]
  medications: string[]
  surgeries: string[]
  emergency: { name: string; relation: string; mobile: string }
  height: string
  weight: string
}

export interface Address {
  id: string
  label: 'Home' | 'Office' | 'Other'
  line: string
  area: string
  phone: string
  isDefault: boolean
  /** Live: the address's city (labs in it are offered first). */
  city?: string
  /** The address's map pin ("Use my current location"): medicine orders go to the pharmacy nearest it. */
  lat?: number
  lng?: number
}

/* ----------------------------------------------------------------- Doctors */

export interface DoctorDetail {
  credentials: { title: string; org: string; years: string }[]
  areas: string[]
}

export interface Doctor extends DoctorDetail {
  id: string
  /** An Apollo doctor (set by KDC+): shown on its own card. */
  apollo?: boolean
  name: string
  qualification: string
  specialty: string
  /** Further specializations beyond the main one (live), e.g. ['Diabetology']. */
  moreSpecialties?: string[]
  experience: number
  rating: number
  reviews: number
  languages: string[]
  hospital: string
  locality: string
  /** Live: the doctor's city. */
  city?: string
  /** Live: in the patient's city (the directory was asked with it). */
  nearby?: boolean
  /** Live: in the patient's area (same locality, or within a few km of it). */
  inArea?: boolean
  distanceKm: number
  photo: string
  fees: Record<ConsultMode, number>
  nextSlot: string
  availableToday: boolean
  gender: 'Male' | 'Female'
  regNo: string
  about: string
  consults: number
  recommendPct: number
  /** Live: the consultation types offered (a mode not offered has fee 0). */
  modes?: ConsultMode[]
  /** Live: the registering medical council. */
  council?: string
  /** Live: the doctor's clinic, for in-person visits. */
  clinicAddress?: string
  onLeave?: boolean
  /** Live: the directory's specialty slug. */
  specialtySlug?: string
}

export interface Review {
  id: string
  name: string
  rating: number
  when: string
  mode: string
  text: string
}

export interface Specialty {
  id: string
  name: string
  count: number
  icon: string
}

export interface Clinic {
  id: string
  name: string
  address: string
  distanceKm: number
  slots: number
  photo: string
  timing: string
}

/* ------------------------------------------------------------ Appointments */

export interface AppointmentFeedback {
  rating: number
  tags: string[]
  note: string
}

export interface Appointment {
  id: string
  bookingId: string
  doctorId: string
  mode: ConsultMode
  date: string
  /** Sortable date, kept beside the display string. */
  dateIso: string
  time: string
  status: 'confirmed' | 'completed' | 'cancelled' | 'in-progress'
  fee: number
  platformFee: number
  discount: number
  discountLabel?: string
  location?: string
  for: string
  paidVia?: string
  reason?: string
  cancelledOn?: string
  feedback?: AppointmentFeedback
  /** Live: what the server allows now, and the linked records. */
  memberId?: string
  startsAt?: string
  /** Live: the booked length, in minutes. */
  durationMin?: number
  /** Live: the patient didn't come (server status no_show); it is listed with the cancelled ones. */
  missed?: boolean
  paymentStatus?: string
  refundAmount?: number
  lateFee?: number
  lateMinutes?: number
  canCancel?: boolean
  canReschedule?: boolean
  /** Live: the patient is waiting and the doctor hasn't joined: they may reschedule for free. */
  doctorLate?: boolean
  canGiveFeedback?: boolean
  prescriptionCode?: string
  /** Live: the call has ended and the doctor is still writing the notes / prescription. */
  prescriptionPending?: boolean
  /** Live: the doctor started the consultation and the call is still running (the patient can rejoin). */
  callLive?: boolean
  /** Live: the patient has been in the waiting room (server status 'waiting') and the doctor hasn't started yet. */
  waitingRoom?: boolean
  /** Live: a slot held for payment that hasn't been paid (pending_payment): Pay now or cancel. */
  paymentRequired?: boolean
  /** Live: when that hold lapses (ISO). */
  holdExpiresAt?: string
}

/* ------------------------------------------------------------ Prescription */

export interface PrescribedMedicine {
  name: string
  generic: string
  dosage: string
  frequency: string
  duration: string
  note: string
  /** Live: the pharmacy catalogue entry the doctor picked, if any. */
  medicineId?: number
  /** Live: that catalogue entry's code (the app's medicine id), when the doctor picked one. */
  medicineCode?: string
  /** Live: the strength the doctor wrote ("40 mg"), when given apart from the name. */
  strength?: string
}

export interface PrescriptionDoc {
  id: string
  doctorId: string
  date: string
  time: string
  patient: { name: string; age: number; gender: string; id: string }
  vitals: { bp: string; pulse: string; weight: string; spo2: string }
  diagnosis: string[]
  medicines: PrescribedMedicine[]
  advice: string[]
  investigations: string[]
  followUp: string
  /** Live: the follow-up date the doctor set (YYYY-MM-DD), when one is required. */
  followUpDate?: string
  /** Live: still valid for ordering medicines (issued, not past its valid-until date). */
  active?: boolean
  /** Live: the doctor cancelled it (never valid for ordering), and why. */
  cancelled?: boolean
  cancelReason?: string
  /** Live: how the consultation happened. */
  mode?: 'video' | 'audio' | 'clinic'
  /** Live: after an in-clinic visit, the partner pharmacy it was sent to for collection. */
  pharmacy?: SharedPharmacy
}

export interface SharedPharmacy {
  name: string
  address: string | null
  phone: string | null
  /** new/viewed: waiting for the patient; dispensed: medicines handed over; withdrawn: the doctor cancelled it. */
  status: 'new' | 'viewed' | 'dispensed' | 'withdrawn'
  dispensedAt: string | null
}

export interface PrescriptionSummary {
  id: string
  doctorId: string
  date: string
  specialty: string
  items: number
  status: 'active' | 'completed' | 'cancelled'
  rxId: string
  /** Live: the consultation it was issued in, and the medicine names (for search). */
  appointmentId?: string
  medicineNames?: string[]
}

/* ---------------------------------------------------------------- Pharmacy */

export interface Medicine {
  id: string
  name: string
  generic: string
  brand: string
  pack: string
  mrp: number
  price: number
  rx: boolean
  inStock: boolean
  photo: string
  category: string
}

export interface MedicineDetail {
  about: string
  sideEffects: string[]
}

export interface PharmacyCategory {
  id: string
  name: string
  items: number
}

export interface CartLine {
  medicineId: string
  qty: number
  /** A first-launch line; list screens keep their Add button until it is touched. */
  seeded?: boolean
}

export type CartPrescription =
  | {
      source: 'kdc'
      label: string
      /** Live: the KDC+ prescription's code. */
      code?: string
      /** What the prescription lists (its coverage of the cart is judged against these). */
      items?: { name: string; generic: string; strength?: string; medicineCode?: string }[]
      /** Prescribed medicines the catalogue doesn't have, and ones it has but out of stock (reorder). */
      notFound?: string[]
      unavailable?: string[]
    }
  | { source: 'upload'; label: string; uploadId: string }

export interface PharmacyOrder {
  id: string
  kind: 'pharmacy'
  /** Epoch ms; 0 for catalogue orders whose stage never advances. */
  placedAt: number
  placed: string
  eta: string
  etaWhen: string
  /** Live lines carry the name and price charged, since the medicine may not be in the loaded catalogue. */
  lines: { medicineId: string; qty: number; name?: string; price?: number }[]
  amount: number
  /** The blueprint quotes this figure on the tracking screen only. */
  trackedTotal?: number
  address: string
  partner: string
  /**
   * Live: a KDC+ fleet agent's number is never shown (mobile null): their agent code instead.
   * The pharmacy's own rider has a mobile to call.
   */
  rider: { name: string; mobile: string | null; agentCode?: string | null }
  /** Live: the server's status label ("Packed at pharmacy"), and whether it was cancelled or returned. */
  statusLabel?: string
  cancelled?: boolean
  rxRequired?: boolean
  /** Live: the prescription has been checked (a KDC+ prescription, or a pharmacist verified the upload). */
  rxVerified?: boolean
  /** Live: what's still owed (an online order whose payment hasn't completed). */
  paymentRequired?: boolean
  /** Live: while payment is owed, when the server releases the held stock (ISO). */
  holdExpiresAt?: string | null
  fixedStage?: number
  stageTimes?: string[]
  payment: string
  /** Live: the server's status (`out_for_delivery`, `delivery_failed`, `returned`…). */
  status?: string
  /** Live: the 4-digit code to give the rider, only while out for delivery (and not locked). */
  deliveryOtp?: string | null
  /** Live: collected at the store, not delivered (deliveryOtp is then the pickup code). */
  pickup?: boolean
  /** Live, pickup: the store to collect from, once a pharmacy has the order. */
  store?: { name: string; address: string; phone: string | null; lat: number | null; lng: number | null } | null
  /** Live: out for delivery, but the code was locked after too many wrong tries. */
  deliveryCodeLocked?: boolean
  /** Live (tracking): each time the order went out, oldest first. */
  deliveryAttempts?: DeliveryAttempt[]
  /** Live: why it was cancelled or returned ("Returned to store: nobody was home"). */
  cancelReason?: string
  /** Live: refunded on a cancel or return (0 for cash on delivery). */
  refundAmount?: number
  /** Live: when it was cancelled ("30 Nov 2026, 5:30 PM"). */
  cancelledAt?: string
  /** Live: the bill as the server charged it. */
  bill?: { subtotal: number; memberSaving: number; deliveryFee: number; total: number }
  /** Live: the partner pharmacy's area, once one has the order. */
  partnerLocality?: string
  /** Live: a partner pharmacy has the order (orders are routed to one after they're placed). */
  partnerAssigned?: boolean
}

/** One trip out with a medicine order; `reason` is the server's words for a failed one. */
export interface DeliveryAttempt {
  attempt: number
  outAt: string | null
  outcome: 'out' | 'delivered' | 'failed' | string
  reason: string | null
  endedAt: string | null
}

/* ------------------------------------------------------------- Diagnostics */

export interface LabTest {
  id: string
  name: string
  short: string
  parameters: number
  price: number
  mrp: number
  fasting: string
  reportIn: string
  homeCollection: boolean
  category: string
  description: string
  prep: string[]
}

export interface TestDetail {
  covers: string[]
  audience: string[]
}

export interface TestCategory {
  id: string
  name: string
  tests: number
}

export interface Lab {
  id: string
  name: string
  rating: number
  reviews: number
  distanceKm: number
  price: number
  homeCollection: boolean
  nabl: boolean
  slots: number
  photo: string
  locality: string
  /** Live: this lab's price for each test code loaded so far (GET /public/labs?tests=). */
  testPrices?: Record<string, number>
  reportHours?: number
  /** Live: whether it collects at home at a pincode (its service areas), per pincode looked up. */
  homeAt?: Record<string, boolean>
  /** Live: whether it is in a city (lower-case), per city looked up. */
  inCity?: Record<string, boolean>
}

export type CollectionMethod = 'Home Collection' | 'Lab Visit'

export interface DiagnosticOrder {
  id: string
  kind: 'diagnostics'
  placedAt: number
  testId: string
  labId: string
  method: CollectionMethod
  date: string
  slot: string
  slotCompact: string
  address: string
  technician: { name: string; id: string; mobile: string }
  /** Live: the booking's tests and lab, as booked (the catalogue may not have them loaded). */
  title?: string
  testNames?: string[]
  labName?: string
  /** Live: the collection day (YYYY-MM-DD). */
  slotDate?: string
  statusLabel?: string
  canCancel?: boolean
  /** Live: the code the patient reads out to the technician at the door. */
  collectionCode?: string
  /** Live: locked after too many wrong codes at the door; operations issues a new one. */
  codeLocked?: boolean
  /** Live: the lab report codes for this booking, once issued. */
  reportCodes?: string[]
  /** Live: paid online, or in cash to the technician / at the lab. */
  paymentType?: 'online' | 'cash'
  /** Live: the server's payment state (unpaid, paid, refunded, partially_refunded, waived). */
  paymentStatus?: string
  /** Live: the server's bill (total is `amount`): the member saving applies after the lab-visit discount; the home fee is added last. */
  bill?: { subtotal: number; visitDiscount: number; memberSaving: number; homeFee: number; cashDue?: number; cashDueCollected?: boolean; cashDueOutstanding?: number }
  /** Live, cancelled: what was refunded. */
  refunded?: number
  paymentRequired?: boolean
  /** Live: while payment is owed, when the server releases the held slot (ISO). */
  holdExpiresAt?: string | null
  amount: number
  /** Price before the member rate, present once an order is actually billed. */
  listed?: number
  fixedStage?: number
  stageTimes?: string[]
  status: 'active' | 'cancelled'
  reportedWhen?: string
  /** Live: the patient may move the collection to another window, and how many moves are left. */
  canReschedule?: boolean
  reschedulesLeft?: number
  /** Live: the collection window passed without the collection starting. */
  missed?: boolean
  /** Live: a sample has to be collected again (who, why, and the new window). */
  recollection?: { reason: string | null; people: string[]; when: string } | null
}

export type Order = PharmacyOrder | DiagnosticOrder

export interface PatientReport {
  id: string
  name: string
  kind: 'blood' | 'imaging'
  lab: string
  date: string
  month: string
  status: 'ready' | 'processing'
  flagged: number
  pages: number
  /** Live: the full name of the person tested. */
  person?: string
  /** Live: the lab booking it came from, to track it while the report is processing. */
  bookingCode?: string
  /** Live: when the sample was collected (a day label), if known. */
  collected?: string
}

/* ----------------------------------------------------------------- Records */

export interface TimelineEvent {
  id: string
  type: 'consultation' | 'prescription' | 'pharmacy' | 'lab' | 'report' | 'followup'
  title: string
  meta: string
  date: string
  time: string
  /** Live: the code of what it's about (appointment, prescription, report, order, lab booking). */
  ref?: string
}

export interface UploadedDocument {
  id: string
  name: string
  size: string
  uri?: string
  kind: 'image' | 'pdf'
  progress: number
  status: 'uploading' | 'done' | 'failed'
  /** Live: the uploaded file's id on the server (sent with the order as a prescription). */
  fileId?: number
  /** Why the upload failed, in the server's words when it said (file type, size). */
  error?: string
}

/* ---------------------------------------------------------------- Payments */

export interface PaymentMethod {
  id: string
  /** `online`: live builds, Cashfree checkout (the patient picks UPI, card, net banking or a wallet there). */
  kind: 'upi' | 'card' | 'netbanking' | 'wallet' | 'cod' | 'online'
  /** Live: the server's default saved method. */
  isDefault?: boolean
  label: string
  sub: string
  brand: string
}

export interface PaymentRecord {
  id: string
  type: 'Consultation' | 'Pharmacy' | 'Diagnostics' | 'Membership'
  title: string
  date: string
  amount: number
  status: 'paid' | 'refunded' | 'failed'
  method: string
  ref: string
  /** Live: partly refunded amounts and the invoice for the payment. */
  refundedAmount?: number
  invoiceNumber?: string | null
}

/* -------------------------------------------------------------- Membership */

export interface Plan {
  id: string
  name: string
  price: number
  /** Billed period in months — drives the per-month figure shown on the card. */
  months: number
  discount: number
  /** Each area's discount when the plan sets pharmacy / lab tests apart (else `discount` for all). */
  discounts?: Partial<Record<BenefitArea, number>>
  tag?: string
  best?: boolean
  /** Live: the server's GST and total for the plan. */
  gst?: number
  total?: number
}

export interface SavingsEntry {
  id: string
  area: BenefitArea
  label: string
  date: string
  listed: number
  saved: number
}

export interface MembershipRecord {
  status: 'active' | 'expired' | 'none'
  planId: string
  since: string
  renews: string
  daysLeft: number
  autoRenew: boolean
  ledger: SavingsEntry[]
  /** Live: what was paid (GST included) and the plan as it was bought; its price may have changed, or it may be off sale. */
  paidTotal?: number
  planName?: string
  planMonths?: number
}

/* ----------------------------------------------------------- Notifications */

export type NotificationCategory =
  | 'Appointments'
  | 'Prescriptions'
  | 'Diagnostics'
  | 'Pharmacy'
  | 'Payments'
  | 'System'

export interface NotificationItem {
  id: string
  group: 'Today' | 'Yesterday' | 'This week' | 'Earlier'
  category: NotificationCategory
  title: string
  body: string
  time: string
  unread: boolean
  action?: string
  /** Live: what it opens (the server's `data`): a booking, order, report… by its code. */
  target?: { type: string; code: string | null }
}

export interface HelpTopic {
  id: string
  title: string
  body: string
  articles: number
}

export interface HelpQuestion {
  id: string
  question: string
  answer: string
}
