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

export interface PlanDistDatum {
  name: string;
  percent: number;
}

export function AdminPlanBarChart({ data }: { data: PlanDistDatum[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" vertical={false} />
        <XAxis dataKey="name" stroke="#71717A" fontSize={12} />
        <YAxis stroke="#71717A" fontSize={12} />
        <Tooltip />
        <Bar dataKey="percent" name="Tỷ trọng (%)" fill="#FF5500" radius={[0, 0, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
