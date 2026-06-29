# AuraHire — Product Requirements Document

## Original Problem Statement
Job hunting today is noisy: candidates spam applications, recruiters drown in unqualified resumes. AuraHire uses AI to show each candidate only the jobs that genuinely fit them — saving time on both sides. Onboarding asks for name, email, resume + a few AI-generated qualifying questions; jobs are presented as a Tinder-style swipe deck with a private application tracker.

## User Personas
- **Active candidate (P0)** — currently job-hunting, wants curated matches not infinite scroll.
- **Passive candidate (P1)** — happy in role but open to right-fit opportunities.
- **Recruiter / employer (P1, deferred)** — wants pre-qualified candidates.

## Core Requirements
- AI-driven personalization (resume parsing, qualifying questions, per-job match scoring).
- Swipe interaction for low-friction job triage.
- Private application pipeline (Applied → Interviewing → Offer → Closed).
- Elegant, premium UI (Linear/Arc level polish, dark Outfit+Manrope theme).

## Phase 1 — Shipped (Feb 2026)
- Email/password auth (JWT, 14-day expiry).
- Resume ingestion (PDF or paste), parsed by Claude Sonnet 4.5 into structured profile.
- AI-generated qualifying questions (4 per candidate, contextual to resume).
- AI-scored job feed (36 seeded sample jobs across eng/design/product/marketing/sales/ops).
- Swipe deck UI with framer-motion drag, APPLY/PASS stamps, match-score badge, "why this fits" reasons.
- Kanban job tracker with 4 columns and status drop-down.
- Profile page summarizing extracted skills and target roles.

## Architecture
- **Backend**: FastAPI + Motor (MongoDB), JWT via python-jose, bcrypt via passlib, PyPDF2 for PDF extraction, emergentintegrations for Claude Sonnet 4.5.
- **Frontend**: React 19 + react-router 7 + framer-motion + Tailwind + shadcn primitives + sonner toasts.
- **Collections**: users, jobs, applications, swipes, job_scores (per-user score cache).

## Phase 2 — Backlog (Prioritized)
**P0**
- Speed up feed (batch/parallel job scoring or async background scoring with progressive loading).
- Resume re-upload + edit profile from Profile page.
- Application notes & timeline events.

**P1**
- Recruiter portal: post jobs, view qualified candidate pool, swipe candidates.
- Real job-board integrations (LinkedIn/Indeed/Greenhouse pull).
- Email digest of new top matches (Resend integration).
- Mobile-optimized swipe gestures and PWA installability.
- Saved searches / preferences page.

**P2**
- 1:1 messaging between candidate & recruiter.
- AI-drafted cover letter per application.
- Interview prep assistant (per company).
- Referral / share to a friend mechanic.
- Analytics: application funnel, response rates.

## Test Credentials
See `/app/memory/test_credentials.md`.

## Last Updated
2026-02 — Phase 1 MVP shipped and end-to-end tested (backend 100%, frontend 95%).
