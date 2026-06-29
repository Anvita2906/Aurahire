import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";

export default function Auth() {
  const [mode, setMode] = useState("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const { login, signup } = useAuth();
  const nav = useNavigate();

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const user = mode === "signup"
        ? await signup(name, email, password)
        : await login(email, password);
      toast.success(mode === "signup" ? "Welcome to AuraHire." : "Welcome back.");
      nav(user.onboarded ? "/swipe" : "/onboarding");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div data-testid="auth-page" className="min-h-[calc(100vh-73px)] flex items-center justify-center px-6 py-16">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md"
      >
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 text-zinc-400 text-xs uppercase tracking-[0.22em] font-bold mb-4">
            <Sparkles className="h-3 w-3" /> AuraHire
          </div>
          <h1 className="font-display text-4xl font-semibold tracking-tighter text-white">
            {mode === "signup" ? "Create your account" : "Welcome back"}
          </h1>
          <p className="text-zinc-400 mt-3 text-sm">
            {mode === "signup"
              ? "Two minutes to onboard. A lifetime of better matches."
              : "Pick up where you left off."}
          </p>
        </div>

        <form onSubmit={submit} className="space-y-5">
          {mode === "signup" && (
            <Field label="Full name">
              <input
                data-testid="signup-name-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="Ada Lovelace"
                className="w-full bg-transparent border-b border-white/10 focus:border-white/40 px-1 py-3 outline-none text-white placeholder:text-zinc-600 transition-colors"
              />
            </Field>
          )}
          <Field label="Email">
            <input
              data-testid="auth-email-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="you@work.com"
              className="w-full bg-transparent border-b border-white/10 focus:border-white/40 px-1 py-3 outline-none text-white placeholder:text-zinc-600 transition-colors"
            />
          </Field>
          <Field label="Password">
            <input
              data-testid="auth-password-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              placeholder="••••••••"
              className="w-full bg-transparent border-b border-white/10 focus:border-white/40 px-1 py-3 outline-none text-white placeholder:text-zinc-600 transition-colors"
            />
          </Field>

          <button
            data-testid="auth-submit-btn"
            type="submit"
            disabled={loading}
            className="w-full bg-white text-zinc-900 py-3.5 rounded-full font-medium hover:bg-zinc-200 transition-all active:scale-[0.98] disabled:opacity-60 mt-8"
          >
            {loading ? "..." : mode === "signup" ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="text-center text-sm text-zinc-500 mt-8">
          {mode === "signup" ? "Already have an account?" : "New here?"}{" "}
          <button
            data-testid="auth-toggle-mode"
            onClick={() => setMode(mode === "signup" ? "login" : "signup")}
            className="text-white hover:underline"
          >
            {mode === "signup" ? "Sign in" : "Create an account"}
          </button>
        </p>
      </motion.div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="eyebrow mb-2 block">{label}</span>
      {children}
    </label>
  );
}
