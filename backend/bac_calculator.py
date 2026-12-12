from typing import Any, Literal

ETHANOL_DENSITY = 0.789  # g/ml
METABOLISM_RATE_PER_HOUR = 0.15  # промили на час

EFFECTS = [
    {"min": 0.01, "max": 0.299, "range": "0.01 – 0.29 ‰", "text": "Просечната личност изгледа нормално; суптилни ефекти видливи само на тест."},
    {"min": 0.30, "max": 0.599, "range": "0.30 – 0.59 ‰", "text": "Блага еуфорија, опуштеност, зборливост, намалена концентрација."},
    {"min": 0.60, "max": 0.999, "range": "0.60 – 0.99 ‰", "text": "Намалено расудување, послаба перцепција за длабочина и периферен вид."},
    {"min": 1.00, "max": 1.999, "range": "1.00 – 1.99 ‰", "text": "Забавени рефлекси, нејасен говор, нестабилен од, можна мачнина."},
    {"min": 2.00, "max": 2.999, "range": "2.00 – 2.99 ‰", "text": "Тешки моторни пречки, повраќање, губење меморија или свест."},
    {"min": 3.00, "max": 99.0, "range": "≥ 3.00 ‰", "text": "Опасно ниво: депресија на централниот нервен систем, кома, ризик по живот."},
]


def calculate_drink_grams(volume_ml: float, abv_percent: float, quantity: int | float = 1) -> float:
    if volume_ml <= 0 or abv_percent <= 0 or quantity <= 0:
        return 0.0
    return volume_ml * (abv_percent / 100.0) * ETHANOL_DENSITY * quantity


def get_legal_status(promili: float, novice: bool = False) -> dict[str, str]:
    if promili <= 0.004:
        return {
            "level": "ok",
            "message": "0.00 ‰ — Дозволено за сите возачи.",
        }
    if novice:
        return {
            "level": "danger",
            "message": f"{promili:.2f} ‰ — Забрането возење! За возачи почетници (под 2 год. дозвола) лимитот е 0.00 ‰.",
        }
    if promili <= 0.50:
        return {
            "level": "warning",
            "message": "До 0.50 ‰ — Дозволено за стандардни возачи. Забрането за возачи почетници и професионалци (0.00 ‰).",
        }
    if promili <= 1.50:
        return {
            "level": "danger",
            "message": "Над 0.50 ‰ — Над законскиот лимит во Македонија. Забрането возење!",
        }
    return {
        "level": "critical",
        "message": "Над 1.50 ‰ — Тешко пијанство и кривично дело при управување возило!",
    }


def get_effect_for_promili(promili: float) -> dict[str, str] | None:
    for eff in EFFECTS:
        if eff["min"] <= promili <= eff["max"]:
            return {"range": eff["range"], "text": eff["text"]}
    return None


def calculate_bac(
    sex: Literal["male", "female"],
    weight_kg: float,
    drinks: list[dict[str, Any]],
    default_elapsed_hours: float = 0.0,
    novice: bool = False,
) -> dict[str, Any]:
    r = 0.68 if sex == "male" else 0.55

    if weight_kg <= 0 or not drinks:
        return {
            "promili": 0.0,
            "bac_percent": 0.0,
            "widmark_r": r,
            "pure_alcohol_grams": 0.0,
            "hours_to_sober": 0.0,
            "sober_formatted": "0 ч. 0 мин.",
            "legal": get_legal_status(0.0, novice=novice),
            "effect": None,
        }

    total_grams = 0.0
    promili = 0.0
    has_individual_times = any(d.get("elapsed_hours") is not None for d in drinks)

    if not has_individual_times:
        for d in drinks:
            grams = calculate_drink_grams(
                float(d.get("volume_ml", 0)),
                float(d.get("abv_percent", 0)),
                float(d.get("quantity", 1)),
            )
            total_grams += grams

        peak_promili = total_grams / (weight_kg * r)
        promili = max(0.0, peak_promili - METABOLISM_RATE_PER_HOUR * max(0.0, default_elapsed_hours))
    else:
        for d in drinks:
            grams = calculate_drink_grams(
                float(d.get("volume_ml", 0)),
                float(d.get("abv_percent", 0)),
                float(d.get("quantity", 1)),
            )
            total_grams += grams
            elapsed = float(d["elapsed_hours"]) if d.get("elapsed_hours") is not None else max(0.0, default_elapsed_hours)
            drink_peak = grams / (weight_kg * r)
            promili += max(0.0, drink_peak - METABOLISM_RATE_PER_HOUR * max(0.0, elapsed))

    promili = round(promili, 2)
    bac_percent = round(promili / 10.0, 3)
    hours_to_sober = round(promili / METABOLISM_RATE_PER_HOUR, 2) if promili > 0 else 0.0
    sober_hrs = int(hours_to_sober)
    sober_mins = round((hours_to_sober - sober_hrs) * 60)

    return {
        "promili": promili,
        "bac_percent": bac_percent,
        "widmark_r": r,
        "pure_alcohol_grams": round(total_grams, 1),
        "hours_to_sober": hours_to_sober,
        "sober_formatted": f"{sober_hrs} ч. {sober_mins} мин.",
        "legal": get_legal_status(promili, novice=novice),
        "effect": get_effect_for_promili(promili),
    }
