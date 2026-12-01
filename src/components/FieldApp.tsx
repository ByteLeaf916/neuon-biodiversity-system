import { useCallback, useEffect, useState } from "react";
import { Camera, Leaf, Search, ArrowLeft } from "lucide-react";
import { loadDemoPlants } from "../data/demoCatalog";
import type { Plant } from "../data/demoCatalog";
import { parseDemoQrPayload } from "../utils/demoQr";

export default function FieldApp() {
  const [view, setView] = useState<"home" | "scanner" | "catalog">("home");
  const [plants] = useState(loadDemoPlants);
  const [online, setOnline] = useState(navigator.onLine);
  const [search, setSearch] = useState("");
  const [payload, setPayload] = useState("");
  const [selectedPlant, setSelectedPlant] = useState<Plant | null>(null);
  const [message, setMessage] = useState("");
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraTransition, setCameraTransition] = useState(false);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const findPlant = useCallback((text: string) => {
    setPayload(text);
    const code = parseDemoQrPayload(text);
    const match = code ? plants.find(plant => plant.plantCode === code) : undefined;
    setSelectedPlant(match ?? null);
    setMessage(!code ? "This is not a supported Neuon demo species tag." : !match ? "This demo species is not available in this browser tab." : "");
  }, [plants]);

  useEffect(() => {
    if (!cameraEnabled || view !== "scanner") return;
    let cancelled = false;
    let decoded = false;
    let scannerStarted = false;
    const cameraContainer = document.getElementById("field-camera");
    let scanner: import("html5-qrcode").Html5Qrcode | undefined;
    const starting = import("html5-qrcode").then(async ({ Html5Qrcode, Html5QrcodeSupportedFormats }) => {
      if (cancelled) return;
      scanner = new Html5Qrcode("field-camera", { formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], verbose: false });
      await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 220, height: 220 } }, text => {
        if (cancelled || decoded) return;
        decoded = true;
        findPlant(text);
        setCameraTransition(true);
        setCameraEnabled(false);
      }, () => {});
      scannerStarted = true;
      const video = cameraContainer?.querySelector("video");
      if (video) await video.play();
      if (!cancelled) setCameraTransition(false);
    }).catch(() => {
      if (!cancelled) {
        setMessage("Camera unavailable. Allow camera access over HTTPS, or paste a demo tag below.");
        setCameraEnabled(false);
      }
    });
    return () => {
      cancelled = true;
      void starting.then(async () => {
        // Keep the media surface attached until its pending play() settles.
        const video = cameraContainer?.querySelector("video");
        if (video) await video.play().catch(() => {});
        // start() can resolve before the first video frame marks isScanning true.
        if (scannerStarted) await scanner?.stop();
        scanner?.clear();
      }).catch(() => {
        // A camera already closed by the browser needs no further cleanup.
      }).finally(() => {
        setCameraTransition(false);
      });
    };
  }, [cameraEnabled, view, findPlant]);

  const returnHome = () => {
    if (cameraEnabled) setCameraTransition(true);
    setCameraEnabled(false);
    setSelectedPlant(null);
    setMessage("");
    setView("home");
  };

  return <main className="min-h-screen bg-gray-50 text-gray-900">
    <div className="mx-auto max-w-lg px-5 py-6">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-emerald-700">NeuonAI</p>
          <h1 className="text-2xl font-bold">Field Operations</h1>
        </div>
        <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs text-emerald-900">{online ? "Network available" : "Offline"}</span>
      </header>
      <p className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Demo mode — sample species only. Sign-in, photos/GPS capture, field records, and server synchronization are not connected yet.
      </p>
      {view !== "home" && <button onClick={returnHome} className="mb-5 flex items-center gap-2 text-emerald-700"><ArrowLeft size={18} /> Back to field menu</button>}
      <div id="field-camera" className={view === "scanner" ? "mb-4 overflow-hidden rounded-xl" : "hidden"} />
      {view === "home" && <div className="space-y-4">
        <button onClick={() => setView("scanner")} className="w-full rounded-2xl border border-gray-200 bg-white p-6 text-left shadow-sm">
          <Camera className="mb-3 text-emerald-600" size={32} />
          <h2 className="text-lg font-semibold">Scan Plant QR</h2>
          <p className="mt-1 text-sm text-gray-600">Read a demo species tag and view its sample details.</p>
        </button>
        <button onClick={() => setView("catalog")} className="w-full rounded-2xl border border-gray-200 bg-white p-6 text-left shadow-sm">
          <Leaf className="mb-3 text-emerald-600" size={32} />
          <h2 className="text-lg font-semibold">Mobile Catalog</h2>
          <p className="mt-1 text-sm text-gray-600">Browse sample species, including offline after the app is cached.</p>
        </button>
        <a href="/" className="block py-4 text-center text-emerald-700 underline">Open web portal</a>
      </div>}
      {view === "scanner" && <section className="space-y-4">
        <h2 className="text-xl font-semibold">Scan a demo species tag</h2>
        <button disabled={cameraTransition} onClick={() => { setMessage(""); setCameraTransition(true); setCameraEnabled(!cameraEnabled); }} className="rounded-xl bg-emerald-700 px-5 py-3 font-medium text-white disabled:opacity-60">{cameraTransition ? "Preparing camera…" : cameraEnabled ? "Stop camera" : "Start camera"}</button>
        <form onSubmit={event => { event.preventDefault(); if (cameraEnabled) setCameraTransition(true); setCameraEnabled(false); findPlant(payload.trim()); }} className="space-y-3">
          <label htmlFor="demo-tag" className="block text-sm font-medium">Or paste a demo tag</label>
          <input id="demo-tag" value={payload} onChange={event => setPayload(event.target.value)} placeholder="neuon:demo:species:PL-NIAH-001" maxLength={100} className="w-full rounded-xl border border-gray-300 bg-white p-3 text-sm" />
          <button className="rounded-xl border border-emerald-700 px-5 py-3 text-emerald-800">View species</button>
        </form>
        {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
        {selectedPlant && <SpeciesDetails plant={selectedPlant} />}
      </section>}
      {view === "catalog" && <section className="space-y-4">
        <h2 className="text-xl font-semibold">Sample species catalog</h2>
        <label className="flex items-center gap-2 rounded-xl border border-gray-300 bg-white px-3">
          <Search size={18} />
          <input aria-label="Search sample species" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search species or code" className="w-full py-3 outline-none" />
        </label>
        {plants.filter(plant => `${plant.commonName} ${plant.scientificName} ${plant.plantCode}`.toLowerCase().includes(search.toLowerCase())).map(plant => <SpeciesDetails key={plant.id} plant={plant} />)}
        {!plants.some(plant => `${plant.commonName} ${plant.scientificName} ${plant.plantCode}`.toLowerCase().includes(search.toLowerCase())) && <p className="text-sm text-gray-600">No sample species matched your search.</p>}
      </section>}
    </div>
  </main>;
}

function SpeciesDetails({ plant }: { plant: Plant }) {
  return <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
    <p className="text-xs font-mono text-emerald-700">{plant.plantCode}</p>
    <h3 className="mt-1 text-lg font-semibold">{plant.commonName}</h3>
    <p className="text-sm italic text-emerald-800">{plant.scientificName}</p>
    <p className="mt-2 text-sm text-gray-600">Family: {plant.family}</p>
    <p className="mt-2 text-xs font-medium">Sample status: {plant.status}</p>
    <p className="mt-3 text-sm leading-relaxed text-gray-700">{plant.description}</p>
  </article>;
}
