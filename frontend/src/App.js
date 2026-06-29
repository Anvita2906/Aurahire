import { BrowserRouter, Routes, Route, Navigate, Outlet } from "react-router-dom";
import "@/App.css";
import { Toaster } from "sonner";
import { AuthProvider, useAuth } from "@/lib/auth";
import Nav from "@/components/Nav";
import Landing from "@/pages/Landing";
import Auth from "@/pages/Auth";
import Onboarding from "@/pages/Onboarding";
import Swipe from "@/pages/Swipe";
import Tracker from "@/pages/Tracker";
import Profile from "@/pages/Profile";
import Recruiter from "@/pages/Recruiter";
import RecruiterSwipe from "@/pages/RecruiterSwipe";
import Digest from "@/pages/Digest";
import Notifications from "@/pages/Notifications";

function Protected({ requireOnboarded = true, allowRoles }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/auth" replace />;
  if (allowRoles && !allowRoles.includes(user.role || "candidate")) {
    return <Navigate to={user.role === "recruiter" ? "/recruiter" : "/swipe"} replace />;
  }
  if (requireOnboarded && !user.onboarded) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

function Shell() {
  return (
    <>
      <Nav />
      <Outlet />
    </>
  );
}

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <BrowserRouter>
          <Toaster
            position="top-center"
            theme="dark"
            toastOptions={{
              style: {
                background: "#18181b",
                border: "1px solid rgba(255,255,255,0.1)",
                color: "white",
              },
            }}
          />
          <Routes>
            <Route element={<Shell />}>
              <Route path="/" element={<Landing />} />
              <Route path="/auth" element={<Auth />} />

              <Route element={<Protected requireOnboarded={false} allowRoles={["candidate"]} />}>
                <Route path="/onboarding" element={<Onboarding />} />
              </Route>

              <Route element={<Protected allowRoles={["candidate"]} />}>
                <Route path="/swipe" element={<Swipe />} />
                <Route path="/tracker" element={<Tracker />} />
                <Route path="/digest" element={<Digest />} />
                <Route path="/inbox" element={<Notifications />} />
              </Route>

              <Route element={<Protected requireOnboarded={false} allowRoles={["recruiter"]} />}>
                <Route path="/recruiter" element={<Recruiter />} />
                <Route path="/recruiter/jobs/:jobId/swipe" element={<RecruiterSwipe />} />
              </Route>

              <Route element={<Protected requireOnboarded={false} />}>
                <Route path="/profile" element={<Profile />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </div>
  );
}

export default App;
