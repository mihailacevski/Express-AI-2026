import json
import os
import re
import httpx

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1").rstrip("/")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "Qwen/Qwen3.8-27B-FP8")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "25.0"))

# Стандардни референци за пијалоци и брендови во Македонија
STANDARD_DRINKS = [
    {"keywords": ["скопско", "skopsko", "златен даб", "zlaten dab", "пиво", "beer", "лименка", "кригла"], "name": "Пиво", "category": "beer", "volume_ml": 330, "abv_percent": 5.0},
    {"keywords": ["вино", "wine", "розе", "rose", "црвено", "бело"], "name": "Вино", "category": "wine", "volume_ml": 150, "abv_percent": 12.0},
    {"keywords": ["ракија", "rakija", "жолта", "лозова", "мастика", "mastika", "узо", "ouzo", "водка", "vodka", "џин", "gin", "виски", "whisky", "whiskey", "коњак"], "name": "Жесток пијалак", "category": "liquor", "volume_ml": 50, "abv_percent": 40.0},
]


def _extract_json_object(text: str) -> dict | None:
    if not text:
        return None
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass

    match = re.search(r"\{[\s\S]*\}", cleaned)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return None
    return None


def _heuristic_parse_drinks(message: str, current_drinks: list[dict], default_elapsed_hours: float | None) -> dict:
    msg = (message or "").strip()
    msg_lower = msg.lower()
    drinks = [dict(d) for d in (current_drinks or [])]
    missing_fields: list[str] = []

    # Проверка за време (на пр. „пред 1 саат“, „пред 30 мин“, „пред 2 часа“)
    elapsed_found = default_elapsed_hours
    min_match = re.search(r"пред\s+(\d+(?:[.,]\d+)?)\s*(?:мин|минута|минути)", msg_lower)
    hr_match = re.search(r"пред\s+(\d+(?:[.,]\d+)?)\s*(?:ч|час|часа|саат|саати)", msg_lower)
    if min_match:
        elapsed_found = round(float(min_match.group(1).replace(",", ".")) / 60.0, 2)
    elif hr_match:
        elapsed_found = round(float(hr_match.group(1).replace(",", ".")), 2)

    # Ако корисникот само го кажал времето без нов пијалок
    if elapsed_found is not None and drinks and not any(k in msg_lower for item in STANDARD_DRINKS for k in item["keywords"]):
        for d in drinks:
            if d.get("elapsed_hours") is None:
                d["elapsed_hours"] = elapsed_found
        return {
            "drinks": drinks,
            "elapsed_hours": elapsed_found,
            "missing_fields": [],
            "assistant_reply": "Го запишав времето и ги ажурирав проценетите промили.",
        }

    # Раздели по запирка или „и“
    segments = [s.strip() for s in re.split(r",|\bи\b", msg_lower) if s.strip()]
    added_any = False

    for seg in segments:
        matched_preset = None
        for preset in STANDARD_DRINKS:
            if any(kw in seg for kw in preset["keywords"]):
                matched_preset = preset
                break

        if not matched_preset:
            continue

        qty_match = re.match(r"^(\d+(?:[.,]\d+)?)\s+", seg)
        qty = float(qty_match.group(1).replace(",", ".")) if qty_match else 1.0
        if qty.is_integer():
            qty = int(qty)

        vol_ml = matched_preset["volume_ml"]
        is_estimated = True

        # Волумен како 0,33 / 0.33 / 0,5 / 330ml / 500 ml
        dec_l_match = re.search(r"\b0[.,](33|5|25|75|1)\b", seg)
        ml_match = re.search(r"(\d{2,4})\s*(?:ml|мл)", seg)
        if dec_l_match:
            liters = float(dec_l_match.group(1).replace(",", "."))
            if liters < 1:
                vol_ml = int(round(liters * 1000))
            else:
                vol_ml = int(round(liters * 100))
            is_estimated = False
        elif ml_match:
            vol_ml = float(ml_match.group(1))
            is_estimated = False

        brand_name = matched_preset["name"]
        if "скопско" in seg or "skopsko" in seg:
            brand_name = "Скопско"
        elif "златен даб" in seg or "zlaten dab" in seg:
            brand_name = "Златен Даб"
        elif "розе" in seg or "rose" in seg:
            brand_name = "Вино розе"

        abv = matched_preset["abv_percent"]
        if "скопско" in seg or "skopsko" in seg:
            abv = 4.9

        drinks.append({
            "name": brand_name,
            "category": matched_preset["category"],
            "quantity": qty,
            "volume_ml": vol_ml,
            "abv_percent": abv,
            "is_estimated": is_estimated,
            "elapsed_hours": elapsed_found,
        })
        added_any = True

    if not added_any and not drinks:
        missing_fields.append("drink_type")
        return {
            "drinks": drinks,
            "elapsed_hours": elapsed_found,
            "missing_fields": missing_fields,
            "assistant_reply": "Какви пијалоци, количина и пред колку време ги испи? (на пр. „2 пива Скопско 0,33, 1 чаша вино розе пред 1 саат“)",
        }

    if elapsed_found is None:
        missing_fields.append("elapsed_hours")
        reply = "Ги запишав пијалоците. Пред колку време (во часови или минути) почна да пиеш?"
    else:
        reply = "Ги ажурирав пијалоците и ги пресметав промилите."

    return {
        "drinks": drinks,
        "elapsed_hours": elapsed_found,
        "missing_fields": missing_fields,
        "assistant_reply": reply,
    }


async def parse_drinks_chat(
    message: str,
    current_drinks: list[dict] | None = None,
    default_elapsed_hours: float | None = None,
    profile: dict | None = None,
) -> dict:
    existing = current_drinks or []
    system_prompt = """
Ти си асистент во апликација за проценка на промили (BAC) на македонски јазик.
Твојата задача е да ја прочиташ пораката на корисникот и тековната листа на пијалоци, и да вратиш САМО валиден JSON објект (без markdown блокови и без дополнителен текст).

Правила:
1. Извлечи ги сите споменати пијалоци (бренд/вид, количина, волумен во ml, процент на алкохол ABV).
   - Ако е споменато „0,33“ или „0.33“ пиво -> volume_ml = 330. Ако е „0,5“ -> 500. Ако е „чаша вино“ -> стандардно 150 ml. Ако е „ракија“/„шот“ -> стандардно 50 ml и abv_percent = 40.0.
   - За Скопско светло пиво користи abv_percent = 4.9, за стандардно пиво 5.0, за вино ~12.0.
2. Ако корисникот каже време (на пр. „пред 1 саат“, „пред 30 мин“, „во 20:00“), претвори го во elapsed_hours (број на часа наназад, пр. 30 мин = 0.5). Ако не е кажано време и нема default_elapsed_hours, стави elapsed_hours = null и додади "elapsed_hours" во missing_fields.
3. Ако фали вид/бренд или количина на пијалок, додади соодветно име во missing_fields ("drink_type", "quantity", "abv_percent") и постави ЕДНО кратко, јасно прашање во assistant_reply на македонски.
4. Секогаш врати ја целосната ажурирана листа на пијалоци во `drinks` (задржувајќи ги претходните ако корисникот само дополнува).

Формат на JSON:
{
  "drinks": [
    {
      "name": "string",
      "category": "beer | wine | liquor | other",
      "quantity": 1,
      "volume_ml": 330,
      "abv_percent": 4.9,
      "is_estimated": false,
      "elapsed_hours": 1.0
    }
  ],
  "elapsed_hours": 1.0,
  "missing_fields": [],
  "assistant_reply": "string"
}
""".strip()

    user_content = json.dumps(
        {
            "user_message": message,
            "current_drinks": existing,
            "default_elapsed_hours": default_elapsed_hours,
            "profile": profile or {},
        },
        ensure_ascii=False,
    )

    headers = {"Content-Type": "application/json"}
    if LLM_API_KEY:
        headers["Authorization"] = f"Bearer {LLM_API_KEY}"

    try:
        async with httpx.AsyncClient(timeout=LLM_TIMEOUT) as client:
            resp = await client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers=headers,
                json={
                    "model": LLM_MODEL,
                    "temperature": 0.1,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                    ],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            content = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
            )
            parsed = _extract_json_object(content)
            if parsed and isinstance(parsed.get("drinks"), list):
                parsed.setdefault("missing_fields", [])
                parsed.setdefault("elapsed_hours", default_elapsed_hours)
                parsed.setdefault("assistant_reply", "Ги ажурирав податоците за пијалоците.")
                return parsed
    except Exception:
        pass

    return _heuristic_parse_drinks(message, existing, default_elapsed_hours)


async def generate_driving_advice(payload: dict) -> str:
    prompt = f"""
Ти си асистент за проценка на будност и реакција пред возење.
Одговарај кратко, јасно и на македонски јазик.
Нагласи дека ова не е медицински тест ниту алкотест.

Податоци за проверката:
{payload}

Дај краток заклучок (2-4 реченици) дали резултатите покажуваат отстапување од нормалата на возачот и што треба да внимава.
"""
    headers = {"Content-Type": "application/json"}
    if LLM_API_KEY:
        headers["Authorization"] = f"Bearer {LLM_API_KEY}"

    try:
        async with httpx.AsyncClient(timeout=LLM_TIMEOUT) as client:
            resp = await client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers=headers,
                json={
                    "model": LLM_MODEL,
                    "temperature": 0.3,
                    "messages": [{"role": "user", "content": prompt}],
                },
            )
            resp.raise_for_status()
            data = resp.json()
            content = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
                .strip()
            )
            if content:
                return content
    except Exception:
        pass

    return "AI објаснувањето моментално не е достапно; провери ги бројките и просекот пред да возиш."
