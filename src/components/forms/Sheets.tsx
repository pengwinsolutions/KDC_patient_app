import React, { useEffect, useState } from 'react'
import { MapPin } from 'lucide-react-native'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { Address, FamilyMember } from '../../types'
import { Btn, Div, Span } from '../primitives'
import { Button } from '../ui/Button'
import { Loader } from '../ui/Loader'
import { Field, RadioRow } from '../ui/Inputs'
import { SheetModal } from '../ui/Feedback'
import { FormInput, ChoiceChips } from './Fields'
import { addressSchema, cardSchema, normalizeMobile, formatMobile, upiSchema, type AddressForm, type CardForm, type UpiForm } from '../../validation/schemas'
import { useAddresses } from '../../store/addresses'
import { usePayments } from '../../store/payments'
import { patientLabel } from '../../store/family'
import { showToast } from '../../store/toast'
import { currentPin, LocationError, openLocationFix, type Pin } from '../../location/current'
import { useAppConfig } from '../../store/appConfig'
import { addressAt, addressOfPincode } from '../../services/live/geo'

/* ---------------------------------------------------------------- Address */

const ADDRESS_LABELS: AddressForm['label'][] = ['Home', 'Office', 'Other']
const PIN_SEPARATOR = ' – '

function addressDefaults(address?: Address): AddressForm {
  const [shown, pincode] = (address?.area ?? '').split(PIN_SEPARATOR)
  const city = address?.city?.trim() ?? ''
  // The app shows "area, city": the form has them apart.
  const area = city && shown?.toLowerCase().endsWith(`, ${city.toLowerCase()}`) ? shown.slice(0, -(city.length + 2)) : (shown ?? '')
  return {
    label: address?.label ?? 'Home',
    line: address?.line ?? '',
    area,
    city,
    pincode: pincode ?? '',
    phone: address ? normalizeMobile(address.phone) : '',
  }
}

/** Adds an address, or edits and deletes one when `address` is given. */
export function AddressFormSheet({ visible, address, onClose }: { visible: boolean; address?: Address; onClose: () => void }) {
  const { add, update, remove } = useAddresses.getState()
  const { control, handleSubmit, reset, watch, setValue, getValues, formState } = useForm<AddressForm>({
    resolver: zodResolver(addressSchema),
    defaultValues: addressDefaults(address),
  })
  const [pin, setPin] = useState<Pin | null>(null)
  /** '' idle · 'gps' waiting for a fix · 'address' turning the fix into an address. */
  const [locating, setLocating] = useState<'' | 'gps' | 'address'>('')
  // Shown in the location row: a toast would sit behind this sheet.
  const [locError, setLocError] = useState<LocationError | null>(null)
  /** Auto-fill (server has Google Maps): what the pin was filled from, or why it couldn't be. */
  const autofill = useAppConfig((st) => st.addressAutofill)
  const [filled, setFilled] = useState('')
  const fill = (field: keyof AddressForm, value: string, onlyIfEmpty = false) => {
    if (value && (!onlyIfEmpty || !getValues(field)?.trim())) setValue(field, value, { shouldValidate: true })
  }
  // Typing a PIN code fills the city (and the area when the PIN has just one) when they are still empty.
  const typedPin = watch('pincode')
  useEffect(() => {
    if (!visible || !autofill || !/^[1-9]\d{5}$/.test(typedPin ?? '') || getValues('city')?.trim()) return
    let live = true
    addressOfPincode(typedPin)
      .then((a) => {
        if (!live) return
        fill('city', a.city, true)
        if (a.areas?.length === 1) fill('area', a.areas[0], true)
      })
      .catch(() => undefined) // the patient types the city in
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedPin, visible, autofill])
  useEffect(() => {
    if (!visible) return
    reset(addressDefaults(address))
    setLocError(null)
    setFilled('')
    setPin(address?.lat != null && address?.lng != null ? { lat: address.lat, lng: address.lng } : null)
  }, [visible, address, reset])
  const locate = async () => {
    setLocating('gps')
    setLocError(null)
    try {
      const here = await currentPin()
      setPin(here)
      setFilled('')
      if (autofill) {
        setLocating('address')
        try {
          const a = await addressAt(here.lat, here.lng)
          fill('line', a.line, true)
          fill('area', a.area)
          fill('city', a.city)
          fill('pincode', a.pincode)
          setFilled(`Filled from your location: ${a.formatted}. Check the flat number.`)
        } catch (e) {
          setFilled(`Location pinned. ${(e as Error).message}`)
        }
      }
    } catch (e) {
      setLocError(e instanceof LocationError ? e : new LocationError('Couldn’t find your location. Try again.'))
    } finally {
      setLocating('')
    }
  }

  const save = handleSubmit(async ({ label, line, area, city, pincode, phone }) => {
    const changes = { label, line, area: `${area}${PIN_SEPARATOR}${pincode}`, city, ...(pin ?? {}), phone: formatMobile(phone) }
    if (address) await update(address.id, changes)
    else await add(changes)
    showToast(address ? 'Address updated' : 'Address added')
    onClose()
  })

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={address ? 'Edit address' : 'Add a new address'}
      footer={
        <Div className="gap-2.5">
          <Button loading={formState.isSubmitting} onClick={save}>
            {address ? 'Save address' : 'Add address'}
          </Button>
          {address && (
            <Button
              variant="text"
              className="!text-critical-600"
              onClick={async () => {
                await remove(address.id)
                showToast('Address removed')
                onClose()
              }}
            >
              Delete address
            </Button>
          )}
        </Div>
      }
    >
      <Div className="gap-4 pb-2">
        <Field label="Save as">
          <Div className="flex-row gap-2">
            <ChoiceChips
              options={ADDRESS_LABELS}
              value={watch('label')}
              onChange={(v) => setValue('label', v as AddressForm['label'])}
              chipClass="tap h-[40px] rounded-chip px-4 text-body-sm font-semibold"
            />
          </Div>
        </Field>
        <FormInput control={control} name="line" label="Flat, building and street" required placeholder="Flat 402, Lotus Residency" />
        <FormInput control={control} name="area" label="Area or locality" required placeholder="Banjara Hills" />
        <Div className=" grid-cols-2 gap-3">
          <FormInput control={control} name="city" label="City" required placeholder="Hyderabad" />
          <FormInput control={control} name="pincode" label="PIN code" required inputMode="numeric" maxLength={6} placeholder="500034" />
        </Div>
        <FormInput control={control} name="phone" mobile label="Mobile" required inputMode="numeric" placeholder="98490 42187" />
        <Btn
          onPress={() => void locate()}
          disabled={!!locating}
          accessibilityState={{ busy: !!locating }}
          className={`tap flex-row items-center gap-3 rounded-card border p-3.5 text-left ${locating ? 'border-brand-300 bg-brand-50' : 'border-transparent bg-brand-50'}`}
        >
          <Div className={`h-10 w-10 items-center justify-center rounded-full bg-white ${locating ? 'border border-brand-200' : ''}`}>
            {locating ? <Loader size="sm" /> : <MapPin className="h-[18px] w-[18px] text-brand-600" strokeWidth={2.1} />}
          </Div>
          <Div className="min-w-0 flex-1">
            <Span className="text-body-sm font-bold text-brand-700">
              {locating === 'gps' ? 'Finding your location…' : locating === 'address' ? 'Filling in your address…' : pin ? 'Location pinned' : 'Use my current location'}
            </Span>
            <Span className={`text-[11.5px] ${locError && !locating ? 'text-critical-600' : 'text-ink-500'}`}>
              {locating === 'gps'
                ? 'Getting an accurate GPS fix. Stay on this screen.'
                : locating === 'address'
                  ? 'Looking up your street, area, city and PIN code.'
                  : locError?.message ?? (filled || (pin ? 'Tap to pin again if you’re not at this address now.' : 'Stand at this address: your medicines come from the pharmacy nearest you.'))}
            </Span>
          </Div>
        </Btn>
        {locError?.fix && (
          <Button variant="text" size="sm" onClick={() => openLocationFix(locError.fix!)}>
            {locError.fix === 'location-settings' ? 'Turn on location' : 'Open settings'}
          </Button>
        )}
      </Div>
    </SheetModal>
  )
}

/* ------------------------------------------------------------------- UPI */

export function UpiFormSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { control, handleSubmit, reset } = useForm<UpiForm>({
    resolver: zodResolver(upiSchema),
    defaultValues: { upiId: '' },
  })
  useEffect(() => {
    if (visible) reset({ upiId: '' })
  }, [visible, reset])
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Add new UPI ID"
      footer={
        <Button
          onClick={handleSubmit(({ upiId }) => {
            usePayments.getState().addUpi(upiId.trim())
            onClose()
          })}
        >
          Verify and add
        </Button>
      }
    >
      <Div className="pb-2">
        <FormInput control={control} name="upiId" label="UPI ID" required placeholder="name@bank" autoCapitalize="none" autoCorrect={false} />
      </Div>
    </SheetModal>
  )
}

/* ------------------------------------------------------------------ Card */

export function CardFormSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const blank: CardForm = { number: '', name: '', expiry: '', cvv: '' }
  const { control, handleSubmit, reset } = useForm<CardForm>({
    resolver: zodResolver(cardSchema),
    defaultValues: blank,
  })
  useEffect(() => {
    if (visible) reset({ number: '', name: '', expiry: '', cvv: '' })
  }, [visible, reset])
  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Add credit or debit card"
      footer={
        <Button
          onClick={handleSubmit(({ number, name, expiry }) => {
            usePayments.getState().addCard(number.replace(/\D/g, '').slice(-4), expiry, name)
            onClose()
          })}
        >
          Save card
        </Button>
      }
    >
      <Div className="gap-4 pb-2">
        <FormInput control={control} name="number" label="Card number" required inputMode="numeric" maxLength={19} placeholder="0000 0000 0000 0000" />
        <FormInput control={control} name="name" label="Name on card" required placeholder="As printed on the card" />
        <Div className=" grid-cols-2 gap-3">
          <FormInput control={control} name="expiry" label="Expiry" required inputMode="numeric" maxLength={5} placeholder="MM/YY" />
          <FormInput control={control} name="cvv" label="CVV" required inputMode="numeric" maxLength={3} secureTextEntry placeholder="•••" />
        </Div>
      </Div>
    </SheetModal>
  )
}

/* ------------------------------------------------- Family member chooser */

export function PatientPickerSheet({
  visible,
  members,
  selectedId,
  onSelect,
  onClose,
  title = 'Who is this consultation for?',
}: {
  visible: boolean
  members: FamilyMember[]
  selectedId: string
  onSelect: (id: string) => void
  onClose: () => void
  title?: string
}) {
  return (
    <SheetModal visible={visible} onClose={onClose} title={title}>
      <Div className="gap-2 pb-2">
        {members.map((m) => (
          <RadioRow
            key={m.id}
            title={patientLabel(m)}
            subtitle={<Span>{m.age} yrs · {m.gender}</Span>}
            selected={m.id === selectedId}
            onClick={() => {
              onSelect(m.id)
              onClose()
            }}
          />
        ))}
      </Div>
    </SheetModal>
  )
}

/**
 * Live: who a lab test or medicine order is for. Shows the chosen family member (the account
 * holder until changed) and opens the picker; hidden when there's no one else on the account.
 */
export function MemberChoice({ members, selectedId, onSelect, label, title }: { members: FamilyMember[]; selectedId: string; onSelect: (id: string) => void; label: string; title: string }) {
  const [open, setOpen] = React.useState(false)
  if (members.length < 2) return null
  const chosen = members.find((m) => m.id === selectedId) ?? members.find((m) => m.primary) ?? members[0]
  return (
    <>
      <Btn onPress={() => setOpen(true)} className="tap flex-row w-full items-center gap-3 rounded-tile bg-white p-3.5 text-left ring-1 ring-inset ring-ink-100" accessibilityLabel={`${label}: ${patientLabel(chosen)}. Change`}>
        <Span className="min-w-0 flex-1">
          <Span className="block text-caption text-ink-400">{label}</Span>
          <Span className="block text-body-lg font-semibold text-ink-900">{chosen.primary ? `${chosen.name} (Self)` : patientLabel(chosen)}</Span>
        </Span>
        <Span className="text-body-sm font-semibold text-brand-600">Change</Span>
      </Btn>
      <PatientPickerSheet visible={open} members={members} selectedId={chosen.id} onSelect={onSelect} onClose={() => setOpen(false)} title={title} />
    </>
  )
}
