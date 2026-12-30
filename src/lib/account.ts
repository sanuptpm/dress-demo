import type { Account } from '../types'

export const STATES: string[] = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal']

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
export const cleanPhone = (p: string): string => p.replace(/[\s-]/g, '').replace(/^\+91/, '').replace(/^0(?=\d{10}$)/, '')

/** Field name → what's wrong with it */
export type FormErrors<K extends string = string> = Partial<Record<K, string>>

export interface RegisterForm { name: string; email: string; password: string }

/** Sign-up form: same checks as the server */
export function checkRegister({ name, email, password }: RegisterForm): FormErrors<keyof RegisterForm> {
  const e: FormErrors<keyof RegisterForm> = {}
  if (name.trim().length < 2) e.name = 'Enter your full name'
  if (!EMAIL.test(email.trim())) e.email = 'Enter a valid email address'
  if (password.length < 8) e.password = 'Use at least 8 characters'
  return e
}

/** Account details: a phone is optional, and an address is either left empty or complete */
export interface ProfileForm { name: string; phone: string; address1: string; address2: string; city: string; state: string; pincode: string }

export function checkProfile(p: ProfileForm): FormErrors<keyof ProfileForm> {
  const e: FormErrors<keyof ProfileForm> = {}
  if (p.name.trim().length < 2) e.name = 'Enter your full name'
  if (p.phone.trim() && !/^[6-9]\d{9}$/.test(cleanPhone(p.phone))) e.phone = 'Enter a 10-digit mobile number'
  if ([p.address1, p.address2, p.city, p.state, p.pincode].some((v) => v.trim())) {
    if (p.address1.trim().length < 3) e.address1 = 'Enter your house number and street'
    if (p.city.trim().length < 2) e.city = 'Enter your city'
    if (!p.state) e.state = 'Choose your state'
    if (!/^[1-9]\d{5}$/.test(p.pincode.replace(/\s/g, ''))) e.pincode = 'Enter a 6-digit PIN code'
  }
  return e
}

const FIELDS = ['name', 'email', 'phone', 'address1', 'address2', 'city', 'state', 'pincode'] as const
const ADDRESS = ['address1', 'address2', 'city', 'state', 'pincode'] as const

export type ContactField = (typeof FIELDS)[number]
export type Contact = Record<ContactField, string>

/** Checkout form: the account's saved details win over what this browser remembered, field by field */
export function prefill(remembered: Partial<Contact> | null | undefined, account: Partial<Account> | null | undefined): Contact {
  const out = {} as Contact
  for (const k of FIELDS) out[k] = (account?.[k] || remembered?.[k] || '').toString()
  if (account?.address1) for (const k of ADDRESS) out[k] = account[k] || ''
  return out
}
