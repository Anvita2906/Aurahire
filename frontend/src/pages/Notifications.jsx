import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { Sparkles, MapPin, Heart, Loader2 } from "lucide-react";

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.get("/notifications").then(({ data }) => setItems(data.items || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="min-h-[calc(100vh-73px)] flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-zinc-500" /></div>;

  return (
    <div data-testid="notifications-page" className="min-h-[calc(100vh-73px)] px-6 py-12">
      <div className="max-w-2xl mx-auto">
        <div className="eyebrow mb-2">Inbox</div>
        <h1 className="font-display text-4xl font-semibold tracking-tighter text-white mb-2">Who&apos;s interested in you</h1>
        <p className="text-zinc-500 text-sm mb-10">Recruiters who&apos;ve swiped right on your profile.</p>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 text-center py-16 text-sm text-zinc-500">
            No recruiter interest yet. Keep your profile fresh.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((n, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                data-testid={`notification-${i}`}
                className={`rounded-2xl p-6 border ${n.type === "mutual_match" ? "bg-emerald-500/5 border-emerald-500/30" : "bg-zinc-900 border-white/10"}`}>
                {n.type === "mutual_match" && (
                  <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold uppercase tracking-[0.18em] mb-2">
                    <Heart className="h-3 w-3 fill-emerald-400" /> It&apos;s a match
                  </div>
                )}
                {n.type === "recruiter_interest" && (
                  <div className="flex items-center gap-1.5 text-amber-400 text-xs font-bold uppercase tracking-[0.18em] mb-2">
                    <Sparkles className="h-3 w-3" /> Recruiter interested
                  </div>
                )}
                <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold mb-1">{n.job.company}</div>
                <div className="font-display text-lg font-medium text-white">{n.job.title}</div>
                <div className="flex items-center gap-1.5 text-xs text-zinc-500 mt-1"><MapPin className="h-3 w-3" /> {n.job.location}</div>
                {n.type === "recruiter_interest" && (
                  <p className="text-xs text-zinc-400 mt-3">Swipe right on this role to make it a mutual match.</p>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
