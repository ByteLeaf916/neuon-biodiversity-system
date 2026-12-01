import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users, ShieldCheck, FileText, CheckCircle,
  XCircle, Download, UserPlus, X, RefreshCw, Eye,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

type Role = { key: string; name: string };
type SystemUser = {
  id: number;
  email: string;
  displayName: string;
  isActive: boolean;
  createdAt: string;
  role: Role;
};
type AdminDashboardProps = {
  accessToken: string;
  currentUserId: number;
  canManageUsers: boolean;
};
type PlantRecord = {
  id: number;
  clientUuid: string;
  botanistName: string;
  scientificNameGuess: string | null;
  locationZone: string;
  observedAt: string;
  latitude: number | string;
  longitude: number | string;
  heightCm: number | null;
  morphologyNotes: string | null;
  photoUrl: string | null;
  photoUrls?: string[];
  qrCodePayload: string;
  status: "pending" | "approved" | "rejected";
  species: { id: number; commonName: string; scientificName: string } | null;
  taggedPlant?: { uuid: string; tagCode: string } | null;
  reviews?: Array<{
    id: number;
    decision: "approved" | "rejected";
    reviewerName: string;
    comments: string | null;
    reviewedAt: string;
  }>;
};
type SpeciesOption = { id: number; commonName: string; scientificName: string; plantCode: string };

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000/api";

async function requestJson<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const body = await response.json();
  if (!response.ok) {
    throw new Error(body.error?.message || "The request could not be completed.");
  }
  return body as T;
}

function AuthenticatedImage({ src, accessToken, alt, className }: { src: string; accessToken: string; alt: string; className: string }) {
  const external = /^https?:\/\//i.test(src);
  const [authenticatedSrc, setAuthenticatedSrc] = useState("");

  useEffect(() => {
    if (external) return;
    let active = true;
    let objectUrl = "";
    void fetch(`${API_BASE_URL.replace(/\/api$/, "")}${src}`, { headers: { Authorization: `Bearer ${accessToken}` } })
      .then(response => {
        if (!response.ok) throw new Error("Could not load observation image.");
        return response.blob();
      })
      .then(blob => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setAuthenticatedSrc(objectUrl);
      });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [accessToken, external, src]);

  return <img src={external ? src : authenticatedSrc} alt={alt} className={className} />;
}

export default function AdminDashboard({ accessToken, currentUserId, canManageUsers }: AdminDashboardProps) {
  const [activeSubTab, setActiveSubTab] = useState<"rbac" | "approvals">("approvals");
  const [systemUsers, setSystemUsers] = useState<SystemUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [userError, setUserError] = useState("");
  const [userNotice, setUserNotice] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [pendingUserId, setPendingUserId] = useState<number | null>(null);
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [pendingApprovals, setPendingApprovals] = useState<PlantRecord[]>([]);
  const [speciesOptions, setSpeciesOptions] = useState<SpeciesOption[]>([]);
  const [recordStatusFilter, setRecordStatusFilter] = useState<"pending" | "approved" | "rejected" | "all">("pending");
  const [recordSearch, setRecordSearch] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<PlantRecord | null>(null);
  const [selectedSpeciesId, setSelectedSpeciesId] = useState("");
  const [reviewComments, setReviewComments] = useState("");
  const [usePhotoForCatalog, setUsePhotoForCatalog] = useState(false);
  const [isLoadingApprovals, setIsLoadingApprovals] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const [pendingReviewId, setPendingReviewId] = useState<number | null>(null);
  const [newUser, setNewUser] = useState({
    displayName: "",
    email: "",
    password: "",
    roleKey: "botanist",
  });

  const fetchUsers = useCallback(
    () => requestJson<{ users: SystemUser[]; roles: Role[] }>(
        `${API_BASE_URL}/admin/users`,
        accessToken,
      ),
    [accessToken],
  );

  const fetchApprovals = useCallback(async () => {
    setIsLoadingApprovals(true);
    setApprovalError("");
    try {
      const [result, speciesResult] = await Promise.all([
        requestJson<{ data: PlantRecord[] }>(`${API_BASE_URL}/plant-records`, accessToken),
        requestJson<{ data: SpeciesOption[] }>(`${API_BASE_URL}/species`, accessToken),
      ]);
      setPendingApprovals(result.data);
      setSpeciesOptions(speciesResult.data);
    } catch (error) {
      setApprovalError(error instanceof Error ? error.message : "Could not load pending records.");
    } finally {
      setIsLoadingApprovals(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!canManageUsers) return undefined;
    let isCurrent = true;
    fetchUsers()
      .then((result) => {
        if (!isCurrent) return;
        setSystemUsers(result.users);
        setRoles(result.roles);
      })
      .catch((error: unknown) => {
        if (isCurrent) setUserError(error instanceof Error ? error.message : "Could not load accounts.");
      })
      .finally(() => {
        if (isCurrent) setIsLoadingUsers(false);
      });
    return () => { isCurrent = false; };
  }, [canManageUsers, fetchUsers]);

  const reviewRecord = async (recordId: number, decision: "approve" | "reject") => {
    setPendingReviewId(recordId);
    setApprovalError("");
    try {
      if (decision === "approve" && usePhotoForCatalog && selectedSpeciesId && selectedRecord?.photoUrl) {
        await requestJson(`${API_BASE_URL}/species/${selectedSpeciesId}`, accessToken, {
          method: "PUT",
          body: JSON.stringify({ imageUrl: selectedRecord.photoUrl }),
        });
      }
      await requestJson(`${API_BASE_URL}/plant-records/${recordId}/${decision}`, accessToken, {
        method: "PATCH",
        body: JSON.stringify({
          comments: reviewComments.trim() || `${decision === "approve" ? "Approved" : "Rejected"} from dashboard`,
          ...(selectedSpeciesId ? { speciesId: Number(selectedSpeciesId) } : {}),
        }),
      });
      setSelectedRecord(null);
      setSelectedSpeciesId("");
      setReviewComments("");
      setUsePhotoForCatalog(false);
      await fetchApprovals();
    } catch (error) {
      setApprovalError(error instanceof Error ? error.message : "Could not review the record.");
    } finally {
      setPendingReviewId(null);
    }
  };

  const openRecord = (record: PlantRecord) => {
    setSelectedRecord(record);
    setSelectedSpeciesId(record.species ? String(record.species.id) : "");
    setReviewComments("");
    setUsePhotoForCatalog(Boolean(record.photoUrl && record.species));
    setApprovalError("");
  };


  const exportReport = async () => {
    setApprovalError("");
    try {
      const response = await fetch(`${API_BASE_URL}/reports/biodiversity.csv`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error?.message || "Could not export the report.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "biodiversity-report.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setApprovalError(error instanceof Error ? error.message : "Could not export the report.");
    }
  };

  const reloadUsers = async () => {
    setUserError("");
    try {
      const result = await fetchUsers();
      setSystemUsers(result.users);
      setRoles(result.roles);
    } catch (error) {
      setUserError(error instanceof Error ? error.message : "Could not load accounts.");
    }
  };

  const filteredUsers = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return systemUsers;
    return systemUsers.filter((user) => (
      user.displayName.toLowerCase().includes(query)
      || user.email.toLowerCase().includes(query)
      || user.role.name.toLowerCase().includes(query)
    ));
  }, [searchTerm, systemUsers]);

  const recordCounts = useMemo(() => ({
    all: pendingApprovals.length,
    pending: pendingApprovals.filter(record => record.status === "pending").length,
    approved: pendingApprovals.filter(record => record.status === "approved").length,
    rejected: pendingApprovals.filter(record => record.status === "rejected").length,
  }), [pendingApprovals]);
  const displayedRecords = useMemo(() => {
    const query = recordSearch.trim().toLowerCase();
    return pendingApprovals.filter(record => (
      (recordStatusFilter === "all" || record.status === recordStatusFilter)
      && (!query || [record.botanistName, record.locationZone, record.scientificNameGuess || "", record.species?.commonName || "", record.species?.scientificName || "", record.taggedPlant?.tagCode || ""].some(value => value.toLowerCase().includes(query)))
    ));
  }, [pendingApprovals, recordSearch, recordStatusFilter]);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingUser(true);
    setUserError("");
    setUserNotice("");
    try {
      await requestJson<{ user: SystemUser }>(`${API_BASE_URL}/admin/users`, accessToken, {
        method: "POST",
        body: JSON.stringify(newUser),
      });
      setNewUser({ displayName: "", email: "", password: "", roleKey: "botanist" });
      setIsAddingUser(false);
      setUserNotice("Account created. Share its temporary password with the new user securely.");
      await reloadUsers();
    } catch (error) {
      setUserError(error instanceof Error ? error.message : "Could not create the account.");
    } finally {
      setIsSavingUser(false);
    }
  };

  const updateUser = async (user: SystemUser, changes: { roleKey?: string; isActive?: boolean }) => {
    setPendingUserId(user.id);
    setUserError("");
    setUserNotice("");
    try {
      await requestJson<{ user: SystemUser }>(
        `${API_BASE_URL}/admin/users/${user.id}`,
        accessToken,
        { method: "PATCH", body: JSON.stringify(changes) },
      );
      setUserNotice("Account updated.");
      await reloadUsers();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not update the account.";
      await reloadUsers();
      setUserError(message);
    } finally {
      setPendingUserId(null);
    }
  };

  return (
    <div className="space-y-6 relative">
      {/* Dashboard Sub-Navigation */}
      <div className="flex space-x-2 border-b border-gray-200 pb-4">
        <button
          onClick={() => { setActiveSubTab("approvals"); if (activeSubTab !== "approvals") void fetchApprovals(); }}
          className={`px-4 py-2 rounded-lg font-medium text-sm flex items-center gap-2 transition-colors ${
            activeSubTab === "approvals" ? "bg-green-100 text-green-800" : "text-gray-600 hover:bg-gray-100"
          }`}
        >
          <CheckCircle className="w-4 h-4" />
          Field Approvals
        </button>
        {canManageUsers && <button
          onClick={() => setActiveSubTab("rbac")}
          className={`px-4 py-2 rounded-lg font-medium text-sm flex items-center gap-2 transition-colors ${
            activeSubTab === "rbac" ? "bg-green-100 text-green-800" : "text-gray-600 hover:bg-gray-100"
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          Access Control
        </button>}
      </div>

      {/* Field Approvals & Reporting */}
      {activeSubTab === "approvals" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{(["pending", "approved", "rejected", "all"] as const).map(status => <button key={status} type="button" onClick={() => setRecordStatusFilter(status)} className={`rounded-xl border p-4 text-left transition ${recordStatusFilter === status ? "border-green-600 bg-green-50" : "border-gray-200 bg-white hover:border-green-300"}`}><p className="text-xs font-bold uppercase tracking-wide text-gray-500">{status}</p><p className="mt-1 text-2xl font-black text-gray-900">{recordCounts[status]}</p></button>)}</div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="p-5 border-b border-gray-200 flex justify-between items-center bg-gray-50">
            <h3 className="font-bold text-gray-800 flex items-center gap-2">
              <FileText className="w-5 h-5 text-green-700" />
              Field Observations
            </h3>
            <div className="flex items-center gap-2">
              <input value={recordSearch} onChange={event => setRecordSearch(event.target.value)} placeholder="Search plant, botanist, zone or tag" aria-label="Search field observations" className="w-64 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700" />
              <button type="button" onClick={() => void fetchApprovals()} disabled={isLoadingApprovals} className="rounded-lg border border-gray-300 bg-white p-2 text-gray-600 hover:bg-gray-100 disabled:opacity-50" aria-label="Refresh field observations">
                <RefreshCw className={`h-4 w-4 ${isLoadingApprovals ? "animate-spin" : ""}`} />
              </button>
              <button type="button" onClick={() => void exportReport()} className="flex items-center gap-2 text-sm bg-green-700 text-white px-4 py-2 rounded-lg hover:bg-green-800 transition">
                <Download className="w-4 h-4" />
                Export Report
              </button>
            </div>
          </div>
          {approvalError && <p role="alert" className="m-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{approvalError}</p>}
          <div className="divide-y divide-gray-200">
            {isLoadingApprovals ? (
              <p className="p-8 text-center text-sm text-gray-500">Loading pending records...</p>
            ) : displayedRecords.length === 0 ? (
              <p className="p-8 text-center text-sm text-gray-500">No {recordStatusFilter === "all" ? "" : `${recordStatusFilter} `}field observations match this view.</p>
            ) : displayedRecords.map((record) => (
              <div key={record.id} className="p-5 flex items-center justify-between hover:bg-gray-50 transition">
                <div>
                  <h4 className="font-semibold text-gray-900 italic">{record.species?.scientificName || record.scientificNameGuess || "Unidentified specimen"}</h4>
                  <p className="text-sm text-gray-500 mt-1">
                    Submitted by <strong>{record.botanistName}</strong> on {new Date(record.observedAt).toLocaleDateString()} • {record.locationZone}
                  </p>
                  <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-xs font-semibold ${
                    record.status === "approved" ? "bg-green-100 text-green-700" : record.status === "rejected" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"
                  }`}>{record.status}</span>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => openRecord(record)} className="flex items-center gap-1 px-3 py-1.5 bg-green-100 text-green-800 hover:bg-green-200 rounded-md text-sm font-medium transition">
                    <Eye className="w-4 h-4" /> {record.status === "pending" ? "View & review" : "View record"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
        </div>
      )}

      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-white p-5">
              <div>
                <h3 className="text-lg font-bold text-gray-900">Field record #{selectedRecord.id}</h3>
                <p className="text-sm text-gray-500">Submitted by {selectedRecord.botanistName} on {new Date(selectedRecord.observedAt).toLocaleString()}</p>
              </div>
              <button type="button" onClick={() => setSelectedRecord(null)} aria-label="Close field record" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>

            <div className="space-y-6 p-6">
              {(selectedRecord.photoUrls?.length || selectedRecord.photoUrl) ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {(selectedRecord.photoUrls?.length ? selectedRecord.photoUrls : [selectedRecord.photoUrl as string]).map((photo, index) => (
                    <div key={`${photo}-${index}`}>
                      <AuthenticatedImage src={photo} accessToken={accessToken} alt={`Submitted plant organ ${index + 1}`} className="h-56 w-full rounded-xl bg-gray-100 object-contain" />
                      <p className="mt-1 text-xs text-gray-500">{index === 0 ? "Primary photograph" : `Organ photograph ${index + 1}`}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-gray-100 p-10 text-center text-sm text-gray-500">No photograph was submitted.</div>
              )}

              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div><dt className="font-medium text-gray-500">Scientific-name guess</dt><dd className="mt-1 text-gray-900">{selectedRecord.scientificNameGuess || "Not provided"}</dd></div>
                <div><dt className="font-medium text-gray-500">Linked catalog species</dt><dd className="mt-1 text-gray-900">{selectedRecord.species ? `${selectedRecord.species.commonName} (${selectedRecord.species.scientificName})` : "Unassigned"}</dd></div>
                <div><dt className="font-medium text-gray-500">Location zone</dt><dd className="mt-1 text-gray-900">{selectedRecord.locationZone}</dd></div>
                <div><dt className="font-medium text-gray-500">Coordinates</dt><dd className="mt-1 text-gray-900">{selectedRecord.latitude}, {selectedRecord.longitude}</dd></div>
                <div><dt className="font-medium text-gray-500">Height</dt><dd className="mt-1 text-gray-900">{selectedRecord.heightCm === null ? "Not provided" : `${selectedRecord.heightCm / 100} m`}</dd></div>
                <div><dt className="font-medium text-gray-500">Status</dt><dd className="mt-1 capitalize text-gray-900">{selectedRecord.status}</dd></div>
                <div className="sm:col-span-2"><dt className="font-medium text-gray-500">Morphology notes</dt><dd className="mt-1 whitespace-pre-wrap text-gray-900">{selectedRecord.morphologyNotes || "No notes provided"}</dd></div>
              </dl>

              {selectedRecord.reviews && selectedRecord.reviews.length > 0 && (
                <div>
                  <h4 className="mb-2 font-semibold text-gray-900">Review history</h4>
                  <div className="space-y-2">
                    {selectedRecord.reviews.map(review => (
                      <div key={review.id} className="rounded-lg border border-gray-200 p-3 text-sm">
                        <p className="font-medium capitalize text-gray-900">{review.decision} by {review.reviewerName}</p>
                        <p className="text-gray-500">{new Date(review.reviewedAt).toLocaleString()}</p>
                        {review.comments && <p className="mt-1 text-gray-700">{review.comments}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedRecord.status === "approved" && selectedRecord.taggedPlant && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
                  <div className="flex flex-col items-center gap-4 sm:flex-row">
                    <div className="rounded-xl bg-white p-3"><QRCodeSVG value={`neuon:plant:${selectedRecord.taggedPlant.uuid}`} size={150} level="H" includeMargin /></div>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Physical plant tag</p>
                      <h4 className="mt-1 text-xl font-bold text-gray-900">{selectedRecord.taggedPlant.tagCode}</h4>
                      <p className="mt-2 text-sm text-gray-700">Print and attach this tag to the individual plant. Botanists can scan it to view its observation history and add a follow-up observation.</p>
                      <button type="button" onClick={() => window.print()} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800">Print plant tag</button>
                    </div>
                  </div>
                </div>
              )}

              {selectedRecord.status === "pending" && (
                <div className="space-y-4 border-t border-gray-200 pt-5">
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                    Approval validates this observation; it does not create a new catalog species. Assign an existing species below, or add a verified species in Plant Catalog first.
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="review-species">Catalog species (optional)</label>
                    <select id="review-species" value={selectedSpeciesId} onChange={event => setSelectedSpeciesId(event.target.value)} className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm">
                      <option value="">Leave unidentified</option>
                      {speciesOptions.map(species => <option key={species.id} value={species.id}>{species.plantCode} — {species.commonName} ({species.scientificName})</option>)}
                    </select>
                  </div>
                  {selectedRecord.photoUrl && selectedSpeciesId && (
                    <label className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                      <input type="checkbox" checked={usePhotoForCatalog} onChange={event => setUsePhotoForCatalog(event.target.checked)} className="mt-1" />
                      <span><strong>Use submitted photo as catalog image.</strong> This replaces the assigned species’ current representative image while preserving the original observation photo.</span>
                    </label>
                  )}
                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="review-comments">Review comments</label>
                    <textarea id="review-comments" value={reviewComments} onChange={event => setReviewComments(event.target.value)} rows={3} maxLength={2000} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm" placeholder="Explain the approval, rejection, or identification decision." />
                  </div>
                  <div className="flex justify-end gap-3">
                    <button type="button" disabled={pendingReviewId === selectedRecord.id} onClick={() => void reviewRecord(selectedRecord.id, "reject")} className="flex items-center gap-2 rounded-lg bg-red-100 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-200 disabled:opacity-50"><XCircle className="h-4 w-4" /> Reject</button>
                    <button type="button" disabled={pendingReviewId === selectedRecord.id} onClick={() => void reviewRecord(selectedRecord.id, "approve")} className="flex items-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"><CheckCircle className="h-4 w-4" /> Approve</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Access Control (RBAC) */}
      {canManageUsers && activeSubTab === "rbac" && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="grid gap-4 border-b border-gray-200 bg-gray-50 p-5 lg:grid-cols-[minmax(220px,1fr)_auto] lg:items-center">
            <h3 className="flex min-w-0 items-center gap-2 font-bold text-gray-800">
              <Users className="w-5 h-5 text-green-700" />
              System User Management
            </h3>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
              <div className="min-w-0 sm:w-64">
                <input 
                  type="text" 
                  placeholder="Search users..." 
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  aria-label="Search users"
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              </div>
              <button 
                onClick={() => setIsAddingUser(true)}
                className="flex shrink-0 items-center justify-center gap-2 rounded-lg bg-green-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-green-800"
              >
                <UserPlus className="w-4 h-4" />
                Add Account
              </button>
            </div>
          </div>

          {(userError || userNotice) && (
            <div className={`mx-5 mt-5 rounded-lg border p-3 text-sm ${
              userError ? "border-red-200 bg-red-50 text-red-700" : "border-green-200 bg-green-50 text-green-800"
            }`} role={userError ? "alert" : "status"}>
              {userError || userNotice}
            </div>
          )}
          
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-full">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500 font-semibold tracking-wider">
                  <th className="p-4">Name</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Created</th>
                  <th className="p-4 text-right">Account Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {isLoadingUsers ? (
                  <tr><td colSpan={5} className="p-8 text-center text-sm text-gray-500">Loading accounts...</td></tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-sm text-gray-500">
                      {systemUsers.length === 0 ? "No accounts have been created yet." : "No accounts match your search."}
                    </td>
                  </tr>
                ) : filteredUsers.map((user) => (
                  <tr key={user.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4">
                      <div className="font-medium text-gray-900">{user.displayName}</div>
                      <div className="text-sm text-gray-500">{user.email}</div>
                    </td>
                    <td className="p-4">
                      <select
                        aria-label={`Role for ${user.displayName}`}
                        value={user.role.key}
                        disabled={pendingUserId === user.id || user.id === currentUserId}
                        onChange={(event) => void updateUser(user, { roleKey: event.target.value })}
                        className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:opacity-60"
                      >
                        {roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
                      </select>
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${
                        user.isActive ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"
                      }`}>
                        {user.isActive ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="p-4 text-sm text-gray-500">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </td>
                    <td className="p-4 text-right">
                      <button
                        type="button"
                        disabled={pendingUserId === user.id || user.id === currentUserId}
                        onClick={() => void updateUser(user, { isActive: !user.isActive })}
                        className={`rounded-lg border bg-white px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                          user.isActive ? "border-red-200 text-red-600 hover:bg-red-50 hover:text-red-800" : "border-green-200 text-green-700 hover:bg-green-50 hover:text-green-900"
                        }`}
                      >
                        {pendingUserId === user.id ? "Saving..." : user.isActive ? "Disable" : "Enable"}
                      </button>
                      {user.id === currentUserId && <span className="ml-2 text-xs text-gray-400">You</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add User Role Modal */}
      {isAddingUser && (
        <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-5 border-b border-gray-200 flex justify-between items-center bg-gray-50">
              <h3 className="font-bold text-gray-900">Create Account</h3>
              <button 
                onClick={() => setIsAddingUser(false)}
                type="button"
                aria-label="Close account form"
                className="text-gray-400 hover:text-gray-600 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleAddUser} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
                <input 
                  type="text" 
                  required
                  maxLength={120}
                  value={newUser.displayName}
                  onChange={(e) => setNewUser({...newUser, displayName: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:outline-none"
                  placeholder="e.g. Dr. John Smith"
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Official Email</label>
                <input 
                  type="email" 
                  required
                  maxLength={254}
                  value={newUser.email}
                  onChange={(e) => setNewUser({...newUser, email: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:outline-none"
                  placeholder="name@neuon.ai"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Temporary Password</label>
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({...newUser, password: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:outline-none"
                  placeholder="At least 12 characters"
                />
                <p className="mt-1 text-xs text-gray-500">Share it with the account holder securely. Email password reset requires SMTP configuration.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Assign Role</label>
                <select 
                  value={newUser.roleKey}
                  onChange={(e) => setNewUser({...newUser, roleKey: e.target.value})}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:outline-none bg-white"
                >
                  {roles.map((role) => <option key={role.key} value={role.key}>{role.name}</option>)}
                </select>
              </div>

              {userError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{userError}</p>}

              <div className="pt-4 flex gap-3">
                <button 
                  type="button"
                  onClick={() => setIsAddingUser(false)}
                  className="flex-1 bg-white border border-gray-300 text-gray-700 py-2.5 rounded-lg font-medium hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={isSavingUser}
                  className="flex-1 bg-green-700 text-white py-2.5 rounded-lg font-medium hover:bg-green-800 transition shadow-sm disabled:opacity-60"
                >
                  {isSavingUser ? "Creating..." : "Create Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
