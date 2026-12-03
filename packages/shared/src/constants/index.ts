export const Role = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  BRANCH_MANAGER: 'BRANCH_MANAGER',
  RECEPTIONIST: 'RECEPTIONIST',
  TRAINER: 'TRAINER',
  ACCOUNTANT: 'ACCOUNTANT',
  MEMBER: 'MEMBER',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const BranchStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type BranchStatus = (typeof BranchStatus)[keyof typeof BranchStatus];

export const MemberStatus = {
  ACTIVE: 'ACTIVE',
  PAUSED: 'PAUSED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type MemberStatus = (typeof MemberStatus)[keyof typeof MemberStatus];

export const PlanType = {
  DROP_IN: 'DROP_IN',
  WEEKLY: 'WEEKLY',
  MONTHLY: 'MONTHLY',
  QUARTERLY: 'QUARTERLY',
  YEARLY: 'YEARLY',
  SESSION_PACK: 'SESSION_PACK',
  PT_PACK: 'PT_PACK',
} as const;
export type PlanType = (typeof PlanType)[keyof typeof PlanType];

export const MembershipStatus = {
  PENDING_PAYMENT: 'PENDING_PAYMENT',
  ACTIVE: 'ACTIVE',
  FROZEN: 'FROZEN',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type MembershipStatus = (typeof MembershipStatus)[keyof typeof MembershipStatus];

export const SubscriptionEventType = {
  CREATED: 'CREATED',
  ACTIVATED: 'ACTIVATED',
  RENEWED: 'RENEWED',
  FROZEN: 'FROZEN',
  UNFROZEN: 'UNFROZEN',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
} as const;
export type SubscriptionEventType =
  (typeof SubscriptionEventType)[keyof typeof SubscriptionEventType];

export const BookingStatus = {
  BOOKED: 'BOOKED',
  WAITLISTED: 'WAITLISTED',
  ATTENDED: 'ATTENDED',
  NO_SHOW: 'NO_SHOW',
  CANCELLED: 'CANCELLED',
} as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const ClassSessionStatus = {
  SCHEDULED: 'SCHEDULED',
  CANCELLED: 'CANCELLED',
  COMPLETED: 'COMPLETED',
} as const;
export type ClassSessionStatus =
  (typeof ClassSessionStatus)[keyof typeof ClassSessionStatus];

export const CheckInMethod = {
  QR: 'QR',
  MANUAL: 'MANUAL',
} as const;
export type CheckInMethod = (typeof CheckInMethod)[keyof typeof CheckInMethod];

export const PaymentMethod = {
  BANK_TRANSFER: 'BANK_TRANSFER',
  CASH: 'CASH',
  MOMO: 'MOMO',
  VNPAY: 'VNPAY',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const PaymentStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  REFUNDED: 'REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const RefundStatus = {
  PENDING: 'PENDING',
  COMPLETED: 'COMPLETED',
  REJECTED: 'REJECTED',
} as const;
export type RefundStatus = (typeof RefundStatus)[keyof typeof RefundStatus];

export const DiscountType = {
  PERCENT: 'PERCENT',
  FIXED: 'FIXED',
} as const;
export type DiscountType = (typeof DiscountType)[keyof typeof DiscountType];

export const VoucherAudience = {
  PUBLIC: 'PUBLIC',
  MEMBER_ONLY: 'MEMBER_ONLY',
} as const;
export type VoucherAudience = (typeof VoucherAudience)[keyof typeof VoucherAudience];

export const ReviewStatus = {
  PENDING: 'PENDING',
  PUBLISHED: 'PUBLISHED',
  HIDDEN: 'HIDDEN',
} as const;
export type ReviewStatus = (typeof ReviewStatus)[keyof typeof ReviewStatus];

export const PostCategory = {
  WORKOUT_GUIDE: 'WORKOUT_GUIDE',
  NUTRITION: 'NUTRITION',
  BEGINNER: 'BEGINNER',
  MOTIVATION: 'MOTIVATION',
} as const;
export type PostCategory = (typeof PostCategory)[keyof typeof PostCategory];

export const MemberVoucherStatus = {
  AVAILABLE: 'AVAILABLE',
  USED: 'USED',
  EXPIRED: 'EXPIRED',
  REVOKED: 'REVOKED',
} as const;
export type MemberVoucherStatus =
  (typeof MemberVoucherStatus)[keyof typeof MemberVoucherStatus];

export const NotificationType = {
  CLASS_REMINDER: 'CLASS_REMINDER',
  MEMBERSHIP_EXPIRING: 'MEMBERSHIP_EXPIRING',
  SESSIONS_LOW: 'SESSIONS_LOW',
  PAYMENT_REMINDER: 'PAYMENT_REMINDER',
  PAYMENT_RECEIPT: 'PAYMENT_RECEIPT',
  BOOKING_CONFIRMATION: 'BOOKING_CONFIRMATION',
  WAITLIST_PROMOTED: 'WAITLIST_PROMOTED',
} as const;
export type NotificationType =
  (typeof NotificationType)[keyof typeof NotificationType];

export const AuditOutcome = {
  SUCCESS: 'SUCCESS',
  DENIED: 'DENIED',
  FAILED: 'FAILED',
} as const;
export type AuditOutcome = (typeof AuditOutcome)[keyof typeof AuditOutcome];

export const ErrorCode = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  FORBIDDEN_BRANCH_SCOPE: 'FORBIDDEN_BRANCH_SCOPE',
  NOT_FOUND: 'NOT_FOUND',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  CONFLICT: 'CONFLICT',
  VOUCHER_INELIGIBLE: 'VOUCHER_INELIGIBLE',
  VOUCHER_EXHAUSTED: 'VOUCHER_EXHAUSTED',
  VOUCHER_ALREADY_USED: 'VOUCHER_ALREADY_USED',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
  BAD_REQUEST: 'BAD_REQUEST',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
