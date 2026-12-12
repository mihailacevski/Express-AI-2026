import { useState } from "react";
import { Shell } from "./ui";
import TAXIS from "./data/taxis.json";

// Скопје прво, потоа азбучно
const CITIES = [...new Set(TAXIS.flatMap((t) => t.cities))].sort((a, b) =>
    a === "Скопје" ? -1 : b === "Скопје" ? 1 : a.localeCompare(b, "mk"),
);

function formatPhone(p) {
    // 046283666 -> 046 283 666; кратките броеви (15152) остануваат исти
    return /^0\d{8}$/.test(p) ? `${p.slice(0, 3)} ${p.slice(3, 6)} ${p.slice(6)}` : p;
}

async function copyText(text) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        /* резервен начин подолу */
    }
    try {
        const el = document.createElement("textarea");
        el.value = text;
        el.setAttribute("readonly", "");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(el);
        return ok;
    } catch {
        return false;
    }
}

const css = `
.tx-select { width:100%; font:inherit; font-size:1rem; font-weight:600; padding:14px 16px; border:1px solid var(--stroke); border-radius:12px;
  background:var(--surface); color:var(--ink); }
.tx-select option { background:var(--surface); color:var(--ink); }
.tx-select:focus-visible { outline:none; border-color:var(--accent-line); box-shadow:0 0 0 3px var(--accent-soft); }
.tx-count { margin:18px 0 10px; color:var(--muted); font-size:.72rem; font-weight:700; text-transform:uppercase; letter-spacing:.1em; }
.tx-list { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:10px; }
.tx-item { background:var(--surface); border:1px solid var(--stroke); border-radius:16px; padding:14px 16px; }
.tx-name { font-weight:700; font-size:1rem; margin:0 0 10px; color:var(--ink); }
.tx-phones { display:flex; flex-wrap:wrap; gap:8px; }
.tx-phone { font:inherit; font-weight:700; font-size:1.02rem; letter-spacing:.02em; padding:9px 14px; border-radius:10px;
  border:1px solid var(--stroke-2); background:var(--surface-2); color:var(--ink); cursor:pointer; min-height:0;
  display:inline-flex; align-items:center; gap:8px; }
.tx-phone:hover { border-color:var(--accent-line); }
.tx-phone.copied { background:var(--ok-soft); border-color:var(--ok); color:var(--ink); }
.tx-phone small { font-size:.72rem; font-weight:600; color:var(--muted); }
.tx-apps { display:flex; flex-wrap:wrap; gap:8px; font-size:.86rem; align-items:center; }
.tx-apps a { color:var(--ink); font-weight:600; padding:7px 12px; border:1px solid var(--stroke-2); border-radius:999px; text-decoration:none; background:var(--surface-2); }
.tx-none { color:var(--muted); font-size:.86rem; margin:0; }
.tx-hint { margin:12px 0 0; font-size:.82rem; color:var(--muted); text-align:center; }
.tx-back { margin-top:18px; }
.tx-toast { position:fixed; left:50%; bottom:22px; transform:translateX(-50%); background:var(--primary); border:0; color:var(--primary-ink); padding:10px 16px;
  border-radius:999px; font-weight:700; font-size:.9rem; box-shadow:0 8px 20px rgba(0,0,0,.3); z-index:30; }
`;

export default function Taxi({ onBack }) {
    const [city, setCity] = useState("");
    const [copied, setCopied] = useState(null);
    const [toast, setToast] = useState("");

    const taxis = city ? TAXIS.filter((t) => t.cities.includes(city)) : [];

    async function handleCopy(phone) {
        const ok = await copyText(phone);
        setCopied(ok ? phone : null);
        setToast(ok ? `Бројот ${formatPhone(phone)} е копиран` : `Не успеав да копирам. Бројот е ${formatPhone(phone)}`);
        setTimeout(() => setToast(""), 2200);
        setTimeout(() => setCopied(null), 2200);
    }

    return (
        <Shell>
            <style>{css}</style>
            <h1>Такси</h1>
            <p className="sd-lead">Избери град. Притисни на бројот за да го копираш, па внеси го во апликацијата за телефон.</p>

            <label htmlFor="tx-city" className="sd-label" style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
                Град
            </label>
            <select id="tx-city" className="tx-select" value={city} onChange={(e) => setCity(e.target.value)}>
                <option value="">Избери град</option>
                {CITIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                ))}
            </select>

            {city && (
                <>
                    <p className="tx-count">{taxis.length} такси служби во {city}</p>
                    <ul className="tx-list">
                        {taxis.map((t) => (
                            <li key={t.id} className="tx-item">
                                <p className="tx-name">{t.name}</p>
                                {t.phones?.length ? (
                                    <div className="tx-phones">
                                        {t.phones.map((p) => (
                                            <button
                                                key={p}
                                                type="button"
                                                className={`tx-phone ${copied === p ? "copied" : ""}`}
                                                onClick={() => handleCopy(p)}
                                                aria-label={`Копирај го бројот ${formatPhone(p)} од ${t.name}`}
                                            >
                                                {formatPhone(p)}
                                                <small>{copied === p ? "✓ копирано" : "копирај"}</small>
                                            </button>
                                        ))}
                                    </div>
                                ) : t.apps ? (
                                    <div className="tx-apps">
                                        <span className="tx-none">Само преку апликација:</span>
                                        {t.apps.google_play && (
                                            <a href={t.apps.google_play} target="_blank" rel="noopener noreferrer">Google Play</a>
                                        )}
                                        {t.apps.app_store && (
                                            <a href={t.apps.app_store} target="_blank" rel="noopener noreferrer">App Store</a>
                                        )}
                                    </div>
                                ) : (
                                    <p className="tx-none">Нема внесен телефонски број.</p>
                                )}
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <button type="button" className="sd-btn ghost tx-back" onClick={onBack}>
                Назад
            </button>

            {toast && <div className="tx-toast" role="status">{toast}</div>}
        </Shell>
    );
}
