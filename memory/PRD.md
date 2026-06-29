# AuraHire — PRD

## Original Problem
AI-matched job marketplace; candidates see only relevant jobs; recruiters get pre-qualified applicants.

## Phase 1 (Feb 2026)
JWT auth, AI resume parsing (Claude Sonnet 4.5), qualifying questions, swipe deck, kanban tracker.

## Phase 2 (Feb 2026)
Role-based signup, recruiter portal (post role + view ranked candidates), Greenhouse + Remotive ingestion (~100 live jobs), background parallel scoring, profile edit, resume re-upload, notes.

## Phase 3 (Feb 2026)
24h re-sync of job feeds, Resend email digest (sandbox-only without verified domain), in-app messaging (5s polling), AI cover-letter drafts, PWA manifest + mobile meta.

## Phase 4 (Feb 2026)
- **In-app digest page** `/digest` — top 5 unswipped, scored matches; no email dependency.
- **Tinder-for-recruiters** — `/recruiter/jobs/:jobId/swipe`: deck of onboarded candidates ranked by skill-overlap with the job; swipe right = saved interest, left = skip. Matching skills are highlighted on each card.
- **WebSocket messaging** — `/api/ws/messages/{app_id}?token=...` replaces 5s polling; MessagesPanel opens WS for live broadcast and falls back to REST POST if WS unavailable. Auth via JWT in query string.

## Architecture
FastAPI + Motor + WebSockets · React 19 + react-router 7 + framer-motion · Claude Sonnet 4.5 · Resend (sandbox) · Greenhouse + Remotive public APIs.

Collections: users, jobs, applications, swipes, job_scores, messages, recruiter_swipes.

## Backlog
**P0**: Verified Resend domain for digest delivery (waiting on user).
**P1**: Recruiter "interested" candidates → notify candidate; mutual-match flow.
**P2**: Funnel analytics for recruiters; multi-resume profiles; referral sharing.

## Test Credentials
See `/app/memory/test_credentials.md`.

## Last Updated
2026-02 — Phase 4 shipped.
