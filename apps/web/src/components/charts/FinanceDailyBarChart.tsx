'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface DailySeriesDatum {
  date: string;
  paid: number;
  refunded: number;
}

export function FinanceDailyBarChart({ data }: { data: DailySeriesDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" vertical={false} />
        <XAxis dataKey="date" stroke="#71717A" fontSize={12} />
        <YAxis stroke="#71717A" fontSize={11} />
        <Tooltip />
        <Bar dataKey="paid" name="Thực thu (VND)" fill="#0A0A0A" radius={[0, 0, 0, 0]} />
        <Bar dataKey="refunded" name="Hoàn tiền (VND)" fill="#FF5500" radius={[0, 0, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
