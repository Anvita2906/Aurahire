import { useAuth } from "@/lib/auth";
import { motion } from "framer-motion";

export default function Profile() {
  const { user } = useAuth();
  if (!user) return null;
  const p = user.profile || {};

  return (
    <div data-testid="profile-page" className="min-h-[calc(100vh-73px)] px-6 py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="max-w-3xl mx-auto"
      >
        <div className="mb-10">
          <div className="eyebrow mb-2">Profile</div>
          <h1 className="font-display text-4xl font-semibold tracking-tighter text-white">
            {user.name}
          </h1>
          <p className="text-zinc-500 text-sm mt-1">{user.email}</p>
        </div>

        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-8 space-y-7">
          <Section label="Summary">{p.summary || "Complete onboarding to populate your profile."}</Section>
          <Section label="Seniority">
            {p.seniority || "—"} · {p.experience_years || 0} years of experience
          </Section>
          <div>
            <span className="eyebrow mb-3 block">Skills</span>
            <div className="flex flex-wrap gap-2">
              {(p.skills || []).map((s) => (
                <span key={s} className="bg-white/5 border border-white/10 text-zinc-200 px-3 py-1 rounded-full text-xs">
                  {s}
                </span>
              ))}
              {(p.skills || []).length === 0 && <span className="text-sm text-zinc-500">No skills yet</span>}
            </div>
          </div>
          <Section label="Target roles">{(p.target_roles || []).join(" · ") || "—"}</Section>
        </div>
      </motion.div>
    </div>
  );
}

function Section({ label, children }) {
  return (
    <div>
      <span className="eyebrow mb-2 block">{label}</span>
      <p className="text-zinc-200 text-sm leading-relaxed">{children}</p>
    </div>
  );
}
