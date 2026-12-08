export const PLAN_TYPE_LABELS: Record<string, string> = {
  DROP_IN: 'Vé ngày / Lẻ',
  WEEKLY: 'Gói Tuần',
  MONTHLY: 'Gói Tháng',
  QUARTERLY: 'Gói Quý',
  YEARLY: 'Gói Năm',
  SESSION_PACK: 'Gói Theo Buổi',
  PT_PACK: 'HLV Kèm 1:1',
};

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Quản trị cao cấp',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
  RECEPTIONIST: 'Quầy Lễ tân',
  ACCOUNTANT: 'Kế toán đối soát',
  TRAINER: 'Huấn luyện viên',
  MEMBER: 'Hội viên',
};

export const MEMBER_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'ĐANG TẬP',
  PAUSED: 'BẢO LƯU',
  FROZEN: 'ĐÓNG BĂNG',
  EXPIRED: 'HẾT HẠN',
  CANCELLED: 'ĐÃ KHÓA',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  BANK_TRANSFER: 'Chuyển khoản QR',
  CASH: 'Tiền mặt',
  MOMO: 'Ví MoMo',
  VNPAY: 'VNPay',
};

export function formatPaymentStatusLabel(status: string): string {
  switch (status) {
    case 'PAID':
      return 'ĐÃ THU (PAID)';
    case 'PENDING':
      return 'CHỜ THU (PENDING)';
    case 'REFUNDED':
      return 'ĐÃ HOÀN (REFUNDED)';
    case 'CANCELLED':
      return 'ĐÃ HỦY';
    case 'FAILED':
      return 'THẤT BẠI';
    default:
      return status;
  }
}
