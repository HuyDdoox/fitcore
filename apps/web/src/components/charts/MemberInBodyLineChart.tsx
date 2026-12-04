'use client';

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface InBodyChartDatum {
  date: string;
  weight: number;
  fat: number;
}

export function MemberInBodyLineChart({ data }: { data: InBodyChartDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
        <XAxis dataKey="date" stroke="#71717A" fontSize={12} />
        <YAxis stroke="#71717A" fontSize={12} />
        <Tooltip />
        <Line type="linear" dataKey="weight" name="Cân nặng (kg)" stroke="#0A0A0A" strokeWidth={2.5} />
        <Line type="linear" dataKey="fat" name="Tỷ lệ mỡ (%)" stroke="#FF5500" strokeWidth={2.5} />
      </LineChart>
    </ResponsiveContainer>
  );
}
