import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { toast } from "sonner";
import { Loader2, MapPin, DollarSign, StickyNote } from "lucide-react";

const COLUMNS = [
  { key: "applied", label: "Applied", hint: "Awaiting reply" },
  { key: "interviewing", label: "Interviewing", hint: "In conversation" },
  { key: "offer", label: "Offer", hint: "On the table" },
  { key: "rejected", label: "Closed", hint: "Moved on" },
];

export default function Tracker() {
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get("/applications");
      setApps(data);
    } catch {
      toast.error("Failed to load applications");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const updateStatus = async (id, status) => {
    const prev = apps;
    setApps(apps.map((a) => (a.id === id ? { ...a, status } : a)));
    try {
      await api.patch(`/applications/${id}`, { status });
      toast.success(`Moved to ${COLUMNS.find((c) => c.key === status)?.label}`);
    } catch {
      setApps(prev);
      toast.error("Update failed");
    }
  };

  const updateNotes = async (id, notes) => {
    setApps(apps.map((a) => (a.id === id ? { ...a, notes } : a)));
    try {
      await api.patch(`/applications/${id}`, { notes });
    } catch {
      toast.error("Could not save notes");
    }
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-73px)] flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-500" />
      </div>
    );
  }

  return (
    <div data-testid="tracker-page" className="min-h-[calc(100vh-73px)] px-6 py-10">
      <div className="max-w-7xl mx-auto">
        <div className="mb-10">
          <div className="eyebrow mb-2">Job tracker</div>
          <h1 className="font-display text-4xl font-semibold tracking-tighter text-white">
            Your pipeline
          </h1>
          <p className="text-zinc-500 text-sm mt-2">
            {apps.length === 0
              ? "Apply to a few jobs from your deck — they'll show up here."
              : `${apps.length} role${apps.length === 1 ? "" : "s"} in motion`}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {COLUMNS.map((col) => {
            const list = apps.filter((a) => a.status === col.key);
            return (
              <div key={col.key} data-testid={`column-${col.key}`} className="flex flex-col">
                <div className="flex items-baseline justify-between mb-4 px-1">
                  <div>
                    <div className="font-display text-base font-medium text-white">{col.label}</div>
                    <div className="text-xs text-zinc-500 mt-0.5">{col.hint}</div>
                  </div>
                  <div className="text-xs text-zinc-400 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
                    {list.length}
                  </div>
                </div>

                <div className="space-y-3 min-h-[120px]">
                  {list.map((a) => (
                    <ApplicationCard
                      key={a.id}
                      application={a}
                      onStatus={(s) => updateStatus(a.id, s)}
                      onNotes={(n) => updateNotes(a.id, n)}
                    />
                  ))}
                  {list.length === 0 && (
                    <div className="rounded-xl border border-dashed border-white/10 text-center py-6 text-xs text-zinc-600">
                      Empty
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ApplicationCard({ application, onStatus, onNotes }) {
  const j = application.job;
  const [showNotes, setShowNotes] = useState(false);
  const [draft, setDraft] = useState(application.notes || "");
  if (!j) return null;
  const save = () => {
    if (draft !== application.notes) onNotes(draft);
    setShowNotes(false);
  };
  return (
    <motion.div
      layout
      data-testid={`app-card-${application.id}`}
      className="bg-zinc-900 border border-white/10 rounded-xl p-4 hover:border-white/30 transition-all"
    >
      <div className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold mb-1.5">
        {j.company}
      </div>
      <div className="font-display text-base font-medium text-white leading-tight mb-3">
        {j.title}
      </div>
      <div className="space-y-1 text-xs text-zinc-500 mb-3">
        <div className="flex items-center gap-1.5"><MapPin className="h-3 w-3" /> {j.location}</div>
        {j.salary_range && (
          <div className="flex items-center gap-1.5"><DollarSign className="h-3 w-3" /> {j.salary_range}</div>
        )}
      </div>
      <select
        data-testid={`status-select-${application.id}`}
        value={application.status}
        onChange={(e) => onStatus(e.target.value)}
        className="w-full bg-zinc-950 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 outline-none focus:border-white/30 transition-colors mb-2"
      >
        {COLUMNS.map((c) => (
          <option key={c.key} value={c.key}>{c.label}</option>
        ))}
      </select>

      {!showNotes ? (
        <button
          data-testid={`open-notes-${application.id}`}
          onClick={() => setShowNotes(true)}
          className="w-full flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white px-2 py-1.5 rounded-lg border border-white/10 hover:border-white/30 transition-colors"
        >
          <StickyNote className="h-3 w-3" />
          {application.notes ? "Edit note" : "Add note"}
        </button>
      ) : (
        <div className="space-y-2">
          <textarea
            data-testid={`notes-input-${application.id}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
            autoFocus
            placeholder="e.g. recruiter screen on Tue, asked about salary range"
            className="w-full bg-zinc-950 border border-white/10 focus:border-white/30 rounded-lg p-2 text-xs text-white placeholder:text-zinc-600 outline-none"
          />
          <div className="flex gap-2">
            <button
              data-testid={`save-notes-${application.id}`}
              onClick={save}
              className="text-xs bg-white text-zinc-900 px-3 py-1 rounded-md hover:bg-zinc-200"
            >Save</button>
            <button
              onClick={() => { setDraft(application.notes || ""); setShowNotes(false); }}
              className="text-xs text-zinc-400 hover:text-white px-2"
            >Cancel</button>
          </div>
        </div>
      )}
      {application.notes && !showNotes && (
        <p className="text-xs text-zinc-400 mt-2 italic leading-relaxed line-clamp-3">
          {application.notes}
        </p>
      )}
    </motion.div>
  );
}
