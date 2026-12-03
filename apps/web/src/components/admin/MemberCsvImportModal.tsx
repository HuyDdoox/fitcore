'use client';

import { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload, X, XCircle } from 'lucide-react';
import type { ApiResponse } from '@gympilot/shared';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/toast';

interface CsvPreviewRow {
  row: number;
  fullName: string;
  email: string;
  phone: string;
  gender: string;
  dateOfBirth: string;
  notes: string;
  isValid: boolean;
  errors: string[];
}

interface CsvPreviewResult {
  totalRows: number;
  validCount: number;
  invalidCount: number;
  previewRows: CsvPreviewRow[];
}

interface CsvImportResult {
  totalSubmitted: number;
  importedCount: number;
  failedCount: number;
  errors: Array<{ row: number; email: string; message: string }>;
}

interface MemberCsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
}

const SAMPLE_PLACEHOLDER =
  'Họ và tên,Email,Số điện thoại,Giới tính,Ngày sinh (YYYY-MM-DD),Ghi chú\n' +
  'Nguyễn Văn An,nguyenvanan@gym.vn,0901234567,Nam,1995-05-15,Hội viên mới';

export function MemberCsvImportModal({
  open,
  onClose,
  onImported,
}: MemberCsvImportModalProps) {
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<CsvPreviewResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const handleDownloadTemplate = async () => {
    try {
      const res = await apiClient.get<Blob>('/members/template-csv', { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'fitcore-member-template.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Đã tải file mẫu CSV', 'Điền thông tin hội viên theo đúng 6 cột rồi tải lên.');
    } catch {
      toast.error('Không thể tải file mẫu', 'Vui lòng thử lại sau.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvText(text.replace(/^\uFEFF/, ''));
    setPreview(null);
  };

  const handlePreview = async () => {
    if (!csvText.trim()) {
      toast.error('Chưa có dữ liệu CSV', 'Vui lòng chọn file .csv hoặc dán nội dung vào ô bên dưới.');
      return;
    }
    setChecking(true);
    try {
      const res = await apiClient.post<ApiResponse<CsvPreviewResult>>('/members/import-preview', {
        csvContent: csvText,
      });
      if (res.data.success) {
        const d = res.data.data;
        setPreview(d);
        toast.info(
          'Đã kiểm tra dữ liệu CSV',
          `Hợp lệ: ${d.validCount} • Lỗi định dạng: ${d.invalidCount}`
        );
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Cấu trúc tệp CSV chưa hợp lệ.';
      toast.error('Kiểm tra CSV thất bại', msg);
    } finally {
      setChecking(false);
    }
  };

  const handleImport = async () => {
    if (!preview) return;
    const validRows = preview.previewRows
      .filter((r) => r.isValid)
      .map((r) => ({
        fullName: r.fullName,
        email: r.email,
        phone: r.phone || undefined,
        gender: r.gender || undefined,
        dateOfBirth: r.dateOfBirth || undefined,
        notes: r.notes || undefined,
      }));
    if (validRows.length === 0) {
      toast.error('Không có dòng hợp lệ', 'Vui lòng sửa lỗi định dạng trước khi import.');
      return;
    }

    setImporting(true);
    try {
      const res = await apiClient.post<ApiResponse<CsvImportResult>>('/members/import', {
        rows: validRows,
      });
      if (res.data.success) {
        const d = res.data.data;
        toast.success(
          'Import CSV hoàn tất',
          `Đã tạo ${d.importedCount}/${d.totalSubmitted} hội viên mới${d.failedCount > 0 ? ` (${d.failedCount} trùng/lỗi)` : ''}.`
        );
        setCsvText('');
        setPreview(null);
        await onImported();
        onClose();
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Không thể import danh sách hội viên.';
      toast.error('Import thất bại', msg);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto border border-[#0A0A0A] bg-white">
        <div className="flex items-center justify-between bg-[#0A0A0A] px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#FF5500]" />
            <h3 className="text-sm font-extrabold uppercase">NHẬP DANH SÁCH HỘI VIÊN HÀNG LOẠT (CSV)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng modal nhập CSV"
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#E4E4E7] bg-[#F5F5F7] p-4">
            <div>
              <p className="font-extrabold uppercase">Bước 1: Chuẩn bị file CSV (UTF-8)</p>
              <p className="mt-0.5 text-zinc-600">
                Cột bắt buộc: <strong>Họ và tên, Email</strong>. Khuyên dùng file mẫu chuẩn 6 cột.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadTemplate()}
              className="inline-flex items-center gap-1.5 border border-[#0A0A0A] bg-white px-3.5 py-2 font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" /> TẢI FILE MẪU (.CSV)
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-extrabold uppercase text-zinc-700">
                Bước 2: Chọn tệp .CSV hoặc dán nội dung trực tiếp
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 bg-[#0A0A0A] px-3 py-1.5 font-bold uppercase text-white hover:bg-[#FF5500]">
                <Upload className="h-3.5 w-3.5" /> CHỌN FILE .CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setPreview(null);
              }}
              placeholder={SAMPLE_PLACEHOLDER}
              className="w-full border border-[#E4E4E7] p-3 font-mono text-xs outline-none focus:border-[#0A0A0A]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={checking || !csvText.trim()}
              onClick={() => void handlePreview()}
              className="border border-[#0A0A0A] bg-white px-4 py-2 font-extrabold uppercase text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white disabled:opacity-50"
            >
              {checking ? 'ĐANG KIỂM TRA...' : 'KIỂM TRA DỮ LIỆU'}
            </button>
          </div>

          {preview && (
            <div className="space-y-3 border-t border-[#E4E4E7] pt-4">
              <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold uppercase">
                <span className="bg-[#0A0A0A] px-2.5 py-1 text-white">
                  Tổng: {preview.totalRows}
                </span>
                <span className="bg-[#16A34A] px-2.5 py-1 text-white">
                  Hợp lệ: {preview.validCount}
                </span>
                <span className="bg-[#DC2626] px-2.5 py-1 text-white">
                  Lỗi: {preview.invalidCount}
                </span>
              </div>

              <div className="max-h-56 overflow-y-auto border border-[#E4E4E7]">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-[#E4E4E7] bg-[#F5F5F7] font-bold uppercase text-zinc-600">
                    <tr>
                      <th className="px-3 py-2">DÒNG</th>
                      <th className="px-3 py-2">HỌ TÊN</th>
                      <th className="px-3 py-2">EMAIL</th>
                      <th className="px-3 py-2">TRẠNG THÁI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E7]">
                    {preview.previewRows.map((r) => (
                      <tr key={r.row}>
                        <td className="px-3 py-2 font-mono">{r.row}</td>
                        <td className="px-3 py-2 font-semibold">{r.fullName || '—'}</td>
                        <td className="px-3 py-2 font-mono">{r.email || '—'}</td>
                        <td className="px-3 py-2">
                          {r.isValid ? (
                            <span className="inline-flex items-center gap-1 font-bold text-[#16A34A]">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Hợp lệ
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-[#DC2626]">
                              <XCircle className="h-3.5 w-3.5" /> {r.errors.join(' ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="border border-[#E4E4E7] px-4 py-2 font-bold uppercase text-zinc-600"
                >
                  HỦY
                </button>
                <button
                  type="button"
                  disabled={importing || preview.validCount === 0}
                  onClick={() => void handleImport()}
                  className="bg-[#FF5500] px-5 py-2 font-extrabold uppercase text-white hover:bg-[#E04B00] disabled:opacity-50"
                >
                  {importing
                    ? 'ĐANG NHẬP...'
                    : `XÁC NHẬN IMPORT (${preview.validCount} HỘI VIÊN)`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
