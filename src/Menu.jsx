import { Shell } from "./ui";

const css = `
.mn-list { display:flex; flex-direction:column; gap:12px; }
.mn-btn { display:grid; grid-template-columns:48px 1fr auto; gap:14px; align-items:center; width:100%; text-align:left;
  font:inherit; padding:18px 16px; border-radius:16px; border:1px solid var(--stroke); background:var(--surface); color:var(--ink);
  cursor:pointer; min-height:0; transition:background .15s, border-color .15s; }
.mn-btn::after { content:"→"; color:var(--faint); font-size:1.1rem; }
.mn-btn:hover { background:var(--surface-2); }
.mn-btn.main { border-color:var(--accent-line); background:linear-gradient(180deg, var(--accent-soft), transparent 140%), var(--surface); }
.mn-btn.main::after { color:var(--accent); }
.mn-btn:focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
.mn-icon { width:48px; height:48px; border-radius:12px; display:grid; place-items:center; font-size:1.35rem;
  background:var(--surface-2); border:1px solid var(--stroke); color:var(--ink); }
.mn-btn.main .mn-icon { color:var(--accent); }
.mn-btn strong { display:block; font-size:1.08rem; font-weight:700; }
.mn-btn small { display:block; margin-top:3px; font-size:.84rem; color:var(--muted); line-height:1.4; }
.mn-done { display:inline-block; margin-left:8px; font-size:.72rem; font-weight:700; padding:2px 8px; border-radius:999px;
  background:var(--surface-2); color:var(--muted); border:1px solid var(--stroke); vertical-align:middle; }
`;

export default function Menu({ calcUsed, promili, onCalculator, onGames, onTaxi, onBack }) {
    return (
        <Shell
            actions={
                <button type="button" className="sd-link" onClick={onBack}>
                    Профил
                </button>
            }
        >
            <style>{css}</style>
            <h1>Што сакаш да направиш?</h1>
            <p className="sd-lead">Препорачано: прво калкулаторот, па игрите.</p>

            <div className="mn-list">
                <button type="button" className="mn-btn main" autoFocus onClick={onCalculator}>
                    <span className="mn-icon" aria-hidden="true">‰</span>
                    <span>
                        <strong>
                            Калкулатор
                            {calcUsed && <span className="mn-done">{promili.toFixed(2)} ‰</span>}
                        </strong>
                        <small>Кажи му на SafeDrive што пиеше и пресметај ги промилите.</small>
                    </span>
                </button>

                <button type="button" className="mn-btn" onClick={onGames}>
                    <span className="mn-icon" aria-hidden="true">▶</span>
                    <span>
                        <strong>Игри</strong>
                        <small>4 кратки тестови за реакција, меморија, следење и сопирање.</small>
                    </span>
                </button>

                <button type="button" className="mn-btn" onClick={onTaxi}>
                    <span className="mn-icon" aria-hidden="true">🚕</span>
                    <span>
                        <strong>Такси</strong>
                        <small>Телефони на такси службите во твојот град.</small>
                    </span>
                </button>
            </div>
        </Shell>
    );
}
