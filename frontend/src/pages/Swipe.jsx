import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useMotionValue, useTransform, AnimatePresence } from "framer-motion";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Heart, X, MapPin, Briefcase, DollarSign, Sparkles, Loader2 } from "lucide-react";

export default function Swipe() {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState({ ready: true, progress: 0, total: 0 });
  const nav = useNavigate();
  const { refresh } = useAuth();

  const load = async () => {
    try {
      const { data } = await api.get("/jobs/feed");
      setProgress({ ready: data.ready, progress: data.progress, total: data.total });
      setJobs(data.jobs || []);
      setLoading(false);
      return data.ready;
    } catch (e) {
      setLoading(false);
      if (e?.response?.status === 400) nav("/onboarding");
      else toast.error("Failed to load jobs");
      return true;
    }
  };

  useEffect(() => {
    let timer;
    const tick = async () => {
      const ready = await load();
      if (!ready) {
        timer = setTimeout(tick, 2500);
      } else {
        refresh();
      }
    };
    tick();
    return () => clearTimeout(timer);
  }, []);

  const handleSwipe = async (job, direction) => {
    setJobs((prev) => prev.filter((j) => j.id !== job.id));
    try {
      await api.post(`/jobs/${job.id}/swipe`, { direction });
      if (direction === "right") toast.success(`Applied to ${job.title} at ${job.company}`);
    } catch {
      toast.error("Swipe failed");
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-73px)] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-500" />
      </div>
    );
  }

  // Background scoring in progress
  if (!progress.ready) {
    const pct = progress.total > 0 ? Math.round((progress.progress / progress.total) * 100) : 0;
    return (
      <div data-testid="scoring-progress" className="min-h-[calc(100vh-73px)] flex items-center justify-center px-6">
        <div className="max-w-md w-full text-center">
          <div className="h-12 w-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-6">
            <Sparkles className="h-5 w-5 text-zinc-300 animate-pulse" />
          </div>
          <h2 className="font-display text-2xl text-white tracking-tight mb-2">
            Curating your deck
          </h2>
          <p className="text-zinc-500 text-sm mb-8">
            Our AI is scoring {progress.total} roles against your profile. This takes ~15s.
          </p>
          <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
            <motion.div
              className="h-full bg-white"
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(5, pct)}%` }}
              transition={{ duration: 0.6 }}
            />
          </div>
          <div className="text-xs text-zinc-500 mt-2">{progress.progress} of {progress.total}</div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="swipe-page" className="min-h-[calc(100vh-73px)] px-6 py-10">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <div className="eyebrow mb-2 flex items-center justify-center gap-1.5">
            <Sparkles className="h-3 w-3" /> AI-matched roles
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tighter text-white">
            Your deck
          </h1>
          <p className="text-zinc-500 text-sm mt-2">
            {jobs.length > 0
              ? `${jobs.length} curated match${jobs.length === 1 ? "" : "es"} left`
              : "You've seen them all"}
          </p>
        </div>

        <div className="relative w-full aspect-[3/4] max-w-md mx-auto">
          <AnimatePresence>
            {jobs.length === 0 && (<EmptyDeck onReload={load} />)}
            {jobs.slice(0, 3).map((job, idx) => (
              <SwipeCard
                key={job.id}
                job={job}
                index={idx}
                onSwipe={handleSwipe}
                topMost={idx === 0}
              />
            )).reverse()}
          </AnimatePresence>
        </div>

        {jobs.length > 0 && (
          <div className="flex items-center justify-center gap-6 mt-8">
            <ActionBtn
              testId="swipe-left-btn"
              onClick={() => jobs[0] && handleSwipe(jobs[0], "left")}
              variant="reject"
            >
              <X className="h-6 w-6" />
            </ActionBtn>
            <ActionBtn
              testId="swipe-right-btn"
              onClick={() => jobs[0] && handleSwipe(jobs[0], "right")}
              variant="apply"
            >
              <Heart className="h-6 w-6" />
            </ActionBtn>
          </div>
        )}
      </div>
    </div>
  );
}

function SwipeCard({ job, index, onSwipe, topMost }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 0, 200], [-15, 0, 15]);
  const opacity = useTransform(x, [-250, -100, 0, 100, 250], [0, 1, 1, 1, 0]);
  const likeOpacity = useTransform(x, [40, 140], [0, 1]);
  const nopeOpacity = useTransform(x, [-140, -40], [1, 0]);

  const onDragEnd = (_, info) => {
    if (info.offset.x > 110) onSwipe(job, "right");
    else if (info.offset.x < -110) onSwipe(job, "left");
  };

  const score = job.match_score ?? 0;
  const scoreColor = score >= 80 ? "text-emerald-400" : score >= 60 ? "text-amber-400" : "text-zinc-400";

  return (
    <motion.div
      data-testid={topMost ? "top-swipe-card" : undefined}
      style={{ x, rotate, opacity, zIndex: 10 - index }}
      drag={topMost ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      onDragEnd={onDragEnd}
      initial={{ scale: 1 - index * 0.04, y: index * 10, opacity: 0 }}
      animate={{ scale: 1 - index * 0.04, y: index * 10, opacity: 1 }}
      exit={{ x: x.get() > 0 ? 400 : -400, opacity: 0, transition: { duration: 0.3 } }}
      transition={{ type: "spring", stiffness: 200, damping: 25 }}
      className="absolute inset-0 rounded-3xl overflow-hidden bg-zinc-900 border border-white/10 cursor-grab active:cursor-grabbing"
    >
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-white/5 to-transparent pointer-events-none" />

      <motion.div
        style={{ opacity: likeOpacity }}
        className="absolute top-8 right-8 border-4 border-emerald-400 text-emerald-400 px-4 py-2 rounded-lg font-display font-bold text-2xl tracking-widest rotate-12 z-20"
      >
        APPLY
      </motion.div>
      <motion.div
        style={{ opacity: nopeOpacity }}
        className="absolute top-8 left-8 border-4 border-rose-400 text-rose-400 px-4 py-2 rounded-lg font-display font-bold text-2xl tracking-widest -rotate-12 z-20"
      >
        PASS
      </motion.div>

      <div className="relative h-full p-7 flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-1">
          <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">
            {job.company} {job.source && job.source !== "seed" && (
              <span className="ml-1 text-emerald-400 normal-case tracking-normal">· live</span>
            )}
          </div>
          <div className={`flex items-center gap-1 text-sm font-medium ${scoreColor}`}>
            <Sparkles className="h-3 w-3" /> {score}%
          </div>
        </div>

        <h3 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight mb-5">
          {job.title}
        </h3>

        <div className="space-y-2 text-sm text-zinc-400 mb-5">
          <Row icon={<MapPin className="h-3.5 w-3.5" />}>{job.location}</Row>
          <Row icon={<Briefcase className="h-3.5 w-3.5" />}>{job.type} · {job.experience_level}</Row>
          {job.salary_range && <Row icon={<DollarSign className="h-3.5 w-3.5" />}>{job.salary_range}</Row>}
        </div>

        <p className="text-zinc-400 text-sm leading-relaxed line-clamp-3 mb-5">{job.description}</p>

        <div className="flex flex-wrap gap-1.5 mb-5">
          {(job.skills || []).slice(0, 6).map((s) => (
            <span key={s} className="bg-white/5 border border-white/10 text-zinc-300 px-2.5 py-1 rounded-full text-[11px]">
              {s}
            </span>
          ))}
        </div>

        {job.match_reasons && job.match_reasons.length > 0 && (
          <div className="mt-auto pt-4 border-t border-white/10">
            <div className="eyebrow mb-2">Why this fits</div>
            <ul className="space-y-1">
              {job.match_reasons.slice(0, 2).map((r, i) => (
                <li key={i} className="text-xs text-zinc-300 leading-relaxed">· {r}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </motion.div>
  );
}

function Row({ icon, children }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-zinc-500">{icon}</span>
      <span>{children}</span>
    </div>
  );
}

function ActionBtn({ children, onClick, variant, testId }) {
  const cls = variant === "apply"
    ? "border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10"
    : "border-rose-500/40 text-rose-400 hover:bg-rose-500/10";
  return (
    <button
      data-testid={testId}
      onClick={onClick}
      className={`h-14 w-14 rounded-full border ${cls} bg-zinc-900 flex items-center justify-center transition-all active:scale-90`}
    >
      {children}
    </button>
  );
}

function EmptyDeck({ onReload }) {
  return (
    <div
      data-testid="empty-deck"
      className="absolute inset-0 rounded-3xl bg-zinc-900 border border-white/10 flex flex-col items-center justify-center p-8 text-center"
    >
      <div className="h-12 w-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mb-5">
        <Sparkles className="h-5 w-5 text-zinc-400" />
      </div>
      <h3 className="font-display text-2xl text-white tracking-tight mb-2">Deck complete</h3>
      <p className="text-zinc-400 text-sm max-w-xs">
        You&apos;ve reviewed every matched role. Check your tracker, or refresh for new finds.
      </p>
      <button
        data-testid="reload-deck-btn"
        onClick={onReload}
        className="mt-6 bg-white text-zinc-900 px-5 py-2.5 rounded-full font-medium text-sm hover:bg-zinc-200 transition-colors"
      >
        Refresh
      </button>
    </div>
  );
}
