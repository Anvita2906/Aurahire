# AuraHire — Product Requirements Document

## Original Problem Statement
Job hunting today is noisy: candidates spam applications, recruiters drown in unqualified resumes. AuraHire uses AI to show each candidate only the jobs that genuinely fit them — saving time on both sides.

## User Personas
- **Active candidate (P0)** — currently job-hunting, wants curated matches not infinite scroll.
- **Recruiter (P0)** — wants pre-qualified, ranked applicants for posted roles.
- **Passive candidate (P1)** — happy in role, open to right-fit opportunities.

## Core Requirements
- AI-driven personalization (resume parsing, qualifying questions, per-job match scoring).
- Swipe interaction for low-friction job triage.
- Private application pipeline with notes (Applied → Interviewing → Offer → Closed).
- Recruiter side: post role, see AI-ranked applicants.
- Real job-board data, not just seeds.
- Elegant, premium UI (dark Outfit+Manrope theme).

## Phase 1 — Shipped (Feb 2026)
- Email/password auth (JWT, 14-day expiry).
- Resume ingestion (PDF or paste), parsed by Claude Sonnet 4.5.
- AI-generated qualifying questions (4 per candidate).
- AI-scored job feed (36 seeded jobs).
- Swipe deck UI with framer-motion drag.
- Kanban job tracker (status only).
- Profile page (read-only).

## Phase 2 — Shipped (Feb 2026)
- **Role-based signup**: candidate vs recruiter on signup; recruiters skip onboarding and land on `/recruiter`.
- **Background parallel scoring**: after onboarding, jobs are scored in async batches of 8; `/jobs/feed` returns `{ready, progress, total, jobs}`; frontend polls and shows progress UI. ~100 jobs scored in ~6–15s (down from 30–60s).
- **Real job ingestion**: on backend startup, pull jobs from Greenhouse Job Board API (Airbnb, Stripe, Notion, Figma, Vercel, Ramp, Doordash, Anthropic) + Remotive public API. Total deck grew from 36 → 102 live jobs.
- **Recruiter portal** (`/recruiter`): post a role (full form), view list of own roles, drill into ranked candidate list per role (with AI match score & reasons).
- **Profile edit** modal — change summary, skills, target roles, seniority, years. Invalidates score cache so deck re-ranks.
- **Resume re-upload** modal — re-parses resume and refreshes profile.
- **Application notes** — freeform notes per application on the tracker card (PATCH supports notes-only).

## Architecture
- **Backend**: FastAPI + Motor, Claude Sonnet 4.5 via Emergent Universal Key, httpx for external feeds.
- **Frontend**: React 19 + react-router 7 + framer-motion + Tailwind + shadcn + sonner.
- **Collections**: users, jobs, applications, swipes, job_scores.

## Phase 3 — Backlog (Prioritized)
**P0**
- Email digests of new top matches (Resend integration once user provides key).
- Recurring sync of Greenhouse/Remotive (cron) instead of startup-only.

**P1**
- Mobile-optimized swipe gestures + PWA install.
- Recruiter messaging to applied candidates.
- AI-drafted cover letter per application.
- Saved searches / preference page (location/comp filters).

**P2**
- Interview-prep assistant per company.
- Funnel analytics for recruiters.
- Referral / share-with-friend mechanic.

## Test Credentials
See `/app/memory/test_credentials.md`.

## Last Updated
2026-02 — Phase 2 shipped. Backend 100% verified, UI flows verified for new features.
