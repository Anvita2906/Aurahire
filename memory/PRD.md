# AuraHire — PRD

## Original Problem Statement
AI-matched job marketplace: candidates see only relevant jobs; recruiters get pre-qualified applicants.

## Personas
- Candidate (P0), Recruiter (P0), Passive candidate (P1).

## Phase 1 — Shipped (Feb 2026)
JWT auth · AI resume parsing (Claude Sonnet 4.5) · qualifying questions · AI-scored swipe deck · kanban tracker · profile page.

## Phase 2 — Shipped (Feb 2026)
Role-based signup (candidate/recruiter) · recruiter portal (post role, view AI-ranked candidates) · real job ingestion from Greenhouse + Remotive (36 → 102 jobs) · parallel background scoring with progress polling (~6–15s) · profile edit & resume re-upload · application notes.

## Phase 3 — Shipped (Feb 2026)
- **Periodic re-sync**: Greenhouse + Remotive resync every 24 h via background asyncio task.
- **On-demand email digests** (Resend): "Email me top matches" button on /profile sends top 5 scored roles as a styled HTML email. Currently delivers only to the Resend account owner (`anvitasingh99@gmail.com`) until a domain is verified on Resend.
- **In-app messaging**: per-application thread, polling every 5 s. Surfaced as "Message" on candidate tracker cards and "Message candidate" on recruiter candidate rows.
- **AI cover letter drafts**: per-application "Cover letter" button on the tracker → Claude-drafted letter, editable in a modal, copy-to-clipboard, regenerate.
- **PWA install**: web manifest + Apple meta tags so the app can be installed on iOS/Android home screens. Mobile swipe gestures already work via framer-motion drag.

## Backlog
**P0**: Verified-domain digests (waiting on user); recurring weekly digest cron.
**P1**: WebSocket real-time messaging; recruiter swipes through candidates (Tinder-for-recruiters); interview-prep AI.
**P2**: Referrals/sharing; funnel analytics for recruiters; multi-resume profiles.

## Architecture
FastAPI + Motor (Mongo) · Claude Sonnet 4.5 via Emergent universal key · Resend for email · React 19 + react-router 7 + framer-motion + Tailwind + shadcn.

Collections: users, jobs, applications, swipes, job_scores, messages.

## Test Credentials
See `/app/memory/test_credentials.md`.

## Last Updated
2026-02 — Phase 3 shipped, all new endpoints backend-verified end-to-end.
