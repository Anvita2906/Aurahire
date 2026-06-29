import { NavLink, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Sparkles, Layers, Heart, TrendingUp } from "lucide-react";
import { useAuth } from "@/lib/auth";

export default function Landing() {
  const { user } = useAuth();
  const nav = useNavigate();

  const cta = () => {
    if (!user) nav("/auth");
    else if (user.role === "recruiter") nav("/recruiter");
    else if (!user.onboarded) nav("/onboarding");
    else nav("/swipe");
  };

  return (
    <div data-testid="landing-page" className="relative overflow-hidden">
      {/* Hero */}
      <section className="relative">
        <div
          className="absolute inset-0 -z-10 opacity-50"
          style={{
            backgroundImage:
              "url(https://images.pexels.com/photos/7505924/pexels-photo-7505924.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940)",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-zinc-950/40 via-zinc-950/80 to-zinc-950" />

        <div className="max-w-6xl mx-auto px-6 pt-24 pb-32 sm:pt-32 sm:pb-40">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-3xl"
          >
            <div className="eyebrow mb-6 flex items-center gap-2">
              <Sparkles className="h-3 w-3" /> AI-matched career discovery
            </div>
            <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-semibold tracking-tighter leading-[0.95] text-white">
              Stop scrolling jobs.
              <br />
              <span className="text-zinc-400">Start matching with them.</span>
            </h1>
            <p className="mt-8 text-lg sm:text-xl text-zinc-400 max-w-2xl leading-relaxed">
              Upload your resume. Answer a few thoughtful questions. We&apos;ll surface only the
              roles where you genuinely fit — and where recruiters actually want to hear from you.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <button
                data-testid="hero-cta"
                onClick={cta}
                className="group inline-flex items-center gap-2 bg-white text-zinc-900 px-6 py-3.5 rounded-full font-medium hover:bg-zinc-200 transition-all active:scale-95"
              >
                {user ? (user.onboarded ? "Open my matches" : "Finish onboarding") : "Find my matches"}
                <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition-transform" />
              </button>
              <NavLink
                to="/auth"
                data-testid="hero-secondary"
                className="text-zinc-300 hover:text-white px-2 py-2 transition-colors text-sm"
              >
                Already have an account →
              </NavLink>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="relative border-t border-white/10 bg-zinc-950">
        <div className="max-w-6xl mx-auto px-6 py-24">
          <div className="grid sm:grid-cols-3 gap-px bg-white/10 rounded-2xl overflow-hidden border border-white/10">
            <Feature
              icon={<Layers className="h-5 w-5" />}
              eyebrow="01 · Upload"
              title="Your resume, understood."
              body="We extract your skills, seniority, and trajectory using Claude Sonnet — no boring forms."
            />
            <Feature
              icon={<Heart className="h-5 w-5" />}
              eyebrow="02 · Swipe"
              title="One card at a time."
              body="A focused deck of roles ranked by fit. Swipe right to apply, left to pass. Zero noise."
            />
            <Feature
              icon={<TrendingUp className="h-5 w-5" />}
              eyebrow="03 · Track"
              title="Own the search."
              body="Every application moves through your private board — Applied to Offer, with notes."
            />
          </div>

          <p className="mt-12 text-center text-sm text-zinc-500">
            Built for candidates who&apos;d rather have ten right-fit conversations than a hundred dead-end ones.
          </p>
        </div>
      </section>
    </div>
  );
}

function Feature({ icon, eyebrow, title, body }) {
  return (
    <div className="bg-zinc-950 p-8 sm:p-10 hover:bg-zinc-900/50 transition-colors">
      <div className="h-10 w-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-zinc-300 mb-6">
        {icon}
      </div>
      <div className="eyebrow mb-3">{eyebrow}</div>
      <h3 className="font-display text-2xl font-medium tracking-tight text-white mb-3">{title}</h3>
      <p className="text-zinc-400 leading-relaxed text-sm">{body}</p>
    </div>
  );
}
