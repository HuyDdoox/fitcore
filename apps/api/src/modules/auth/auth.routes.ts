import { Router } from 'express';
import { authController } from './auth.controller.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { authLoginLimiter, authOtpLimiter } from '../../middlewares/security.middleware.js';

export const authRoutes: Router = Router();

authRoutes.get('/public-config', (req, res) => authController.publicConfig(req, res));
authRoutes.post('/login', authLoginLimiter, (req, res) => authController.login(req, res));
authRoutes.post('/google', authLoginLimiter, (req, res) => authController.googleLogin(req, res));
authRoutes.post('/send-register-otp', authOtpLimiter, (req, res) =>
  authController.sendRegisterOtp(req, res)
);
authRoutes.post('/register', (req, res) => authController.register(req, res));
authRoutes.post('/verify-email', (req, res) => authController.verifyEmail(req, res));
authRoutes.post('/resend-activation', authOtpLimiter, (req, res) =>
  authController.resendActivation(req, res)
);
authRoutes.post('/refresh-token', (req, res) => authController.refreshToken(req, res));
authRoutes.post('/session', (req, res) => authController.session(req, res));
authRoutes.post('/forgot-password', authOtpLimiter, (req, res) =>
  authController.forgotPassword(req, res)
);
authRoutes.post('/reset-password', (req, res) => authController.resetPassword(req, res));
authRoutes.post('/send-change-password-otp', authMiddleware, authOtpLimiter, (req, res) =>
  authController.sendChangePasswordOtp(req, res)
);
authRoutes.post('/change-password', authMiddleware, (req, res) =>
  authController.changePassword(req, res)
);
authRoutes.post('/logout', (req, res) => authController.logout(req, res));
authRoutes.get('/me', authMiddleware, (req, res) => authController.getMe(req, res));
authRoutes.patch('/me/profile', authMiddleware, (req, res) =>
  authController.updateSelfProfile(req, res)
);
