/**
 * Client-side validation without shipping a schema library to every auth
 * route. The API remains the source of truth; these checks only provide fast
 * feedback before a request is sent.
 */

export const PATTERNS = {
  EMAIL: /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
  PASSWORD: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&^#()_+=\-[\]{}|;:'",.<>/?~`]).{8,64}$/,
  PHONE: /^(?:\+?855[\s-]?)?[0-9\s-]{7,12}$|^(?:0[1-9][0-9\s-]{6,9})$|^(\+?[0-9]{8,15})$/,
  FULL_NAME: /^[a-zA-Z\u1780-\u17FF\s'.\-]{2,60}$/,
  OTP: /^[a-zA-Z0-9]{6}$/,
}

function schema(fields, check) {
  return {
    validate(data = {}) {
      const value = {}
      fields.forEach((field) => {
        if (data[field] !== undefined) value[field] = data[field]
      })
      const message = check(value, value)
      return {
        error: message ? { details: [{ message }] } : null,
        value,
      }
    },
  }
}

function text(data, value, field, requiredMessage, invalidMessage, pattern) {
  if (value === undefined || value === null || value === '') return requiredMessage
  if (typeof value !== 'string') return invalidMessage
  const normalized = value.trim()
  data[field] = normalized
  if (!normalized) return requiredMessage
  if (pattern && !pattern.test(normalized)) return invalidMessage
  return null
}

function password(value, requiredMessage, invalidMessage, min = 0, max = Infinity, pattern) {
  if (value === undefined || value === null || value === '') return requiredMessage
  if (typeof value !== 'string' || value.length < min || value.length > max) return invalidMessage
  if (pattern && !pattern.test(value)) return invalidMessage
  return null
}

export const loginSchema = schema(['email', 'password', 'accountType'], (data, value) => {
  return text(data, value.email, 'email', 'Email is required.', 'Please enter a valid email address (e.g. name@domain.com).', PATTERNS.EMAIL)
    || password(value.password, 'Password is required.', 'Password must be at least 6 characters.', 6, 128)
    || (value.accountType === undefined ? (value.accountType = 'admin', null) : ['admin', 'user'].includes(value.accountType) ? null : 'Account type is invalid.')
})

export const registerSchema = schema(['full_name', 'phone_number', 'email', 'password'], (data, value) => {
  return text(data, value.full_name, 'full_name', 'Full name is required.', 'Full name must be 2–60 letters and cannot contain numbers or special characters.', PATTERNS.FULL_NAME)
    || text(data, value.phone_number, 'phone_number', 'Phone number is required.', 'Please enter a valid phone number (e.g. 012 345 678).', PATTERNS.PHONE)
    || text(data, value.email, 'email', 'Email is required.', 'Please enter a valid email address (e.g. name@domain.com).', PATTERNS.EMAIL)
    || password(value.password, 'Password is required.', 'Password must be 8+ chars and contain at least 1 uppercase, 1 lowercase, 1 number, and 1 special symbol.', 0, Infinity, PATTERNS.PASSWORD)
})

export const forgotPasswordSchema = schema(['email'], (data, value) => (
  text(data, value.email, 'email', 'Email is required.', 'Please enter a valid email address.', PATTERNS.EMAIL)
))

export const resetPasswordSchema = schema(['email', 'otp', 'new_password', 'confirm_password'], (data, value) => {
  return text(data, value.email, 'email', 'Email is required.', 'Please enter a valid email address.', PATTERNS.EMAIL)
    || text(data, value.otp, 'otp', 'Verification code is required.', 'Verification code must be exactly 6 characters.', PATTERNS.OTP)
    || password(value.new_password, 'New password is required.', 'Password must be 8+ chars and contain at least 1 uppercase, 1 lowercase, 1 number, and 1 special symbol.', 0, Infinity, PATTERNS.PASSWORD)
    || (value.confirm_password === undefined || value.confirm_password === ''
      ? 'Please confirm your new password.'
      : value.confirm_password !== value.new_password
        ? 'Confirm password does not match new password.'
        : null)
})

export function validate(schemaToUse, data) {
  const { error, value } = schemaToUse.validate(data, { abortEarly: true, stripUnknown: true })
  if (error) {
    return {
      error: error.details[0]?.message || 'Validation failed.',
      value: null,
    }
  }
  return { error: null, value }
}
