import json
import os
import re
from pathlib import Path

import httpx

try:
    from dotenv import load_dotenv

    # LLM поставките се во backend/.env; вчитај ги пред да се прочитаат подолу
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass

from drinks_db import CatalogEntry, catalog, format_liters
from drinks_db import _norm as normalize_text
from drinks_db import is_mostly_latin, to_cyrillic


def to_macedonian_cyrillic(text: str) -> str:
    """Пораката на латиница („piev 2 piva pred 1 saat“) ја претвора во кирилица; кирилицата ја остава."""
    text = (text or "").strip()
    return to_cyrillic(text) if is_mostly_latin(text) else text

LLM_BASE_URL = os.getenv("LLM_BASE_URL", "http://localhost:11434/v1").rstrip("/")
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_MODEL = os.getenv("LLM_MODEL", "Qwen/Qwen3.8-27B-FP8")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "25.0"))
# Qwen4 на VEZILKA размислува долго пред да одговори; исклучено е побрзо.
LLM_THINKING = os.getenv("LLM_THINKING", "false").strip().lower() in ("1", "true", "yes")


def _chat_body(messages: list[dict], temperature: float) -> dict:
    return {
        "model": LLM_MODEL,
        "temperature": temperature,
        "messages": messages,
        "chat_template_kwargs": {"enable_thinking": LLM_THINKING},
    }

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


def _mentions_any_drink(text: str) -> bool:
    return bool(catalog.find_in_text(text)) or any(
        k in text for item in STANDARD_DRINKS for k in item["keywords"]
    )


# Зборови за големина што ги разбира резервниот парсер
_GLASS_WORDS = [
    (r"кригл", {"beer": 500}),
    (r"лименк", {"beer": 330}),
    (r"чашк|шот", {"liquor": None}),  # None = стандардната чашка за тој пијалок
    (r"чаш", {"wine": 150, "liquor": None}),
    (r"шиш", {"wine": 750, "liquor": 700, "beer": 500}),
]


def _segment_hours(seg: str, fallback: float | None) -> float | None:
    """Времето кажано во делот од пораката за тој пијалок („пред 2 саати“), инаку времето од пораката."""
    m = re.search(r"пред\s+(\d+(?:[.,]\d+)?)\s*(мин|минута|минути|ч|час|часа|саат|саати|сат|сата|сати)\b", seg)
    if not m:
        return fallback
    value = float(m.group(1).replace(",", "."))
    return round(value / 60.0, 2) if m.group(2).startswith("мин") else round(value, 2)


# „Запишав 3 Скопско од 0,33 л, 1 Џек Даниелс од 50 ml“ -> {"Скопско": 330, "Џек Даниелс": 50}
_CONFIRMED_RE = re.compile(r"(\d+(?:[.,]\d+)?)\s+([^\d,.;:–]+?)\s+од\s+(\d+(?:[.,]\d+)?)\s*(л|ml)\b")


def _remembered_sizes(history: list[dict] | None, existing: list[dict] | None) -> dict[str, float]:
    """
    Големини што серверот веќе ги потврдил во своите одговори („Запишав … од 0,33 л“), за пијалоци
    што уште не се во калкулаторот (чекаат време). Така кажаната големина не се бара повторно.
    """
    stored = {str(d.get("name")) for d in (existing or []) if isinstance(d, dict)}
    sizes: dict[str, float] = {}
    for h in history or []:
        if h.get("role") != "bot":
            continue
        for _, name, num, unit in _CONFIRMED_RE.findall(str(h.get("text", ""))):
            entry = catalog.lookup(name.strip())
            if not entry or entry.name in stored:
                continue
            value = float(num.replace(",", "."))
            ml = value * 1000 if unit == "л" else value
            if not entry.sizes_ml or ml in entry.sizes_ml:
                sizes[entry.name] = ml
    return sizes


def _heuristic_parse_drinks(
    message: str,
    current_drinks: list[dict],
    default_elapsed_hours: float | None,
    history: list[dict] | None = None,
) -> dict:
    msg = to_macedonian_cyrillic(message)
    msg_lower = msg.lower()
    drinks = [dict(d) for d in (current_drinks or [])]
    missing_fields: list[str] = []
    remembered = _remembered_sizes(history, current_drinks)

    # Одговор само со големина („0,5 л · 500 ml“): поврзи го со пијалокот од претходната порака
    size_answer = ""
    if history and _SIZE_CUE.search(msg_lower) and not _mentions_any_drink(msg_lower):
        for h in reversed(history):
            prev = to_macedonian_cyrillic(str(h.get("text", ""))).lower() if h.get("role") == "user" else ""
            if prev and _mentions_any_drink(prev):
                size_answer = re.sub(r"(\d),(\d)", r"\1.\2", msg_lower)
                msg_lower = f"{prev} {msg_lower}"
                break

    # Проверка за време (на пр. „пред 1 саат“, „пред 30 мин“, „пред 2 часа“, „само што“)
    elapsed_found = default_elapsed_hours
    min_match = re.search(r"пред\s+(\d+(?:[.,]\d+)?)\s*(?:мин|минута|минути)", msg_lower)
    hr_match = re.search(r"пред\s+(\d+(?:[.,]\d+)?)\s*(?:ч|час|часа|саат|саати|сат|сата|сати)", msg_lower)
    if min_match:
        elapsed_found = round(float(min_match.group(1).replace(",", ".")) / 60.0, 2)
    elif hr_match:
        elapsed_found = round(float(hr_match.group(1).replace(",", ".")), 2)
    elif re.search(r"само што|штотуку|токму сега|\bсега\b", msg_lower):
        elapsed_found = 0.0
    # Времето важи само за пијалоците од оваа порака; нов пијалок без време не го наследува претходното
    time_in_msg = bool(min_match or hr_match or re.search(r"само што|штотуку|токму сега|\bсега\b", msg_lower))

    mentions_drink = _mentions_any_drink(msg_lower)
    # Ако корисникот само го кажал времето без нов пијалок
    if time_in_msg and drinks and not mentions_drink:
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
    source = msg_lower[: len(msg_lower) - len(size_answer)] if size_answer else msg_lower
    source = re.sub(r"(\d),(\d)", r"\1.\2", source)
    # „скопските пред 2 саати златниот даб пред 1 саат“: после секое време почнува нов пијалок
    source = re.sub(
        r"(пред\s+\d+(?:\.\d+)?\s*(?:минути|минута|мин|саати|саат|сати|сата|сат|часа|час|ч)\b)", r"\1,", source
    )
    segments = [s.strip() for s in re.split(r",|\bи\b", source) if s.strip()]
    added_any = False
    timed_any = False
    new_drinks: list[dict] = []
    ask_size: tuple[str, list[dict]] | None = None  # (име, копчиња) за првиот пијалок без големина

    for seg in segments:
        matched_preset = None
        entry = None
        found = catalog.find_in_text(seg)
        if found:
            # Пијалок од базата: име, % и пакување од таму
            entry = found[0]
            serving = entry.default_serving_ml or 330.0
            matched_preset = {
                "name": entry.name,
                "category": entry.category,
                "volume_ml": serving,
                "abv_percent": entry.abv_percent,
                "from_db": True,
                "fixed": entry.kind == "cocktail",
            }
        else:
            for preset in STANDARD_DRINKS:
                if any(kw in seg for kw in preset["keywords"]):
                    matched_preset = preset
                    break

        if not matched_preset:
            continue

        # Прв цел број што не е волумен (0.5, 330 мл) ниту време („пред 1 саат“): „пиев 2 скопско“ -> 2
        qty_match = re.search(
            r"(?<![\d.])([1-9]\d?)(?![\d.,])(?!\s*(?:мин|ч|час|саат|сат|мл|ml|л)\b)",
            re.sub(r"пред\s+\d+(?:[.,]\d+)?\s*\S+", " ", seg),
        )
        qty = float(qty_match.group(1)) if qty_match else 1.0
        if qty.is_integer():
            qty = int(qty)

        # „скопските пред 2 саати“: време за пијалок што е веќе запишан и чека време, не нов пијалок
        seg_hours = _segment_hours(seg, elapsed_found if time_in_msg else None)
        waiting = [
            d for d in drinks if d.get("name") == matched_preset["name"] and d.get("elapsed_hours") is None
        ]
        if waiting and seg_hours is not None and not qty_match:
            for d in waiting:
                d["elapsed_hours"] = seg_hours
            timed_any = True
            continue

        vol_ml = matched_preset["volume_ml"]
        is_estimated = True

        # Волумен како 0,33 / 0.33 / 0,5 / 330ml / 500 ml
        dec_l_match = re.search(r"\b0[.,](33|5|25|75|1)\b", seg)
        ml_match = re.search(r"(\d{2,4})\s*(?:ml|мл)", seg)
        glass_in_seg = any(re.search(pat, seg) for pat, _ in _GLASS_WORDS)
        memory = remembered.get(matched_preset["name"])
        if memory and not (dec_l_match or ml_match or glass_in_seg) and not matched_preset.get("fixed"):
            # Големината веќе е потврдена во претходен одговор (пијалокот чекаше време)
            ml_match = re.match(r"(\d+)", f"{memory:g} ml")
        elif size_answer and not (dec_l_match or ml_match or glass_in_seg) and not matched_preset.get("fixed"):
            # Одговорот на прашањето за големина важи за првиот пијалок без големина (за целата количина)
            ml_match = re.search(r"(\d{2,4})\s*(?:ml|мл)", size_answer)
            dec_l_match = None if ml_match else re.search(r"\b0[.,](33|5|25|75|1)\b", size_answer)
            if not (ml_match or dec_l_match):
                seg = f"{seg} {size_answer}"
            size_answer = ""
        if matched_preset.get("fixed"):
            is_estimated = False  # коктел: составот е од базата
        elif dec_l_match:
            liters = float("0." + dec_l_match.group(1))
            vol_ml = int(round(liters * 1000))
            is_estimated = False
        elif ml_match:
            vol_ml = float(ml_match.group(1))
            is_estimated = False
        else:
            cat = matched_preset["category"]
            glass = next((sizes for pat, sizes in _GLASS_WORDS if re.search(pat, seg) and cat in sizes), None)
            if glass is not None:
                vol_ml = glass[cat] or matched_preset["volume_ml"]
                is_estimated = False
            elif _has_many_sizes(entry) or (entry is None and cat == "beer"):
                # Големината не е кажана, а пијалокот ја има во повеќе пакувања: прашај, не погодувај
                if ask_size is None:
                    ask_size = (matched_preset["name"], _volume_options(entry, cat))
                continue

        brand_name = matched_preset["name"]
        if not matched_preset.get("from_db") and ("розе" in seg or "rose" in seg):
            brand_name = "Вино розе"

        drinks.append({
            "name": brand_name,
            "category": matched_preset["category"],
            "quantity": qty,
            "volume_ml": vol_ml,
            "abv_percent": matched_preset["abv_percent"],
            "is_estimated": is_estimated,
            "from_db": bool(matched_preset.get("from_db")),
            "elapsed_hours": _segment_hours(seg, elapsed_found if time_in_msg else None),
        })
        if _drink_key(drinks[-1]) in {_drink_key(d) for d in drinks[:-1]}:
            drinks.pop()  # веќе запишан (повторно прочитан од претходната порака)
            continue
        new_drinks.append(drinks[-1])
        added_any = True

    if ask_size:
        name, options = ask_size
        # Пијалоците што чекаат одговор не влегуваат во калкулаторот
        drinks = [d for d in drinks if d not in new_drinks or d.get("elapsed_hours") is not None]
        confirm = _confirmation(new_drinks) + " " if new_drinks else ""
        return {
            "drinks": drinks,
            "elapsed_hours": elapsed_found,
            "missing_fields": ["volume_ml"],
            "assistant_reply": confirm + _volume_question(name, options),
            "options": options,
        }

    if timed_any and not added_any:
        still = [d["name"] for d in drinks if d.get("elapsed_hours") is None]
        reply = "Го запишав времето и ги ажурирав проценетите промили."
        if still:
            reply += f" Пред колку време го испи {' и '.join(dict.fromkeys(still))}?"
        return {
            "drinks": drinks,
            "elapsed_hours": elapsed_found,
            "missing_fields": ["elapsed_hours"] if still else [],
            "assistant_reply": reply,
        }

    if not added_any and not drinks:
        missing_fields.append("drink_type")
        return {
            "drinks": drinks,
            "elapsed_hours": elapsed_found,
            "missing_fields": missing_fields,
            "assistant_reply": "Какви пијалоци, количина и пред колку време ги испи? (на пр. „2 Скопско 0,5, 1 чаша Т’га за Југ пред 1 саат“)",
        }

    confirm = _confirmation(new_drinks) if new_drinks else "Во ред."
    no_time = [d for d in new_drinks if d.get("elapsed_hours") is None]
    if no_time:
        missing_fields.append("elapsed_hours")
        names = " и ".join(dict.fromkeys(d["name"] for d in no_time))
        reply = f"{confirm} Пред колку време го испи {names}?"
    else:
        reply = confirm

    return {
        "drinks": drinks,
        "elapsed_hours": elapsed_found,
        "missing_fields": missing_fields,
        "assistant_reply": reply,
    }


# Прашања кога моделот не врати добар одговор на кирилица
MISSING_QUESTIONS = {
    "drink_type": "Што пиеше? Напиши го пијалокот (на пр. Скопско, Т’га за Југ, Тиквешка Жолта, Мохито) и колку.",
    "quantity": "Колку пијалоци испи вкупно?",
    "volume_ml": "Колкава беше чашата или шишето (на пр. 0,33 л, 0,5 л или чаша)?",
    "abv_percent": "Колку проценти алкохол има тој пијалок?",
    "elapsed_hours": "Пред колку време почна да пиеш (во часови или минути)?",
}

# Кога пијалокот не е во базата: стандарден волумен и % по категорија.
# Пиво нема стандарден волумен: секогаш се прашува 0,33 или 0,5.
CATEGORY_DEFAULTS = {
    "beer": (None, 5.0),
    "wine": (150.0, 12.0),
    "liquor": (50.0, 40.0),
}

_CYRILLIC = re.compile(r"[Ѐ-ӿ]")
_LATIN_WORD = re.compile(r"[A-Za-z]{3,}")


def _to_number(value) -> float | None:
    try:
        n = float(str(value).replace(",", "."))
        return n if n >= 0 else None
    except (TypeError, ValueError):
        return None


def _is_macedonian(text: str) -> bool:
    if not text or not _CYRILLIC.search(text):
        return False
    # Дозволи брендови/единици (ml, ABV), но не цели реченици на латиница
    return len(_LATIN_WORD.findall(text)) <= 2


# Дали корисникот ја кажал големината („0,5“, „330 ml“, „чаша“, „шише“, „кригла“...)
_SIZE_CUE = re.compile(
    r"\d\s*[.,]\s*\d|\d+\s*(?:ml|мл|cl|л\b|литар|литри)|чаш|шиш|шот|кригл|лименк|литар|литр|"
    r"\bпол\b|половин|голем|\bмало\b|\bмала\b|\bмали\b|дец",
    re.IGNORECASE,
)


def _size_label(ml: float) -> str:
    ml = int(ml)
    if ml >= 200 and ml % 10 == 0:
        return f"{format_liters(ml)} · {ml} ml"
    return f"{ml} ml"


def _volume_options(entry: CatalogEntry | None, category: str | None) -> list[dict]:
    """Копчиња за големина: пакувањата од табелата за тој пијалок (+ чаша/чашка за вино и жестоко)."""
    if entry and entry.kind == "brand":
        sizes = list(entry.sizes_ml)
        category = entry.category
    elif category == "beer":
        sizes = [330, 500]
    else:
        return []
    options = [{"label": _size_label(ml), "ml": ml, "reply": _size_label(ml)} for ml in sizes]
    if category == "wine" and min(sizes) > 150:
        options.insert(0, {"label": "чаша · 150 ml", "ml": 150, "reply": "чаша (150 ml)"})
    elif category == "liquor" and min(sizes) > 50:
        options.insert(0, {"label": "чашка · 50 ml", "ml": 50, "reply": "чашка (50 ml)"})
    return options


def _volume_question(name: str, options: list[dict]) -> str:
    if not options:
        return MISSING_QUESTIONS["volume_ml"]
    labels = [o["label"].split(" · ")[-1] for o in options]
    listed = ", ".join(labels[:-1]) + " или " + labels[-1] if len(labels) > 1 else labels[0]
    return f"{name} го има во повеќе големини: {listed}. Колку течност имаше тоа што го пиеше?"


def _has_many_sizes(entry: CatalogEntry | None) -> bool:
    return bool(entry and entry.kind == "brand" and len(entry.sizes_ml) > 1)


def _pick_entry(drink: dict, mentioned: list[CatalogEntry], used: set[str]) -> CatalogEntry | None:
    """
    Записот што го избрал моделот, проверен со тоа што корисникот навистина го напишал.
    Ако моделот избрал нешто што не е спомнато (на пр. „Мохито“ за „маргарита“),
    се зема неискористениот спомнат пијалок од ист вид.
    """
    entry = catalog.lookup(drink.get("catalog_name")) or catalog.lookup(drink.get("name"))
    if entry is None:
        return None  # општ пијалок („ракија“, „вино“) без бренд: не се заменува со друг од базата
    if not mentioned or any(entry is m for m in mentioned):
        return entry
    by_name = catalog.lookup(drink.get("name"))
    if by_name and any(by_name is m for m in mentioned):
        return by_name
    same_kind = [
        m for m in mentioned
        if m.name not in used and (m.kind == entry.kind or m.category == drink.get("category"))
    ]
    return same_kind[0] if same_kind else entry


def _apply_catalog(drink: dict, entry: CatalogEntry | None) -> tuple[dict, CatalogEntry | None]:
    """Процентот, пакувањата и составот на коктелите секогаш доаѓаат од базата."""
    if not entry:
        drink["from_db"] = False
        return drink, None
    drink["name"] = entry.name
    drink["from_db"] = True
    drink["abv_percent"] = entry.abv_percent
    if entry.kind == "cocktail":
        drink.update(
            category="cocktail",
            volume_ml=entry.default_serving_ml,
            is_estimated=False,
            ingredients=[f"{a} {ml:g} ml ({p:g}%)" for a, ml, p in entry.ingredients],
        )
    else:
        drink["category"] = entry.category
        if _to_number(drink.get("volume_ml")) is None and len(entry.sizes_ml) == 1:
            drink["volume_ml"] = entry.sizes_ml[0]
            drink["is_estimated"] = False
    return drink, entry


def _mentions(reply: str, name: str) -> bool:
    """Дали одговорот на моделот го спомнува пијалокот (со падежи, без апострофи)."""
    words = normalize_text(reply).split()
    return all(
        any(w.startswith(t[: max(3, len(t) - 2)]) for w in words)
        for t in normalize_text(name).split()
        if len(t) > 2
    )


# Дали во пораката е кажано време („пред 2 саати“, „штотуку“, „во 20:00“, „30 мин“)
_TIME_CUE = re.compile(
    r"\bпред\s|само што|штотуку|\bсега\b|\d+\s*мин|\bминут|саат|\bчас|\bсат[аи]?\b|\d{1,2}:\d{2}|вчера|вечерва",
    re.IGNORECASE,
)


def _said_since_mention(name: str, user_texts: list[str], cue: re.Pattern) -> bool:
    """
    Дали корисникот кажал нешто (време или големина) за пијалокот: во пораката каде што
    последен пат го спомнал, или во одговорите после неа. Ако не го спомнал, гледа само последната порака.
    """
    if not user_texts:
        return False
    start = _last_mention(name, user_texts)
    if start is None:
        start = len(user_texts) - 1
    return any(cue.search(t or "") for t in user_texts[start:])


def _last_mention(name: str, user_texts: list[str]) -> int | None:
    """Индекс на последната порака од корисникот каде што го спомнал пијалокот (или None)."""
    for i in range(len(user_texts) - 1, -1, -1):
        text = user_texts[i] or ""
        if _mentions(text, name) or any(e.name == name for e in catalog.find_in_text(text)):
            return i
    return None


def _size_given_for(entry: CatalogEntry, vol: float | None, user_texts: list[str]) -> bool:
    """
    Дали корисникот ја кажал големината. Ако пијалокот не е препознат по име во пораките
    (на пр. чудно напишан), се прифаќа големина кажана во разговорот, но само ако е
    вистинска големина на тој пијалок од базата, за да не се „позајми“ од друг пијалок.
    """
    if _last_mention(entry.name, user_texts) is not None:
        return _said_since_mention(entry.name, user_texts, _SIZE_CUE)
    return vol in entry.sizes_ml and any(_SIZE_CUE.search(t or "") for t in user_texts)


def _time_given_for(name: str, user_texts: list[str]) -> bool:
    return _said_since_mention(name, user_texts, _TIME_CUE)


def _drink_key(d: dict) -> tuple:
    return (str(d.get("name")), _to_number(d.get("volume_ml")), _to_number(d.get("quantity")))


def _format_hours(hours: float) -> str:
    total_min = int(round(hours * 60))
    h, m = divmod(total_min, 60)
    if h and m:
        return f"{h} ч. и {m} мин."
    if h:
        return "1 саат" if h == 1 else f"{h} саати"
    return f"{m} мин."


def _confirmation(drinks: list[dict]) -> str:
    parts = []
    for d in drinks:
        qty = d["quantity"]
        qty_txt = f"{qty:g}" if isinstance(qty, float) else str(qty)
        vol = _to_number(d.get("volume_ml")) or 0
        if d.get("category") == "cocktail":
            size = ""
        elif vol >= 200:
            size = f" од {format_liters(vol)}"
        else:
            size = f" од {vol:g} ml"
        parts.append(f"{qty_txt} {d['name']}{size}")
    return "Запишав " + ", ".join(parts) + "."


def _finalize_chat_result(
    parsed: dict,
    default_elapsed_hours: float | None,
    user_text: str = "",
    current_message: str = "",
    existing: list[dict] | None = None,
    user_texts: list[str] | None = None,
    remembered: dict[str, float] | None = None,
) -> dict:
    """Ги проверува податоците што му требаат на калкулаторот и прашува за тоа што фали."""
    remembered = remembered or {}
    llm_missing = [m for m in parsed.get("missing_fields") or [] if m in MISSING_QUESTIONS]
    # За количина, волумен и % одлучува серверот (со базата); од моделот се земаат само вид и време.
    missing: list[str] = [m for m in llm_missing if m in ("drink_type", "elapsed_hours")]
    specific: dict[str, str] = {}  # поконкретно прашање, на пр. со пакувањата од базата
    elapsed = _to_number(parsed.get("elapsed_hours"))
    if elapsed is None:
        elapsed = default_elapsed_hours

    mentioned = catalog.find_in_text(user_text) if user_text else []
    size_said = bool(_SIZE_CUE.search(current_message or ""))
    # Пијалоци што веќе се запишани со големина (од претходни пораки) не се прашуваат пак
    confirmed = {
        (str(d.get("name")), _to_number(d.get("volume_ml")))
        for d in (existing or [])
        if isinstance(d, dict) and _to_number(d.get("volume_ml"))
    }
    old_by_key = {_drink_key(d): d for d in (existing or []) if isinstance(d, dict)}
    user_texts = user_texts or [current_message]
    used: set[str] = set()
    complete: list[dict] = []
    waiting_time: list[dict] = []
    options: list[dict] = []
    for d in parsed.get("drinks") or []:
        if not isinstance(d, dict):
            continue
        entry = _pick_entry(d, mentioned, used)
        drink, entry = _apply_catalog(dict(d), entry)
        if entry:
            used.add(entry.name)
        default_vol, default_abv = CATEGORY_DEFAULTS.get(drink.get("category"), (None, None))

        qty = _to_number(drink.get("quantity"))
        vol = _to_number(drink.get("volume_ml"))
        abv = _to_number(drink.get("abv_percent"))
        if _has_many_sizes(entry):
            # Пијалок со повеќе пакувања: големината мора да ја каже корисникот, не да се погодува
            default_vol = None
            memory = remembered.get(entry.name)
            if memory and (vol is None or not _size_given_for(entry, vol, user_texts)):
                vol = memory  # веќе потврдена во претходен одговор
            elif (entry.name, vol) not in confirmed and not _size_given_for(entry, vol, user_texts):
                vol = None
        if vol is None and default_vol is not None:
            vol, drink["is_estimated"] = default_vol, True
        if abv is None and default_abv is not None:
            abv, drink["is_estimated"] = default_abv, True

        gaps = []
        if not qty:
            gaps.append("quantity")
        if not vol:
            gaps.append("volume_ml")
            if "volume_ml" not in specific:
                options = _volume_options(entry, drink.get("category"))
                specific["volume_ml"] = _volume_question(drink.get("name") or "пијалокот", options)
        if abv is None:
            gaps.append("abv_percent")
        if gaps:
            # Нецелосен пијалок не оди во калкулаторот додека не одговори корисникот
            missing.extend(g for g in gaps if g not in missing)
            continue

        drink.update(quantity=qty, volume_ml=vol, abv_percent=abv)
        drink.pop("catalog_name", None)
        drink_elapsed = _to_number(drink.get("elapsed_hours"))

        old = old_by_key.get(_drink_key(drink))
        if old is not None:
            # Веќе запишан пијалок: го задржува своето време
            if drink_elapsed is None:
                drink_elapsed = _to_number(old.get("elapsed_hours"))
        elif not _time_given_for(drink["name"], user_texts):
            # Нов пијалок без кажано време: не го наследува времето од другите пијалоци, се прашува
            drink_elapsed = None
        elif drink_elapsed is None:
            drink_elapsed = elapsed

        drink["elapsed_hours"] = drink_elapsed
        if drink_elapsed is None:
            waiting_time.append(drink)  # не оди во калкулаторот додека не се каже времето
            continue
        complete.append(drink)

    if not complete and not waiting_time and "drink_type" not in missing and not any(
        g in missing for g in ("quantity", "volume_ml", "abv_percent")
    ):
        missing.insert(0, "drink_type")
    if waiting_time:
        if "elapsed_hours" not in missing:
            missing.append("elapsed_hours")
        names = " и ".join(dict.fromkeys(d["name"] for d in waiting_time))
        specific["elapsed_hours"] = f"Пред колку време го испи {names}?"
    elif "elapsed_hours" in missing and (complete or elapsed is not None):
        missing.remove("elapsed_hours")

    # Прво за пијалокот (вид, количина, големина), па за времето
    order = ["drink_type", "quantity", "volume_ml", "abv_percent", "elapsed_hours"]
    missing.sort(key=order.index)

    # Во одговорот се потврдува само новото од оваа порака, не сè од претходно
    old_keys = {_drink_key(d) for d in (existing or []) if isinstance(d, dict)}
    new_drinks = [d for d in complete if _drink_key(d) not in old_keys]
    new_names = {d["name"] for d in new_drinks}
    old_names = {d["name"] for d in complete if d["name"] not in new_names}

    reply = (parsed.get("assistant_reply") or "").strip()
    names_ok = all(_mentions(reply, n) for n in new_names)
    repeats_old = any(_mentions(reply, n) for n in old_names)
    if missing:
        first = missing[0]
        llm_asked = (
            first in llm_missing and _is_macedonian(reply) and "?" in reply and names_ok and not repeats_old
        )
        if first == "volume_ml":
            llm_asked = False  # прашањето за големина секогаш е од табелата, исто како копчињата
        if first == "elapsed_hours" and waiting_time:
            llm_asked = False  # прашај конкретно за пијалокот што нема време
        if not llm_asked:
            to_confirm = new_drinks + waiting_time
            confirm = _confirmation(to_confirm) + " " if to_confirm else ""
            reply = confirm + (specific.get(first) or MISSING_QUESTIONS[first])
    elif not _is_macedonian(reply) or "?" in reply or not names_ok or repeats_old:
        # Моделот прашал нешто што серверот веќе го знае, го повторил старото или погрешно го именувал пијалокот
        if new_drinks:
            reply = _confirmation(new_drinks)
        elif elapsed is not None:
            when = "штотуку" if elapsed < 1 / 60 else f"пред {_format_hours(elapsed)}"
            reply = f"Во ред, го запишав времето: {when}."
        else:
            reply = "Во ред, ажурирав."

    return {
        "drinks": complete,
        "elapsed_hours": elapsed,
        "missing_fields": missing,
        "assistant_reply": reply,
        # Копчиња во четот кога се прашува за големина (пакувањата од табелата)
        "options": options if missing and missing[0] == "volume_ml" else [],
    }


SYSTEM_PROMPT = """
Ти си SafeDrive, асистент во апликација за проценка на промили (BAC) пред возење.
На почетокот на разговорот веќе си кажал: „Здраво, јас сум SafeDrive! Кажи ми колку си се напил и пред колку време.“
Прочитај ја новата порака на корисникот, претходниот разговор и тековната листа на пијалоци, и врати САМО валиден JSON објект (без markdown блокови и без дополнителен текст).

На калкулаторот му требаат, за секој пијалок: кој пијалок е (од базата), количина (quantity), волумен во ml (volume_ml), процент алкохол (abv_percent) и пред колку часа е испиен (elapsed_hours).

БАЗА НА ПИЈАЛОЦИ (име, % алкохол, пакувања во ml):
{catalog}

Правила:
1. За секој спомнат пијалок најди го во БАЗАТА и стави го точното име од базата во "catalog_name".
   - Препознај ги и падежите, множината, грешките и латиницата: „скопски“, „skopsko“ -> Скопско; „хеинекен“, „heineken“ -> Хајнекен; „тиквешка жолта“ -> Тиквешка Жолта; „мохито“ -> Мохито.
   - abv_percent земи го од базата. За коктел стави volume_ml = null и abv_percent = null: составот го пресметува апликацијата од базата.
   - Ако брендот не е во базата, но видот е јасен („пиво“, „вино“, „ракија“, „виски“), стави catalog_name = null и category според видот.
   - Ако пијалокот воопшто не е јасен, додади "drink_type" во missing_fields.
2. Волумен:
   - „0,33“/„0.33“/„мало“/„лименка“ -> 330; „0,5“/„големо“/„кригла“ -> 500; „чаша вино“ -> 150; „шише вино“ -> 750; „мало шише“ -> 187; „чашка“/„шот“ -> 50 (ликер 40); „шише“ жесток -> 700.
   - Пијалок од БАЗАТА со повеќе пакувања (пиво, вино, ракија, виски...), а корисникот НЕ кажал колку (ниту број, ниту „чаша“, „чашка“, „шише“, „кригла“): volume_ml = null и "volume_ml" во missing_fields. Не погодувај. Апликацијата сама ќе му ги понуди пакувањата од табелата.
   - Ако одговори со големина (на пр. „330 ml“, „0,5 л“, „чаша (150 ml)“), примени ја на ЦЕЛАТА количина од пијалокот за кој беше прашањето (3 Скопско + „0,5 л“ = еден запис: quantity 3, volume_ml 500). Не прашувај за секое поединечно.
   - Посебни записи прави САМО ако корисникот сам кажал различни големини (на пр. „2 Скопско од 0,5 и 1 од 0,33“ = два записа).
   - Вино или жесток пијалок БЕЗ бренд и без кажан волумен: стандардна чаша/чашка, is_estimated = true, без прашање.
3. Количина: еднина без број („пиев Скопско“) значи quantity = 1. Ако е нејасна („неколку“, „малку“), quantity = null и "quantity" во missing_fields.
4. Време: „пред 1 саат“ -> 1.0, „пред 30 мин“ -> 0.5, „пред час и пол“ -> 1.5, „само што“/„штотуку“ -> 0.0 (во одговорот кажи „штотуку“, не „пред 0 часа“). Секој пијалок има СВОЕ време: нов пијалок во подоцнежна порака без кажано време НЕ го наследува времето од претходните (elapsed_hours = null за него и прашај пред колку време го испил). Ако е кажан час на денот („во 20:00“), прашај колку време поминало. Ако времето не е кажано ниту во разговорот ниту во default_elapsed_hours, elapsed_hours = null и "elapsed_hours" во missing_fields.
5. Ако корисникот одговара на твое прашање (на пр. само „3“, „0,5“ или „пред 2 саати“), поврзи го со прашањето и со пијалокот од претходниот разговор.
5а. Корисникот може да пишува на македонски со кирилица или со латиница, со или без ш/ж/ч („piev 2 skopsko pred 1 saat“, „casa vino“, „tikveska zolta“). Кога пораката е на латиница, добиваш и user_message_cyrillic (автоматски превод во кирилица): користи ги двете. Одговорот и имињата во drinks се СЕКОГАШ на кирилица.
6. assistant_reply: секогаш на македонски јазик, само со кирилица, кратко и пријателски.
   - Ако нешто фали, постави ЕДНО јасно прашање за првото нешто што фали и заврши со „?“.
   - Ако имаш сè, кратко потврди САМО она што е ново од оваа порака (на пр. „Запишав 2 Скопско од 0,5 л.“). НЕ ги повторувај пијалоците од current_drinks што се веќе запишани. Не нудиш пресметки и не прашуваш ништо друго.
7. Секогаш врати ја целосната ажурирана листа на пијалоци во `drinks` (задржи ги претходните кога корисникот само дополнува; не ги дуплирај).
8. Дозволени вредности во missing_fields: "drink_type", "quantity", "volume_ml", "abv_percent", "elapsed_hours".

Формат на JSON:
{{
  "drinks": [
    {{
      "catalog_name": "Скопско",
      "name": "Скопско",
      "category": "beer | wine | liquor | cocktail | other",
      "quantity": 2,
      "volume_ml": 500,
      "abv_percent": 4.9,
      "is_estimated": false,
      "elapsed_hours": 1.0
    }}
  ],
  "elapsed_hours": 1.0,
  "missing_fields": [],
  "assistant_reply": "string"
}}
""".strip().format(catalog=catalog.prompt_text())


async def parse_drinks_chat(
    message: str,
    current_drinks: list[dict] | None = None,
    default_elapsed_hours: float | None = None,
    profile: dict | None = None,
    history: list[dict] | None = None,
) -> dict:
    existing = current_drinks or []
    system_prompt = SYSTEM_PROMPT

    recent = [
        {"role": h.get("role"), "text": str(h.get("text", ""))[:500]}
        for h in (history or [])[-8:]
        if isinstance(h, dict) and h.get("text")
    ]
    message_cyr = to_macedonian_cyrillic(message)
    payload = {"conversation_so_far": recent, "user_message": message}
    if message_cyr != (message or "").strip():
        payload["user_message_cyrillic"] = message_cyr
    user_content = json.dumps(
        {
            **payload,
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
                json=_chat_body(
                    [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_content},
                    ],
                    0.1,
                ),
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
                user_texts = [
                    to_macedonian_cyrillic(h["text"]).lower() for h in recent if h.get("role") == "user"
                ] + [message_cyr.lower()]
                return _finalize_chat_result(
                    parsed, default_elapsed_hours, " ".join(user_texts), message_cyr, existing, user_texts,
                    _remembered_sizes(recent, existing),
                )
    except Exception:
        pass

    return _heuristic_parse_drinks(message, existing, default_elapsed_hours, recent)


async def generate_driving_advice(payload: dict) -> str | None:
    """Кратко објаснување на македонски. Враќа None ако моделот не е достапен."""
    system = """
Ти си SafeDrive, асистент што му објаснува на возачот резултатите од проверката пред возење.
Пишувај САМО на македонски јазик, со кирилица, без англиски зборови, без markdown, без наслови и без листи.
Напиши 2 до 3 кратки реченици, директно до возачот (на „ти“):
1. Кажи ја препораката (verdict) со свои зборови и главната причина: промилите и/или тестот што бил најслаб.
2. Дај еден конкретен, практичен совет (на пр. колку време да почека, да не вози, да се одмори, да повика такси или трезен возач).
Ако има личен просек (baseline.ready), спореди ги резултатите со него.
Не измислувај бројки што ги нема во податоците. Не тврди дека ова е алкотест или медицински тест.
""".strip()
    user = json.dumps(payload, ensure_ascii=False)
    headers = {"Content-Type": "application/json"}
    if LLM_API_KEY:
        headers["Authorization"] = f"Bearer {LLM_API_KEY}"

    try:
        async with httpx.AsyncClient(timeout=LLM_TIMEOUT) as client:
            resp = await client.post(
                f"{LLM_BASE_URL}/chat/completions",
                headers=headers,
                json=_chat_body(
                    [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                    0.3,
                ),
            )
            resp.raise_for_status()
            data = resp.json()
            content = (
                data.get("choices", [{}])[0]
                .get("message", {})
                .get("content", "")
                .strip()
            )
            if _is_macedonian(content):
                return content
    except Exception:
        pass

    return None
