import { useCallback, useEffect, useMemo, useState } from "react";
import { Leaf, RefreshCw, Search } from "lucide-react";

type Species = {
  id: number;
  plantCode: string;
  commonName: string;
  scientificName: string;
  family: string;
  conservationStatus: string;
  description: string;
  imageUrl: string | null;
};

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

export default function AuthenticatedSpeciesCatalog({ accessToken }: { accessToken: string }) {
  const [species, setSpecies] = useState<Species[]>([]);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchSpecies = useCallback(() => {
    return fetch(`${API_BASE_URL}/species`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error?.message || "Could not load species.");
        return body.data as Species[];
      });
  }, [accessToken]);

  useEffect(() => {
    let isCurrent = true;
    void fetchSpecies()
      .then(data => {
        if (isCurrent) setSpecies(data);
      })
      .catch((reason: unknown) => {
        if (isCurrent) setError(reason instanceof Error ? reason.message : "Could not load species.");
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [fetchSpecies]);

  const reloadSpecies = () => {
    setIsLoading(true);
    setError("");
    void fetchSpecies()
      .then(setSpecies)
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : "Could not load species.");
      })
      .finally(() => setIsLoading(false));
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return species;
    return species.filter(item => (
      `${item.plantCode} ${item.commonName} ${item.scientificName} ${item.family}`
        .toLowerCase().includes(query)
    ));
  }, [search, species]);

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-lg flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search species, family, or code"
            aria-label="Search species"
            className="w-full rounded-lg border border-gray-300 py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>
        <button type="button" onClick={reloadSpecies} disabled={isLoading} className="flex items-center justify-center gap-2 rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {isLoading && species.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">Loading species...</p>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">No species matched your search.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map(item => (
            <article key={item.id} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-36 w-full object-cover" /> : <div className="flex h-36 items-center justify-center bg-green-50"><Leaf className="h-10 w-10 text-green-600" /></div>}
              <div className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div><h3 className="font-bold text-gray-900">{item.commonName}</h3><p className="text-sm italic text-gray-600">{item.scientificName}</p></div>
                  <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800">{item.conservationStatus}</span>
                </div>
                <p className="mt-3 text-xs font-mono text-gray-500">{item.plantCode} · {item.family}</p>
                <p className="mt-3 line-clamp-3 text-sm text-gray-600">{item.description || "No description available."}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
