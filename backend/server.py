"""AuraHire backend - AI-powered job matching platform."""
import os
import io
import json
import uuid
import logging
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Annotated, Literal

from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Form, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, BeforeValidator, ConfigDict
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
    onboarded: bool = False
    has_resume: bool = False
    profile: UserProfile = UserProfile()


class SignupReq(BaseModel):
    name: str
    email: EmailStr
    password: str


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
    status: Literal["applied", "interviewing", "offer", "rejected"]
    notes: Optional[str] = None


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
        onboarded=u.get("onboarded", False),
        has_resume=bool(u.get("resume_text")),
        profile=UserProfile(**u.get("profile", {})),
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
    """Returns {job_id: {"score": int, "reasons": [..]}}"""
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
        "onboarded": False,
        "resume_text": "",
        "profile": UserProfile().model_dump(),
        "qualifying_questions": [],
        "qualifying_answers": [],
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
async def submit_answers(req: AnswerSubmission, user=Depends(current_user)):
    await db.users.update_one(
        {"id": user["id"]},
        {"$set": {
            "qualifying_answers": req.answers,
            "onboarded": True,
        }},
    )
    user["qualifying_answers"] = req.answers
    user["onboarded"] = True
    return to_user_public(user)


# --- Jobs ---
@api.get("/jobs/feed", response_model=List[Job])
async def jobs_feed(user=Depends(current_user)):
    if not user.get("onboarded"):
        raise HTTPException(status_code=400, detail="Complete onboarding first")

    # Jobs the user has already swiped on
    swiped = await db.swipes.find({"user_id": user["id"]}, {"job_id": 1, "_id": 0}).to_list(2000)
    swiped_ids = {s["job_id"] for s in swiped}

    all_jobs = await db.jobs.find({}, {"_id": 0}).to_list(500)
    fresh = [j for j in all_jobs if j["id"] not in swiped_ids]

    if not fresh:
        return []

    # Look up cached scores for this user
    cache = await db.job_scores.find_one({"user_id": user["id"]})
    cached = (cache or {}).get("scores", {})
    missing = [j for j in fresh if j["id"] not in cached]

    if missing:
        try:
            new_scores = await score_jobs_for_candidate(
                user.get("profile", {}),
                user.get("qualifying_answers", []),
                missing,
            )
            cached.update(new_scores)
            await db.job_scores.update_one(
                {"user_id": user["id"]},
                {"$set": {"scores": cached}},
                upsert=True,
            )
        except Exception:
            logger.exception("Scoring failed")
            for j in missing:
                cached[j["id"]] = {"score": 60, "reasons": ["Default match"]}

    enriched = []
    for j in fresh:
        s = cached.get(j["id"], {"score": 60, "reasons": []})
        enriched.append(Job(
            id=j["id"], title=j["title"], company=j["company"], location=j["location"],
            type=j["type"], salary_range=j["salary_range"], experience_level=j["experience_level"],
            skills=j["skills"], description=j["description"],
            match_score=s["score"], match_reasons=s.get("reasons", []),
        ))
    enriched.sort(key=lambda x: x.match_score or 0, reverse=True)
    return enriched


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
        job_obj = Job(
            id=j["id"], title=j["title"], company=j["company"], location=j["location"],
            type=j["type"], salary_range=j["salary_range"], experience_level=j["experience_level"],
            skills=j["skills"], description=j["description"],
        ) if j else None
        out.append(Application(
            id=a["id"], user_id=a["user_id"], job_id=a["job_id"], job=job_obj,
            status=a["status"], notes=a.get("notes", ""),
            created_at=a["created_at"], updated_at=a["updated_at"],
        ))
    return out


@api.patch("/applications/{app_id}", response_model=Application)
async def update_application(app_id: str, req: ApplicationStatusUpdate, user=Depends(current_user)):
    a = await db.applications.find_one({"id": app_id, "user_id": user["id"]}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Application not found")
    upd = {"status": req.status, "updated_at": datetime.now(timezone.utc).isoformat()}
    if req.notes is not None:
        upd["notes"] = req.notes
    await db.applications.update_one({"id": app_id}, {"$set": upd})
    a.update(upd)
    j = await db.jobs.find_one({"id": a["job_id"]}, {"_id": 0})
    job_obj = Job(
        id=j["id"], title=j["title"], company=j["company"], location=j["location"],
        type=j["type"], salary_range=j["salary_range"], experience_level=j["experience_level"],
        skills=j["skills"], description=j["description"],
    ) if j else None
    return Application(
        id=a["id"], user_id=a["user_id"], job_id=a["job_id"], job=job_obj,
        status=a["status"], notes=a.get("notes", ""),
        created_at=a["created_at"], updated_at=a["updated_at"],
    )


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
                "posted_at": datetime.now(timezone.utc).isoformat(),
            })
        if docs:
            await db.jobs.insert_many(docs)
            logger.info(f"Seeded {len(docs)} jobs")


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
