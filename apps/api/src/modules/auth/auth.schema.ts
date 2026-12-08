import { z } from 'zod';
export { RegisterOwnerSchema, LoginSchema, RefreshTokenSchema } from '@gympilot/shared';

export const RegisterMemberSchema = z.object({
  fullName: z.string().min(2, 'Họ và tên phải có ít nhất 2 ký tự.').max(100),
  email: z.string().email('Email không đúng định dạng.'),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,15}$/, 'Số điện thoại không hợp lệ.')
    .optional()
    .or(z.literal('')),
  password: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự.'),
  otpCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Mã xác thực OTP phải gồm đúng 6 chữ số.')
    .optional()
    .or(z.literal('')),
});

export const SendRegisterOtpSchema = z.object({
  email: z.string().trim().email('Email không đúng định dạng.'),
});

export const VerifyEmailLinkSchema = z.object({
  token: z.string().trim().min(10, 'Link kích hoạt không hợp lệ hoặc bị thiếu mã xác thực.'),
});

export const ResendActivationSchema = z.object({
  email: z.string().trim().email('Email không đúng định dạng.'),
});

export const GoogleAuthSchema = z.object({
  credential: z
    .string()
    .trim()
    .min(10, 'Thiếu mã xác thực Google Token.')
    .max(4096, 'Mã xác thực Google vượt quá độ dài cho phép.'),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().email('Email không đúng định dạng'),
});

export const ResetPasswordSchema = z
  .object({
    email: z.string().trim().email('Email không đúng định dạng').optional(),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Mã xác thực OTP phải gồm đúng 6 chữ số.')
      .optional(),
    resetToken: z.string().trim().min(1, 'Mã xác thực không được để trống').optional(),
    newPassword: z.string().min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự'),
  })
  .refine((d) => Boolean(d.otp || d.resetToken), {
    message: 'Vui lòng nhập mã xác thực OTP 6 chữ số.',
    path: ['otp'],
  });

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại.'),
  newPassword: z.string().min(8, 'Mật khẩu mới phải có ít nhất 8 ký tự.'),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Mã xác thực OTP phải gồm đúng 6 chữ số.')
    .optional()
    .or(z.literal('')),
});

export const UpdateSelfProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Họ và tên phải có ít nhất 2 ký tự.').max(100),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{8,15}$/, 'Số điện thoại không hợp lệ.')
    .optional()
    .or(z.literal(''))
    .nullable(),
  avatarUrl: z.string().trim().max(500, 'URL ảnh đại diện tối đa 500 ký tự.').optional().nullable(),
});
