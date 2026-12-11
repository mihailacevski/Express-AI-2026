import { useEffect, useState } from "react";

const API_BASE = import.meta?.env?.VITE_API_URL || "http://127.0.0.1:8000";

const ETHANOL_DENSITY = 0.789;
const METABOLISM_RATE = 0.15;

const EFFECTS = [
  { min: 0.01, max: 0.299, range: "0.01 – 0.29 ‰", text: "Просечната личност изгледа нормално; суптилни ефекти видливи само на тест." },
  { min: 0.30, max: 0.599, range: "0.30 – 0.59 ‰", text: "Блага еуфорија, опуштеност, зборливост, намалена концентрација." },
  { min: 0.60, max: 0.999, range: "0.60 – 0.99 ‰", text: "Намалено расудување, послаба перцепција за длабочина и периферен вид." },
  { min: 1.00, max: 1.999, range: "1.00 – 1.99 ‰", text: "Забавени рефлекси, нејасен говор, нестабилен од, можна мачнина." },
  { min: 2.00, max: 2.999, range: "2.00 – 2.99 ‰", text: "Тешки моторни пречки, повраќање, губење меморија или свест." },
  { min: 3.00, max: 99.0, range: "≥ 3.00 ‰", text: "Опасно ниво: депресија на централниот нервен систем, кома, ризик по живот." },
];

export function computeLocalBac(profile, drinks, elapsedHours = 0) {
  const r = profile?.sex === "female" ? 0.55 : 0.68;
  const weight = Number(profile?.weight_kg) || 75;
  const novice = Boolean(profile?.novice || profile?.licence === "under2");
  const elapsed = Math.max(0, Number(elapsedHours) || 0);

  let grams = 0;
  for (const d of drinks || []) {
    grams += (Number(d.volume_ml) || 0) * ((Number(d.abv_percent) || 0) / 100) * ETHANOL_DENSITY * (Number(d.quantity) || 1);
  }

  let promili = 0;
  if (weight > 0 && grams > 0) {
    promili = Math.max(0, grams / (weight * r) - METABOLISM_RATE * elapsed);
  }
  promili = Math.round(promili * 100) / 100;

  let isIllegal = false;
  let legalMessage = "0.00 ‰ — Дозволено за сите возачи.";
  if (promili > 0.004) {
    if (novice) {
      isIllegal = true;
      legalMessage = `${promili.toFixed(2)} ‰ — Противзаконски за возачи почетници (лимит 0.00 ‰ во Македонија).`;
    } else if (promili <= 0.50) {
      isIllegal = false;
      legalMessage = "До 0.50 ‰ — Дозволено за стандардни возачи (0.00 ‰ за почетници и професионални).";
    } else {
      isIllegal = true;
      legalMessage = `${promili.toFixed(2)} ‰ — Над законскиот лимит (0.50 ‰) во Македонија!`;
    }
  }

  const hrsToSober = promili > 0 ? promili / METABOLISM_RATE : 0;
  const sH = Math.floor(hrsToSober);
  const sM = Math.round((hrsToSober - sH) * 60);
  const effect = EFFECTS.find((e) => promili >= e.min && promili <= e.max) || null;

  return {
    promili,
    pure_alcohol_grams: Math.round(grams * 10) / 10,
    sober_formatted: `${sH} ч. ${sM} мин.`,
    is_illegal: isIllegal,
    legal_message: legalMessage,
    effect,
  };
}

function localFallbackParse(text, drinks, elapsed) {
  const nextDrinks = [...drinks];
  const lower = text.toLowerCase();
  let nextElapsed = elapsed;

  const minMatch = lower.match(/пред\s+(\d+(?:[.,]\d+)?)\s*(?:мин|минута|минути)/);
  const hrMatch = lower.match(/пред\s+(\d+(?:[.,]\d+)?)\s*(?:ч|час|часа|саат|саати)/);
  if (minMatch) nextElapsed = Math.round((Number(minMatch[1].replace(",", ".")) / 60) * 100) / 100;
  else if (hrMatch) nextElapsed = Number(hrMatch[1].replace(",", "."));

  const parts = lower.split(/,|и/).map((s) => s.trim()).filter(Boolean);
  let added = false;

  for (const p of parts) {
    let cat = null;
    let name = "";
    let vol = 330;
    let abv = 5.0;

    if (/скопско|skopsko|златен даб|пиво|beer|лименка|кригла/.test(p)) {
      cat = "beer";
      name = /скопско|skopsko/.test(p) ? "Скопско" : "Пиво";
      vol = 330;
      abv = /скопско|skopsko/.test(p) ? 4.9 : 5.0;
    } else if (/вино|wine|розе|rose|црвено|бело/.test(p)) {
      cat = "wine";
      name = /розе|rose/.test(p) ? "Вино розе" : "Вино";
      vol = 150;
      abv = 12.0;
    } else if (/ракија|rakija|жолта|лозова|мастика|узо|водка|џин|виски|коњак/.test(p)) {
      cat = "liquor";
      name = "Жесток пијалак";
      vol = 50;
      abv = 40.0;
    }

    if (!cat) continue;
    const qMatch = p.match(/^(\d+(?:[.,]\d+)?)\s+/);
    const qty = qMatch ? Number(qMatch[1].replace(",", ".")) : 1;
    const lMatch = p.match(/0[.,](33|5|25|75|1)/);
    const mlMatch = p.match(/(\d{2,4})\s*(?:ml|мл)/);
    if (lMatch) vol = Math.round(Number(lMatch[1].replace(",", ".")) * 1000);
    else if (mlMatch) vol = Number(mlMatch[1]);

    nextDrinks.push({ name, category: cat, quantity: qty, volume_ml: vol, abv_percent: abv, elapsed_hours: nextElapsed });
    added = true;
  }

  if (!added && nextDrinks.length === 0) {
    return {
      drinks: nextDrinks,
      elapsed_hours: nextElapsed,
      missing_fields: ["drink_type"],
      reply: "Напиши што и колку си пиел (на пр. „2 пива Скопско 0,33, 1 чаша вино розе пред 1 саат“).",
    };
  }

  if (nextElapsed === null) {
    return {
      drinks: nextDrinks,
      elapsed_hours: null,
      missing_fields: ["elapsed_hours"],
      reply: "Ги додадов пијалоците. Пред колку време (во часови или минути) почна да пиеш?",
    };
  }

  return {
    drinks: nextDrinks,
    elapsed_hours: nextElapsed,
    missing_fields: [],
    reply: "Ги ажурирав пијалоците и ги пресметав промилите.",
  };
}

const chatCss = `
.ac-box { display:flex; flex-direction:column; gap:14px; }
.ac-bac-card { background:#fff; border:1px solid #d5dde5; border-radius:10px; padding:14px; }
.ac-bac-top { display:flex; justify-content:space-between; align-items:baseline; gap:8px; }
.ac-promili { font-size:1.8rem; font-weight:800; color:#1c2430; }
.ac-meta { font-size:0.82rem; color:#5d6b7a; margin-top:4px; }
.ac-alert { margin-top:10px; padding:10px 12px; border-radius:8px; font-size:0.86rem; font-weight:600; }
.ac-alert.warn { background:#ffebee; color:#b3261e; border:1px solid #ef9a9a; }
.ac-alert.safe { background:#e8f5e9; color:#1e8e4e; border:1px solid #a5d6a7; }
.ac-drinks { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:6px; }
.ac-drinks li { background:#fff; border:1px solid #d5dde5; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; font-size:0.88rem; }
.ac-del { border:0; background:transparent; color:#b3261e; font-weight:700; font-size:1.1rem; cursor:pointer; padding:0 4px; }
.ac-log { max-height:210px; overflow-y:auto; display:flex; flex-direction:column; gap:8px; padding:10px; background:#fff; border:1px solid #d5dde5; border-radius:10px; }
.ac-msg { padding:9px 12px; border-radius:10px; font-size:0.9rem; line-height:1.4; max-width:88%; }
.ac-msg.user { align-self:flex-end; background:#1c2430; color:#fff; }
.ac-msg.bot { align-self:flex-start; background:#eef2f6; color:#1c2430; }
.ac-form { display:flex; gap:8px; }
.ac-form input { flex:1; }
.ac-send { width:auto !important; padding:11px 16px !important; }
.ac-clear { background:transparent !important; color:#5d6b7a !important; border:1px solid #c5ced6 !important; padding:8px 12px !important; font-size:0.82rem !important; width:auto !important; }
`;

export default function AlcoholChatStep({
  profile,
  drinks,
  onDrinksChange,
  elapsedHours,
  onElapsedChange,
  onBacUpdate,
  onContinueToGames,
}) {
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: "bot",
      text: "Напиши што си пиел и колку време поминало (на пр. „2 пива Скопско 0,33, 1 чаша вино розе пред 1 саат“).",
    },
  ]);

  const bac = computeLocalBac(profile, drinks, elapsedHours ?? 0);

  useEffect(() => {
    if (onBacUpdate) onBacUpdate(bac);
  }, [bac.promili, bac.is_illegal, drinks.length, elapsedHours]);

  async function handleSend(e) {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;

    setInputText("");
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setSending(true);

    try {
      const resp = await fetch(`${API_BASE}/api/alcohol-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          profile,
          current_drinks: drinks,
          default_elapsed_hours: elapsedHours,
        }),
      });
      if (!resp.ok) throw new Error("API error");
      const data = await resp.json();
      const nextDrinks = Array.isArray(data.drinks) ? data.drinks : drinks;
      onDrinksChange(nextDrinks);
      if (data.elapsed_hours !== undefined && data.elapsed_hours !== null) {
        onElapsedChange(data.elapsed_hours);
      }
      const nextBac = computeLocalBac(profile, nextDrinks, data.elapsed_hours ?? elapsedHours ?? 0);
      if (onBacUpdate) onBacUpdate(nextBac);
      setMessages((prev) => [...prev, { role: "bot", text: data.reply || "Ажурирано." }]);
    } catch {
      const fb = localFallbackParse(trimmed, drinks, elapsedHours);
      onDrinksChange(fb.drinks);
      if (fb.elapsed_hours !== null && fb.elapsed_hours !== undefined) {
        onElapsedChange(fb.elapsed_hours);
      }
      const nextBac = computeLocalBac(profile, fb.drinks, fb.elapsed_hours ?? elapsedHours ?? 0);
      if (onBacUpdate) onBacUpdate(nextBac);
      setMessages((prev) => [...prev, { role: "bot", text: fb.reply }]);
    } finally {
      setSending(false);
    }
  }

  function removeDrink(idx) {
    const next = drinks.filter((_, i) => i !== idx);
    onDrinksChange(next);
  }

  function clearDrinks() {
    onDrinksChange([]);
    onElapsedChange(null);
  }

  return (
    <div className="ac-box">
      <style>{chatCss}</style>

      <div className="ac-bac-card">
        <div className="ac-bac-top">
          <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>Проценети промили</span>
          <span className="ac-promili">{bac.promili.toFixed(2)} ‰</span>
        </div>
        <div className="ac-meta">
          Чист алкохол: <strong>{bac.pure_alcohol_grams.toFixed(1)} g</strong> · До 0.00 ‰: <strong>{bac.sober_formatted}</strong>
        </div>
        <div className={`ac-alert ${bac.is_illegal ? "warn" : "safe"}`}>
          {bac.legal_message}
        </div>
      </div>

      {drinks.length > 0 && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Евидентирани пијалоци</span>
            <button type="button" className="ac-clear" onClick={clearDrinks}>Исчисти</button>
          </div>
          <ul className="ac-drinks">
            {drinks.map((d, i) => (
              <li key={i}>
                <span>
                  <strong>{d.quantity}×</strong> {d.name} ({d.volume_ml} ml, {d.abv_percent}%)
                </span>
                <button type="button" className="ac-del" onClick={() => removeDrink(i)} title="Избриши">×</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ac-log" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`ac-msg ${m.role}`}>{m.text}</div>
        ))}
      </div>

      <form className="ac-form" onSubmit={handleSend}>
        <input
          type="text"
          placeholder="На пр. 2 пива Скопско 0,33, 1 чаша вино розе..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={sending}
        />
        <button type="submit" className="ac-send" disabled={sending}>
          {sending ? "..." : "Прати"}
        </button>
      </form>

      {onContinueToGames && (
        <button type="button" onClick={onContinueToGames}>
          Продолжи кон игрите
        </button>
      )}
    </div>
  );
}
