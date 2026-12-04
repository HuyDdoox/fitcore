export const FITNESS_GOAL_OPTIONS = [
  'Tăng cơ nét',
  'Giảm mỡ bụng',
  'Tăng sức bền',
  'Phục hồi cột sống',
  'Boxing phản xạ',
  'Giữ dáng & Linh hoạt',
] as const;

export interface PasswordStrengthInfo {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barColor: string;
  textColor: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthInfo {
  if (!password) {
    return {
      score: 0,
      label: 'Chưa nhập mật khẩu',
      barColor: 'bg-slate-200',
      textColor: 'text-slate-500',
    };
  }
  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^A-Za-z0-9]/.test(password)) points += 1;

  if (password.length < 8 || points <= 1) {
    return { score: 1, label: 'Yếu', barColor: 'bg-[#DC2626]', textColor: 'text-[#DC2626]' };
  }
  if (points === 2) {
    return { score: 2, label: 'Trung bình', barColor: 'bg-[#D97706]', textColor: 'text-[#D97706]' };
  }
  if (points === 3) {
    return { score: 3, label: 'Khá mạnh', barColor: 'bg-[#2563EB]', textColor: 'text-[#2563EB]' };
  }
  return { score: 4, label: 'Rất mạnh', barColor: 'bg-[#059669]', textColor: 'text-[#059669]' };
}

export interface BmiCategoryInfo {
  bmi: number;
  label: string;
  badgeCls: string;
}

export function computeBmiInfo(
  heightCm?: number | null,
  weightKg?: number | null
): BmiCategoryInfo | null {
  if (!heightCm || !weightKg || heightCm < 100 || heightCm > 250 || weightKg <= 0) {
    return null;
  }
  const h = heightCm / 100;
  const bmi = Number((weightKg / (h * h)).toFixed(1));
  if (bmi < 18.5) {
    return { bmi, label: 'Thiếu cân', badgeCls: 'bg-[#2563EB]/12 text-[#1D4ED8]' };
  }
  if (bmi < 25) {
    return { bmi, label: 'Cân đối chuẩn', badgeCls: 'bg-[#059669]/12 text-[#047857]' };
  }
  if (bmi < 30) {
    return { bmi, label: 'Thừa cân nhẹ', badgeCls: 'bg-[#D97706]/12 text-[#B45309]' };
  }
  return { bmi, label: 'Cần giảm mỡ', badgeCls: 'bg-[#DC2626]/12 text-[#B91C1C]' };
}
