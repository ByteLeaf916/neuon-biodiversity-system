import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import type { Observation } from './ParkMap';

interface DashboardStatsProps {
  data: Observation[];
}

export default function DashboardStats({ data }: DashboardStatsProps) {
  const chartData = data.reduce((acc: { name: string; count: number }[], curr) => {
    const existing = acc.find(item => item.name === curr.class_name);
    if (existing) {
      existing.count += 1;
    } else {
      acc.push({ name: curr.class_name, count: 1 });
    }
    return acc;
  }, []).sort((a, b) => b.count - a.count);

  return (
    <div className="h-96 w-full bg-white p-4 rounded-lg shadow">
      <h2 className="text-lg font-bold mb-4 text-gray-800">Records by plant family</h2>
      <ResponsiveContainer width="100%" height="90%">
        <BarChart data={chartData}>
          <XAxis dataKey="name" />
          <YAxis />
          <Tooltip />
          <Bar dataKey="count" fill="#10B981" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
