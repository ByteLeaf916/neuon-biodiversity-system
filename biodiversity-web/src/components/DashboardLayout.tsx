import { useState } from "react";
import { Leaf, ShieldCheck, LogOut, Map, Activity, Tags } from "lucide-react";
import AdminDashboard from "./AdminDashboard";
import PlantCatalog from "./PlantCatalog";
import IoTDashboard from "./IoTDashboard";
import AnalyticsDashboard from "./AnalyticsDashboard"; // IMPORT THE NEW PAGE
import TaggedPlantsDashboard from "./TaggedPlantsDashboard";

type DashboardLayoutProps = { accessToken: string; currentUserId: number; userRoleKey: string; onLogout: () => void };

export default function DashboardLayout({ accessToken, currentUserId, userRoleKey, onLogout }: DashboardLayoutProps) {
  const isAdministrator = userRoleKey === "administrator";
  const [activeTab, setActiveTab] = useState("Field Management");
  const [requestedTaggedPlant, setRequestedTaggedPlant] = useState<string | null>(null);

  const openTaggedPlant = (uuid: string) => {
    setRequestedTaggedPlant(uuid);
    setActiveTab("Tagged Plants");
  };

  const handleLogout = () => {
    onLogout();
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
          
          {/* NEW TAB: Analytics */}
          <button 
            onClick={() => setActiveTab("Analytics")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "Analytics" ? "bg-green-800 text-white" : "text-green-100 hover:bg-green-800/50"
            }`}
          >
            <Map className="w-5 h-5" />
            Map & Analytics
          </button>

          <button onClick={() => setActiveTab("Tagged Plants")} className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === "Tagged Plants" ? "bg-green-800 text-white" : "text-green-100 hover:bg-green-800/50"}`}><Tags className="w-5 h-5" />Tagged Plants</button>
          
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
            onClick={() => setActiveTab("IoT Monitoring")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "IoT Monitoring" ? "bg-green-800 text-white" : "text-green-100 hover:bg-green-800/50"
            }`}
          >
            <Activity className="w-5 h-5" />
            IoT Monitoring
          </button>

          <button
            onClick={() => setActiveTab("Field Management")}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
              activeTab === "Field Management" ? "bg-green-800 text-white" : "text-green-100 hover:bg-green-800/50"
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
            Field Management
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
          {/* LOAD THE SELECTED TAB */}
          {activeTab === "Analytics" && <AnalyticsDashboard accessToken={accessToken} />}
          {activeTab === "Field Management" && <AdminDashboard accessToken={accessToken} currentUserId={currentUserId} canManageUsers={isAdministrator} />}
          {activeTab === "Plant Catalog" && <PlantCatalog accessToken={accessToken} onOpenTaggedPlant={openTaggedPlant} />}
          {activeTab === "Tagged Plants" && <TaggedPlantsDashboard accessToken={accessToken} openPlantUuid={requestedTaggedPlant} onPlantOpened={() => setRequestedTaggedPlant(null)} />}
          {activeTab === "IoT Monitoring" && <IoTDashboard accessToken={accessToken} />}
        </div>
      </div>
      
    </div>
  );
}
