import { useState, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { motion } from "framer-motion";
import api from "@/lib/api";
import { toast } from "sonner";
import { Pencil, Upload, Loader2, X, FileText, Mail } from "lucide-react";

export default function Profile() {
  const { user, refresh } = useAuth();
  const [editing, setEditing] = useState(false);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [sending, setSending] = useState(false);
  if (!user) return null;
  const p = user.profile || {};
  const isCandidate = (user.role || "candidate") === "candidate";

  const sendDigest = async () => {
    setSending(true);
    try {
      const { data } = await api.post("/profile/send-digest");
      toast.success(`Digest of ${data.count} matches sent to ${data.sent_to}.`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not send digest");
    } finally {
      setSending(false);
    }
  };

  return (
    <div data-testid="profile-page" className="min-h-[calc(100vh-73px)] px-6 py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="max-w-3xl mx-auto"
      >
        <div className="mb-10 flex items-start justify-between gap-4">
          <div>
            <div className="eyebrow mb-2">Profile</div>
            <h1 className="font-display text-4xl font-semibold tracking-tighter text-white">
              {user.name}
            </h1>
            <p className="text-zinc-500 text-sm mt-1">{user.email}</p>
          </div>
          <div className="flex flex-col gap-2">
            <button
              data-testid="edit-profile-btn"
              onClick={() => setEditing(true)}
              className="flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white border border-white/10 hover:border-white/30 px-3 py-2 rounded-full transition-colors"
            >
              <Pencil className="h-3 w-3" /> Edit profile
            </button>
            {isCandidate && (
              <>
                <button
                  data-testid="reupload-resume-btn"
                  onClick={() => setResumeOpen(true)}
                  className="flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white border border-white/10 hover:border-white/30 px-3 py-2 rounded-full transition-colors"
                >
                  <Upload className="h-3 w-3" /> Re-upload resume
                </button>
                <button
                  data-testid="send-digest-btn"
                  onClick={sendDigest}
                  disabled={sending}
                  className="flex items-center gap-1.5 text-xs text-zinc-900 bg-white hover:bg-zinc-200 px-3 py-2 rounded-full font-medium transition-colors disabled:opacity-60"
                >
                  <Mail className="h-3 w-3" /> {sending ? "Sending..." : "Email me top matches"}
                </button>
              </>
            )}
          </div>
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

      {editing && <EditProfileModal profile={p} onClose={() => setEditing(false)} onSaved={refresh} />}
      {resumeOpen && <ReuploadModal onClose={() => setResumeOpen(false)} onDone={refresh} />}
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

function EditProfileModal({ profile, onClose, onSaved }) {
  const [summary, setSummary] = useState(profile.summary || "");
  const [skills, setSkills] = useState((profile.skills || []).join(", "));
  const [targets, setTargets] = useState((profile.target_roles || []).join(", "));
  const [seniority, setSeniority] = useState(profile.seniority || "Mid");
  const [years, setYears] = useState(profile.experience_years || 0);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await api.put("/profile", {
        summary,
        skills: skills.split(",").map((s) => s.trim()).filter(Boolean),
        target_roles: targets.split(",").map((s) => s.trim()).filter(Boolean),
        seniority,
        experience_years: Number(years) || 0,
      });
      await onSaved();
      toast.success("Profile updated. Your matches will refresh.");
      onClose();
    } catch {
      toast.error("Could not save");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} testId="edit-profile-modal">
      <h3 className="font-display text-2xl text-white mb-6">Edit profile</h3>
      <div className="space-y-5">
        <Field label="Summary">
          <textarea data-testid="edit-summary" value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} className={inputCls} />
        </Field>
        <Field label="Skills (comma-separated)">
          <input data-testid="edit-skills" value={skills} onChange={(e) => setSkills(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Target roles (comma-separated)">
          <input data-testid="edit-targets" value={targets} onChange={(e) => setTargets(e.target.value)} className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Seniority">
            <select data-testid="edit-seniority" value={seniority} onChange={(e) => setSeniority(e.target.value)} className={inputCls}>
              {["Junior", "Mid", "Senior", "Staff"].map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Years of experience">
            <input data-testid="edit-years" type="number" min="0" max="40" value={years} onChange={(e) => setYears(e.target.value)} className={inputCls} />
          </Field>
        </div>
      </div>
      <div className="flex justify-end gap-3 mt-7">
        <button onClick={onClose} className="px-4 py-2 text-sm text-zinc-400 hover:text-white">Cancel</button>
        <button data-testid="save-profile-btn" onClick={save} disabled={busy} className="bg-white text-zinc-900 px-5 py-2 rounded-full text-sm font-medium hover:bg-zinc-200 disabled:opacity-60">
          {busy ? "Saving..." : "Save changes"}
        </button>
      </div>
    </Modal>
  );
}

function ReuploadModal({ onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const fileRef = useRef();

  const submit = async (file) => {
    setBusy(true);
    try {
      const fd = new FormData();
      if (file) fd.append("file", file);
      else fd.append("text", text);
      await api.post("/onboarding/resume", fd);
      await onDone();
      toast.success("Resume re-analyzed.");
      onClose();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} testId="reupload-modal">
      <h3 className="font-display text-2xl text-white mb-2">Re-upload resume</h3>
      <p className="text-sm text-zinc-500 mb-6">We&apos;ll re-parse and refresh your match scores.</p>
      <button
        data-testid="modal-upload-btn"
        onClick={() => fileRef.current?.click()}
        className="w-full flex items-center justify-center gap-2 p-4 rounded-xl border border-white/10 hover:border-white/30 transition-colors mb-4 text-zinc-300"
      >
        <FileText className="h-4 w-4" /> Choose PDF
      </button>
      <input ref={fileRef} type="file" accept=".pdf,.txt" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) submit(f); }} />
      <div className="text-xs text-zinc-500 text-center my-3">or paste text</div>
      <textarea
        data-testid="modal-resume-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="Paste resume text..."
        className={inputCls}
      />
      <div className="flex justify-end gap-3 mt-5">
        <button onClick={onClose} className="px-4 py-2 text-sm text-zinc-400 hover:text-white">Cancel</button>
        <button
          data-testid="modal-submit-btn"
          onClick={() => submit(null)}
          disabled={busy || text.trim().length < 60}
          className="bg-white text-zinc-900 px-5 py-2 rounded-full text-sm font-medium hover:bg-zinc-200 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Analyze"}
        </button>
      </div>
    </Modal>
  );
}

function Modal({ children, onClose, testId }) {
  return (
    <div
      data-testid={testId}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-zinc-950 border border-white/10 rounded-2xl p-8 max-w-lg w-full relative"
      >
        <button onClick={onClose} className="absolute top-4 right-4 text-zinc-500 hover:text-white">
          <X className="h-5 w-5" />
        </button>
        {children}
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

const inputCls = "w-full bg-zinc-900 border border-white/10 focus:border-white/30 rounded-lg p-2.5 text-white placeholder:text-zinc-600 outline-none transition-colors text-sm";
