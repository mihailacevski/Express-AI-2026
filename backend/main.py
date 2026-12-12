import json
from contextlib import asynccontextmanager
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Any, Literal
from db import get_connection, init_db
from llm import generate_driving_advice, parse_drinks_chat
from bac_calculator import calculate_bac


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="DriveCheck Backend", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProfileIn(BaseModel):
    age: int = Field(..., ge=18, le=99)
    licence: Literal["under2", "over2"]
    novice: bool | None = None
    sex: Literal["male", "female"] | None = None
    weight_kg: float | None = Field(default=None, ge=30, le=300)


class DrinkItemIn(BaseModel):
    name: str | None = None
    category: str | None = None
    volume_ml: float = Field(..., gt=0)
    abv_percent: float = Field(..., ge=0, le=100)
    quantity: float = Field(default=1, gt=0)
    elapsed_hours: float | None = Field(default=None, ge=0, le=48)
    is_estimated: bool = False


class BacCalculateIn(BaseModel):
    sex: Literal["male", "female"]
    weight_kg: float = Field(..., ge=30, le=300)
    novice: bool = False
    default_elapsed_hours: float = Field(default=0.0, ge=0, le=48)
    drinks: list[DrinkItemIn]


class AlcoholChatIn(BaseModel):
    message: str = Field(..., min_length=1)
    profile: ProfileIn
    current_drinks: list[dict[str, Any]] = Field(default_factory=list)
    default_elapsed_hours: float | None = Field(default=None, ge=0, le=48)
    # Претходни пораки во четот: [{"role": "bot" | "user", "text": "..."}]
    history: list[dict[str, Any]] = Field(default_factory=list)


class AdviceIn(BaseModel):
    profile: ProfileIn
    verdict: Literal["go", "wait", "stop"]
    results: dict[str, Any]
    bac: dict[str, Any] = Field(default_factory=dict)
    drinks: list[dict[str, Any]] = Field(default_factory=list)
    baseline: dict[str, Any] | None = None


class SessionCreateIn(BaseModel):
    driver_id: int | str | None = None
    profile: ProfileIn
    mode: Literal["baseline", "pre_drive"] = "baseline"
    is_sober_rested: bool = True
    results: dict[str, Any]


def recalculate_baseline(conn, driver_id: int) -> dict[str, Any]:
    rows = conn.execute(
        """
        SELECT reaction_score, reaction_median_ms, memory_score, tracking_score, brake_score
        FROM check_sessions
        WHERE driver_id = ? AND mode = 'baseline' AND is_sober_rested = 1
        """,
        (driver_id,),
    ).fetchall()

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
        conn.execute(
            """
            INSERT INTO driver_baselines (
                driver_id, samples_count, ready,
                avg_reaction_score, avg_reaction_ms, avg_memory_score, avg_tracking_score, avg_brake_score,
                updated_at
            )
            VALUES (?, ?, 0, NULL, NULL, NULL, NULL, NULL, CURRENT_TIMESTAMP)
            ON CONFLICT(driver_id) DO UPDATE SET
                samples_count = excluded.samples_count,
                ready = excluded.ready,
                avg_reaction_score = excluded.avg_reaction_score,
                avg_reaction_ms = excluded.avg_reaction_ms,
                avg_memory_score = excluded.avg_memory_score,
                avg_tracking_score = excluded.avg_tracking_score,
                avg_brake_score = excluded.avg_brake_score,
                updated_at = CURRENT_TIMESTAMP
            """,
            (driver_id, count),
        )
        return payload

    def avg(field: str):
        vals = [r[field] for r in rows if r[field] is not None]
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
    conn.execute(
        """
        INSERT INTO driver_baselines (
            driver_id, samples_count, ready,
            avg_reaction_score, avg_reaction_ms, avg_memory_score, avg_tracking_score, avg_brake_score,
            updated_at
        )
        VALUES (?, ?, 1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(driver_id) DO UPDATE SET
            samples_count = excluded.samples_count,
            ready = excluded.ready,
            avg_reaction_score = excluded.avg_reaction_score,
            avg_reaction_ms = excluded.avg_reaction_ms,
            avg_memory_score = excluded.avg_memory_score,
            avg_tracking_score = excluded.avg_tracking_score,
            avg_brake_score = excluded.avg_brake_score,
            updated_at = CURRENT_TIMESTAMP
        """,
        (
            driver_id,
            count,
            payload["avg_reaction_score"],
            payload["avg_reaction_ms"],
            payload["avg_memory_score"],
            payload["avg_tracking_score"],
            payload["avg_brake_score"],
        ),
    )
    return payload


@app.get("/health")
@app.get("/api/health")
def health():
    # Покажува само дали клучот е поставен, никогаш самиот клуч
    import llm

    try:
        conn = get_connection()
        conn.execute("SELECT 1").fetchone()
        conn.close()
        return {
            "status": "ok",
            "database": "sqlite",
            "llm_key_set": bool(llm.LLM_API_KEY),
            "llm_model": llm.LLM_MODEL,
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"SQLite грешка: {exc}")


@app.post("/api/profiles")
def save_profile(profile: ProfileIn):
    novice = profile.novice if profile.novice is not None else (profile.licence == "under2")
    novice_int = 1 if novice else 0
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO drivers (age, licence, novice, sex, weight_kg)
            VALUES (?, ?, ?, ?, ?)
            """,
            (profile.age, profile.licence, novice_int, profile.sex, profile.weight_kg),
        )
        driver_id = int(cur.lastrowid)
        conn.commit()
        return {"driver_id": driver_id, "profile": {**profile.model_dump(), "novice": novice}}
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Грешка при зачувување профил во SQLite: {exc}")
    finally:
        conn.close()


@app.post("/api/bac/calculate")
def bac_calculate_endpoint(data: BacCalculateIn):
    return calculate_bac(
        sex=data.sex,
        weight_kg=data.weight_kg,
        drinks=[d.model_dump() for d in data.drinks],
        default_elapsed_hours=data.default_elapsed_hours,
        novice=data.novice,
    )


@app.post("/api/alcohol-chat")
async def alcohol_chat_endpoint(data: AlcoholChatIn):
    novice = data.profile.novice if data.profile.novice is not None else (data.profile.licence == "under2")
    parsed = await parse_drinks_chat(
        message=data.message,
        current_drinks=data.current_drinks,
        default_elapsed_hours=data.default_elapsed_hours,
        profile={**data.profile.model_dump(), "novice": novice},
        history=data.history,
    )
    drinks = parsed.get("drinks", [])
    elapsed = parsed.get("elapsed_hours")
    safe_elapsed = float(elapsed) if elapsed is not None else (float(data.default_elapsed_hours) if data.default_elapsed_hours is not None else 0.0)

    sex = data.profile.sex or "male"
    weight_kg = data.profile.weight_kg or 75.0

    bac = calculate_bac(
        sex=sex,
        weight_kg=weight_kg,
        drinks=drinks,
        default_elapsed_hours=safe_elapsed,
        novice=novice,
    )

    is_illegal = False
    if bac["promili"] > 0.004:
        is_illegal = True if novice else (bac["promili"] > 0.50)

    return {
        "reply": parsed.get("assistant_reply", ""),
        "drinks": drinks,
        "elapsed_hours": elapsed,
        "missing_fields": parsed.get("missing_fields", []),
        "options": parsed.get("options", []),
        "bac": {
            **bac,
            "is_illegal": is_illegal,
        },
    }


VERDICT_TEXT = {
    "go": "Може да возиш (тестовите се во ред, промилите се во дозволеното)",
    "wait": "Почекај пред да возиш (нешто отстапува)",
    "stop": "Не вози (промили над лимитот или повеќе слаби тестови)",
}
TEST_MINIMUMS = {"reaction": 40, "memory": 30, "tracking": 35, "brake": 45}
TEST_NAMES = {"reaction": "реакција", "memory": "меморија", "tracking": "следење", "brake": "сопирање (BRAKE or GO)"}


@app.post("/api/advice")
async def advice_endpoint(data: AdviceIn):
    novice = data.profile.novice if data.profile.novice is not None else (data.profile.licence == "under2")
    tests = {}
    for key, minimum in TEST_MINIMUMS.items():
        score = (data.results.get(key) or {}).get("score")
        tests[TEST_NAMES[key]] = {
            "поени": score,
            "минимум": minimum,
            "положено": score is not None and score >= minimum,
        }
    context = {
        "препорака": VERDICT_TEXT[data.verdict],
        "возач_почетник": novice,
        "законски_лимит_промили": 0.0 if novice else 0.5,
        "проценети_промили": data.bac.get("promili"),
        "време_до_0_промили": data.bac.get("sober_formatted"),
        "пијалоци": [
            f"{d.get('quantity')}× {d.get('name')} ({d.get('volume_ml')} ml, {d.get('abv_percent')}%)"
            for d in data.drinks
        ],
        "тестови": tests,
        "baseline": data.baseline,
    }
    text = await generate_driving_advice(context)
    return {"advice": text, "ai": text is not None}


@app.post("/api/sessions")
async def create_session(data: SessionCreateIn):
    novice = data.profile.novice if data.profile.novice is not None else (data.profile.licence == "under2")
    novice_int = 1 if novice else 0

    conn = get_connection()
    try:
        driver_id: int | None = None
        if data.driver_id is not None and str(data.driver_id).strip() != "":
            try:
                candidate_id = int(data.driver_id)
            except ValueError:
                raise HTTPException(status_code=400, detail="driver_id мора да биде валиден цел број за SQLite.")

            existing = conn.execute("SELECT id FROM drivers WHERE id = ?", (candidate_id,)).fetchone()
            if not existing:
                raise HTTPException(status_code=404, detail="Возачот со дадениот driver_id не постои.")
            driver_id = candidate_id
        else:
            cur = conn.execute(
                """
                INSERT INTO drivers (age, licence, novice, sex, weight_kg)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    data.profile.age,
                    data.profile.licence,
                    novice_int,
                    data.profile.sex,
                    data.profile.weight_kg,
                ),
            )
            driver_id = int(cur.lastrowid)

        r = data.results
        reaction = r.get("reaction", {})
        memory = r.get("memory", {})
        tracking = r.get("tracking", {})
        brake = r.get("brake", {})

        # Само трезни проверки влегуваат во личниот просек (baseline)
        is_sober_int = 1 if data.is_sober_rested else 0
        raw_json = json.dumps(r, ensure_ascii=False)

        ses_cur = conn.execute(
            """
            INSERT INTO check_sessions (
                driver_id, mode, is_sober_rested,
                reaction_score, reaction_median_ms,
                memory_score, memory_correct, memory_total,
                tracking_score, tracking_on_dot_ms, tracking_total_ms,
                brake_score, brake_points, raw_results_json
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                driver_id,
                data.mode,
                is_sober_int,
                int(reaction.get("score", 0)),
                reaction.get("medianMs"),
                int(memory.get("score", 0)),
                int(memory.get("correct", 0)),
                int(memory.get("total", 8)),
                int(tracking.get("score", 0)),
                tracking.get("onDotMs"),
                tracking.get("totalMs"),
                int(brake.get("score", 0)),
                brake.get("points"),
                raw_json,
            ),
        )
        session_id = int(ses_cur.lastrowid)

        baseline = recalculate_baseline(conn, driver_id)
        conn.commit()

        saved_row = conn.execute("SELECT * FROM check_sessions WHERE id = ?", (session_id,)).fetchone()
        saved_session = dict(saved_row) if saved_row else {"id": session_id, "driver_id": driver_id}
        saved_session["is_sober_rested"] = bool(saved_session.get("is_sober_rested"))
        saved_session["raw_results"] = r
    except HTTPException:
        conn.rollback()
        raise
    except Exception as exc:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Грешка при зачувување во SQLite: {exc}")
    finally:
        conn.close()

    advice = None
    if data.mode == "pre_drive":
        llm_context = {
            "novice_driver": novice,
            "age": data.profile.age,
            "sex": data.profile.sex,
            "weight_kg": data.profile.weight_kg,
            "baseline_ready": baseline["ready"],
            "baseline": baseline,
            "current_scores": {
                "reaction": saved_session["reaction_score"],
                "reaction_median_ms": saved_session["reaction_median_ms"],
                "memory": saved_session["memory_score"],
                "tracking": saved_session["tracking_score"],
                "brake": saved_session["brake_score"],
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
