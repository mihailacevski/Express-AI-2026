import { useEffect, useRef, useState } from "react";

import { API_BASE } from "./api";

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

  const defaultElapsed = elapsed;
  const list = drinks || [];
  const hasIndividual = list.some((d) => d.elapsed_hours !== null && d.elapsed_hours !== undefined);

  let grams = 0;
  let promili = 0;
  for (const d of list) {
    const g = (Number(d.volume_ml) || 0) * ((Number(d.abv_percent) || 0) / 100) * ETHANOL_DENSITY * (Number(d.quantity) || 1);
    grams += g;
    if (hasIndividual && weight > 0) {
      const el = d.elapsed_hours !== null && d.elapsed_hours !== undefined
        ? Math.max(0, Number(d.elapsed_hours) || 0)
        : defaultElapsed;
      promili += Math.max(0, g / (weight * r) - METABOLISM_RATE * el);
    }
  }
  if (!hasIndividual && weight > 0 && grams > 0) {
    promili = Math.max(0, grams / (weight * r) - METABOLISM_RATE * defaultElapsed);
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

  const parts = lower.replace(/(\d),(\d)/g, "$1.$2").split(/,|\s+и\s+/).map((s) => s.trim()).filter(Boolean);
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
    const lMatch = p.match(/(?:^|\D)0[.,](33|5|25|75|1)(?!\d)/);
    const mlMatch = p.match(/(\d{2,4})\s*(?:ml|мл)/);
    if (lMatch) vol = Math.round(Number("0." + lMatch[1]) * 1000);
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


const GREETING = "Здраво, јас сум SafeDrive! Кажи ми колку си се напил и пред колку време.";
export const INITIAL_MESSAGES = [{ role: "bot", text: GREETING }];
const NOTHING = "Не пиев ништо";
const QUICK_REPLIES = [NOTHING, "2 Скопско 0,5 пред 1 саат", "1 Маргарита пред 30 мин", "3 Тиквешка Жолта пред 2 саати"];
const GAUGE_MAX = 1.5; // ‰ на крајот од скалата

const chatCss = `
.ac-box { display:flex; flex-direction:column; gap:14px; color:var(--ink); }
.ac-dock { position:sticky; bottom:0; z-index:2; background:var(--surface); border:1px solid var(--stroke); border-radius:18px; padding:16px;
  margin:4px 0 0; box-shadow:0 -14px 30px var(--bg); transition:background .3s, border-color .3s; }
.ac-dock.danger { background:var(--bad-soft); border-color:var(--bad-line); box-shadow:0 -14px 30px var(--bg), 0 0 30px rgba(229,83,75,.12); }
.ac-dock-sub { font-weight:500; color:var(--muted); font-size:.8rem; }
.ac-dock .ac-alert { margin-top:10px; padding:8px 11px; font-size:.8rem; }
.ac-dock .ac-continue { margin-top:12px; padding:14px; }
.ac-dock .ac-continue-hint { margin:8px 0 0; }
.ac-bac-top { display:flex; justify-content:space-between; align-items:flex-end; gap:8px; }
.ac-bac-label { font-weight:500; font-size:.84rem; color:var(--muted); }
.ac-promili { font-family:var(--serif); font-size:2.2rem; font-weight:700; line-height:1; color:var(--ink); transition:color .3s; }
.ac-gauge { position:relative; height:4px; border-radius:4px; margin:14px 0 6px; background:var(--stroke-2); }
.ac-gauge-fill { position:absolute; left:0; top:0; bottom:0; border-radius:4px; transition:width .6s cubic-bezier(.2,.8,.2,1), background .3s; }
.ac-gauge-needle { position:absolute; top:-5px; width:2px; height:14px; margin-left:-1px; border-radius:2px; background:var(--ink);
  transition:left .6s cubic-bezier(.2,.8,.2,1); opacity:0; }
.ac-gauge-limit { position:absolute; top:-5px; bottom:-5px; width:2px; background:var(--ink); z-index:1; }
.ac-gauge-scale { display:flex; justify-content:space-between; font-size:.72rem; color:var(--muted); }
.ac-meta { font-size:0.84rem; color:var(--muted); margin-top:8px; }
.ac-alert { margin-top:10px; padding:9px 12px; border-radius:10px; font-size:0.86rem; font-weight:600; }
.ac-alert.warn { background:transparent; color:var(--bad); border:1px solid var(--bad-line); }
.ac-alert.safe { background:var(--surface-2); color:var(--muted); border:1px solid var(--stroke); }
.ac-drinks-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; }
.ac-drinks { list-style:none; margin:0; padding:4px 14px; display:flex; flex-direction:column; background:var(--surface); border:1px solid var(--stroke); border-radius:16px; }
.ac-drinks li { padding:10px 0; display:flex; justify-content:space-between; align-items:center; font-size:0.9rem; border-bottom:1px solid var(--stroke); }
.ac-drinks li:last-child { border-bottom:0; }
.ac-est { color:var(--muted); font-size:.78rem; }
.ac-db { margin-left:6px; font-size:.66rem; font-weight:700; color:var(--muted); background:var(--surface-2); border:1px solid var(--stroke); padding:1px 6px; border-radius:6px; vertical-align:middle; }
.ac-del { border:0; background:transparent; color:var(--faint); font-weight:700; font-size:1.2rem; cursor:pointer; padding:0 4px; min-height:0; }
.ac-del:hover { color:var(--bad); }
.ac-clear { background:var(--surface); color:var(--muted); border:1px solid var(--stroke); border-radius:10px; padding:6px 11px; font:inherit; font-size:0.8rem; cursor:pointer; min-height:0; }
.ac-log { overflow-y:auto; display:flex; flex-direction:column; gap:10px; padding:4px 0; background:transparent; scroll-behavior:smooth; height:min(300px, 42vh); }
.ac-msg { padding:11px 14px; border-radius:16px; font-size:0.93rem; line-height:1.45; max-width:86%; white-space:pre-wrap; }
.ac-msg.user { align-self:flex-end; background:var(--surface-2); color:var(--ink); border:1px solid var(--stroke-2); border-bottom-right-radius:6px; font-weight:500; }
.ac-msg.bot { align-self:flex-start; background:transparent; color:var(--ink); border:1px solid var(--stroke); border-bottom-left-radius:6px; }
.ac-who { display:block; font-size:.66rem; font-weight:800; color:var(--accent); margin-bottom:3px; letter-spacing:.1em; }
.ac-typing { display:inline-flex; gap:4px; padding:4px 0; }
.ac-typing i { width:7px; height:7px; border-radius:50%; background:var(--muted); animation:ac-dot 1s infinite ease-in-out; }
.ac-typing i:nth-child(2) { animation-delay:.15s; } .ac-typing i:nth-child(3) { animation-delay:.3s; }
@keyframes ac-dot { 0%,80%,100% { opacity:.3; transform:translateY(0); } 40% { opacity:1; transform:translateY(-3px); } }
.ac-quick { display:flex; flex-wrap:wrap; gap:8px; }
.ac-quick button { font:inherit; font-size:.84rem; font-weight:500; padding:8px 13px; border-radius:999px; border:1px solid var(--stroke);
  background:var(--surface); color:var(--ink); cursor:pointer; min-height:0; }
.ac-quick button:disabled { opacity:.5; cursor:not-allowed; }
.ac-sizes { display:grid; grid-template-columns:repeat(auto-fit,minmax(120px,1fr)); gap:8px; margin-top:-4px; }
.ac-sizes button { font:inherit; font-size:.9rem; font-weight:700; padding:12px 10px; border-radius:12px; border:1px solid var(--accent-line);
  background:var(--accent-soft); color:var(--ink); cursor:pointer; min-height:0; }
.ac-sizes button:hover, .ac-quick button:hover:not(:disabled) { background:var(--surface-2); }
.ac-form { display:flex; gap:8px; padding:6px; background:var(--surface); border:1px solid var(--stroke); border-radius:16px; }
.ac-form:focus-within { border-color:var(--accent-line); }
.ac-form input { flex:1; min-width:0; font:inherit; padding:10px 10px; border:0; background:transparent; color:var(--ink); outline:none; }
.ac-form input::placeholder { color:var(--faint); }
.ac-send { font:inherit; font-weight:700; border:0; border-radius:12px; background:var(--accent); color:#1b1b1b; padding:0 18px; cursor:pointer; min-height:44px; }
.ac-send:disabled { opacity:.45; }
.ac-continue-hint { margin:-4px 0 0; text-align:center; font-size:.8rem; color:var(--faint); }
`;

function levelColor(promili, limit) {
  if (promili <= 0.004) return "#f3f1ed";
  if (promili <= limit) return "#e2a64e";
  return "#e5534b";
}

export default function AlcoholChatStep({
  profile,
  drinks,
  onDrinksChange,
  elapsedHours,
  onElapsedChange,
  onBacUpdate,
  onContinueToGames,
  onIllegal,
  messages: controlledMessages,
  onMessagesChange,
}) {
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [localMessages, setLocalMessages] = useState(INITIAL_MESSAGES);
  // Ако App ги чува пораките, разговорот останува и кога ќе се вратиш во менито
  const messages = controlledMessages ?? localMessages;
  const setMessages = onMessagesChange ?? setLocalMessages;
  const logRef = useRef(null);

  const bac = computeLocalBac(profile, drinks, elapsedHours ?? 0);
  const novice = Boolean(profile?.novice || profile?.licence === "under2");
  const limit = novice ? 0 : 0.5;
  const hasAnswered = messages.some((m) => m.role === "user");
  const lastMsg = messages[messages.length - 1];
  const lastOptions = lastMsg?.role === "bot" && Array.isArray(lastMsg.options) ? lastMsg.options : [];
  const needlePct = Math.min(100, (bac.promili / GAUGE_MAX) * 100);

  useEffect(() => {
    if (onBacUpdate) onBacUpdate(bac);
  }, [bac.promili, bac.is_illegal, drinks.length, elapsedHours]);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  // По секој одговор: ако промилите се над законскиот лимит, App го отвора popup-от
  function checkIllegal(nextDrinks, nextElapsed) {
    if (!onIllegal) return;
    const next = computeLocalBac(profile, nextDrinks, nextElapsed ?? 0);
    if (next.is_illegal) onIllegal(next);
  }

  function addBot(text, options = []) {
    setMessages((prev) => [...prev, { role: "bot", text, options }]);
  }

  async function sendText(raw) {
    const trimmed = raw.trim();
    if (!trimmed || sending) return;

    setInputText("");
    const history = messages.slice(-8);
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);

    if (trimmed === NOTHING) {
      onDrinksChange([]);
      onElapsedChange(0);
      addBot("Одлично, тоа е 0.00 ‰. Сега да видиме како стојат реакциите и концентрацијата. Притисни „Продолжи кон тестовите“.");
      return;
    }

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
          history,
        }),
      });
      if (!resp.ok) throw new Error("API error");
      const data = await resp.json();
      const nextDrinks = Array.isArray(data.drinks) ? data.drinks : drinks;
      onDrinksChange(nextDrinks);
      let nextElapsed = elapsedHours;
      if (data.elapsed_hours !== undefined && data.elapsed_hours !== null) {
        onElapsedChange(data.elapsed_hours);
        nextElapsed = data.elapsed_hours;
      }
      addBot(data.reply || "Ажурирано.", Array.isArray(data.options) ? data.options : []);
      checkIllegal(nextDrinks, nextElapsed);
    } catch {
      const fb = localFallbackParse(trimmed, drinks, elapsedHours);
      onDrinksChange(fb.drinks);
      let nextElapsed = elapsedHours;
      if (fb.elapsed_hours !== null && fb.elapsed_hours !== undefined) {
        onElapsedChange(fb.elapsed_hours);
        nextElapsed = fb.elapsed_hours;
      }
      addBot(fb.reply);
      checkIllegal(fb.drinks, nextElapsed);
    } finally {
      setSending(false);
    }
  }

  function handleSend(e) {
    e.preventDefault();
    sendText(inputText);
  }

  function removeDrink(idx) {
    onDrinksChange(drinks.filter((_, i) => i !== idx));
  }

  function clearDrinks() {
    onDrinksChange([]);
    onElapsedChange(null);
  }

  return (
    <div className="ac-box">
      <style>{chatCss}</style>

      <div className="ac-log" ref={logRef} aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`ac-msg ${m.role}`}>
            {m.role === "bot" && <span className="ac-who">SAFEDRIVE</span>}
            {m.text}
          </div>
        ))}
        {sending && (
          <div className="ac-msg bot" aria-label="SafeDrive пишува">
            <span className="ac-who">SAFEDRIVE</span>
            <span className="ac-typing"><i /><i /><i /></span>
          </div>
        )}
      </div>

      {!sending && lastOptions.length > 0 && (
        <div className="ac-sizes" role="group" aria-label="Избери големина">
          {lastOptions.map((o) => (
            <button key={`${o.ml}-${o.label}`} type="button" onClick={() => sendText(o.reply)}>
              {o.label}
            </button>
          ))}
        </div>
      )}

      {!hasAnswered && (
        <div className="ac-quick" aria-label="Брзи одговори">
          {QUICK_REPLIES.map((q) => (
            <button key={q} type="button" disabled={sending} onClick={() => sendText(q)}>{q}</button>
          ))}
        </div>
      )}

      <form className="ac-form" onSubmit={handleSend}>
        <input
          type="text"
          placeholder="Напиши со свои зборови..."
          aria-label="Порака до SafeDrive"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={sending}
        />
        <button type="submit" className="ac-send" disabled={sending || !inputText.trim()}>
          Прати
        </button>
      </form>

      {drinks.length > 0 && (
        <div>
          <div className="ac-drinks-head">
            <span style={{ fontSize: "0.85rem", fontWeight: 700 }}>Што запиша SafeDrive</span>
            <button type="button" className="ac-clear" onClick={clearDrinks}>Исчисти</button>
          </div>
          <ul className="ac-drinks">
            {drinks.map((d, i) => (
              <li key={i}>
                <span>
                  <strong>{d.quantity}×</strong> {d.name}
                  {d.from_db && <span className="ac-db" title="Пронајдено во базата на пијалоци">✓ база</span>}
                  <br />
                  <span className="ac-est">
                    {d.category === "cocktail" && Array.isArray(d.ingredients)
                      ? d.ingredients.join(" + ")
                      : `${d.volume_ml} ml, ${d.abv_percent}%${d.is_estimated ? " (стандардна чаша)" : ""}`}
                    {d.elapsed_hours !== null && d.elapsed_hours !== undefined && ` · пред ${d.elapsed_hours} ч.`}
                  </span>
                </span>
                <button type="button" className="ac-del" onClick={() => removeDrink(i)} aria-label={`Избриши ${d.name}`}>×</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Промилите се секогаш видливи на дното, без скролање нагоре */}
      <div className={`ac-dock ${bac.is_illegal ? "danger" : ""}`} aria-live="polite">
        <div className="ac-bac-top">
          <span className="ac-bac-label">
            Проценети промили
            {drinks.length > 0 && <span className="ac-dock-sub"> · до 0.00 ‰: {bac.sober_formatted}</span>}
          </span>
          <span className="ac-promili" style={{ color: levelColor(bac.promili, limit) }}>
            {bac.promili.toFixed(2)} ‰
          </span>
        </div>
        <div className="ac-gauge" aria-hidden="true">
          {limit > 0 && <span className="ac-gauge-limit" style={{ left: `${(limit / GAUGE_MAX) * 100}%` }} />}
          <span className="ac-gauge-fill" style={{ width: `${needlePct}%`, background: levelColor(bac.promili, limit) === "#f3f1ed" ? "var(--muted)" : levelColor(bac.promili, limit) }} />
        </div>
        <div className="ac-gauge-scale" aria-hidden="true">
          <span>0.0</span>
          <span>{limit > 0 ? "лимит 0.5" : ""}</span>
          <span>1.0</span>
          <span>1.5+ ‰</span>
        </div>
        {hasAnswered && (
          <div className={`ac-alert ${bac.is_illegal ? "warn" : "safe"}`}>{bac.legal_message}</div>
        )}
        {onContinueToGames && (
          <>
            <button type="button" className="sd-btn yellow ac-continue" disabled={!hasAnswered || sending} onClick={onContinueToGames}>
              Продолжи кон тестовите
            </button>
            {!hasAnswered && (
              <p className="ac-continue-hint">Прво одговори на SafeDrive или избери „{NOTHING}“.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
