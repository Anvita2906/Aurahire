"""AuraHire backend - AI-powered job matching platform."""
import os
import io
import json
import uuid
import asyncio
import logging
import re
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Annotated, Literal

import httpx
import resend
from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Form, BackgroundTasks
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, BeforeValidator
from bson import ObjectId
from passlib.context import CryptContext
from jose import jwt, JWTError
import PyPDF2

from emergentintegrations.llm.chat import LlmChat, UserMessage
from seed_jobs import SAMPLE_JOBS

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# --- DB ---
mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ["DB_NAME"]]

# --- Config ---
JWT_SECRET = os.environ.get("JWT_SECRET", "dev-secret")
JWT_ALG = "HS256"
JWT_EXPIRES_HRS = 24 * 14
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY")
LLM_MODEL = ("anthropic", "claude-sonnet-4-5-20250929")
RESEND_API_KEY = os.environ.get("RESEND_API_KEY")
SENDER_EMAIL = os.environ.get("SENDER_EMAIL", "onboarding@resend.dev")
if RESEND_API_KEY:
    resend.api_key = RESEND_API_KEY

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)

logger = logging.getLogger("aurahire")
logging.basicConfig(level=logging.INFO)


# --- Models ---
def _objid_to_str(v):
    if isinstance(v, ObjectId):
        return str(v)
    return v

PyObjectId = Annotated[str, BeforeValidator(_objid_to_str)]


class UserProfile(BaseModel):
    skills: List[str] = []
    summary: str = ""
    experience_years: float = 0
    target_roles: List[str] = []
    seniority: str = ""  # Junior / Mid / Senior
    preferred_locations: List[str] = []


class UserPublic(BaseModel):
    id: str
    name: str
    email: EmailStr
    role: Literal["candidate", "recruiter"] = "candidate"
    company_name: str = ""
    onboarded: bool = False
    has_resume: bool = False
    profile: UserProfile = UserProfile()
    scoring_status: str = "idle"


class SignupReq(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: Literal["candidate", "recruiter"] = "candidate"
    company_name: Optional[str] = ""


class LoginReq(BaseModel):
    email: EmailStr
    password: str


class AuthResp(BaseModel):
    token: str
    user: UserPublic


class QualifyingQuestion(BaseModel):
    id: str
    question: str
    helper: str = ""


class AnswerSubmission(BaseModel):
    answers: List[dict]  # [{question_id, question, answer}]


class Job(BaseModel):
    id: str
    title: str
    company: str
    location: str
    type: str
    salary_range: str
    experience_level: str
    skills: List[str]
    description: str
    apply_url: Optional[str] = ""
    source: Optional[str] = "seed"
    match_score: Optional[int] = None
    match_reasons: Optional[List[str]] = None


class SwipeReq(BaseModel):
    direction: Literal["right", "left"]


class Application(BaseModel):
    id: str
    user_id: str
    job_id: str
    job: Optional[Job] = None
    status: Literal["applied", "interviewing", "offer", "rejected"]
    notes: str = ""
    created_at: str
    updated_at: str


class ApplicationStatusUpdate(BaseModel):
    status: Optional[Literal["applied", "interviewing", "offer", "rejected"]] = None
    notes: Optional[str] = None


class ProfileEditReq(BaseModel):
    summary: Optional[str] = None
    skills: Optional[List[str]] = None
    experience_years: Optional[float] = None
    target_roles: Optional[List[str]] = None
    seniority: Optional[str] = None
    preferred_locations: Optional[List[str]] = None


class NewJobReq(BaseModel):
    title: str
    company: str
    location: str
    type: str = "Full-time"
    salary_range: str = ""
    experience_level: str = "Mid"
    skills: List[str] = []
    description: str


class MessageReq(BaseModel):
    text: str


class Message(BaseModel):
    id: str
    application_id: str
    sender_id: str
    sender_role: str  # "candidate" | "recruiter"
    sender_name: str
    text: str
    created_at: str


# --- Auth utils ---
def make_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRES_HRS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


async def current_user(creds: HTTPAuthorizationCredentials = Depends(bearer)):
    if not creds:
        raise HTTPException(status_code=401, detail="Missing token")
    try:
        payload = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALG])
        user_id = payload.get("sub")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")
    user = await db.users.find_one({"id": user_id})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


def to_user_public(u: dict) -> UserPublic:
    return UserPublic(
        id=u["id"],
        name=u["name"],
        email=u["email"],
        role=u.get("role", "candidate"),
        company_name=u.get("company_name", "") or "",
        onboarded=u.get("onboarded", False),
        has_resume=bool(u.get("resume_text")),
        profile=UserProfile(**u.get("profile", {})),
        scoring_status=u.get("scoring_status", "idle"),
    )


# --- LLM helpers ---
async def llm_call(system: str, user_text: str, session_id: str) -> str:
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=session_id,
        system_message=system,
    ).with_model(*LLM_MODEL)
    resp = await chat.send_message(UserMessage(text=user_text))
    if isinstance(resp, str):
        return resp
    return str(resp)


def _extract_json(text: str) -> dict:
    """Extract first JSON object from LLM response."""
    text = text.strip()
    if text.startswith("```"):
        # strip code fences
        text = text.strip("`")
        if text.lower().startswith("json"):
            text = text[4:]
        text = text.strip()
    # find first { and matching }
    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("No JSON object found")
    return json.loads(text[start : end + 1])


async def parse_resume_with_ai(resume_text: str) -> dict:
    system = (
        "You are an elite recruiting analyst. Extract a structured candidate profile from a resume. "
        "Return ONLY valid JSON. No markdown, no commentary."
    )
    prompt = f"""Analyze this resume and return JSON with this exact shape:
{{
  "summary": "2-3 sentence professional summary",
  "skills": ["skill1", "skill2", ...],  // 8-15 most relevant
  "experience_years": <number>,
  "target_roles": ["role1", "role2", "role3"],  // 3 most likely target roles
  "seniority": "Junior" | "Mid" | "Senior",
  "preferred_locations": ["location1", ...]  // empty if unclear
}}

RESUME:
{resume_text[:6000]}
"""
    raw = await llm_call(system, prompt, f"parse-{uuid.uuid4()}")
    return _extract_json(raw)


async def generate_qualifying_questions(resume_text: str, profile: dict) -> List[QualifyingQuestion]:
    system = (
        "You are a thoughtful recruiter. Given a candidate's resume, generate 4 qualifying questions "
        "that help reveal what they actually want in their next role beyond what their resume shows. "
        "Questions should feel human, specific, and warm — never generic HR. Return ONLY valid JSON."
    )
    prompt = f"""Candidate profile: {json.dumps(profile)}
RESUME SNIPPET:
{resume_text[:3000]}

Return JSON:
{{
  "questions": [
    {{"question": "...", "helper": "short hint of what good answers include"}},
    ... 4 total
  ]
}}

Good questions probe: motivation for change, ideal work environment, dealbreakers,
desired growth direction, comp/location preferences. Keep each question under 20 words.
"""
    raw = await llm_call(system, prompt, f"qq-{uuid.uuid4()}")
    data = _extract_json(raw)
    questions = []
    for q in data.get("questions", [])[:5]:
        questions.append(QualifyingQuestion(
            id=str(uuid.uuid4()),
            question=q.get("question", ""),
            helper=q.get("helper", ""),
        ))
    return questions


async def score_jobs_for_candidate(profile: dict, qualifying_answers: List[dict], jobs: List[dict]) -> dict:
    """Returns {job_id: {"score": int, "reasons": [..]}} - scores up to ~10 jobs per call."""
    system = (
        "You are a senior matchmaker between candidates and jobs. Score each job 0–100 for fit "
        "based on the candidate's profile and answers. Return ONLY valid JSON."
    )
    job_lite = [
        {
            "id": j["id"],
            "title": j["title"],
            "company": j["company"],
            "location": j["location"],
            "experience_level": j["experience_level"],
            "skills": j["skills"],
            "description": j["description"][:200],
        }
        for j in jobs
    ]
    prompt = f"""CANDIDATE PROFILE:
{json.dumps(profile)}

QUALIFYING ANSWERS:
{json.dumps(qualifying_answers)}

JOBS:
{json.dumps(job_lite)}

Return JSON:
{{
  "matches": [
    {{"id": "<job id>", "score": <0-100>, "reasons": ["short reason 1", "short reason 2"]}},
    ...one entry per job
  ]
}}

Scoring guidance:
- Strong skill & seniority alignment + matches their stated preferences => 80-95
- Decent overlap, some stretch => 55-79
- Weak alignment or conflicts with preferences => <55
Reasons should be concrete (e.g. "5 yrs React matches stack", "Remote fits your preference").
"""
    raw = await llm_call(system, prompt, f"score-{uuid.uuid4()}")
    data = _extract_json(raw)
    return {m["id"]: {"score": int(m["score"]), "reasons": m.get("reasons", [])}
            for m in data.get("matches", [])}


async def background_score_user(user_id: str):
    """Score all unswipped jobs for a user in parallel batches, write to job_scores cache."""
    try:
        user = await db.users.find_one({"id": user_id})
        if not user:
            return
        all_jobs = await db.jobs.find({}, {"_id": 0}).to_list(500)
        swiped = await db.swipes.find({"user_id": user_id}, {"job_id": 1, "_id": 0}).to_list(2000)
        swiped_ids = {s["job_id"] for s in swiped}
        fresh = [j for j in all_jobs if j["id"] not in swiped_ids]
        if not fresh:
            await db.users.update_one({"id": user_id}, {"$set": {"scoring_status": "ready"}})
            return

        BATCH = 8
        batches = [fresh[i:i + BATCH] for i in range(0, len(fresh), BATCH)]
        profile = user.get("profile", {})
        answers = user.get("qualifying_answers", [])

        async def score_batch(batch):
            try:
                return await score_jobs_for_candidate(profile, answers, batch)
            except Exception:
                logger.exception("batch score failed")
                return {j["id"]: {"score": 60, "reasons": ["Default match"]} for j in batch}

        results = await asyncio.gather(*[score_batch(b) for b in batches])
        merged = {}
        for r in results:
            merged.update(r)
        await db.job_scores.update_one(
            {"user_id": user_id},
            {"$set": {"scores": merged}},
            upsert=True,
        )
        await db.users.update_one({"id": user_id}, {"$set": {"scoring_status": "ready"}})
        logger.info(f"Scored {len(merged)} jobs for user {user_id}")
    except Exception:
        logger.exception("background scoring failed")
        await db.users.update_one({"id": user_id}, {"$set": {"scoring_status": "ready"}})


# --- Real job ingestion (Greenhouse + Remotive) ---
GREENHOUSE_COMPANIES = [
    ("airbnb", "Airbnb"), ("stripe", "Stripe"), ("notion", "Notion"),
    ("figma", "Figma"), ("vercel", "Vercel"), ("ramp", "Ramp"),
    ("doordash", "Doordash"), ("anthropic", "Anthropic"),
]


def _clean_html(html: str) -> str:
    if not html:
        return ""
    text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _infer_skills(text: str) -> List[str]:
    keywords = ["Python", "TypeScript", "JavaScript", "React", "Next.js", "Node.js", "Go",
                "Rust", "Java", "Kotlin", "Swift", "AWS", "Kubernetes", "Docker", "GraphQL",
                "PostgreSQL", "SQL", "Figma", "Product strategy", "Growth", "SEO", "Sales",
                "Customer success", "Data", "ML", "LLM", "PyTorch", "Spark", "Airflow"]
    text_l = text.lower()
    return [k for k in keywords if k.lower() in text_l][:8]


def _infer_seniority(title: str) -> str:
    t = title.lower()
    if "intern" in t:
        return "Intern"
    if any(w in t for w in ["junior", "associate", "graduate", "entry"]):
        return "Junior"
    if any(w in t for w in ["senior", "sr.", "staff", "principal", "lead", "head"]):
        return "Senior"
    return "Mid"


async def fetch_greenhouse() -> List[dict]:
    out = []
    async with httpx.AsyncClient(timeout=15) as c:
        for slug, name in GREENHOUSE_COMPANIES:
            try:
                r = await c.get(f"https://boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true")
                if r.status_code != 200:
                    continue
                for j in r.json().get("jobs", [])[:6]:
                    desc = _clean_html(j.get("content", ""))[:1200]
                    if not desc:
                        continue
                    location = j.get("location", {}).get("name", "Remote")
                    out.append({
                        "source": "greenhouse",
                        "source_id": str(j.get("id")),
                        "title": j.get("title", "Role"),
                        "company": name,
                        "location": location,
                        "type": "Full-time",
                        "salary_range": "Competitive",
                        "experience_level": _infer_seniority(j.get("title", "")),
                        "skills": _infer_skills(desc + " " + j.get("title", "")),
                        "description": desc,
                        "apply_url": j.get("absolute_url", ""),
                    })
            except Exception:
                logger.exception(f"greenhouse {slug} failed")
    return out


async def fetch_remotive() -> List[dict]:
    out = []
    async with httpx.AsyncClient(timeout=15) as c:
        try:
            r = await c.get("https://remotive.com/api/remote-jobs?limit=40")
            if r.status_code == 200:
                for j in r.json().get("jobs", [])[:40]:
                    desc = _clean_html(j.get("description", ""))[:1200]
                    out.append({
                        "source": "remotive",
                        "source_id": str(j.get("id")),
                        "title": j.get("title", "Role"),
                        "company": j.get("company_name", "Remote Co"),
                        "location": j.get("candidate_required_location", "Remote"),
                        "type": j.get("job_type", "Full-time").replace("_", " ").title(),
                        "salary_range": j.get("salary") or "Competitive",
                        "experience_level": _infer_seniority(j.get("title", "")),
                        "skills": _infer_skills(desc + " " + j.get("title", "")),
                        "description": desc,
                        "apply_url": j.get("url", ""),
                    })
        except Exception:
            logger.exception("remotive failed")
    return out


async def sync_real_jobs():
    """Pull real jobs from Greenhouse + Remotive. Upserts by (source, source_id)."""
    real_jobs = []
    gh, rm = await asyncio.gather(fetch_greenhouse(), fetch_remotive())
    real_jobs.extend(gh)
    real_jobs.extend(rm)
    inserted = 0
    for j in real_jobs:
        existing = await db.jobs.find_one({"source": j["source"], "source_id": j["source_id"]})
        if existing:
            continue
        await db.jobs.insert_one({
            "id": str(uuid.uuid4()),
            **j,
            "posted_at": datetime.now(timezone.utc).isoformat(),
        })
        inserted += 1
    logger.info(f"Real-jobs sync: {inserted} new jobs (greenhouse={len(gh)}, remotive={len(rm)})")
    return inserted


# --- App ---
app = FastAPI(title="AuraHire API")
api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"service": "aurahire", "status": "ok"}


# --- Auth ---
@api.post("/auth/signup", response_model=AuthResp)
async def signup(req: SignupReq):
    existing = await db.users.find_one({"email": req.email.lower()})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id,
        "name": req.name.strip(),
        "email": req.email.lower(),
        "password_hash": pwd_ctx.hash(req.password),
        "role": req.role,
        "company_name": (req.company_name or "").strip(),
        "onboarded": req.role == "recruiter",  # recruiters skip candidate onboarding
        "resume_text": "",
        "profile": UserProfile().model_dump(),
        "qualifying_questions": [],
        "qualifying_answers": [],
        "scoring_status": "idle",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.users.insert_one(doc)
    return AuthResp(token=make_token(user_id), user=to_user_public(doc))


@api.post("/auth/login", response_model=AuthResp)
async def login(req: LoginReq):
    user = await db.users.find_one({"email": req.email.lower()})
    if not user or not pwd_ctx.verify(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return AuthResp(token=make_token(user["id"]), user=to_user_public(user))


@api.get("/auth/me", response_model=UserPublic)
async def me(user=Depends(current_user)):
    return to_user_public(user)


# --- Onboarding ---
@api.post("/onboarding/resume")
async def upload_resume(
    file: Optional[UploadFile] = File(None),
    text: Optional[str] = Form(None),
    user=Depends(current_user),
):
    """Upload PDF or paste text. Parses with AI and stores profile + qualifying questions."""
    resume_text = ""
    if file:
        contents = await file.read()
        if file.filename.lower().endswith(".pdf"):
            try:
                reader = PyPDF2.PdfReader(io.BytesIO(contents))
                resume_text = "\n".join((p.extract_text() or "") for p in reader.pages)
            except Exception as e:
                raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {e}")
        else:
            resume_text = contents.decode("utf-8", errors="ignore")
    elif text:
        resume_text = text

    resume_text = resume_text.strip()
    if len(resume_text) < 60:
        raise HTTPException(status_code=400, detail="Resume content is too short. Please upload a fuller resume.")

    try:
        profile = await parse_resume_with_ai(resume_text)
    except Exception as e:
        logger.exception("Resume parse failed")
        raise HTTPException(status_code=500, detail=f"AI parsing failed: {e}")

    try:
        questions = await generate_qualifying_questions(resume_text, profile)
    except Exception:
        logger.exception("Question generation failed")
        questions = []

    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "resume_text": resume_text,
            "profile": profile,
            "qualifying_questions": [q.model_dump() for q in questions],
        }},
    )
    return {"profile": profile, "questions": [q.model_dump() for q in questions]}


@api.post("/onboarding/answers", response_model=UserPublic)
async def submit_answers(req: AnswerSubmission, bg: BackgroundTasks, user=Depends(current_user)):
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "qualifying_answers": req.answers,
            "onboarded": True,
            "scoring_status": "running",
        }},
    )
    # Reset cached scores so we recompute with the new answers
    await db.job_scores.update_one(
        {"user_id": user["id"]},
        {"$set": {"scores": {}}},
        upsert=True,
    )
    # Background-score the deck so the feed is ready when the user hits /swipe
    bg.add_task(background_score_user, user["id"])
    user["qualifying_answers"] = req.answers
    user["onboarded"] = True
    user["scoring_status"] = "running"
    return to_user_public(user)


@api.put("/profile", response_model=UserPublic)
async def edit_profile(req: ProfileEditReq, user=Depends(current_user)):
    profile = dict(user.get("profile", {}))
    changes = req.model_dump(exclude_none=True)
    profile.update(changes)
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {"profile": profile}},
    )
    # Invalidate cached scores so future feed calls re-score with new profile
    await db.job_scores.delete_one({"user_id": user["id"]})
    user["profile"] = profile
    return to_user_public(user)


def _to_job(j: dict, score: Optional[dict] = None) -> Job:
    return Job(
        id=j["id"], title=j["title"], company=j["company"], location=j["location"],
        type=j["type"], salary_range=j.get("salary_range", ""),
        experience_level=j.get("experience_level", "Mid"),
        skills=j.get("skills", []), description=j.get("description", ""),
        apply_url=j.get("apply_url", ""), source=j.get("source", "seed"),
        match_score=(score or {}).get("score"),
        match_reasons=(score or {}).get("reasons", []),
    )


# --- Jobs ---
@api.get("/jobs/feed")
async def jobs_feed(user=Depends(current_user)):
    if not user.get("onboarded"):
        raise HTTPException(status_code=400, detail="Complete onboarding first")
    if user.get("role") == "recruiter":
        raise HTTPException(status_code=400, detail="Job feed is for candidates")

    # Jobs the user has already swiped on
    swiped = await db.swipes.find({"user_id": user["id"]}, {"job_id": 1, "_id": 0}).to_list(2000)
    swiped_ids = {s["job_id"] for s in swiped}

    all_jobs = await db.jobs.find({}, {"_id": 0}).to_list(500)
    fresh = [j for j in all_jobs if j["id"] not in swiped_ids]

    cache = await db.job_scores.find_one({"user_id": user["id"]})
    cached = (cache or {}).get("scores", {})
    status = user.get("scoring_status", "idle")
    total = len(fresh)
    scored = sum(1 for j in fresh if j["id"] in cached)

    # If still scoring and we have fewer than half scored, signal not-ready
    if status == "running" and scored < max(1, total // 2):
        return {"ready": False, "progress": scored, "total": total, "jobs": []}

    enriched = []
    for j in fresh:
        s = cached.get(j["id"])
        enriched.append(_to_job(j, s).model_dump())
    enriched.sort(key=lambda x: x.get("match_score") or 0, reverse=True)
    return {"ready": True, "progress": scored, "total": total, "jobs": enriched}


@api.post("/jobs/{job_id}/swipe")
async def swipe(job_id: str, req: SwipeReq, user=Depends(current_user)):
    job = await db.jobs.find_one({"id": job_id}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    await db.swipes.insert_one({
        "user_id": user["id"],
        "job_id": job_id,
        "direction": req.direction,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })

    if req.direction == "right":
        # Create application
        now = datetime.now(timezone.utc).isoformat()
        app_doc = {
            "id": str(uuid.uuid4()),
            "user_id": user["id"],
            "job_id": job_id,
            "status": "applied",
            "notes": "",
            "created_at": now,
            "updated_at": now,
        }
        await db.applications.insert_one(app_doc)
        return {"ok": True, "applied": True}
    return {"ok": True, "applied": False}


# --- Applications ---
@api.get("/applications", response_model=List[Application])
async def list_applications(user=Depends(current_user)):
    apps = await db.applications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    if not apps:
        return []
    job_ids = list({a["job_id"] for a in apps})
    jobs_map = {
        j["id"]: j for j in await db.jobs.find({"id": {"$in": job_ids}}, {"_id": 0}).to_list(500)
    }
    out = []
    for a in apps:
        j = jobs_map.get(a["job_id"])
        out.append(Application(
            id=a["id"], user_id=a["user_id"], job_id=a["job_id"],
            job=_to_job(j) if j else None,
            status=a["status"], notes=a.get("notes", ""),
            created_at=a["created_at"], updated_at=a["updated_at"],
        ))
    return out


@api.patch("/applications/{app_id}", response_model=Application)
async def update_application(app_id: str, req: ApplicationStatusUpdate, user=Depends(current_user)):
    a = await db.applications.find_one({"id": app_id, "user_id": user["id"]}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Application not found")
    upd = {"updated_at": datetime.now(timezone.utc).isoformat()}
    if req.status is not None:
        upd["status"] = req.status
    if req.notes is not None:
        upd["notes"] = req.notes
    await db.applications.update_one({"id": app_id}, {"$set": upd})
    a.update(upd)
    j = await db.jobs.find_one({"id": a["job_id"]}, {"_id": 0})
    return Application(
        id=a["id"], user_id=a["user_id"], job_id=a["job_id"],
        job=_to_job(j) if j else None,
        status=a["status"], notes=a.get("notes", ""),
        created_at=a["created_at"], updated_at=a["updated_at"],
    )


# --- Recruiter ---
def require_recruiter(user=Depends(current_user)):
    if user.get("role") != "recruiter":
        raise HTTPException(status_code=403, detail="Recruiter access only")
    return user


@api.post("/recruiter/jobs", response_model=Job)
async def post_job(req: NewJobReq, user=Depends(require_recruiter)):
    job = {
        "id": str(uuid.uuid4()),
        "title": req.title.strip(),
        "company": req.company.strip() or user.get("company_name") or "Your Company",
        "location": req.location.strip(),
        "type": req.type,
        "salary_range": req.salary_range,
        "experience_level": req.experience_level,
        "skills": req.skills,
        "description": req.description.strip(),
        "apply_url": "",
        "source": "recruiter",
        "posted_by": user["id"],
        "posted_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.jobs.insert_one(job)
    return _to_job(job)


@api.get("/recruiter/jobs", response_model=List[Job])
async def list_my_jobs(user=Depends(require_recruiter)):
    jobs = await db.jobs.find({"posted_by": user["id"]}, {"_id": 0}).sort("posted_at", -1).to_list(200)
    return [_to_job(j) for j in jobs]


@api.get("/recruiter/jobs/{job_id}/candidates")
async def list_candidates_for_job(job_id: str, user=Depends(require_recruiter)):
    job = await db.jobs.find_one({"id": job_id, "posted_by": user["id"]}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    apps = await db.applications.find({"job_id": job_id}, {"_id": 0}).sort("created_at", -1).to_list(200)
    out = []
    for a in apps:
        u = await db.users.find_one({"id": a["user_id"]}, {"_id": 0})
        if not u:
            continue
        scores = await db.job_scores.find_one({"user_id": u["id"]})
        score = ((scores or {}).get("scores", {}) or {}).get(job_id, {})
        out.append({
            "application_id": a["id"],
            "candidate": {
                "id": u["id"],
                "name": u["name"],
                "email": u["email"],
                "profile": u.get("profile", {}),
            },
            "status": a["status"],
            "applied_at": a["created_at"],
            "match_score": score.get("score"),
            "match_reasons": score.get("reasons", []),
        })
    out.sort(key=lambda x: x.get("match_score") or 0, reverse=True)
    return {"job": _to_job(job).model_dump(), "candidates": out}


# --- Notifications (mutual matches) ---
@api.get("/notifications")
async def notifications(user=Depends(current_user)):
    """For a candidate: recruiter right-swipes targeting them. Marks mutual matches."""
    if user.get("role") != "candidate":
        return {"items": []}
    # Recruiter right-swipes targeting this candidate
    rsw = await db.recruiter_swipes.find(
        {"candidate_id": user["id"], "direction": "right"}, {"_id": 0}
    ).sort("created_at", -1).to_list(200)
    if not rsw:
        return {"items": []}
    # Jobs the candidate applied to (swiped right on)
    apps = await db.applications.find({"user_id": user["id"]}, {"job_id": 1, "_id": 0}).to_list(500)
    applied_jobs = {a["job_id"] for a in apps}
    # Build items with job info
    job_ids = list({s["job_id"] for s in rsw})
    jobs = {j["id"]: j for j in await db.jobs.find({"id": {"$in": job_ids}}, {"_id": 0}).to_list(200)}
    items = []
    for s in rsw:
        j = jobs.get(s["job_id"])
        if not j:
            continue
        items.append({
            "type": "mutual_match" if s["job_id"] in applied_jobs else "recruiter_interest",
            "job": _to_job(j).model_dump(),
            "created_at": s["created_at"],
        })
    return {"items": items, "unread": len(items)}


# --- Recruiter analytics ---
@api.get("/recruiter/jobs/{job_id}/analytics")
async def recruiter_analytics(job_id: str, user=Depends(require_recruiter)):
    job = await db.jobs.find_one({"id": job_id, "posted_by": user["id"]}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    # Funnel: candidates seen (recruiter swipes), interested (right), applied, interviewing, offer
    rsw = await db.recruiter_swipes.find({"recruiter_id": user["id"], "job_id": job_id}, {"_id": 0}).to_list(2000)
    seen = len(rsw)
    interested = sum(1 for s in rsw if s["direction"] == "right")
    apps = await db.applications.find({"job_id": job_id}, {"_id": 0}).to_list(500)
    by_status = {"applied": 0, "interviewing": 0, "offer": 0, "rejected": 0}
    for a in apps:
        by_status[a["status"]] = by_status.get(a["status"], 0) + 1
    return {
        "job": _to_job(job).model_dump(),
        "funnel": {
            "candidates_reviewed": seen,
            "recruiter_interested": interested,
            "applied": by_status.get("applied", 0) + by_status.get("interviewing", 0) + by_status.get("offer", 0),
            "interviewing": by_status.get("interviewing", 0),
            "offer": by_status.get("offer", 0),
        }
    }


# --- Messaging ---
async def _can_access_application(user: dict, app_doc: dict) -> bool:
    if user["id"] == app_doc["user_id"]:
        return True
    if user.get("role") == "recruiter":
        job = await db.jobs.find_one({"id": app_doc["job_id"]}, {"_id": 0})
        if job and job.get("posted_by") == user["id"]:
            return True
    return False


@api.get("/applications/{app_id}/messages", response_model=List[Message])
async def list_messages(app_id: str, user=Depends(current_user)):
    a = await db.applications.find_one({"id": app_id}, {"_id": 0})
    if not a or not await _can_access_application(user, a):
        raise HTTPException(status_code=404, detail="Application not found")
    msgs = await db.messages.find({"application_id": app_id}, {"_id": 0}).sort("created_at", 1).to_list(500)
    return [Message(**m) for m in msgs]


@api.post("/applications/{app_id}/messages", response_model=Message)
async def post_message(app_id: str, req: MessageReq, user=Depends(current_user)):
    a = await db.applications.find_one({"id": app_id}, {"_id": 0})
    if not a or not await _can_access_application(user, a):
        raise HTTPException(status_code=404, detail="Application not found")
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Empty message")
    msg = {
        "id": str(uuid.uuid4()),
        "application_id": app_id,
        "sender_id": user["id"],
        "sender_role": user.get("role", "candidate"),
        "sender_name": user["name"],
        "text": text,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await db.messages.insert_one(msg)
    return Message(**msg)


# --- AI Cover Letter ---
@api.post("/applications/{app_id}/cover-letter")
async def generate_cover_letter(app_id: str, user=Depends(current_user)):
    a = await db.applications.find_one({"id": app_id, "user_id": user["id"]}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Application not found")
    job = await db.jobs.find_one({"id": a["job_id"]}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    profile = user.get("profile", {})
    resume = (user.get("resume_text") or "")[:2500]
    system = ("You are an expert career writer. Draft a concise, warm, specific cover letter — "
              "max 220 words, no clichés, in the candidate's voice. Return ONLY the letter text.")
    prompt = f"""CANDIDATE: {user['name']}
PROFILE: {json.dumps(profile)}
RESUME SNIPPET: {resume}

JOB:
{job['title']} at {job['company']} ({job['location']})
{job.get('description', '')[:800]}

Write a cover letter to {job['company']} for the {job['title']} role. Open with a specific
hook (no "I'm excited to apply"), tie 1–2 resume facts to job needs, end with a confident close.
No address blocks, no Sincerely line, just the body."""
    try:
        letter = await llm_call(system, prompt, f"cover-{uuid.uuid4()}")
    except Exception as e:
        logger.exception("Cover letter generation failed")
        raise HTTPException(status_code=500, detail=f"AI generation failed: {e}")

    letter = letter.strip()
    await db.applications.update_one(
        {"id": app_id},
        {"$set": {"cover_letter": letter, "updated_at": datetime.now(timezone.utc).isoformat()}},
    )
    return {"cover_letter": letter}


# --- Email digest (on-demand) ---
def _digest_html(name: str, jobs: List[dict]) -> str:
    rows = ""
    for j in jobs:
        score = j.get("match_score") or 0
        rows += f"""<tr><td style="padding:14px 0;border-bottom:1px solid #eee;">
<div style="font-size:11px;color:#888;letter-spacing:.18em;text-transform:uppercase;font-weight:700">
{j['company']} · {score}% match</div>
<div style="font-size:17px;color:#111;font-weight:600;margin:4px 0">{j['title']}</div>
<div style="font-size:13px;color:#555">{j['location']} · {j.get('experience_level','')}</div>
</td></tr>"""
    return f"""<html><body style="font-family:-apple-system,Helvetica,Arial,sans-serif;background:#fafafa;padding:30px">
<table width="560" cellpadding="0" cellspacing="0" style="margin:auto;background:#fff;padding:36px;border-radius:14px">
<tr><td>
<div style="font-size:11px;letter-spacing:.22em;color:#888;font-weight:700;text-transform:uppercase">AuraHire · Top matches</div>
<h1 style="font-size:28px;color:#111;margin:8px 0 6px 0;letter-spacing:-.02em">Hi {name},</h1>
<p style="color:#555;font-size:15px;line-height:1.5;margin:0 0 24px 0">
Here are your highest-fit roles right now — ranked by AI against your profile.</p>
<table width="100%" cellpadding="0" cellspacing="0">{rows}</table>
<p style="color:#888;font-size:12px;margin-top:28px">Open AuraHire to swipe through these and the rest of your deck.</p>
</td></tr></table></body></html>"""


@api.post("/profile/send-digest")
async def send_digest(user=Depends(current_user)):
    # Build same top-5 payload; deliver via Resend if configured, else just return JSON.
    if not user.get("onboarded"):
        raise HTTPException(status_code=400, detail="Finish onboarding first")
    swiped = await db.swipes.find({"user_id": user["id"]}, {"job_id": 1, "_id": 0}).to_list(2000)
    swiped_ids = {s["job_id"] for s in swiped}
    all_jobs = await db.jobs.find({}, {"_id": 0}).to_list(500)
    cache = await db.job_scores.find_one({"user_id": user["id"]}) or {}
    scores = cache.get("scores", {})
    fresh = [j for j in all_jobs if j["id"] not in swiped_ids]
    for j in fresh:
        j["match_score"] = (scores.get(j["id"]) or {}).get("score") or 0
        j["match_reasons"] = (scores.get(j["id"]) or {}).get("reasons") or []
    fresh.sort(key=lambda x: x["match_score"], reverse=True)
    top = fresh[:5]
    if not top:
        raise HTTPException(status_code=400, detail="No matches to send yet")

    sent = False
    if RESEND_API_KEY:
        params = {
            "from": SENDER_EMAIL, "to": [user["email"]],
            "subject": f"Your top {len(top)} AuraHire matches",
            "html": _digest_html(user["name"], top),
        }
        try:
            await asyncio.to_thread(resend.Emails.send, params)
            sent = True
        except Exception:
            sent = False
    return {"sent": sent, "count": len(top), "jobs": [_to_job(j, scores.get(j["id"])).model_dump() for j in top]}


@api.get("/digest")
async def in_app_digest(user=Depends(current_user)):
    """In-app version of the digest. Returns top 5 matches for the candidate."""
    if not user.get("onboarded"):
        raise HTTPException(status_code=400, detail="Finish onboarding first")
    swiped = await db.swipes.find({"user_id": user["id"]}, {"job_id": 1, "_id": 0}).to_list(2000)
    swiped_ids = {s["job_id"] for s in swiped}
    all_jobs = await db.jobs.find({}, {"_id": 0}).to_list(500)
    cache = await db.job_scores.find_one({"user_id": user["id"]}) or {}
    scores = cache.get("scores", {})
    fresh = [j for j in all_jobs if j["id"] not in swiped_ids]
    fresh.sort(key=lambda x: (scores.get(x["id"]) or {}).get("score") or 0, reverse=True)
    top = fresh[:5]
    return {"jobs": [_to_job(j, scores.get(j["id"])).model_dump() for j in top]}


# --- Recruiter: swipe through candidates ---
@api.get("/recruiter/jobs/{job_id}/candidate-feed")
async def recruiter_candidate_feed(job_id: str, user=Depends(require_recruiter)):
    job = await db.jobs.find_one({"id": job_id, "posted_by": user["id"]}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    seen = await db.recruiter_swipes.find({"recruiter_id": user["id"], "job_id": job_id}, {"candidate_id": 1, "_id": 0}).to_list(2000)
    seen_ids = {s["candidate_id"] for s in seen}
    candidates = await db.users.find(
        {"role": "candidate", "onboarded": True, "id": {"$nin": list(seen_ids)}},
        {"_id": 0, "password_hash": 0, "resume_text": 0},
    ).to_list(200)
    # rank candidates by skill overlap with job
    job_skills = set(s.lower() for s in job.get("skills", []))
    def overlap(c):
        cs = set(s.lower() for s in (c.get("profile", {}).get("skills") or []))
        return len(cs & job_skills)
    candidates.sort(key=overlap, reverse=True)
    return {
        "job": _to_job(job).model_dump(),
        "candidates": [{
            "id": c["id"], "name": c["name"], "email": c["email"],
            "profile": c.get("profile", {}),
            "skill_overlap": overlap(c),
        } for c in candidates[:40]]
    }


@api.post("/recruiter/jobs/{job_id}/candidates/{candidate_id}/swipe")
async def recruiter_swipe(job_id: str, candidate_id: str, req: SwipeReq, user=Depends(require_recruiter)):
    job = await db.jobs.find_one({"id": job_id, "posted_by": user["id"]}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    await db.recruiter_swipes.insert_one({
        "recruiter_id": user["id"], "job_id": job_id, "candidate_id": candidate_id,
        "direction": req.direction,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })
    return {"ok": True, "interested": req.direction == "right"}


# --- WebSocket messages ---
from fastapi import WebSocket, WebSocketDisconnect
from collections import defaultdict
ws_rooms: dict = defaultdict(set)


@app.websocket("/api/ws/messages/{app_id}")
async def ws_messages(websocket: WebSocket, app_id: str, token: str = ""):
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        user_id = payload.get("sub")
    except JWTError:
        await websocket.close(code=4401)
        return
    user = await db.users.find_one({"id": user_id})
    a = await db.applications.find_one({"id": app_id}, {"_id": 0})
    if not user or not a or not await _can_access_application(user, a):
        await websocket.close(code=4403)
        return
    await websocket.accept()
    ws_rooms[app_id].add(websocket)
    try:
        while True:
            data = await websocket.receive_json()
            text = (data.get("text") or "").strip()
            if not text:
                continue
            msg = {
                "id": str(uuid.uuid4()), "application_id": app_id,
                "sender_id": user["id"], "sender_role": user.get("role", "candidate"),
                "sender_name": user["name"], "text": text,
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            await db.messages.insert_one(msg)
            # broadcast
            dead = []
            for ws in ws_rooms[app_id]:
                try:
                    await ws.send_json(msg)
                except Exception:
                    dead.append(ws)
            for d in dead:
                ws_rooms[app_id].discard(d)
    except WebSocketDisconnect:
        pass
    finally:
        ws_rooms[app_id].discard(websocket)


# --- Periodic re-sync ---
async def periodic_job_sync():
    """Run sync_real_jobs every 24h."""
    await asyncio.sleep(60)  # let app warm up
    while True:
        try:
            await sync_real_jobs()
        except Exception:
            logger.exception("periodic sync failed")
        await asyncio.sleep(24 * 60 * 60)


# --- Seed ---
@app.on_event("startup")
async def seed_jobs():
    count = await db.jobs.count_documents({})
    if count == 0:
        docs = []
        for j in SAMPLE_JOBS:
            docs.append({
                "id": str(uuid.uuid4()),
                **j,
                "source": "seed",
                "apply_url": "",
                "posted_at": datetime.now(timezone.utc).isoformat(),
            })
        if docs:
            await db.jobs.insert_many(docs)
            logger.info(f"Seeded {len(docs)} sample jobs")
    # Sync real jobs in the background (non-blocking)
    asyncio.create_task(sync_real_jobs())
    # Periodic re-sync every 24h
    asyncio.create_task(periodic_job_sync())


@api.post("/jobs/sync")
async def trigger_job_sync(user=Depends(current_user)):
    n = await sync_real_jobs()
    return {"inserted": n}


# --- Mount ---
app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown_db():
    client.close()
