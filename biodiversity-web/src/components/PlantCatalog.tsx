import React, { useEffect, useState } from "react";
import { API_BASE_URL, requestJson } from "../lib/api";

interface Plant {
  id: number;
  plantCode: string;
  commonName: string;
  scientificName: string;
  family: string;
  status: "Critically Endangered" | "Endangered" | "Vulnerable" | "Least Concern";
  description: string;
  ecologicalInfo: string | null;
  culturalSignificance: string | null;
  imageUrl: string | null;
}

type SpeciesResponse = Omit<Plant, "status"> & { conservationStatus: Plant["status"] };
interface TaggedPlantSummary {
  id: number;
  uuid: string;
  tagCode: string;
  status: string;
  observationCount: number;
  registeredLocation: string | null;
  hasLocationConflict: boolean;
  latestObservation: { observedAt: string; status: string } | null;
  species: { id: number } | null;
}
const FALLBACK_IMAGE = "https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=600&q=80";

function CatalogImage({ plant, accessToken, className }: { plant: Plant; accessToken: string; className: string }) {
  const external = Boolean(plant.imageUrl && /^https?:\/\//i.test(plant.imageUrl));
  const [source, setSource] = useState(external ? plant.imageUrl! : "");

  useEffect(() => {
    if (!plant.imageUrl || external) return;
    let active = true;
    let objectUrl = "";
    void fetch(`${API_BASE_URL.replace(/\/api$/, "")}${plant.imageUrl}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then(response => {
        if (!response.ok) throw new Error("Could not load catalog image.");
        return response.blob();
      })
      .then(blob => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => { if (active) setSource(FALLBACK_IMAGE); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [accessToken, external, plant.imageUrl]);

  if (!plant.imageUrl) return <div className={`${className} flex items-center justify-center text-4xl text-emerald-700`}>🌿</div>;
  return <img src={source || FALLBACK_IMAGE} alt={plant.commonName} className={className} onError={event => { event.currentTarget.src = FALLBACK_IMAGE; }} />;
}

export default function PlantCatalog({ accessToken, onOpenTaggedPlant }: { accessToken: string; onOpenTaggedPlant: (uuid: string) => void }) {
  const [plants, setPlants] = useState<Plant[]>([]);
  const [taggedPlants, setTaggedPlants] = useState<TaggedPlantSummary[]>([]);
  const [search, setSearch] = useState("");
  const [selectedStatus, setSelectedStatus] = useState<string>("All");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  
  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedDetailPlant, setSelectedDetailPlant] = useState<Plant | null>(null);
  const [editingPlant, setEditingPlant] = useState<Plant | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);

  // New plant form state
  const [formData, setFormData] = useState({
    plantCode: "",
    commonName: "",
    scientificName: "",
    family: "",
    status: "Vulnerable" as Plant["status"],
    description: "",
    imageUrl: "",
    ecologicalInfo: "",
    culturalSignificance: ""
  });

  const loadPlants = async () => {
    const [speciesResponse, taggedResponse] = await Promise.all([
      requestJson<{ data: SpeciesResponse[] }>("/species", accessToken),
      requestJson<{ data: TaggedPlantSummary[] }>("/tagged-plants", accessToken),
    ]);
    setPlants(speciesResponse.data.map(item => ({ ...item, status: item.conservationStatus })));
    setTaggedPlants(taggedResponse.data);
  };

  useEffect(() => {
    let isCurrent = true;
    void Promise.all([
      requestJson<{ data: SpeciesResponse[] }>("/species", accessToken),
      requestJson<{ data: TaggedPlantSummary[] }>("/tagged-plants", accessToken),
    ])
      .then(([speciesResponse, taggedResponse]) => {
        if (!isCurrent) return;
        setPlants(speciesResponse.data.map(item => ({ ...item, status: item.conservationStatus })));
        setTaggedPlants(taggedResponse.data);
      })
      .catch((reason: unknown) => { if (isCurrent) setError(reason instanceof Error ? reason.message : "Could not load species."); })
      .finally(() => { if (isCurrent) setLoading(false); });
    return () => { isCurrent = false; };
  }, [accessToken]);

  const filteredPlants = plants.filter((plant) => {
    const matchesSearch =
      plant.commonName.toLowerCase().includes(search.toLowerCase()) ||
      plant.scientificName.toLowerCase().includes(search.toLowerCase()) ||
      plant.family.toLowerCase().includes(search.toLowerCase()) ||
      plant.plantCode.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = selectedStatus === "All" || plant.status === selectedStatus;
    return matchesSearch && matchesStatus;
  });

  const tagsForSpecies = (speciesId: number) => taggedPlants.filter(tag => tag.species?.id === speciesId);

  const resetForm = () => {
    setFormData({ plantCode: "", commonName: "", scientificName: "", family: "", status: "Vulnerable", description: "", imageUrl: "", ecologicalInfo: "", culturalSignificance: "" });
    setImageFile(null);
    setEditingPlant(null);
  };

  const openAddModal = () => { resetForm(); setIsAddModalOpen(true); };
  const openEditModal = (plant: Plant) => {
    setEditingPlant(plant);
    setImageFile(null);
    setFormData({
      plantCode: plant.plantCode, commonName: plant.commonName, scientificName: plant.scientificName,
      family: plant.family, status: plant.status, description: plant.description,
      imageUrl: plant.imageUrl || "", ecologicalInfo: plant.ecologicalInfo || "",
      culturalSignificance: plant.culturalSignificance || "",
    });
    setIsAddModalOpen(true);
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleAddPlant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.commonName || !formData.scientificName) return;
    setSaving(true); setError("");
    try {
      let imageUrl = formData.imageUrl || null;
      if (imageFile) {
        const upload = await fetch(`${API_BASE_URL}/uploads/images`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": imageFile.type || "application/octet-stream" },
          body: imageFile,
        });
        const uploaded = await upload.json();
        if (!upload.ok) throw new Error(uploaded.error?.message || "Could not upload the species photograph.");
        imageUrl = uploaded.data.photoUrl;
      }
      const payload = {
        ...formData,
        plantCode: formData.plantCode || `PL-NIAH-${String(plants.length + 1).padStart(3, "0")}`,
        conservationStatus: formData.status,
        imageUrl,
        ecologicalInfo: formData.ecologicalInfo || null,
        culturalSignificance: formData.culturalSignificance || null,
      };
      await requestJson(editingPlant ? `/species/${editingPlant.id}` : "/species", accessToken, {
        method: editingPlant ? "PUT" : "POST", body: JSON.stringify(payload),
      });
      await loadPlants();
      setIsAddModalOpen(false);
      resetForm();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add species.");
    } finally { setSaving(false); }
  };

  const handleDeletePlant = async (id: number) => {
    if (!window.confirm("Remove this species record?")) return;
    setError("");
    try {
      const response = await fetch(`${API_BASE_URL}/species/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error?.message || "Could not remove species."); }
      setPlants(prev => prev.filter(plant => plant.id !== id));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not remove species."); }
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
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Digital Plant Knowledge System</h2>
          <p className="text-sm text-gray-500 mt-1">
            Browse, manage, and generate physical QR identification tags for documented species.
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl font-medium shadow-sm transition-all"
        >
          <span className="text-lg leading-none">+</span> Add Species Record
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {loading && <p className="rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-500">Loading species...</p>}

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
              <CatalogImage plant={plant} accessToken={accessToken} className="h-full w-full object-cover" />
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

              <div className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                <span>🏷️ {tagsForSpecies(plant.id).length} tagged plant{tagsForSpecies(plant.id).length === 1 ? "" : "s"}</span>
                <span className="text-emerald-300">•</span>
                <span>{tagsForSpecies(plant.id).reduce((total, tag) => total + tag.observationCount, 0)} field observation{tagsForSpecies(plant.id).reduce((total, tag) => total + tag.observationCount, 0) === 1 ? "" : "s"}</span>
              </div>

              <div className="mt-auto pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                <button
                  onClick={() => handleDeletePlant(plant.id)}
                  className="text-xs text-rose-500 hover:text-rose-700 font-medium transition-colors"
                >
                  Remove
                </button>
                <div className="flex gap-2">
                  <button
                    onClick={() => setSelectedDetailPlant(plant)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-200"
                  >
                    <span>👁️</span> View details
                  </button>
                  <button
                    onClick={() => openEditModal(plant)}
                    className="inline-flex items-center gap-1.5 text-xs bg-emerald-50 text-emerald-700 hover:bg-emerald-100 px-3 py-1.5 rounded-lg font-semibold transition-colors"
                  >
                    <span>✎</span> Edit
                  </button>
                </div>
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

      {/* Species Details Modal */}
      {selectedDetailPlant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-xl">
            <div className="relative h-64 bg-gray-100">
              <CatalogImage plant={selectedDetailPlant} accessToken={accessToken} className="h-full w-full rounded-t-3xl object-cover" />
              <button
                type="button"
                onClick={() => setSelectedDetailPlant(null)}
                aria-label="Close species details"
                className="absolute right-4 top-4 rounded-full bg-black/60 px-3 py-2 text-sm font-bold text-white hover:bg-black/75"
              >
                ✕
              </button>
              <span className="absolute bottom-4 left-4 rounded-md bg-black/65 px-3 py-1 font-mono text-xs text-white">
                {selectedDetailPlant.plantCode}
              </span>
            </div>

            <div className="space-y-5 p-6">
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-2xl font-bold text-gray-900">{selectedDetailPlant.commonName}</h3>
                    <p className="mt-1 italic text-emerald-700">{selectedDetailPlant.scientificName}</p>
                  </div>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${getStatusBadge(selectedDetailPlant.status)}`}>
                    {selectedDetailPlant.status}
                  </span>
                </div>
                <p className="mt-2 text-sm text-gray-500">Family: <span className="font-medium text-gray-800">{selectedDetailPlant.family}</span></p>
              </div>

              <section>
                <h4 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Description</h4>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700">{selectedDetailPlant.description || "No description has been recorded."}</p>
              </section>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <section className="rounded-xl bg-emerald-50 p-4">
                  <h4 className="text-sm font-semibold text-emerald-900">Ecological information</h4>
                  <p className="mt-2 text-sm leading-6 text-emerald-800">{selectedDetailPlant.ecologicalInfo || "Not recorded."}</p>
                </section>
                <section className="rounded-xl bg-amber-50 p-4">
                  <h4 className="text-sm font-semibold text-amber-900">Cultural significance</h4>
                  <p className="mt-2 text-sm leading-6 text-amber-800">{selectedDetailPlant.culturalSignificance || "Not recorded."}</p>
                </section>
              </div>

              <section className="rounded-2xl border border-gray-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-semibold text-gray-900">Field evidence</h4>
                    <p className="mt-1 text-xs text-gray-500">Tagged individuals and their longitudinal observation history.</p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                    {tagsForSpecies(selectedDetailPlant.id).reduce((total, tag) => total + tag.observationCount, 0)} observations
                  </span>
                </div>
                {tagsForSpecies(selectedDetailPlant.id).length > 0 ? (
                  <div className="mt-4 space-y-2">
                    {tagsForSpecies(selectedDetailPlant.id).map(tag => (
                      <button type="button" key={tag.uuid} onClick={() => onOpenTaggedPlant(tag.uuid)} className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-gray-50 p-3 text-left transition hover:border-emerald-300 hover:bg-emerald-50">
                        <div>
                          <p className="font-mono text-sm font-semibold text-emerald-700 underline decoration-emerald-300 underline-offset-2">{tag.tagCode}</p>
                          <p className="mt-1 text-xs text-gray-500">
                            Registered location: {tag.registeredLocation || "Not recorded"}
                            {tag.hasLocationConflict ? " · Location data needs review" : ""}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold text-emerald-700">{tag.observationCount} observation{tag.observationCount === 1 ? "" : "s"}</p>
                          <p className="mt-1 text-xs text-gray-500">
                            {tag.latestObservation ? `Latest ${new Date(tag.latestObservation.observedAt).toLocaleDateString()}` : "No observations"}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl bg-gray-50 p-4 text-sm text-gray-500">No individual plants have been tagged for this species yet.</p>
                )}
              </section>

              <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
                <button type="button" onClick={() => { openEditModal(selectedDetailPlant); setSelectedDetailPlant(null); }} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Edit species</button>
                <button type="button" onClick={() => setSelectedDetailPlant(null)} className="rounded-xl bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-200">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Species Record Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-2 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">{editingPlant ? "Edit Botanical Species" : "Add Botanical Species"}</h3>
              <button
                onClick={() => { setIsAddModalOpen(false); resetForm(); }}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddPlant} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Plant Code
                  </label>
                  <input
                    type="text"
                    name="plantCode"
                    placeholder="e.g. PL-NIAH-004"
                    value={formData.plantCode}
                    onChange={handleInputChange}
                    className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-700 block mb-1">
                    Family
                  </label>
                  <input
                    type="text"
                    name="family"
                    placeholder="e.g. Dipterocarpaceae"
                    value={formData.family}
                    onChange={handleInputChange}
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
                  name="commonName"
                  required
                  placeholder="e.g. Ironwood"
                  value={formData.commonName}
                  onChange={handleInputChange}
                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Scientific Name *
                </label>
                <input
                  type="text"
                  name="scientificName"
                  required
                  placeholder="e.g. Eusideroxylon zwageri"
                  value={formData.scientificName}
                  onChange={handleInputChange}
                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Conservation Status
                </label>
                <select
                  name="status"
                  value={formData.status}
                  onChange={handleInputChange}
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
                  Botanical Photograph
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={event => setImageFile(event.target.files?.[0] || null)}
                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                />
                {editingPlant?.imageUrl && !imageFile && <p className="mt-1 text-xs text-gray-500">The current photograph will be retained unless you select a replacement.</p>}
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">
                  Description
                </label>
                <textarea
                  name="description"
                  rows={3}
                  placeholder="Ecological characteristics, height, habitat..."
                  value={formData.description}
                  onChange={handleInputChange}
                  className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none"
                ></textarea>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Ecological Information</label>
                <textarea name="ecologicalInfo" rows={3} placeholder="Habitat, ecological relationships, distribution and environmental requirements..." value={formData.ecologicalInfo} onChange={handleInputChange} className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-700 block mb-1">Cultural Significance</label>
                <textarea name="culturalSignificance" rows={3} placeholder="Traditional uses, local names, heritage or ecotourism significance..." value={formData.culturalSignificance} onChange={handleInputChange} className="w-full text-xs p-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-none" />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => { setIsAddModalOpen(false); resetForm(); }}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold py-2.5 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-xl transition"
                >
                  {saving ? "Saving..." : editingPlant ? "Update Species Record" : "Save Species Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
