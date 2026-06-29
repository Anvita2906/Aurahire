import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { Sparkles, MapPin, ArrowRight, Loader2 } from "lucide-react";
import { NavLink } from "react-router-dom";

export default function Digest() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/digest").then(({ data }) => setJobs(data.jobs || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="min-h-[calc(100vh-73px)] flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-zinc-500" /></div>;

  return (
    <div data-testid="digest-page" className="min-h-[calc(100vh-73px)] px-6 py-12">
      <div className="max-w-2xl mx-auto">
        <div className="eyebrow mb-2 flex items-center gap-1.5"><Sparkles className="h-3 w-3" /> Today&apos;s top matches</div>
        <h1 className="font-display text-4xl font-semibold tracking-tighter text-white mb-2">Your digest</h1>
        <p className="text-zinc-500 text-sm mb-10">The 5 highest-fit unswipped roles in your deck right now.</p>

        {jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 text-center py-16 text-sm text-zinc-500">
            No matches yet — finish onboarding or swipe to refresh.
          </div>
        ) : (
          <div className="space-y-3">
            {jobs.map((j, i) => (
              <motion.div
                key={j.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.06 }}
                data-testid={`digest-job-${j.id}`}
                className="bg-zinc-900 border border-white/10 rounded-2xl p-6 hover:border-white/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold">{j.company}</div>
                  <div className="text-xs font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">{j.match_score}% match</div>
                </div>
                <div className="font-display text-lg font-medium text-white leading-tight mb-2">{j.title}</div>
                <div className="flex items-center gap-2 text-xs text-zinc-500"><MapPin className="h-3 w-3" /> {j.location} · {j.experience_level}</div>
              </motion.div>
            ))}
            <NavLink to="/swipe" data-testid="digest-open-deck" className="inline-flex items-center gap-2 mt-6 bg-white text-zinc-900 px-5 py-3 rounded-full font-medium hover:bg-zinc-200 transition-colors">
              Open my full deck <ArrowRight className="h-4 w-4" />
            </NavLink>
          </div>
        )}
      </div>
    </div>
  );
}
