import { useState } from "react";
import { useForm } from "react-hook-form";
import { initialPlants, loadDemoPlants, plantSchema } from "../data/demoCatalog";
import type { Plant, PlantForm } from "../data/demoCatalog";
import { zodResolver } from "@hookform/resolvers/zod";
import { QRCodeSVG } from "qrcode.react";
import { createDemoQrPayload } from "../utils/demoQr";

export default function PlantCatalog() {
  const [plants, setPlants] = useState<Plant[]>(loadDemoPlants);
  const [storageError, setStorageError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("All");

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [selectedQrPlant, setSelectedQrPlant] = useState<Plant | null>(null);

  // New plant form state
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<PlantForm>({
    resolver: zodResolver(plantSchema),
    defaultValues: {
      plantCode: "",
      commonName: "",
      scientificName: "",
      family: "",
      status: "Vulnerable",
      description: "",
      imageUrl: ""
    }
  });

  const filteredPlants = plants.filter((plant) => {
    const matchesSearch =
      plant.commonName.toLowerCase().includes(search.toLowerCase()) ||
      plant.scientificName.toLowerCase().includes(search.toLowerCase()) ||
      plant.family.toLowerCase().includes(search.toLowerCase()) ||
      plant.plantCode.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = selectedStatus === "All" || plant.status === selectedStatus;
    return matchesSearch && matchesStatus;
  });

  const openQrModal = (plant: Plant) => {
    setSelectedQrPlant(plant);
    setQrModalOpen(true);
  };

  const savePlants = (next: Plant[]) => {
    setPlants(next);
    try {
      sessionStorage.setItem("neuon_demo_catalog_v1", JSON.stringify(next));
      setStorageError("");
    } catch {
      setStorageError("Browser storage is unavailable. Changes will be lost when you leave this view.");
    }
  };

  const handleAddPlant = (formData: PlantForm) => {
    if (plants.some(plant => plant.plantCode.toLowerCase() === formData.plantCode.toLowerCase())) {
      setError("plantCode", { message: "This species code is already in use" });
      return;
    }
    const newPlant: Plant = {
      id: crypto.randomUUID(),
      plantCode: formData.plantCode,
      commonName: formData.commonName,
      scientificName: formData.scientificName,
      family: formData.family || "Unclassified",
      status: formData.status,
      description: formData.description || "No description provided.",
      imageUrl: formData.imageUrl || "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=600&q=80"
    };

    savePlants([newPlant, ...plants]);
    setIsAddModalOpen(false);
    reset();
  };

  const handleDeletePlant = (id: string) => {
    if (window.confirm("Remove this species from your demo catalog?")) {
      savePlants(plants.filter((p) => p.id !== id));
    }
  };

  const getStatusBadge = (status: Plant["status"]) => {
    switch (status) {
      case "Critically Endangered":
        return "bg-rose-100 text-rose-800 border-rose-200";
      case "Endangered":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Vulnerable":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "Least Concern":
      default:
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p>Demo catalog — sample records and edits stay in this browser tab. They are not saved to the server or synchronized.</p>
        <button className="mt-2 underline" onClick={() => {
          if (window.confirm("Reset the demo catalog and discard your changes?")) savePlants(initialPlants);
        }}>Reset demo records</button>
      </div>
      {storageError && <p role="alert" className="text-sm text-red-700">{storageError}</p>}
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Digital Plant Knowledge System</h2>
          <p className="text-sm text-gray-500 mt-1">
            Browse, manage, and generate physical QR identification tags for documented species.
          </p>
        </div>
        <button
          onClick={() => setIsAddModalOpen(true)}
          className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-medium shadow-sm transition-all"
        >
          <span className="text-lg leading-none">+</span> Add Species Record
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <input
            type="text"
            placeholder="Search species, family, or code..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <span className="absolute left-3.5 top-3 text-gray-400 text-sm">🔍</span>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <label className="text-xs font-semibold uppercase text-gray-500">Status:</label>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            <option value="All">All Categories</option>
            <option value="Critically Endangered">Critically Endangered</option>
            <option value="Endangered">Endangered</option>
            <option value="Vulnerable">Vulnerable</option>
            <option value="Least Concern">Least Concern</option>
          </select>
        </div>
      </div>

      {/* Plant Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredPlants.map((plant) => (
          <div
            key={plant.id}
            className="bg-white border border-gray-100 rounded-2xl shadow-sm hover:shadow-md transition-shadow flex flex-col overflow-hidden"
          >
            <div className="relative h-48 w-full bg-gray-100 overflow-hidden">
              <img
                src={plant.imageUrl}
                alt={plant.commonName}
                className="w-full h-full object-cover"
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith("/field-icon.svg")) {
                    e.currentTarget.src = "/field-icon.svg";
                  }
                }}
              />
              <span className="absolute top-3 left-3 bg-black/60 backdrop-blur-sm text-white text-[11px] font-mono px-2 py-0.5 rounded-md">
                {plant.plantCode}
              </span>
            </div>

            <div className="p-5 flex-1 flex flex-col">
              <div className="flex justify-between items-start gap-2 mb-1">
                <h3 className="text-lg font-bold text-gray-900 leading-snug">{plant.commonName}</h3>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${getStatusBadge(
                    plant.status
                  )} whitespace-nowrap`}
                >
                  {plant.status}
                </span>
              </div>
              <p className="text-xs font-medium text-emerald-700 italic mb-1">{plant.scientificName}</p>
              <p className="text-xs text-gray-400 font-mono mb-3">Family: {plant.family}</p>
              <p className="text-xs text-gray-600 line-clamp-3 mb-4 leading-relaxed">
                {plant.description}
              </p>

              <div className="mt-auto pt-4 border-t border-gray-100 flex items-center justify-between">
                <button
                  onClick={() => handleDeletePlant(plant.id)}
                  className="text-xs text-rose-500 hover:text-rose-700 font-medium transition-colors"
                >
                  Remove
                </button>
                <button
                  onClick={() => openQrModal(plant)}
                  className="inline-flex items-center gap-1.5 text-xs bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                >
                  <span>🏷️</span> Generate QR Tag
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {filteredPlants.length === 0 && (
        <div className="text-center py-12 bg-white rounded-2xl border border-gray-100">
          <p className="text-gray-400 text-sm">No plant records matched your criteria.</p>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModalOpen && selectedQrPlant && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-xl max-w-sm w-full p-6 text-center space-y-4">
            <div className="space-y-1">
              <span className="text-xs font-mono text-emerald-600 font-semibold tracking-wide">
                {selectedQrPlant.plantCode}
              </span>
              <h3 className="text-xl font-bold text-gray-900">{selectedQrPlant.commonName}</h3>
              <p className="text-xs italic text-gray-500">{selectedQrPlant.scientificName}</p>
            </div>

            <div id="demo-qr-tag" className="flex flex-col items-center p-5 bg-gray-50 border-2 border-dashed border-gray-200 rounded-2xl">
              <QRCodeSVG
                value={createDemoQrPayload(selectedQrPlant.plantCode)}
                size={180}
                level="H"
                includeMargin={true}
              />
              <p className="mt-2 font-mono text-sm">{selectedQrPlant.plantCode}</p>
              <p className="text-sm">{selectedQrPlant.scientificName}</p>
              <p className="text-xs">DEMO — species identifier only</p>
            </div>

            <div className="bg-emerald-50 text-emerald-800 text-[11px] p-3 rounded-xl text-left space-y-1">
              <p className="font-semibold">Demo QR Tag</p>
              <p className="text-emerald-700">
                Encodes a demo species identifier. Public profiles and field record lookup are not connected yet.
              </p>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => window.print()}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-xl transition"
              >
                Print Tag
              </button>
              <button
                onClick={() => setQrModalOpen(false)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold py-2.5 rounded-xl transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Species Record Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-2 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Add Botanical Species</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit(handleAddPlant)} noValidate className="space-y-4">
              {Object.keys(errors).length > 0 && <ul role="alert" className="text-sm text-red-700">
                {Object.entries(errors).map(([field, error]) => <li key={field}>{error.message}</li>)}
              </ul>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Plant Code
                  </label>
                  <input
                    type="text"
                    {...register("plantCode")}
                    placeholder="e.g. PL-NIAH-004"

                    className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Family
                  </label>
                  <input
                    type="text"
                    {...register("family")}
                    placeholder="e.g. Dipterocarpaceae"

                    className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Common Name *
                </label>
                <input
                  type="text"
                  {...register("commonName")}
                  required
                  placeholder="e.g. Ironwood"

                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Scientific Name *
                </label>
                <input
                  type="text"
                  {...register("scientificName")}
                  required
                  placeholder="e.g. Eusideroxylon zwageri"

                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Conservation Status
                </label>
                <select
                  {...register("status")}

                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
                >
                  <option value="Critically Endangered">Critically Endangered</option>
                  <option value="Endangered">Endangered</option>
                  <option value="Vulnerable">Vulnerable</option>
                  <option value="Least Concern">Least Concern</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Image URL
                </label>
                <input
                  type="text"
                  {...register("imageUrl")}
                  placeholder="https://..."

                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Description
                </label>
                <textarea
                  {...register("description")}
                  rows={3}
                  placeholder="Ecological characteristics, height, habitat..."

                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                ></textarea>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold py-2.5 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-xl transition"
                >
                  Save Species Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
