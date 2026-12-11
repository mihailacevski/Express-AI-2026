import os
import httpx

LLM_API_URL = os.getenv("LLM_API_URL", "http://localhost:11434/api/generate")
LLM_MODEL = os.getenv("LLM_MODEL", "qwen2.5:7b")


async def generate_driving_advice(payload: dict) -> str:
    prompt = f"""
Ти си асистент за проценка на будност и реакција пред возење.
Одговарај кратко, јасно и на македонски јазик.
Нагласи дека ова не е медицински тест ниту алкотест.

Податоци за проверката:
{payload}

Дај краток заклучок (2-4 реченици) дали резултатите покажуваат отстапување од нормалата на возачот и што треба да внимава.
"""
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                LLM_API_URL,
                json={"model": LLM_MODEL, "prompt": prompt, "stream": False},
            )
            resp.raise_for_status()
            data = resp.json()
            return data.get("response", "").strip() or "Нема одговор од моделот."
    except Exception:
        return "AI објаснувањето моментално не е достапно; провери ги бројките и просекот пред да возиш."