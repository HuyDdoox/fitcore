import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { Router, type Request, type Response } from 'express';
import { Role } from '@gympilot/shared';
import { authMiddleware } from '../../middlewares/auth.middleware.js';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB

const UploadImageSchema = z.object({
  dataUrl: z.string().min(20, 'Dữ liệu ảnh không hợp lệ.'),
  folder: z.enum(['avatars', 'banners']).optional().default('avatars'),
});

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function hasValidImageMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.byteLength < 12) return false;
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export const UPLOADS_ROOT_DIR = fs.existsSync(path.resolve(process.cwd(), 'apps', 'api', 'src'))
  ? path.resolve(process.cwd(), 'apps', 'api', 'uploads')
  : path.resolve(process.cwd(), 'uploads');

export const uploadRoutes: Router = Router();

uploadRoutes.post('/image', authMiddleware, (req: Request, res: Response) => {
  const parsed = UploadImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message ?? 'Dữ liệu tải ảnh không hợp lệ.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const { dataUrl, folder } = parsed.data;

  if (
    folder === 'banners' &&
    req.user!.role !== Role.SUPER_ADMIN &&
    req.user!.role !== Role.BRANCH_MANAGER
  ) {
    res.status(403).json({
      success: false,
      message: 'Chỉ Super Admin hoặc Quản lý chi nhánh mới được tải ảnh Banner.',
      code: 'FORBIDDEN',
    });
    return;
  }

  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    res.status(400).json({
      success: false,
      message: 'Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WEBP.',
      code: 'UNSUPPORTED_FILE_TYPE',
    });
    return;
  }

  const mime = match[1];
  const base64Payload = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Payload, 'base64');

  if (buffer.byteLength === 0) {
    res.status(400).json({
      success: false,
      message: 'Tệp ảnh rỗng hoặc không hợp lệ.',
      code: 'INVALID_IMAGE_BINARY',
    });
    return;
  }

  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    res.status(413).json({
      success: false,
      message: 'Ảnh tải lên vượt quá giới hạn 2MB.',
      code: 'FILE_TOO_LARGE',
    });
    return;
  }

  if (!hasValidImageMagicBytes(mime, buffer)) {
    res.status(400).json({
      success: false,
      message: 'Tệp ảnh không hợp lệ hoặc bị giả mạo định dạng.',
      code: 'INVALID_IMAGE_BINARY',
    });
    return;
  }

  const ext = MIME_TO_EXT[mime];
  const targetDir = path.join(UPLOADS_ROOT_DIR, folder);
  fs.mkdirSync(targetDir, { recursive: true });

  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const fullPath = path.join(targetDir, filename);
  fs.writeFileSync(fullPath, buffer);

  const relativePath = `/uploads/${folder}/${filename}`;
  const host = req.get('host');
  const url = host ? `${req.protocol}://${host}${relativePath}` : relativePath;

  res.status(201).json({
    success: true,
    data: {
      url,
      relativePath,
      sizeBytes: buffer.byteLength,
      mimeType: mime,
    },
  });
});
