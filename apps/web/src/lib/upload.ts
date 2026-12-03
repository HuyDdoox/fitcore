import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from './api';

const MAX_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể đọc dữ liệu ảnh từ thiết bị.'));
      }
    };
    reader.onerror = () => reject(new Error('Lỗi đọc tệp ảnh.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadImageFile(
  file: File,
  folder: 'avatars' | 'banners'
): Promise<string> {
  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error('Chỉ hỗ trợ ảnh định dạng JPG, PNG hoặc WEBP.');
  }
  if (file.size > MAX_SIZE_BYTES) {
    throw new Error('Dung lượng ảnh vượt quá 2MB. Vui lòng chọn ảnh nhỏ hơn.');
  }

  const dataUrl = await readFileAsDataUrl(file);
  const res = await apiClient.post<ApiResponse<{ url: string; relativePath: string }>>(
    '/uploads/image',
    { dataUrl, folder }
  );
  if (!res.data.success) {
    throw new Error(res.data.message || 'Tải ảnh lên thất bại.');
  }
  return res.data.data.url;
}
