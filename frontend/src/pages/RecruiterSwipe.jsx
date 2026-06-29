import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { motion, useMotionValue, useTransform, AnimatePresence } from "framer-motion";
import api from "@/lib/api";
import { toast } from "sonner";
import { Heart, X, ArrowLeft, Sparkles, Loader2 } from "lucide-react";

export default function RecruiterSwipe() {
  const { jobId } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get(`/recruiter/jobs/${jobId}/candidate-feed`)
      .then(({ data }) => { setData(data); setList(data.candidates); })
      .catch(() => toast.error("Failed to load candidates"))
      .finally(() => setLoading(false));
  }, [jobId]);

  const swipe = async (c, direction) => {
    setList((p) => p.filter((x) => x.id !== c.id));
    try {
      await api.post(`/recruiter/jobs/${jobId}/candidates/${c.id}/swipe`, { direction });
      if (direction === "right") toast.success(`Saved interest in ${c.name}`);
    } catch { toast.error("Failed"); }
  };

  if (loading) return <div className="min-h-[calc(100vh-73px)] flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-zinc-500" /></div>;
  if (!data) return null;

  return (
    <div data-testid="recruiter-swipe-page" className="min-h-[calc(100vh-73px)] px-6 py-10">
      <div className="max-w-md mx-auto">
        <button onClick={() => nav("/recruiter")} className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white mb-6">
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <div className="text-center mb-8">
          <div className="eyebrow mb-2">Swipe candidates · {data.job.company}</div>
          <h1 className="font-display text-2xl font-semibold tracking-tighter text-white">{data.job.title}</h1>
          <p className="text-zinc-500 text-sm mt-2">{list.length} candidate{list.length === 1 ? "" : "s"} ranked by skill overlap</p>
        </div>

        <div className="relative w-full aspect-[3/4] max-w-md mx-auto">
          <AnimatePresence>
            {list.length === 0 && <EmptyCandidates />}
            {list.slice(0, 3).map((c, idx) => (
              <CandidateCard key={c.id} c={c} index={idx} onSwipe={swipe} topMost={idx === 0} jobSkills={data.job.skills} />
            )).reverse()}
          </AnimatePresence>
        </div>

        {list.length > 0 && (
          <div className="flex items-center justify-center gap-6 mt-8">
            <button data-testid="rec-swipe-left" onClick={() => list[0] && swipe(list[0], "left")} className="h-14 w-14 rounded-full border border-rose-500/40 text-rose-400 hover:bg-rose-500/10 bg-zinc-900 flex items-center justify-center active:scale-90 transition-all">
              <X className="h-6 w-6" />
            </button>
            <button data-testid="rec-swipe-right" onClick={() => list[0] && swipe(list[0], "right")} className="h-14 w-14 rounded-full border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 bg-zinc-900 flex items-center justify-center active:scale-90 transition-all">
              <Heart className="h-6 w-6" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function CandidateCard({ c, index, onSwipe, topMost, jobSkills }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 0, 200], [-15, 0, 15]);
  const opacity = useTransform(x, [-250, -100, 0, 100, 250], [0, 1, 1, 1, 0]);
  const likeOp = useTransform(x, [40, 140], [0, 1]);
  const nopeOp = useTransform(x, [-140, -40], [1, 0]);
  const onEnd = (_, info) => {
    if (info.offset.x > 110) onSwipe(c, "right");
    else if (info.offset.x < -110) onSwipe(c, "left");
  };
  const p = c.profile || {};
  return (
    <motion.div
      data-testid={topMost ? "top-candidate-card" : undefined}
      style={{ x, rotate, opacity, zIndex: 10 - index }}
      drag={topMost ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      onDragEnd={onEnd}
      initial={{ scale: 1 - index * 0.04, y: index * 10, opacity: 0 }}
      animate={{ scale: 1 - index * 0.04, y: index * 10, opacity: 1 }}
      exit={{ x: x.get() > 0 ? 400 : -400, opacity: 0, transition: { duration: 0.3 } }}
      className="absolute inset-0 rounded-3xl overflow-hidden bg-zinc-900 border border-white/10 cursor-grab active:cursor-grabbing"
    >
      <motion.div style={{ opacity: likeOp }} className="absolute top-8 right-8 border-4 border-emerald-400 text-emerald-400 px-4 py-2 rounded-lg font-display font-bold text-xl tracking-widest rotate-12 z-20">INTERESTED</motion.div>
      <motion.div style={{ opacity: nopeOp }} className="absolute top-8 left-8 border-4 border-rose-400 text-rose-400 px-4 py-2 rounded-lg font-display font-bold text-xl tracking-widest -rotate-12 z-20">PASS</motion.div>

      <div className="relative h-full p-7 flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-1">
          <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">{p.seniority || "Mid"} · {p.experience_years || 0}y</div>
          <div className="flex items-center gap-1 text-sm text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full"><Sparkles className="h-3 w-3" /> {c.skill_overlap}/{(jobSkills || []).length} skills</div>
        </div>
        <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight mb-2">{c.name}</h3>
        <div className="text-xs text-zinc-500 mb-4">{c.email}</div>
        {p.summary && <p className="text-sm text-zinc-300 leading-relaxed line-clamp-4 mb-5">{p.summary}</p>}
        <div className="flex flex-wrap gap-1.5 mb-5">
          {(p.skills || []).slice(0, 10).map((s) => {
            const match = (jobSkills || []).map((x) => x.toLowerCase()).includes(s.toLowerCase());
            return <span key={s} className={`px-2.5 py-1 rounded-full text-[11px] border ${match ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300" : "bg-white/5 border-white/10 text-zinc-300"}`}>{s}</span>;
          })}
        </div>
        {(p.target_roles || []).length > 0 && (
          <div className="mt-auto pt-4 border-t border-white/10">
            <div className="eyebrow mb-1.5">Looking for</div>
            <div className="text-xs text-zinc-300">{(p.target_roles || []).join(" · ")}</div>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function EmptyCandidates() {
  return (
    <div data-testid="empty-candidates-deck" className="absolute inset-0 rounded-3xl bg-zinc-900 border border-white/10 flex flex-col items-center justify-center p-8 text-center">
      <Sparkles className="h-5 w-5 text-zinc-400 mb-4" />
      <h3 className="font-display text-xl text-white mb-2">No more candidates</h3>
      <p className="text-zinc-500 text-sm">You&apos;ve reviewed every matching candidate for this role.</p>
    </div>
  );
}
