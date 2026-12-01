import DashboardLayout from "./components/DashboardLayout";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { requestJson, type Session } from "./lib/api";

const loginSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});
type LoginForm = z.infer<typeof loginSchema>;

const resetSchema = z.object({
  email: z.string().email("Please enter your official email address"),
});
type ResetForm = z.infer<typeof resetSchema>;

export default function App() {
  const [view, setView] = useState<"login" | "reset">("login");
  const [isLoading, setIsLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [session, setSession] = useState<Session | null>(null);


  const { register: registerLogin, handleSubmit: handleLoginSubmit, formState: { errors: loginErrors } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema)
  });

  const { register: registerReset, handleSubmit: handleResetSubmit, formState: { errors: resetErrors }, reset: clearResetForm } = useForm<ResetForm>({
    resolver: zodResolver(resetSchema)
  });

  const onLogin = async (data: LoginForm) => {
    setIsLoading(true);
    setLoginError("");
    try {
      const result = await requestJson<Session>('/login', undefined, {
        method: 'POST',
        body: JSON.stringify({ email: data.email.trim().toLowerCase(), password: data.password }),
      });
      setSession(result);
    } catch (error: unknown) {
      setLoginError(error instanceof Error ? error.message : "Could not connect to the authentication server.");
    } finally {
      setIsLoading(false);
    }
  };

  const onReset = async (data: ResetForm) => {
    setIsLoading(true);
    void data;
    setResetSent(true);
    setIsLoading(false);
  };

  const switchView = (newView: "login" | "reset") => {
    setView(newView);
    setResetSent(false);
    clearResetForm();
  };

  if (session && ["administrator", "conservation_officer"].includes(session.user.role.key)) {
    return <DashboardLayout accessToken={session.accessToken} currentUserId={session.user.id} userRoleKey={session.user.role.key} onLogout={() => setSession(null)} />;
  }

  if (session) {
    return <main className="min-h-screen flex items-center justify-center bg-gray-50 p-6"><section className="max-w-lg rounded-xl bg-white p-8 text-center shadow"><h1 className="text-2xl font-bold text-gray-900">Mobile account</h1><p className="mt-3 text-gray-600">{session.user.displayName} ({session.user.role.name}) is authenticated. Botanist fieldwork is available in the mobile application.</p><button type="button" onClick={() => setSession(null)} className="mt-6 rounded-lg bg-green-700 px-5 py-3 font-bold text-white">Sign out</button></section></main>;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[url('https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?q=80&w=2000&auto=format&fit=crop')] bg-cover bg-center">
      <div className="absolute inset-0 bg-green-950/80 backdrop-blur-sm"></div>

      <div className="relative z-10 flex flex-col md:flex-row bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl shadow-2xl overflow-hidden max-w-4xl w-full mx-4 h-[600px]">
        
        {/* Left Side - Branding (Visible on both views) */}
        <div className="hidden md:flex flex-col justify-between p-10 w-1/2 bg-gradient-to-br from-green-900/90 to-green-800/90 border-r border-white/10 text-white">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <svg className="w-8 h-8 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
              </svg>
              <h1 className="text-xl font-bold tracking-wider">NeuonAI</h1>
            </div>
            <h2 className="text-4xl font-extrabold leading-tight mb-4">
              Digital Biodiversity<br />System
            </h2>
            <p className="text-green-100/80 text-sm leading-relaxed">
              Secure portal for Niah National Park conservation officers and researchers. Access ground-truthing data, environmental telemetry, and real-time alerts.
            </p>
          </div>
          <div className="text-xs text-green-200/60 font-medium">
            Powered by Swinburne University & Sarawak Forestry Corporation
          </div>
        </div>

        {/* Right Side - Dynamic Forms */}
        <div className="p-10 md:p-12 w-full md:w-1/2 bg-white flex flex-col justify-center">
          
          {/* --- LOGIN VIEW --- */}
          {view === "login" && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-500">
              <div className="md:hidden flex items-center gap-2 mb-6 justify-center">
                <h1 className="text-2xl font-bold text-green-900">NeuonAI</h1>
              </div>
              
              <h3 className="text-2xl font-bold text-gray-800 mb-2">Welcome back</h3>
              <p className="text-gray-500 text-sm mb-8">Please enter your official credentials to continue.</p>
              
              <form onSubmit={handleLoginSubmit(onLogin, (errors) => console.error("Validation failed:", errors))} className="...">
                {loginError && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{loginError}</p>}
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Official Email</label>
                  <input
                    {...registerLogin("email")}
                    placeholder="officer@neuon.ai"
                    className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600 focus:bg-white transition-all text-gray-800"
                  />
                  {loginErrors.email && <span className="text-red-500 text-xs font-medium mt-1 block">{loginErrors.email.message}</span>}
                </div>
                
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Secure Password</label>
                  <input
                    type="password"
                    {...registerLogin("password")}
                    placeholder="••••••••"
                    className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600 focus:bg-white transition-all text-gray-800"
                  />
                  {loginErrors.password && <span className="text-red-500 text-xs font-medium mt-1 block">{loginErrors.password.message}</span>}
                </div>

                <div className="flex items-center justify-end mt-2">
                  <button
                    type="button"
                    onClick={() => switchView("reset")}
                    className="text-sm text-green-700 hover:text-green-800 font-medium hover:underline focus:outline-none"
                  >
                    Forgot password?
                  </button>
                </div>
                
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full bg-green-700 text-white p-3.5 rounded-lg font-bold hover:bg-green-800 transition-all shadow-lg hover:shadow-xl mt-6 flex justify-center items-center gap-2 disabled:opacity-70"
                >
                  {isLoading ? "Authenticating..." : "Access Dashboard"}
                </button>
              </form>
            </div>
          )}

          {/* --- FORGOT PASSWORD VIEW --- */}
          {view === "reset" && (
            <div className="animate-in fade-in slide-in-from-left-4 duration-500">
              <button
                type="button"
                onClick={() => switchView("login")}
                className="flex items-center gap-1 text-sm text-gray-500 hover:text-green-700 mb-6 transition-colors focus:outline-none"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
                Back to Login
              </button>

              <h3 className="text-2xl font-bold text-gray-800 mb-2">Reset Password</h3>
              
              {!resetSent ? (
                <>
                  <p className="text-gray-500 text-sm mb-8">
                    Enter the email address associated with your NeuonAI account, and we'll send you a secure link to reset your password.
                  </p>
                  
                  <form onSubmit={handleResetSubmit(onReset)} className="space-y-5">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Registered Email</label>
                      <input
                        {...registerReset("email")}
                        placeholder="officer@neuon.ai"
                        className="w-full p-3.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-600 focus:bg-white transition-all text-gray-800"
                      />
                      {resetErrors.email && <span className="text-red-500 text-xs font-medium mt-1 block">{resetErrors.email.message}</span>}
                    </div>
                    
                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full bg-gray-800 text-white p-3.5 rounded-lg font-bold hover:bg-gray-900 transition-all shadow-lg hover:shadow-xl mt-6 flex justify-center items-center gap-2 disabled:opacity-70"
                    >
                      {isLoading ? "Sending..." : "Send Reset Link"}
                    </button>
                  </form>
                </>
              ) : (
                <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center mt-4">
                  <div className="flex justify-center mb-4">
                    <div className="bg-green-100 p-3 rounded-full">
                      <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 19v-8.93a2 2 0 01.89-1.664l7-4.666a2 2 0 012.22 0l7 4.666A2 2 0 0121 10.07V19M3 19a2 2 0 002 2h14a2 2 0 002-2M3 19l6.75-4.5M21 19l-6.75-4.5M3 10l6.75 4.5M21 10l-6.75 4.5m0 0l-1.14.76a2 2 0 01-2.22 0l-1.14-.76" /></svg>
                    </div>
                  </div>
                  <h4 className="text-lg font-bold text-green-800 mb-2">Password reset unavailable</h4>
                  <p className="text-green-700 text-sm mb-6">
                    Please contact a system administrator to reset your password.
                  </p>
                  <button
                    onClick={() => switchView("login")}
                    className="w-full bg-white text-green-700 border border-green-300 p-3 rounded-lg font-bold hover:bg-green-50 transition-colors"
                  >
                    Return to Login
                  </button>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
