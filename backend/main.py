from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Any, Literal
from db import supabase
from llm import generate_driving_advice

app = FastAPI(title="DriveCheck Backend")

# Дозволува React (на пр. http://localhost:5173) да прави барања кон FastAPI
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # за локален развој; подоцна стави го точниот URL на фронтендот
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProfileIn(BaseModel):
    age: int = Field(..., ge=18, le=99)
    licence: Literal["under2", "over2"]
    novice: bool | None = None


class SessionCreateIn(BaseModel):
    driver_id: str | None = None
    profile: ProfileIn
    mode: Literal["baseline", "pre_drive"] = "baseline"
    is_sober_rested: bool = True
    results: dict[str, Any]


def recalculate_baseline(driver_id: str) -> dict[str, Any]:
    rows_res = (
        supabase.table("check_sessions")
        .select("reaction_score, reaction_median_ms, memory_score, tracking_score, brake_score")
        .eq("driver_id", driver_id)
        .eq("mode", "baseline")
        .eq("is_sober_rested", True)
        .execute()
    )
    rows = rows_res.data or []
    count = len(rows)

    if count < 3:
        payload = {
            "driver_id": driver_id,
            "samples_count": count,
            "ready": False,
            "avg_reaction_score": None,
            "avg_reaction_ms": None,
            "avg_memory_score": None,
            "avg_tracking_score": None,
            "avg_brake_score": None,
        }
        supabase.table("driver_baselines").upsert(payload).execute()
        return payload

    def avg(field: str):
        vals = [r[field] for r in rows if r.get(field) is not None]
        return round(sum(vals) / len(vals), 2) if vals else None

    payload = {
        "driver_id": driver_id,
        "samples_count": count,
        "ready": True,
        "avg_reaction_score": avg("reaction_score"),
        "avg_reaction_ms": avg("reaction_median_ms"),
        "avg_memory_score": avg("memory_score"),
        "avg_tracking_score": avg("tracking_score"),
        "avg_brake_score": avg("brake_score"),
    }
    supabase.table("driver_baselines").upsert(payload).execute()
    return payload


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/sessions")
async def create_session(data: SessionCreateIn):
    novice = data.profile.novice if data.profile.novice is not None else (data.profile.licence == "under2")

    # 1. Најди или креирај возач во drivers
    driver_id = data.driver_id
    if not driver_id:
        drv = (
            supabase.table("drivers")
            .insert({
                "age": data.profile.age,
                "licence": data.profile.licence,
                "novice": novice,
            })
            .execute()
        )
        if not drv.data:
            raise HTTPException(status_code=500, detail="Не успеа креирање на профил.")
        driver_id = drv.data[0]["id"]

    r = data.results
    reaction = r.get("reaction", {})
    memory = r.get("memory", {})
    tracking = r.get("tracking", {})
    brake = r.get("brake", {})

    # 2. Зачувај ја сесијата во check_sessions
    session_row = {
        "driver_id": driver_id,
        "mode": data.mode,
        "is_sober_rested": data.is_sober_rested if data.mode == "pre_drive" else True,
        "reaction_score": int(reaction.get("score", 0)),
        "reaction_median_ms": reaction.get("medianMs"),
        "memory_score": int(memory.get("score", 0)),
        "memory_correct": int(memory.get("correct", 0)),
        "memory_total": int(memory.get("total", 8)),
        "tracking_score": int(tracking.get("score", 0)),
        "tracking_on_dot_ms": tracking.get("onDotMs"),
        "tracking_total_ms": tracking.get("totalMs"),
        "brake_score": int(brake.get("score", 0)),
        "brake_points": brake.get("points"),
        "raw_results": r,
    }

    ins = supabase.table("check_sessions").insert(session_row).execute()
    saved_session = ins.data[0] if ins.data else session_row

    # 3. Ажурирај просек/нормала
    baseline = recalculate_baseline(driver_id)

    # 4. Подготви LLM објаснување ако се проверува пред возење и има нормала
    advice = None
    if data.mode == "pre_drive":
        llm_context = {
            "novice_driver": novice,
            "age": data.profile.age,
            "baseline_ready": baseline["ready"],
            "baseline": baseline,
            "current_scores": {
                "reaction": session_row["reaction_score"],
                "reaction_median_ms": session_row["reaction_median_ms"],
                "memory": session_row["memory_score"],
                "tracking": session_row["tracking_score"],
                "brake": session_row["brake_score"],
            },
        }
        advice = await generate_driving_advice(llm_context)

    return {
        "driver_id": driver_id,
        "session": saved_session,
        "baseline": baseline,
        "needed_for_baseline": max(0, 3 - baseline["samples_count"]),
        "advice": advice,
    }