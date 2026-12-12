/*
  Заеднички изглед за сите екрани: бренд, лента со чекори и картичка.
  Темна тема: речиси црна позадина, сиви картички, серифни наслови, корал акцент.
*/

export const STEPS = ["Профил", "Алкохол", "Тестови", "Извештај"];

export function Logo() {
    return (
        <span className="sd-logo">
            <svg className="sd-logo-mark" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 16a8 8 0 1 1 16 0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M12 16l4-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            SafeDrive
        </span>
    );
}

export function Stepper({ current }) {
    return (
        <ol className="sd-steps" aria-label="Чекори на проверката">
            {STEPS.map((label, i) => {
                const state = i < current ? "done" : i === current ? "now" : "next";
                return (
                    <li key={label} className={`sd-step ${state}`} aria-current={state === "now" ? "step" : undefined}>
                        <span className="sd-step-dot">{state === "done" ? "✓" : i + 1}</span>
                        <span className="sd-step-label">{label}</span>
                    </li>
                );
            })}
        </ol>
    );
}

export function Shell({ step = null, children, actions = null }) {
    return (
        <div className="sd-page">
            <header className="sd-top">
                <div className="sd-top-row">
                    <Logo />
                    {actions}
                </div>
                {step !== null && <Stepper current={step} />}
            </header>
            <main className="sd-card">{children}</main>
        </div>
    );
}

export const sdCss = `
.sd-page, .sd-modal-bg {
  --bg:#1b1b1b; --surface:#232323; --surface-2:#2b2b2b; --stroke:#333333; --stroke-2:#3d3d3d;
  --ink:#f3f1ed; --muted:#a29e98; --faint:#77736e;
  --accent:#d97a4e; --accent-soft:rgba(217,122,78,.12); --accent-line:rgba(217,122,78,.55);
  --ok:#5fb37f; --ok-soft:rgba(95,179,127,.1); --warn:#e2a64e; --warn-soft:rgba(226,166,78,.1);
  --bad:#e5534b; --bad-soft:#2a1617; --bad-line:#6a2b2a;
  --primary:#f5f3ef; --primary-ink:#1b1b1b;
  --serif:"Iowan Old Style","Source Serif 4","Noto Serif",Georgia,"Times New Roman",serif;
  --sans:"Inter","Segoe UI",system-ui,-apple-system,Roboto,sans-serif;
  /* стари имиња што ги користат другите екрани */
  --asphalt:var(--bg); --paper:var(--surface); --line:var(--accent); --border:var(--stroke);
  --btn:var(--surface); --btn-border:var(--stroke); --btn-hover:var(--surface-2); --field:var(--surface);
}
.sd-page { min-height:100vh; min-height:100dvh; width:100%; background:var(--bg); color:var(--ink);
  font-family:var(--sans); text-align:left;
  display:flex; flex-direction:column; align-items:center; padding:22px 18px 32px; }
.sd-page *, .sd-page *::before, .sd-page *::after { box-sizing:border-box; }
.sd-top { width:100%; max-width:520px; margin-bottom:18px; }
.sd-top-row { display:flex; justify-content:space-between; align-items:center; gap:10px; min-height:44px; }
.sd-logo { display:inline-flex; align-items:center; gap:9px; color:var(--ink); font-family:var(--serif); font-weight:700; font-size:1.25rem; }
.sd-logo-mark { width:22px; height:22px; color:var(--accent); }
.sd-link { background:var(--surface); border:1px solid var(--stroke); color:var(--ink); border-radius:12px;
  padding:10px 14px; font:inherit; font-size:.85rem; font-weight:600; cursor:pointer; min-height:44px; }
.sd-link:hover { background:var(--surface-2); }

.sd-steps { list-style:none; margin:16px 0 0; padding:0; display:grid; grid-template-columns:repeat(4,1fr); gap:6px; }
.sd-step { display:flex; flex-direction:column; gap:7px; color:var(--faint); font-size:.74rem; font-weight:600; }
.sd-step::before { content:""; height:3px; border-radius:3px; background:var(--stroke-2); }
.sd-step.done::before { background:var(--muted); }
.sd-step.now::before { background:var(--accent); }
.sd-step-dot { display:none; }
.sd-step.now { color:var(--ink); }
.sd-step.done { color:var(--muted); }

.sd-card { width:100%; max-width:520px; background:transparent; padding:6px 0 24px; color:var(--ink); }
.sd-card h1 { margin:6px 0 10px; font-family:var(--serif); font-size:2rem; line-height:1.15; font-weight:700; color:var(--ink); letter-spacing:-.4px; }
.sd-card h2 { margin:0 0 6px; font-size:1.05rem; font-weight:700; color:var(--ink); letter-spacing:0; font-family:var(--sans); }
.sd-lead { margin:0 0 22px; color:var(--muted); line-height:1.55; font-size:.97rem; }
.sd-eyebrow { margin:0 0 8px; color:var(--muted); font-weight:700; font-size:.72rem; text-transform:uppercase; letter-spacing:.1em; }

.sd-btn { display:block; width:100%; font:inherit; font-weight:700; font-size:1rem; padding:16px; border:1px solid var(--primary); border-radius:14px;
  background:var(--primary); color:var(--primary-ink); cursor:pointer; transition:background .15s, border-color .15s; }
.sd-btn:hover:not(:disabled) { background:#ffffff; }
.sd-btn:disabled { opacity:.4; cursor:not-allowed; }
.sd-btn.yellow { background:var(--primary); color:var(--primary-ink); border-color:var(--primary); }
.sd-btn.ghost { background:var(--surface); color:var(--ink); border:1px solid var(--stroke); }
.sd-btn.ghost:hover:not(:disabled) { background:var(--surface-2); }
.sd-btn:focus-visible, .sd-chip:focus-visible, .sd-link:focus-visible, .sd-textlink:focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
.sd-textlink { background:none; border:0; padding:6px 0; min-height:0; font:inherit; font-size:.88rem; color:var(--muted);
  text-decoration:underline; text-underline-offset:3px; cursor:pointer; }
.sd-row { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.sd-stack { display:flex; flex-direction:column; gap:10px; }

.sd-field { margin-bottom:20px; }
.sd-field > label, .sd-field > .sd-label { display:block; font-weight:600; margin-bottom:8px; font-size:.86rem; color:var(--ink); }
.sd-hint { font-weight:500; color:var(--muted); font-size:.8rem; }
.sd-input { width:100%; font:inherit; font-weight:600; padding:14px 16px; border:1px solid var(--stroke); border-radius:12px; background:var(--surface); color:var(--ink); }
.sd-input::placeholder { color:var(--faint); font-weight:500; }
.sd-input:focus-visible { outline:none; border-color:var(--accent-line); box-shadow:0 0 0 3px var(--accent-soft); }
.sd-input[aria-invalid="true"], .sd-chips[aria-invalid="true"] .sd-chip { border-color:var(--bad); }
.sd-error { margin:6px 0 0; color:var(--bad); font-size:.84rem; }
.sd-chips { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.sd-chip { font:inherit; text-align:left; padding:14px; border:1px solid var(--stroke); border-radius:12px; background:var(--surface);
  color:var(--ink); cursor:pointer; min-height:0; display:flex; flex-direction:column; gap:3px; font-weight:700; }
.sd-chip small { font-weight:500; color:var(--muted); font-size:.78rem; line-height:1.35; }
.sd-chip[aria-pressed="true"] { border-color:var(--accent-line); background:var(--accent-soft); color:var(--ink); }
.sd-chip[aria-pressed="true"] small { color:#c9c4bd; }

.sd-disclaimer { margin:16px 0 0; font-size:.78rem; color:var(--faint); line-height:1.5; text-align:center; }
.sd-badge { display:inline-flex; align-items:center; gap:7px; padding:6px 11px; border-radius:999px; background:var(--surface);
  border:1px solid var(--stroke); font-size:.78rem; font-weight:600; color:var(--muted); }
.sd-badge::before { content:"✓"; color:var(--muted); font-size:.75rem; }

.sd-modal-bg { position:fixed; inset:0; background:rgba(0,0,0,.72); display:grid; place-items:center; padding:18px; z-index:20;
  font-family:var(--sans); text-align:left; }
.sd-modal { background:var(--bg); color:var(--ink); border:1px solid var(--stroke); border-radius:20px; padding:26px 22px; width:100%; max-width:420px;
  box-shadow:0 24px 60px rgba(0,0,0,.5); }
.sd-modal h2 { margin:0 0 8px; font-family:var(--serif); font-size:1.6rem; font-weight:700; color:var(--ink); }
.sd-modal p { margin:0 0 18px; line-height:1.55; color:var(--muted); }
.sd-modal ul { margin:0 0 20px; padding-left:20px; color:var(--ink); line-height:1.6; }
.sd-modal .sd-faint { margin:16px 0 0; text-align:center; color:var(--faint); font-size:.85rem; }
.sd-modal.danger { border-top:3px solid var(--bad); text-align:center; }
.sd-modal.danger h2 { font-size:2rem; }
.sd-pill { display:inline-flex; align-items:center; gap:6px; padding:4px 11px; border-radius:999px; border:1px solid var(--bad-line);
  background:var(--bad-soft); color:var(--bad); font-size:.7rem; font-weight:800; letter-spacing:.1em; margin-bottom:16px; }
.sd-pill::before { content:""; width:6px; height:6px; border-radius:50%; background:var(--bad); }
.sd-alarm { width:92px; height:92px; margin:0 auto 18px; border-radius:50%; display:grid; place-items:center;
  border:2px solid var(--bad); background:var(--bad-soft); color:var(--bad); font-size:2.2rem;
  box-shadow:0 0 0 10px rgba(229,83,75,.08), 0 0 40px rgba(229,83,75,.25); }
.sd-dangercard { text-align:left; background:var(--bad-soft); border:1px solid var(--bad-line); border-radius:16px; padding:16px; margin:0 0 18px; }
.sd-dangercard .lbl { color:var(--muted); font-size:.8rem; }
.sd-dangercard .big { font-family:var(--serif); font-size:2.6rem; font-weight:700; color:var(--bad); line-height:1.1; margin:4px 0 6px; }
.sd-dangercard .sub { color:var(--ink); font-size:.86rem; }
.sd-warnbox { background:var(--bad-soft); border:1px solid var(--bad-line); color:#f2b1ab; border-radius:12px; padding:12px 14px;
  margin-bottom:16px; font-weight:600; font-size:.9rem; line-height:1.45; }
`;
