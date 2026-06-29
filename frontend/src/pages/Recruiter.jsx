import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toast } from "sonner";
import { Plus, Users, MapPin, Briefcase, Sparkles, X, Loader2, ArrowLeft, MessageCircle } from "lucide-react";
import MessagesPanel from "@/components/MessagesPanel";

export default function Recruiter() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);
  const [selected, setSelected] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/recruiter/jobs");
      setJobs(data);
    } catch {
      toast.error("Failed to load jobs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  if (selected) {
    return <CandidateList jobId={selected} onBack={() => { setSelected(null); load(); }} />;
  }

  return (
    <div data-testid="recruiter-page" className="min-h-[calc(100vh-73px)] px-6 py-10">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-start justify-between mb-10 gap-4">
          <div>
            <div className="eyebrow mb-2">Recruiter · {user?.company_name}</div>
            <h1 className="font-display text-4xl font-semibold tracking-tighter text-white">
              Your roles
            </h1>
            <p className="text-zinc-500 text-sm mt-2">
              Post a role and we&apos;ll surface pre-qualified candidates ranked by AI fit.
            </p>
          </div>
          <button
            data-testid="post-job-btn"
            onClick={() => setPosting(true)}
            className="inline-flex items-center gap-2 bg-white text-zinc-900 px-5 py-2.5 rounded-full font-medium hover:bg-zinc-200 transition-all active:scale-95"
          >
            <Plus className="h-4 w-4" /> Post a role
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-zinc-500" /></div>
        ) : jobs.length === 0 ? (
          <div data-testid="empty-jobs" className="rounded-2xl border border-dashed border-white/10 text-center py-16 px-6">
            <div className="h-12 w-12 rounded-full bg-white/5 border border-white/10 flex items-center justify-center mx-auto mb-5">
              <Briefcase className="h-5 w-5 text-zinc-400" />
            </div>
            <h3 className="font-display text-xl text-white mb-2">No roles yet</h3>
            <p className="text-zinc-500 text-sm">Post your first role to start matching with candidates.</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {jobs.map((j) => (
              <motion.button
                layout
                key={j.id}
                data-testid={`recruiter-job-${j.id}`}
                onClick={() => setSelected(j.id)}
                className="text-left bg-zinc-900 border border-white/10 hover:border-white/30 hover:-translate-y-0.5 rounded-2xl p-6 transition-all"
              >
                <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold mb-1.5">
                  {j.company}
                </div>
                <div className="font-display text-lg font-medium text-white leading-tight mb-3">
                  {j.title}
                </div>
                <div className="flex items-center gap-3 text-xs text-zinc-500 mb-4">
                  <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {j.location}</span>
                  <span>·</span>
                  <span>{j.experience_level}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-zinc-300 mb-2">
                  <Users className="h-3 w-3" /> View candidates →
                </div>
                <div
                  data-testid={`swipe-candidates-${j.id}`}
                  onClick={(e) => { e.stopPropagation(); window.location.href = `/recruiter/jobs/${j.id}/swipe`; }}
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300"
                >
                  <Sparkles className="h-3 w-3" /> Swipe candidates →
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </div>

      {posting && (
        <PostJobModal
          defaultCompany={user?.company_name || ""}
          onClose={() => setPosting(false)}
          onPosted={() => { setPosting(false); load(); }}
        />
      )}
    </div>
  );
}

function PostJobModal({ defaultCompany, onClose, onPosted }) {
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState(defaultCompany);
  const [location, setLocation] = useState("Remote");
  const [type, setType] = useState("Full-time");
  const [level, setLevel] = useState("Mid");
  const [salary, setSalary] = useState("");
  const [skills, setSkills] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const post = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/recruiter/jobs", {
        title, company, location, type,
        experience_level: level,
        salary_range: salary,
        skills: skills.split(",").map((s) => s.trim()).filter(Boolean),
        description,
      });
      toast.success("Role posted.");
      onPosted();
    } catch {
      toast.error("Failed to post role");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6 overflow-y-auto">
      <motion.form
        initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={post}
        data-testid="post-job-modal"
        className="bg-zinc-950 border border-white/10 rounded-2xl p-8 max-w-xl w-full relative my-10"
      >
        <button type="button" onClick={onClose} className="absolute top-4 right-4 text-zinc-500 hover:text-white">
          <X className="h-5 w-5" />
        </button>
        <h3 className="font-display text-2xl text-white mb-6">Post a role</h3>
        <div className="space-y-4">
          <F label="Job title"><input data-testid="job-title-input" required value={title} onChange={(e) => setTitle(e.target.value)} className={cls} placeholder="Senior Frontend Engineer" /></F>
          <div className="grid grid-cols-2 gap-3">
            <F label="Company"><input data-testid="job-company-input" required value={company} onChange={(e) => setCompany(e.target.value)} className={cls} /></F>
            <F label="Location"><input data-testid="job-location-input" required value={location} onChange={(e) => setLocation(e.target.value)} className={cls} /></F>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <F label="Type">
              <select data-testid="job-type-input" value={type} onChange={(e) => setType(e.target.value)} className={cls}>
                {["Full-time", "Part-time", "Contract", "Internship"].map((o) => <option key={o}>{o}</option>)}
              </select>
            </F>
            <F label="Level">
              <select data-testid="job-level-input" value={level} onChange={(e) => setLevel(e.target.value)} className={cls}>
                {["Intern", "Junior", "Mid", "Senior", "Staff"].map((o) => <option key={o}>{o}</option>)}
              </select>
            </F>
            <F label="Salary"><input data-testid="job-salary-input" value={salary} onChange={(e) => setSalary(e.target.value)} className={cls} placeholder="$120k–$160k" /></F>
          </div>
          <F label="Skills (comma-separated)"><input data-testid="job-skills-input" value={skills} onChange={(e) => setSkills(e.target.value)} className={cls} placeholder="React, TypeScript, GraphQL" /></F>
          <F label="Description"><textarea data-testid="job-description-input" required value={description} onChange={(e) => setDescription(e.target.value)} rows={5} className={cls} placeholder="What the role looks like..." /></F>
        </div>
        <div className="flex justify-end gap-3 mt-7">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-zinc-400 hover:text-white">Cancel</button>
          <button data-testid="submit-job-btn" type="submit" disabled={busy} className="bg-white text-zinc-900 px-5 py-2 rounded-full text-sm font-medium hover:bg-zinc-200 disabled:opacity-60">
            {busy ? "Posting..." : "Post role"}
          </button>
        </div>
      </motion.form>
    </div>
  );
}

function CandidateList({ jobId, onBack }) {
  const [data, setData] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [chatApp, setChatApp] = useState(null);
  const { user } = useAuth();
  useEffect(() => {
    Promise.all([
      api.get(`/recruiter/jobs/${jobId}/candidates`).then(({ data }) => setData(data)),
      api.get(`/recruiter/jobs/${jobId}/analytics`).then(({ data }) => setAnalytics(data.funnel)).catch(() => {}),
    ]).finally(() => setLoading(false));
  }, [jobId]);

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-zinc-500" /></div>;
  if (!data) return null;
  const { job, candidates } = data;

  return (
    <div data-testid="candidate-list-page" className="min-h-[calc(100vh-73px)] px-6 py-10">
      <div className="max-w-4xl mx-auto">
        <button data-testid="back-to-jobs" onClick={onBack} className="flex items-center gap-1.5 text-sm text-zinc-400 hover:text-white mb-6">
          <ArrowLeft className="h-4 w-4" /> Back to roles
        </button>
        <div className="mb-8">
          <div className="eyebrow mb-2">{job.company}</div>
          <h1 className="font-display text-3xl font-semibold tracking-tighter text-white">{job.title}</h1>
          <p className="text-zinc-500 text-sm mt-1">{candidates.length} candidate{candidates.length === 1 ? "" : "s"} matched</p>
        </div>

        {analytics && (
          <div data-testid="job-analytics" className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-8">
            {[
              ["Reviewed", analytics.candidates_reviewed],
              ["Interested", analytics.recruiter_interested],
              ["Applied", analytics.applied],
              ["Interviewing", analytics.interviewing],
              ["Offer", analytics.offer],
            ].map(([label, val]) => (
              <div key={label} className="bg-zinc-900 border border-white/10 rounded-xl p-4">
                <div className="eyebrow mb-1">{label}</div>
                <div className="font-display text-2xl text-white">{val}</div>
              </div>
            ))}
          </div>
        )}

        {candidates.length === 0 ? (
          <div data-testid="no-candidates" className="rounded-2xl border border-dashed border-white/10 text-center py-16">
            <Users className="h-5 w-5 text-zinc-500 mx-auto mb-3" />
            <p className="text-zinc-500 text-sm">No candidates have applied yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {candidates.map((c) => (
              <div key={c.application_id} data-testid={`candidate-${c.candidate.id}`} className="bg-zinc-900 border border-white/10 rounded-2xl p-6 hover:border-white/30 transition-colors">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <h3 className="font-display text-lg font-medium text-white">{c.candidate.name}</h3>
                    <p className="text-xs text-zinc-500">{c.candidate.email}</p>
                  </div>
                  {c.match_score != null && (
                    <div className="flex items-center gap-1 text-sm font-medium text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full">
                      <Sparkles className="h-3 w-3" /> {c.match_score}%
                    </div>
                  )}
                </div>
                {c.candidate.profile?.summary && (
                  <p className="text-sm text-zinc-400 leading-relaxed mb-3 line-clamp-2">{c.candidate.profile.summary}</p>
                )}
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {(c.candidate.profile?.skills || []).slice(0, 8).map((s) => (
                    <span key={s} className="bg-white/5 border border-white/10 text-zinc-300 px-2.5 py-1 rounded-full text-[11px]">{s}</span>
                  ))}
                </div>
                {c.match_reasons && c.match_reasons.length > 0 && (
                  <div className="pt-3 border-t border-white/10 text-xs text-zinc-400">
                    <span className="eyebrow">Why it fits</span>
                    <ul className="mt-1 space-y-0.5">
                      {c.match_reasons.slice(0, 2).map((r, i) => <li key={i}>· {r}</li>)}
                    </ul>
                  </div>
                )}
                <button
                  data-testid={`message-candidate-${c.candidate.id}`}
                  onClick={() => setChatApp({ id: c.application_id, name: c.candidate.name })}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white border border-white/10 hover:border-white/30 px-3 py-1.5 rounded-full transition-colors"
                >
                  <MessageCircle className="h-3 w-3" /> Message candidate
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {chatApp && (
        <MessagesPanel
          applicationId={chatApp.id}
          currentUserId={user?.id}
          onClose={() => setChatApp(null)}
          title={`Conversation with ${chatApp.name}`}
        />
      )}
    </div>
  );
}

function F({ label, children }) {
  return <label className="block"><span className="eyebrow mb-1.5 block">{label}</span>{children}</label>;
}
const cls = "w-full bg-zinc-900 border border-white/10 focus:border-white/30 rounded-lg p-2.5 text-white placeholder:text-zinc-600 outline-none text-sm transition-colors";
