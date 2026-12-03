import type {
  Role,
  BranchStatus,
  MemberStatus,
  PlanType,
  MembershipStatus,
  BookingStatus,
  CheckInMethod,
  PaymentMethod,
  PaymentStatus,
  DiscountType,
  MemberVoucherStatus,
  NotificationType,
  AuditOutcome,
} from '../constants/index.js';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  code: string;
  details?: unknown;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface BranchDto {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  openTime?: string | null;
  closeTime?: string | null;
  timezone: string;
  status: BranchStatus;
  createdAt: string;
  updatedAt: string;
}

export interface UserDto {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  avatarUrl?: string | null;
  role: Role;
  branchIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MemberDto {
  id: string;
  userId: string;
  homeBranchId: string;
  dateOfBirth?: string | null;
  gender?: string | null;
  notes?: string | null;
  status: MemberStatus;
  qrToken: string;
  joinedAt: string;
  updatedAt: string;
}

export interface TrainerDto {
  id: string;
  userId: string;
  branchId: string;
  specialty?: string | null;
  bio?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlanDto {
  id: string;
  branchId?: string | null;
  name: string;
  type: PlanType;
  price: number;
  durationDays?: number | null;
  totalSessions?: number | null;
  description?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MembershipDto {
  id: string;
  memberId: string;
  planId: string;
  branchId: string;
  priceSnapshot: number;
  startDate: string;
  endDate?: string | null;
  sessionsLeft?: number | null;
  status: MembershipStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BookingDto {
  id: string;
  memberId: string;
  sessionId: string;
  status: BookingStatus;
  waitlistPosition?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CheckInDto {
  id: string;
  memberId: string;
  branchId: string;
  membershipId: string;
  method: CheckInMethod;
  note?: string | null;
  createdAt: string;
}

export interface PaymentDto {
  id: string;
  invoiceCode: string;
  membershipId: string;
  branchId: string;
  memberId: string;
  subtotalAmount: number;
  discountAmount: number;
  finalAmount: number;
  method: PaymentMethod;
  status: PaymentStatus;
  paidAt?: string | null;
  createdById: string;
  confirmedById?: string | null;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoucherDto {
  id: string;
  promotionId: string;
  code: string;
  discountType: DiscountType;
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount: number;
  maxUses: number;
  usedCount: number;
  validFrom: string;
  validTo: string;
  isActive: boolean;
}

export interface MemberVoucherDto {
  id: string;
  voucherId: string;
  memberId: string;
  status: MemberVoucherStatus;
  assignedAt: string;
  expiresAt: string;
  usedAt?: string | null;
  voucher?: VoucherDto;
}

export interface NotificationDto {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  content: string;
  isRead: boolean;
  sentAt: string;
}

export interface AuditLogDto {
  id: string;
  actorId?: string | null;
  actorRole?: Role | null;
  branchId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  outcome: AuditOutcome;
  createdAt: string;
}

export interface AuthTokensDto {
  accessToken: string;
  refreshToken?: string;
}

export interface AuthResponseDto {
  user: UserDto;
  tokens: AuthTokensDto;
}
