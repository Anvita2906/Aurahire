import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/lib/auth";
import api from "@/lib/api";
import { toast } from "sonner";
import { Upload, FileText, ArrowRight, Loader2, Check } from "lucide-react";

const SAMPLE_RESUME = `Jamie Park — Senior Frontend Engineer
San Francisco, CA · jamie@example.com

EXPERIENCE
Senior Frontend Engineer · Notion (2022–present)
  - Led migration to React 18 + Server Components across editor surface
  - Owned design-system component library used by 80+ engineers
  - Mentored 4 mid-level engineers; ran weekly UI craft reviews

Frontend Engineer · Figma (2019–2022)
  - Built FigJam multiplayer cursor + selection layer (TypeScript/WebGL)
  - Reduced TTI of plugin runtime by 38%

SKILLS
TypeScript, React, Next.js, GraphQL, Framer Motion, design systems,
accessibility, performance, animations, Figma, Storybook

EDUCATION
B.S. Computer Science · UC Berkeley · 2019`;

export default function Onboarding() {
  const [step, setStep] = useState(0); // 0 resume, 1 review profile, 2 questions
  const [busy, setBusy] = useState(false);
  const [resumeText, setResumeText] = useState("");
  const [profile, setProfile] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const fileRef = useRef();
  const { setUser } = useAuth();
  const nav = useNavigate();

  const submitResume = async (asFile, fileObj) => {
    setBusy(true);
    try {
      let res;
      if (asFile) {
        const fd = new FormData();
        fd.append("file", fileObj);
        res = await api.post("/onboarding/resume", fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else {
        const fd = new FormData();
        fd.append("text", resumeText);
        res = await api.post("/onboarding/resume", fd);
      }
      setProfile(res.data.profile);
      setQuestions(res.data.questions || []);
      toast.success("Resume analyzed.");
      setStep(1);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Failed to process resume");
    } finally {
      setBusy(false);
    }
  };

  const submitAnswers = async () => {
    setBusy(true);
    try {
      const payload = questions.map((q) => ({
        question_id: q.id,
        question: q.question,
        answer: answers[q.id] || "",
      }));
      const { data } = await api.post("/onboarding/answers", { answers: payload });
      setUser(data);
      toast.success("All set. Loading your matches...");
      nav("/swipe");
    } catch (e) {
      toast.error("Could not save answers");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="onboarding-page" className="min-h-[calc(100vh-73px)] px-6 py-12">
      <div className="max-w-2xl mx-auto">
        <Stepper step={step} />

        <AnimatePresence mode="wait">
          {step === 0 && (
            <StepWrap key="0">
              <div className="eyebrow mb-4">Step one · Resume</div>
              <h2 className="font-display text-3xl sm:text-4xl text-white tracking-tight mb-4">
                Let&apos;s start with your story.
              </h2>
              <p className="text-zinc-400 mb-10">
                Upload a PDF or paste your resume. Our AI extracts your skills, seniority,
                and the kind of roles you&apos;re aimed at.
              </p>

              <div className="grid sm:grid-cols-2 gap-4 mb-6">
                <button
                  data-testid="upload-resume-btn"
                  onClick={() => fileRef.current?.click()}
                  className="flex flex-col items-start gap-3 p-6 rounded-xl border border-white/10 bg-zinc-900 hover:bg-zinc-900/70 hover:border-white/30 transition-all text-left"
                >
                  <Upload className="h-5 w-5 text-zinc-300" />
                  <div>
                    <div className="font-medium text-white">Upload PDF</div>
                    <div className="text-sm text-zinc-500 mt-1">PDF works best</div>
                  </div>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.txt"
                  data-testid="resume-file-input"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) submitResume(true, f);
                  }}
                />
                <button
                  data-testid="use-sample-resume-btn"
                  onClick={() => { setResumeText(SAMPLE_RESUME); }}
                  className="flex flex-col items-start gap-3 p-6 rounded-xl border border-white/10 bg-zinc-900 hover:bg-zinc-900/70 hover:border-white/30 transition-all text-left"
                >
                  <FileText className="h-5 w-5 text-zinc-300" />
                  <div>
                    <div className="font-medium text-white">Use a sample resume</div>
                    <div className="text-sm text-zinc-500 mt-1">Just to try it out</div>
                  </div>
                </button>
              </div>

              <div className="mt-8">
                <span className="eyebrow mb-3 block">Or paste it here</span>
                <textarea
                  data-testid="resume-text-input"
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                  rows={10}
                  placeholder="Paste your resume content..."
                  className="w-full bg-zinc-900 border border-white/10 focus:border-white/30 rounded-xl p-4 text-white placeholder:text-zinc-600 outline-none transition-colors font-body text-sm leading-relaxed"
                />
                <button
                  data-testid="analyze-resume-btn"
                  disabled={busy || resumeText.trim().length < 60}
                  onClick={() => submitResume(false)}
                  className="mt-4 inline-flex items-center gap-2 bg-white text-zinc-900 px-5 py-3 rounded-full font-medium hover:bg-zinc-200 transition-all disabled:opacity-50 active:scale-95"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  {busy ? "Analyzing..." : "Analyze with AI"}
                </button>
              </div>
            </StepWrap>
          )}

          {step === 1 && profile && (
            <StepWrap key="1">
              <div className="eyebrow mb-4">Step two · Review</div>
              <h2 className="font-display text-3xl sm:text-4xl text-white tracking-tight mb-4">
                Here&apos;s what we got.
              </h2>
              <p className="text-zinc-400 mb-10">
                A quick sanity check before we generate your questions.
              </p>

              <div data-testid="profile-card" className="bg-zinc-900 border border-white/10 rounded-2xl p-8 space-y-6">
                <Info label="Summary" value={profile.summary} />
                <Info
                  label="Seniority"
                  value={`${profile.seniority || "—"} · ${profile.experience_years || 0} yrs exp`}
                />
                <div>
                  <span className="eyebrow mb-3 block">Top skills</span>
                  <div className="flex flex-wrap gap-2">
                    {(profile.skills || []).map((s) => (
                      <span key={s} className="bg-white/5 border border-white/10 text-zinc-200 px-3 py-1 rounded-full text-xs">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
                <Info
                  label="Likely target roles"
                  value={(profile.target_roles || []).join(" · ")}
                />
              </div>

              <button
                data-testid="continue-to-questions-btn"
                onClick={() => setStep(2)}
                className="mt-8 inline-flex items-center gap-2 bg-white text-zinc-900 px-5 py-3 rounded-full font-medium hover:bg-zinc-200 transition-all active:scale-95"
              >
                Looks right — continue <ArrowRight className="h-4 w-4" />
              </button>
            </StepWrap>
          )}

          {step === 2 && (
            <StepWrap key="2">
              <div className="eyebrow mb-4">Step three · A few questions</div>
              <h2 className="font-display text-3xl sm:text-4xl text-white tracking-tight mb-4">
                What do you actually want?
              </h2>
              <p className="text-zinc-400 mb-10">
                These shape your match scores. Be honest — short answers are fine.
              </p>

              <div className="space-y-8">
                {questions.length === 0 && (
                  <p data-testid="no-questions-state" className="text-zinc-500 italic">
                    No questions generated — you can still continue.
                  </p>
                )}
                {questions.map((q, idx) => (
                  <div key={q.id} data-testid={`question-${idx}`}>
                    <div className="text-xs text-zinc-500 mb-2">Question {idx + 1} of {questions.length}</div>
                    <div className="font-display text-lg text-white mb-1">{q.question}</div>
                    {q.helper && <div className="text-xs text-zinc-500 mb-3 italic">{q.helper}</div>}
                    <textarea
                      data-testid={`answer-input-${idx}`}
                      value={answers[q.id] || ""}
                      onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                      rows={3}
                      placeholder="Your answer..."
                      className="w-full bg-zinc-900 border border-white/10 focus:border-white/30 rounded-xl p-4 text-white placeholder:text-zinc-600 outline-none transition-colors text-sm"
                    />
                  </div>
                ))}
              </div>

              <button
                data-testid="finish-onboarding-btn"
                onClick={submitAnswers}
                disabled={busy}
                className="mt-10 inline-flex items-center gap-2 bg-white text-zinc-900 px-5 py-3 rounded-full font-medium hover:bg-zinc-200 transition-all disabled:opacity-50 active:scale-95"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {busy ? "Saving..." : "Find my matches"}
              </button>
            </StepWrap>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function StepWrap({ children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.4 }}
    >
      {children}
    </motion.div>
  );
}

function Stepper({ step }) {
  return (
    <div className="flex items-center gap-2 mb-12">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className={`h-1 flex-1 rounded-full transition-colors ${
            i <= step ? "bg-white" : "bg-white/10"
          }`}
        />
      ))}
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div>
      <span className="eyebrow mb-2 block">{label}</span>
      <p className="text-zinc-200 text-sm leading-relaxed">{value || "—"}</p>
    </div>
  );
}
