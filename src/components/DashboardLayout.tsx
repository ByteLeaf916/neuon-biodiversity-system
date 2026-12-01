import { useState } from "react";
import { Leaf, ShieldCheck, LogOut } from "lucide-react";
import AdminDashboard from "./AdminDashboard";
import AuthenticatedSpeciesCatalog from "./AuthenticatedSpeciesCatalog";

type DashboardLayoutProps = {
  accessToken: string;
  currentUserId: number;
};

export default function DashboardLayout({ accessToken, currentUserId }: DashboardLayoutProps) {
  const [activeTab, setActiveTab] = useState("Access Control");

  const handleLogout = () => {
    window.location.reload();
  };

  return (
    <div className="flex h-screen bg-gray-50 font-sans">
      
      {/* Sidebar */}
      <div className="w-64 bg-green-900 text-white flex flex-col shadow-xl z-10">
        <div className="p-6 border-b border-green-800 flex items-center gap-3">
          <Leaf className="w-8 h-8 text-green-400" />
          <h1 className="text-xl font-extrabold tracking-tight">NeuonAI</h1>
        </div>
        
        <nav className="flex-1 p-4 space-y-2 mt-4">
          <button 
            onClick={() => setActiveTab("Plant Catalog")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "Plant Catalog" ? "bg-green-800 text-white" : "text-green-100 hover:bg-green-800/50"
            }`}
          >
            <Leaf className="w-5 h-5" />
            Plant Catalog
          </button>
          
          <button 
            onClick={() => setActiveTab("Access Control")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "Access Control" ? "bg-green-800 text-white" : "text-green-100 hover:bg-green-800/50"
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
            Access Control
          </button>
        </nav>

        <div className="p-4 border-t border-green-800">
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 text-green-200 hover:text-white hover:bg-green-800/50 rounded-lg text-sm font-medium transition-colors"
          >
            <LogOut className="w-5 h-5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-auto p-6 lg:p-10 custom-scrollbar">
        <div className="mb-8">
          <h2 className="text-3xl font-extrabold text-gray-800 tracking-tight">{activeTab}</h2>
          <p className="text-gray-500 text-sm mt-1.5 font-medium">
            Manage and view data for the {activeTab.toLowerCase()} module.
          </p>
        </div>
        
        <div className="h-full">
          {activeTab === "Access Control" && (
            <AdminDashboard accessToken={accessToken} currentUserId={currentUserId} />
          )}
          {activeTab === "Plant Catalog" && <AuthenticatedSpeciesCatalog accessToken={accessToken} />}
        </div>
      </div>
      
    </div>
  );
}
