import { useEffect, useState } from "react";
import { Activity, AlertTriangle, Camera, ChevronLeft, ChevronRight, CloudRain, Download, Droplets, Sprout, Sun, Thermometer } from "lucide-react";
import { requestJson } from "../lib/api";

// Shape returned by GET /api/telemetry (backend/src/services/telemetryQueryService.js).
type TelemetryReading = {
  id: number;
  deviceId: string;
  messageId: string;
  event: string | null;
  receivedAt: string;
  rssiDbm: number | null;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  ldr1Pct: number | null;
  ldr2Pct: number | null;
  ldr3Pct: number | null;
  soilPct: number | null;
  raining: boolean | null;
  imuOk: boolean | null;
  tiltDegrees: number | null;
  joltPeakMs2: number | null;
  localAlert: boolean | null;
};

// Shape returned by GET /api/camera-alerts (backend/src/services/cameraAlertService.js).
type CameraAlert = {
  id: number;
  deviceId: string;
  event: string;
  model: string;
  personCount: number;
  toolCount: number;
  animalCount: number;
  confidence: number;
  labels: string[];
  nodeEvent: string | null;
  receivedAt: string;
};

const POLL_MS = 10_000;
const RECENT_HUMAN_MS = 5 * 60 * 1000;
const PAGE_SIZE = 5;

const CAMERA_EVENTS: Record<string, { text: string; danger: boolean }> = {
  possible_poacher: { text: "Possible poacher: person with a cutting tool", danger: true },
  tamper_confirmed: { text: "Tampering: person seen with a node event", danger: true },
  tool_detected: { text: "Cutting tool near the plant", danger: true },
  person_detected: { text: "Person near the plant", danger: false },
  animal_detected: { text: "Animal near the plant", danger: false },
  node_event_animal: { text: "Node event, animal seen (no person)", danger: false },
  node_event_no_person: { text: "Node event, nothing seen", danger: false },
};

// Events that mean something happened at the node (not routine readings).
const EVENT_LABELS: Record<string, { text: string; danger: boolean }> = {
  jolt: { text: "Node or plant was knocked", danger: true },
  tilt: { text: "Node has been tilted from its installed position", danger: true },
  light_covered: { text: "A light sensor was covered", danger: true },
  light_at_night: { text: "Light detected at night", danger: true },
  light_bright: { text: "Unusually bright light (e.g. a torch)", danger: false },
  rain_start: { text: "Rain started", danger: false },
};

function formatNumber(value: number | null, unit: string, digits = 1) {
  return value === null || value === undefined ? "n/a" : `${Number(value.toFixed(digits))}${unit}`;
}

function timeAgo(iso: string, now: number) {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-center">
      <div className="mb-1 flex items-center justify-center gap-1 text-[11px] font-semibold uppercase text-gray-500">
        {icon}
        {label}
      </div>
      <div className="text-base font-bold text-gray-900">{value}</div>
    </div>
  );
}

function downloadCsv(filename: string, rows: Array<Array<string | number | boolean | null>>) {
  const csv = rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function Pagination({ page, count, onChange }: { page: number; count: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  return (
    <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-4 text-sm text-gray-600">
      <span>Page {page} of {pages} · {count} events</span>
      <div className="flex gap-2">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)} className="rounded-lg border border-gray-200 p-2 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
        <button type="button" aria-label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)} className="rounded-lg border border-gray-200 p-2 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export default function IoTDashboard({ accessToken }: { accessToken: string }) {
  const [readings, setReadings] = useState<TelemetryReading[]>([]);
  const [cameraAlerts, setCameraAlerts] = useState<CameraAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [nodePage, setNodePage] = useState(1);
  const [cameraPage, setCameraPage] = useState(1);

  useEffect(() => {
    let isCurrent = true;
    const load = () => {
      Promise.all([
        requestJson<{ data: TelemetryReading[] }>('/telemetry?limit=100', accessToken),
        requestJson<{ data: CameraAlert[] }>('/camera-alerts?limit=50', accessToken),
      ])
        .then(([telemetry, camera]) => {
          if (!isCurrent) return;
          setReadings(telemetry.data);
          setCameraAlerts(camera.data);
          setError('');
        })
        .catch((reason: unknown) => {
          if (!isCurrent) return;
          setError(reason instanceof Error ? reason.message : 'Could not load IoT data.');
        })
        .finally(() => {
          if (!isCurrent) return;
          setLoading(false);
          setNow(Date.now());
        });
    };
    load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
  }, [accessToken]);

  // Readings arrive newest first, so the first one seen per device is its latest.
  const latestByDevice = new Map<string, TelemetryReading>();
  for (const reading of readings) {
    if (!latestByDevice.has(reading.deviceId)) latestByDevice.set(reading.deviceId, reading);
  }
  const devices = [...latestByDevice.values()];
  const alerts = readings
    .filter((reading) => reading.event && EVENT_LABELS[reading.event]);
  const pagedAlerts = alerts.slice((nodePage - 1) * PAGE_SIZE, nodePage * PAGE_SIZE);
  const pagedCameraAlerts = cameraAlerts.slice((cameraPage - 1) * PAGE_SIZE, cameraPage * PAGE_SIZE);

  const humanSeenRecently = (deviceId: string) => cameraAlerts.some((alert) => (
    alert.deviceId === deviceId
    && (alert.personCount > 0 || alert.event === 'possible_poacher')
    && now - new Date(alert.receivedAt).getTime() <= RECENT_HUMAN_MS
  ));

  if (loading) return <p className="text-gray-500">Loading telemetry...</p>;

  return (
    <div className="space-y-8">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error} Showing the last data received, if any.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Metric icon={<Activity className="h-3 w-3" />} label="Reporting devices" value={String(devices.length)} />
        <Metric icon={<AlertTriangle className="h-3 w-3" />} label="Node events" value={String(alerts.length)} />
        <Metric icon={<Camera className="h-3 w-3" />} label="Camera detections" value={String(cameraAlerts.length)} />
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900"><AlertTriangle className="h-5 w-5 text-red-500" /> Recent node events</h3>
          <button type="button" disabled={alerts.length === 0} onClick={() => downloadCsv('node-events.csv', [
            ['Device', 'Event', 'Description', 'Received at'],
            ...alerts.map(reading => [reading.deviceId, reading.event, EVENT_LABELS[reading.event as string]?.text || '', reading.receivedAt]),
          ])} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"><Download className="h-4 w-4" /> Export CSV</button>
        </div>
        {alerts.length === 0 ? (
          <p className="text-sm text-gray-600">No node events in the latest readings.</p>
        ) : (
          <ul className="space-y-2">
            {pagedAlerts.map((reading) => {
              const label = EVENT_LABELS[reading.event as string];
              return (
                <li
                  key={reading.id}
                  className={`flex justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${
                    label.danger ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"
                  }`}
                >
                  <span className="font-semibold">
                    {reading.deviceId}: {label.text}
                  </span>
                  <span className="shrink-0 opacity-80">{new Date(reading.receivedAt).toLocaleString()}</span>
                </li>
              );
            })}
          </ul>
        )}
        <Pagination page={nodePage} count={alerts.length} onChange={setNodePage} />
      </section>

      <section className="rounded-xl bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Camera className="h-5 w-5 text-gray-500" /> Camera detections</h3>
          <button type="button" disabled={cameraAlerts.length === 0} onClick={() => downloadCsv('camera-detections.csv', [
            ['Device', 'Event', 'Model', 'Confidence', 'Persons', 'Tools', 'Animals', 'Node event', 'Received at'],
            ...cameraAlerts.map(alert => [alert.deviceId, alert.event, alert.model, alert.confidence, alert.personCount, alert.toolCount, alert.animalCount, alert.nodeEvent, alert.receivedAt]),
          ])} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"><Download className="h-4 w-4" /> Export CSV</button>
        </div>
        {cameraAlerts.length === 0 ? (
          <p className="text-sm text-gray-600">No camera detections received yet.</p>
        ) : (
          <ul className="space-y-2">
            {pagedCameraAlerts.map((alert) => {
              const label = CAMERA_EVENTS[alert.event] ?? { text: alert.event, danger: false };
              return (
                <li
                  key={alert.id}
                  className={`rounded-lg border px-4 py-3 text-sm ${
                    label.danger ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-900"
                  }`}
                >
                  <div className="flex justify-between gap-4">
                    <span className="font-semibold">
                      {alert.deviceId}: {label.text}
                    </span>
                    <span className="shrink-0 opacity-80">{new Date(alert.receivedAt).toLocaleString()}</span>
                  </div>
                  <div className="mt-1 text-xs opacity-80">
                    Confidence {Math.round(alert.confidence * 100)}% · persons {alert.personCount} · tools {alert.toolCount} · animals{" "}
                    {alert.animalCount} · model {alert.model}
                    {alert.nodeEvent ? ` · node event: ${alert.nodeEvent}` : ""}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-gray-500">
          Detections only; evidence photos stay on the camera machine and are not shown here.
        </p>
        <Pagination page={cameraPage} count={cameraAlerts.length} onChange={setCameraPage} />
      </section>

      {devices.length === 0 ? (
        <p className="text-gray-600">
          No telemetry has been received yet. Readings appear here once a registered device publishes.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {devices.map((device) => (
            <article key={device.deviceId} className="rounded-xl bg-white p-5 shadow-sm">
              <header className="mb-4 flex items-center justify-between gap-3">
                <h3 className="flex items-center gap-2 text-xl font-bold text-gray-800">
                  <Activity className="h-5 w-5 text-green-700" /> {device.deviceId}
                </h3>
                <div className="flex flex-wrap justify-end gap-2">
                  {humanSeenRecently(device.deviceId) && (
                    <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-bold text-red-800">Human detected</span>
                  )}
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      device.localAlert ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {device.localAlert ? "Local alert on" : "No local alert"}
                  </span>
                </div>
              </header>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Metric icon={<Thermometer className="h-3 w-3" />} label="Temp" value={formatNumber(device.temperatureC, "°C")} />
                <Metric icon={<Droplets className="h-3 w-3" />} label="Humidity" value={formatNumber(device.relativeHumidityPct, "%", 0)} />
                <Metric icon={<Sprout className="h-3 w-3" />} label="Soil" value={formatNumber(device.soilPct, "%", 0)} />
                <Metric
                  icon={<Sun className="h-3 w-3" />}
                  label="Light (3 LDRs)"
                  value={[device.ldr1Pct, device.ldr2Pct, device.ldr3Pct].map((v) => (v === null ? "n/a" : `${v}%`)).join(" / ")}
                />
                <Metric
                  icon={<CloudRain className="h-3 w-3" />}
                  label="Weather"
                  value={device.raining === null ? "n/a" : device.raining ? "Raining" : "Dry"}
                />
                <Metric
                  icon={<Activity className="h-3 w-3" />}
                  label="Tilt / jolt"
                  value={device.imuOk ? `${formatNumber(device.tiltDegrees, "°")} / ${formatNumber(device.joltPeakMs2, " m/s²")}` : "IMU off"}
                />
              </div>

              <p className="mt-4 text-xs text-gray-500">
                Last reading {timeAgo(device.receivedAt, now)} ({new Date(device.receivedAt).toLocaleString()})
                {device.rssiDbm !== null ? ` · Wi-Fi ${device.rssiDbm} dBm` : ""}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
