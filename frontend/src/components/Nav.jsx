import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { Sparkles, LogOut } from "lucide-react";

export default function Nav() {
  const { user, logout } = useAuth();
  const nav = useNavigate();

  return (
    <header
      data-testid="top-nav"
      className="sticky top-0 z-40 backdrop-blur-xl bg-zinc-950/70 border-b border-white/10"
    >
      <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
        <NavLink to="/" data-testid="logo-link" className="flex items-center gap-2 group">
          <span className="h-8 w-8 rounded-lg bg-gradient-to-br from-white to-zinc-400 flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-zinc-900" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">aurahire</span>
        </NavLink>

        {user && user.onboarded && (
          <nav className="hidden sm:flex items-center gap-1 text-sm">
            {user.role === "recruiter" ? (
              <>
                <TabLink to="/recruiter" testId="nav-recruiter">My roles</TabLink>
                <TabLink to="/profile" testId="nav-profile">Profile</TabLink>
              </>
            ) : (
              <>
                <TabLink to="/swipe" testId="nav-discover">Discover</TabLink>
                <TabLink to="/digest" testId="nav-digest">Digest</TabLink>
                <TabLink to="/inbox" testId="nav-inbox">Inbox</TabLink>
                <TabLink to="/tracker" testId="nav-tracker">Tracker</TabLink>
                <TabLink to="/profile" testId="nav-profile">Profile</TabLink>
              </>
            )}
          </nav>
        )}

        <div className="flex items-center gap-3">
          {user ? (
            <button
              data-testid="logout-btn"
              onClick={() => { logout(); nav("/"); }}
              className="text-zinc-400 hover:text-white transition-colors text-sm flex items-center gap-1.5"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          ) : (
            <NavLink
              to="/auth"
              data-testid="nav-signin"
              className="text-sm bg-white text-zinc-900 hover:bg-zinc-200 px-4 py-2 rounded-full font-medium transition-colors"
            >
              Sign in
            </NavLink>
          )}
        </div>
      </div>
    </header>
  );
}

function TabLink({ to, children, testId }) {
  return (
    <NavLink
      to={to}
      data-testid={testId}
      className={({ isActive }) =>
        `px-4 py-2 rounded-full transition-colors ${
          isActive ? "bg-white/10 text-white" : "text-zinc-400 hover:text-white"
        }`
      }
    >
      {children}
    </NavLink>
  );
}
