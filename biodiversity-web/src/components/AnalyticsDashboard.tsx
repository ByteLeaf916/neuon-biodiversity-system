import { useState, useEffect } from 'react';
import ParkMap, { type Observation } from './ParkMap';
import DashboardStats from './DashboardStats';
import { requestJson } from '../lib/api';
import { CheckCircle2, Clock3, Leaf, MapPin } from 'lucide-react';

type PlantRecord = {
  id: number;
  latitude: number | string;
  longitude: number | string;
  status: string;
  scientificNameGuess: string | null;
  locationZone: string;
  observedAt: string;
  species: { commonName: string; family: string } | null;
};

export default function AnalyticsDashboard({ accessToken }: { accessToken: string }) {
  const [observations, setObservations] = useState<Observation[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState("");
  const [records, setRecords] = useState<PlantRecord[]>([]);

  useEffect(() => {
    let isCurrent = true;
    void requestJson<{ data: PlantRecord[] }>('/plant-records', accessToken)
      .then(({ data }) => {
        if (!isCurrent) return;
        setRecords(data);
        setObservations(data.map(record => ({
          id: record.id,
          species_name: record.species?.commonName || record.scientificNameGuess || 'Unidentified plant',
          class_name: record.species?.family || 'Unclassified',
          lat: Number(record.latitude),
          lng: Number(record.longitude),
          status: record.status,
        })).filter(item => Number.isFinite(item.lat) && Number.isFinite(item.lng)));
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (!isCurrent) return;
        setError(reason instanceof Error ? reason.message : "Could not load field observations.");
        setLoading(false);
      });
    return () => { isCurrent = false; };
  }, [accessToken]);

  if (loading) {
    return <div className="p-6 text-gray-500">Loading Niah National Park data...</div>;
  }

  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">{error}</p>;

  const approved = records.filter(record => record.status === 'approved').length;
  const pending = records.filter(record => record.status === 'pending').length;
  const speciesCount = new Set(records.map(record => record.species?.commonName || record.scientificNameGuess).filter(Boolean)).size;
  const zoneCounts = Array.from(records.reduce((counts, record) => counts.set(record.locationZone, (counts.get(record.locationZone) || 0) + 1), new Map<string, number>()))
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const recent = [...records].sort((a, b) => new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime()).slice(0, 5);

  const cards = [
    { label: 'Field records', value: records.length, icon: MapPin, tone: 'text-blue-700 bg-blue-50' },
    { label: 'Approved', value: approved, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50' },
    { label: 'Pending review', value: pending, icon: Clock3, tone: 'text-amber-700 bg-amber-50' },
    { label: 'Observed species', value: speciesCount, icon: Leaf, tone: 'text-green-700 bg-green-50' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <article key={label} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className={`mb-3 inline-flex rounded-lg p-2 ${tone}`}><Icon className="h-5 w-5" /></div>
            <p className="text-3xl font-bold text-gray-900">{value}</p>
            <p className="mt-1 text-sm font-medium text-gray-500">{label}</p>
          </article>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ParkMap data={observations} />
        <DashboardStats data={observations} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-800">Records by location zone</h2>
          <div className="space-y-3">
            {zoneCounts.length === 0 ? <p className="text-sm text-gray-500">No location data available.</p> : zoneCounts.map(([zone, count]) => (
              <div key={zone}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-medium text-gray-700">{zone}</span><span className="text-gray-500">{count}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.max(8, count / Math.max(records.length, 1) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-bold text-gray-800">Latest field observations</h2>
          <div className="divide-y divide-gray-100">
            {recent.length === 0 ? <p className="text-sm text-gray-500">No observations available.</p> : recent.map(record => (
              <div key={record.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0"><p className="truncate font-medium text-gray-800">{record.species?.commonName || record.scientificNameGuess || 'Unidentified plant'}</p><p className="truncate text-xs text-gray-500">{record.locationZone} · {new Date(record.observedAt).toLocaleDateString()}</p></div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${record.status === 'approved' ? 'bg-green-100 text-green-700' : record.status === 'rejected' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{record.status}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
