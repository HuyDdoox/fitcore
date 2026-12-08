import { type Request, type Response } from 'express';
import { authService } from './auth.service.js';
import {
  LoginSchema,
  RegisterMemberSchema,
  RegisterOwnerSchema,
  SendRegisterOtpSchema,
  VerifyEmailLinkSchema,
  ResendActivationSchema,
  GoogleAuthSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
  ChangePasswordSchema,
  UpdateSelfProfileSchema,
} from './auth.schema.js';
import {
  clearRefreshCookie,
  getRefreshTokenFromRequest,
  setRefreshCookie,
} from '../../utils/cookie.js';
import { AppError } from '../../middlewares/error.middleware.js';

export class AuthController {
  async publicConfig(_req: Request, res: Response): Promise<void> {
    const data = await authService.getPublicConfig();
    res.status(200).json({ success: true, data });
  }

  async googleLogin(req: Request, res: Response): Promise<void> {
    try {
      const parsed = GoogleAuthSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Thiếu mã xác thực Google.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const result = await authService.loginWithGoogle(parsed.data.credential, req.ip);
      setRefreshCookie(res, result.tokens.refreshToken);
      res.status(result.isNewUser ? 201 : 200).json({
        success: true,
        data: result,
        message: result.isNewUser
          ? 'Đăng ký & đăng nhập bằng tài khoản Google thành công!'
          : 'Đăng nhập bằng tài khoản Google thành công!',
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(401).json({
        success: false,
        message: error instanceof Error ? error.message : 'Xác thực Google thất bại.',
        code: 'GOOGLE_AUTH_FAILED',
      });
    }
  }

  async sendRegisterOtp(req: Request, res: Response): Promise<void> {
    try {
      const parsed = SendRegisterOtpSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Email không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const result = await authService.sendRegisterOtp(parsed.data.email);
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Không thể gửi mã OTP.',
        code: 'SEND_OTP_FAILED',
      });
    }
  }

  async verifyEmail(req: Request, res: Response): Promise<void> {
    try {
      const parsed = VerifyEmailLinkSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Đường dẫn kích hoạt không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const result = await authService.verifyEmailActivation(parsed.data.token, req.ip);
      setRefreshCookie(res, result.tokens.refreshToken);
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Kích hoạt tài khoản thất bại.',
        code: 'VERIFY_EMAIL_FAILED',
      });
    }
  }

  async resendActivation(req: Request, res: Response): Promise<void> {
    try {
      const parsed = ResendActivationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Email không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const result = await authService.resendActivationEmail(parsed.data.email);
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Không thể gửi lại email kích hoạt.',
        code: 'RESEND_ACTIVATION_FAILED',
      });
    }
  }

  async sendChangePasswordOtp(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: 'Yêu cầu xác thực tài khoản.',
          code: 'UNAUTHORIZED',
        });
        return;
      }
      const result = await authService.sendChangePasswordOtp(req.user.id, req.user.email);
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Không thể gửi mã OTP đổi mật khẩu.',
        code: 'SEND_CHANGE_PASSWORD_OTP_FAILED',
      });
    }
  }

  async changePassword(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: 'Yêu cầu xác thực tài khoản.',
          code: 'UNAUTHORIZED',
        });
        return;
      }
      const parsed = ChangePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Dữ liệu đổi mật khẩu không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await authService.changePassword(
        req.user.id,
        req.user.email,
        parsed.data.currentPassword,
        parsed.data.newPassword,
        parsed.data.otp || undefined,
        req.ip
      );
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Đổi mật khẩu thất bại.',
        code: 'CHANGE_PASSWORD_FAILED',
      });
    }
  }

  async login(req: Request, res: Response): Promise<void> {
    try {
      const parsed = LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Dữ liệu đăng nhập không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await authService.login(parsed.data, req.ip);
      setRefreshCookie(res, result.tokens.refreshToken);

      res.status(200).json({
        success: true,
        data: result,
        message: 'Đăng nhập thành công!',
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(401).json({
        success: false,
        message: error instanceof Error ? error.message : 'Đăng nhập thất bại.',
        code: 'AUTH_FAILED',
      });
    }
  }

  async register(req: Request, res: Response): Promise<void> {
    try {
      const isOwnerSignup =
        typeof req.body?.gymName === 'string' && req.body.gymName.trim().length > 0;

      if (isOwnerSignup) {
        const parsed = RegisterOwnerSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            message: parsed.error.issues[0]?.message || 'Dữ liệu đăng ký không hợp lệ.',
            code: 'VALIDATION_ERROR',
          });
          return;
        }
        const result = await authService.registerOwner(parsed.data);
        setRefreshCookie(res, result.tokens.refreshToken);
        res.status(201).json({
          success: true,
          data: result,
          message: 'Đăng ký tài khoản thành công!',
        });
        return;
      }

      const parsed = RegisterMemberSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Dữ liệu đăng ký hội viên không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await authService.registerMember({
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        password: parsed.data.password,
        phone: parsed.data.phone || undefined,
        otpCode: parsed.data.otpCode || undefined,
      });
      if (result.tokens?.refreshToken) {
        setRefreshCookie(res, result.tokens.refreshToken);
      }

      res.status(201).json({
        success: true,
        data: result,
        message:
          ('message' in result && result.message) || 'Đăng ký tài khoản hội viên thành công!',
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Đăng ký thất bại.',
        code: 'REGISTRATION_FAILED',
      });
    }
  }

  async refreshToken(req: Request, res: Response): Promise<void> {
    try {
      const token = getRefreshTokenFromRequest(req);
      if (!token) {
        res.status(401).json({
          success: false,
          message: 'Thiếu refresh token.',
          code: 'INVALID_TOKEN',
        });
        return;
      }

      const result = await authService.refreshToken(token);
      setRefreshCookie(res, result.tokens.refreshToken);

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      clearRefreshCookie(res);
      res.status(401).json({
        success: false,
        message:
          error instanceof Error ? error.message : 'Refresh token không hợp lệ hoặc đã hết hạn.',
        code: 'REFRESH_FAILED',
      });
    }
  }

  async session(req: Request, res: Response): Promise<void> {
    const token = getRefreshTokenFromRequest(req);
    if (!token) {
      res.status(200).json({
        success: true,
        data: { authenticated: false, user: null, tokens: null },
      });
      return;
    }

    try {
      const result = await authService.refreshToken(token);
      setRefreshCookie(res, result.tokens.refreshToken);
      res.status(200).json({
        success: true,
        data: { authenticated: true, ...result },
      });
    } catch {
      clearRefreshCookie(res);
      res.status(200).json({
        success: true,
        data: { authenticated: false, user: null, tokens: null },
      });
    }
  }

  async forgotPassword(req: Request, res: Response): Promise<void> {
    try {
      const parsed = ForgotPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Email không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await authService.forgotPassword(parsed.data.email);
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Không thể xử lý yêu cầu quên mật khẩu.',
        code: 'FORGOT_PASSWORD_FAILED',
      });
    }
  }

  async resetPassword(req: Request, res: Response): Promise<void> {
    try {
      const parsed = ResetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || 'Dữ liệu đặt lại mật khẩu không hợp lệ.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const result = await authService.resetPassword({
        email: parsed.data.email,
        otp: parsed.data.otp,
        resetToken: parsed.data.resetToken,
        newPassword: parsed.data.newPassword,
      });
      res.status(200).json({
        success: true,
        data: result,
        message: result.message,
      });
    } catch (error) {
      if (error instanceof AppError) {
        res.status(error.statusCode).json({
          success: false,
          message: error.message,
          code: error.code,
          details: error.details,
        });
        return;
      }
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Đặt lại mật khẩu thất bại.',
        code: 'RESET_PASSWORD_FAILED',
      });
    }
  }

  async logout(req: Request, res: Response): Promise<void> {
    await authService.logout(req.user?.id, req.user?.email);
    clearRefreshCookie(res);
    res.status(200).json({
      success: true,
      data: { loggedOut: true },
      message: 'Đăng xuất thành công.',
    });
  }

  async getMe(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          message: 'Yêu cầu xác thực tài khoản.',
          code: 'UNAUTHORIZED',
        });
        return;
      }

      const user = await authService.getMe(req.user.id, req.user.email);
      res.status(200).json({
        success: true,
        data: user,
      });
    } catch (error) {
      res.status(404).json({
        success: false,
        message: error instanceof Error ? error.message : 'Không tìm thấy người dùng.',
        code: 'NOT_FOUND',
      });
    }
  }

  async updateSelfProfile(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      res.status(401).json({
        success: false,
        message: 'Yêu cầu xác thực tài khoản.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const parsed = UpdateSelfProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || 'Thông tin hồ sơ không hợp lệ.',
        code: 'VALIDATION_ERROR',
      });
      return;
    }

    try {
      const user = await authService.updateSelfProfile(
        req.user.id,
        req.user.email,
        parsed.data,
        req.ip
      );
      res.status(200).json({
        success: true,
        data: user,
        message: 'Đã cập nhật thông tin cá nhân!',
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Cập nhật hồ sơ thất bại.',
        code: 'UPDATE_PROFILE_FAILED',
      });
    }
  }
}

export const authController = new AuthController();
