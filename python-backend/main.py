
"""IDWP Python API starter (FastAPI)."""

import os
import json
from functools import lru_cache
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from firebase_admin import auth, credentials, firestore, initialize_app, get_app

ALLOWED_ORIGINS = [
    "https://ibrahim8426093-eng.github.io",
    "https://idwp-nxwk.vercel.app",
]

app = FastAPI(title="IDWP Python API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@lru_cache(maxsize=1)
def firebase_app():
    raw = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()

    if not raw:
        raise RuntimeError(
            "FIREBASE_SERVICE_ACCOUNT_JSON environment variable is missing"
        )

    service_account = json.loads(raw)

    try:
        return get_app()
    except ValueError:
        return initialize_app(credentials.Certificate(service_account))


def db():
    firebase_app()
    return firestore.client()


def verify_bearer(authorization: str | None) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Login required")

    token = authorization.split(" ", 1)[1].strip()

    if not token:
        raise HTTPException(status_code=401, detail="Login required")

    try:
        firebase_app()
        return auth.verify_id_token(token)
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired login token"
        )


@app.get("/health")
def health():
    return {
        "success": True,
        "service": "IDWP Python API",
        "status": "running",
    }


@app.get("/packages")
def packages():
    return {
        "success": True,
        "packages": {
            "Lead Generation": 460,
            "Commission Skill": 400,
            "Data Entry": 488,
            "Video Editing": 500,
            "Freelancing": 350,
            "Content Creation": 300,
        },
    }


@app.get("/auth/check")
def auth_check(authorization: str | None = Header(default=None)):
    decoded = verify_bearer(authorization)

    return {
        "success": True,
        "uid": decoded.get("uid"),
        "email": decoded.get("email"),
    }


@app.get("/user/profile")
def user_profile(authorization: str | None = Header(default=None)):
    decoded = verify_bearer(authorization)

    user_doc = db().collection("users").document(decoded["uid"]).get()

    if not user_doc.exists:
        raise HTTPException(
            status_code=404,
            detail="User profile not found"
        )

    data = user_doc.to_dict() or {}

    safe_fields = [
        "userID",
        "name",
        "email",
        "mobile",
        "whatsappNumber",
        "referral",
        "package",
        "packageActive",
        "packageOrderId",
        "earnings",
        "totalEarnings",
        "withdrawn",
        "pendingWithdrawal",
        "pendingReferralCommission",
        "level",
        "directReferralCount",
        "freePackageEligible",
    ]

    profile = {
        key: data.get(key)
        for key in safe_fields
        if key in data
    }

    return {
        "success": True,
        "profile": profile,
    }
  
