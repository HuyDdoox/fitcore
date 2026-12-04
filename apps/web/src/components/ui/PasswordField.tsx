'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { evaluatePasswordStrength } from '@/lib/personal-utils';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  showStrengthMeter?: boolean;
  dark?: boolean;
}

export function PasswordField({
  label,
  value,
  onChange,
  placeholder = '••••••••',
  required = true,
  minLength,
  showStrengthMeter = false,
  dark = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const strength = showStrengthMeter ? evaluatePasswordStrength(value) : null;

  return (
    <div>
      <label
        className={`mb-1.5 block text-[11px] font-bold uppercase ${
          dark ? 'text-zinc-400' : 'text-slate-600'
        }`}
      >
        {label}
      </label>
      <div className="relative">
        <input
          type={visible ? 'text' : 'password'}
          required={required}
          minLength={minLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full border py-2.5 pl-3.5 pr-10 text-sm outline-none transition ${
            dark
              ? 'border-[#262626] bg-[#161616] text-white placeholder:text-zinc-500 focus:border-[#FF5500]'
              : 'border-slate-300 bg-white text-[#0A0A0A] placeholder:text-slate-400 focus:border-[#0A0A0A]'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 transition ${
            dark ? 'text-zinc-400 hover:text-white' : 'text-slate-500 hover:text-[#0A0A0A]'
          }`}
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {strength && value.length > 0 && (
        <div className="mt-2 space-y-1">
          <div className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map((level) => (
              <span
                key={level}
                className={`h-1.5 ${
                  level <= strength.score ? strength.barColor : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
          <p className={`text-[10px] font-extrabold uppercase ${strength.textColor}`}>
            Độ mạnh mật khẩu: {strength.label}
          </p>
        </div>
      )}
    </div>
  );
}
