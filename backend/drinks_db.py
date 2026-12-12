"""
Каталог на пијалоци од backend/data/alcohol.db (брендови со пакувања и коктели со состојки).

AI четот го добива каталогот во prompt-от и враќа `catalog_name`; потоа процентот алкохол,
пакувањата и составот на коктелите секогаш се земаат од базата, не од моделот.
"""

import os
import re
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

DB_PATH = Path(os.getenv("ALCOHOL_DB_PATH", Path(__file__).parent / "data" / "alcohol.db"))


@dataclass
class CatalogEntry:
    name: str
    kind: str  # "brand" | "cocktail"
    category: str  # beer | wine | liquor | cocktail
    abv_percent: float
    sizes_ml: list[int] = field(default_factory=list)
    default_serving_ml: float | None = None  # None = мора да се праша (пиво: 0,33 или 0,5)
    ingredients: list[tuple[str, float, float]] = field(default_factory=list)  # (алкохол, ml, %)


def _norm(text: str) -> str:
    text = (text or "").lower().replace("ё", "е")
    text = re.sub(r"[’'`ʼ]", "", text)  # „Т’га“ = „тга“ = „t'ga“
    text = re.sub(r"[\"„“”\-_.,!?()]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


# Македонска латиница -> кирилица. Подолгите комбинации прво.
_LATIN = [
    ("dzh", "џ"), ("dž", "џ"), ("dj", "ѓ"), ("gj", "ѓ"), ("kj", "ќ"), ("zh", "ж"), ("ch", "ч"), ("sh", "ш"),
    ("lj", "љ"), ("nj", "њ"), ("dz", "ѕ"), ("ts", "ц"),
    ("ž", "ж"), ("č", "ч"), ("ć", "ќ"), ("ḱ", "ќ"), ("ǵ", "ѓ"), ("đ", "ѓ"), ("š", "ш"),
    ("a", "а"), ("b", "б"), ("c", "ц"), ("d", "д"), ("e", "е"), ("f", "ф"), ("g", "г"), ("h", "х"),
    ("i", "и"), ("j", "ј"), ("k", "к"), ("l", "л"), ("m", "м"), ("n", "н"), ("o", "о"), ("p", "п"),
    ("q", "к"), ("r", "р"), ("s", "с"), ("t", "т"), ("u", "у"), ("v", "в"), ("w", "в"), ("x", "кс"),
    ("y", "ј"), ("z", "з"),
]
_LATIN_RE = re.compile("|".join(re.escape(lat) for lat, _ in _LATIN))
_LATIN_MAP = dict(_LATIN)

# „Лабаво“ споредување: многумина пишуваат латиница без ш/ж/ч (tikveska zolta = тиквешка жолта)
_FOLD = str.maketrans({"ш": "с", "ж": "з", "ч": "ц", "ќ": "к", "ѓ": "г", "џ": "з", "ѕ": "з", "љ": "л", "њ": "н"})


def to_cyrillic(text: str) -> str:
    """Македонски текст на латиница -> кирилица. Кирилицата, бројките и знаците остануваат исти."""
    return _LATIN_RE.sub(lambda m: _LATIN_MAP[m.group(0)], (text or "").lower())


def is_mostly_latin(text: str) -> bool:
    latin = len(re.findall(r"[A-Za-zčćšžđḱǵ]", text or ""))
    cyrillic = len(re.findall(r"[Ѐ-ӿ]", text or ""))
    return latin > cyrillic


def _to_cyrillic(text: str) -> str:
    return to_cyrillic(text)


def _category_for(sizes: list[int], abv: float) -> tuple[str, float | None]:
    s = set(sizes)
    if s & {330, 500} and abv < 10:
        return "beer", None
    if 187 in s or 750 in s:
        return "wine", 150.0  # чаша вино
    if 40 in s:
        return "liquor", 40.0  # чашка ликер / горчливо
    return "liquor", 50.0  # чашка ракија / жесток пијалок


class DrinkCatalog:
    def __init__(self, path: Path = DB_PATH):
        self.entries: list[CatalogEntry] = []
        self._by_norm: dict[str, CatalogEntry] = {}
        if not path.exists():
            return
        con = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
        try:
            for bid, brand, abv in con.execute("SELECT id, brend, alkohol_procent FROM brendovi ORDER BY id"):
                sizes = [r[0] for r in con.execute(
                    "SELECT kolichina_ml FROM pakuvanja WHERE brend_id = ? ORDER BY kolichina_ml", (bid,)
                )]
                category, serving = _category_for(sizes, abv)
                self._add(CatalogEntry(brand, "brand", category, float(abv), sizes, serving))

            for cid, name in con.execute("SELECT id, koktel FROM koktel_iminja ORDER BY id"):
                ingredients = [
                    (a, float(ml), float(p))
                    for a, ml, p in con.execute(
                        "SELECT alkohol, kolichina_ml, alkohol_procent FROM sostojki WHERE koktel_id = ? ORDER BY rowid",
                        (cid,),
                    )
                ]
                total_ml = sum(ml for _, ml, _ in ingredients)
                abv = sum(ml * p for _, ml, p in ingredients) / total_ml if total_ml else 0.0
                self._add(CatalogEntry(
                    name, "cocktail", "cocktail", round(abv, 1), [], total_ml or None, ingredients
                ))
        finally:
            con.close()

    def _add(self, entry: CatalogEntry) -> None:
        self.entries.append(entry)
        self._by_norm[_norm(entry.name)] = entry

    def lookup(self, name: str | None) -> CatalogEntry | None:
        """Точно име (или блиску до него) од каталогот."""
        if not name:
            return None
        key = _norm(name)
        hit = self._by_norm.get(key) or self._by_norm.get(_to_cyrillic(key))
        if hit:
            return hit
        found = self.find_in_text(name)
        return found[0] if len(found) == 1 else None

    def find_in_text(self, text: str) -> list[CatalogEntry]:
        """Брендови/коктели споменати во слободен текст, со македонски падежи и латиница."""
        words = _norm(text).split()
        words = words + [_to_cyrillic(w) for w in words]
        hits: list[CatalogEntry] = []
        for entry in self.entries:
            tokens = _norm(entry.name).split()
            if all(any(_stem_match(t, w) for w in words) for t in tokens):
                hits.append(entry)
        # „Мартини Асти“ да победи над „Мартини“ ако се спомнати и двата
        hits.sort(key=lambda e: -len(e.name))
        result: list[CatalogEntry] = []
        for e in hits:
            if not any(_norm(e.name) in _norm(r.name) for r in result):
                result.append(e)
        return result

    def prompt_text(self) -> str:
        """Компактен каталог за system prompt-от (ист на секое барање, за кеширање)."""
        groups = {"beer": [], "wine": [], "liquor": []}
        for e in self.entries:
            if e.kind == "brand":
                groups[e.category].append(f"{e.name} {e.abv_percent:g}% [{'/'.join(str(s) for s in e.sizes_ml)} ml]")
        cocktails = [e.name for e in self.entries if e.kind == "cocktail"]
        return "\n".join([
            "ПИВА: " + "; ".join(groups["beer"]),
            "ВИНА: " + "; ".join(groups["wine"]),
            "ЖЕСТОКИ И ЛИКЕРИ: " + "; ".join(groups["liquor"]),
            "КОКТЕЛИ (составот е во базата): " + "; ".join(cocktails),
        ])


def _stem_match(token: str, word: str) -> bool:
    token, word = token.translate(_FOLD), word.translate(_FOLD)
    if token == word:
        return True
    if len(token) <= 3:
        return False
    stem = token[: max(4, len(token) - 2)]  # „скопско“ ~ „скопски“, „ракија“ ~ „ракии“
    return word.startswith(stem)


def format_liters(ml: float) -> str:
    liters = ml / 1000
    return f"{liters:g}".replace(".", ",") + " л"


catalog = DrinkCatalog()
