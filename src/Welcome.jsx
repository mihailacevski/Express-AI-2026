import { Logo } from "./ui";

/* Брзинометар: лак од лево (180°) до десно (0°), црвена зона на крајот */
const CX = 150;
const CY = 150;
const R = 108;

function polar(angleDeg, radius) {
    const a = (angleDeg * Math.PI) / 180;
    return [CX + radius * Math.cos(a), CY - radius * Math.sin(a)];
}

const TICKS = Array.from({ length: 25 }, (_, i) => {
    const angle = 180 - i * 7.5;
    const major = i % 4 === 0;
    const [x1, y1] = polar(angle, major ? 120 : 124);
    const [x2, y2] = polar(angle, 136);
    return { x1, y1, x2, y2, major, red: angle <= 30 };
});

const [RX, RY] = polar(27, R);

const STEPS = [
    { title: "Профил", sub: "Тежина и дозвола" },
    { title: "Промили", sub: "Што пиеше" },
    { title: "4 игри", sub: "Реакција и фокус" },
];

const css = `
.wl { min-height:100vh; min-height:100dvh; display:flex; flex-direction:column; align-items:center; padding:34px 22px 26px; text-align:center; }
.wl-inner { width:100%; max-width:440px; display:flex; flex-direction:column; align-items:center; flex:1; }
.wl-gauge { position:relative; width:100%; max-width:320px; margin:26px 0 18px; }
.wl-gauge::before { content:""; position:absolute; left:50%; top:62%; width:220px; height:180px; transform:translate(-50%,-50%);
  background:radial-gradient(closest-side, rgba(217,122,78,.16), transparent); pointer-events:none; }
.wl-gauge svg { position:relative; width:100%; height:auto; display:block; overflow:visible; }
.wl-needle { transform-origin:${CX}px ${CY}px; transform:rotate(30deg); }
@media (prefers-reduced-motion: no-preference) {
  .wl-needle { animation:wl-sweep 1.4s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes wl-sweep { 0% { transform:rotate(0deg); } 55% { transform:rotate(118deg); } 100% { transform:rotate(30deg); } }
}
.wl-eyebrow { margin:0 0 12px; color:var(--accent); font-size:.8rem; font-weight:800; letter-spacing:.14em; text-transform:uppercase; }
.wl h1 { margin:0 0 14px; font-family:var(--serif); font-size:clamp(2.1rem, 9vw, 2.7rem); line-height:1.12; font-weight:700; color:var(--ink); letter-spacing:-.5px; }
.wl-lead { margin:0 0 30px; color:var(--muted); font-size:1.02rem; line-height:1.6; max-width:34ch; }
.wl-steps { list-style:none; margin:0 0 34px; padding:0; width:100%; display:grid; grid-template-columns:repeat(3,1fr); position:relative; }
.wl-steps::before { content:""; position:absolute; top:19px; left:16.6%; right:16.6%; height:1px; background:var(--stroke-2); }
.wl-steps li { position:relative; display:flex; flex-direction:column; align-items:center; gap:3px; }
.wl-num { width:38px; height:38px; border-radius:50%; display:grid; place-items:center; margin-bottom:10px; font-weight:700; font-size:.92rem;
  background:var(--surface); border:1px solid var(--stroke-2); color:var(--ink); }
.wl-steps li:first-child .wl-num { background:var(--accent); border-color:var(--accent); color:#1b1b1b; }
.wl-steps strong { font-size:.98rem; color:var(--ink); }
.wl-steps span:last-child { font-size:.8rem; color:var(--muted); }
.wl-start { display:flex; align-items:center; justify-content:center; gap:10px; font-size:1.08rem; padding:18px; border-radius:16px; }
.wl-link { margin-top:14px; background:none; border:0; font:inherit; font-weight:700; font-size:1rem; color:#d6d2cc; cursor:pointer; padding:10px; }
.wl-link:hover { color:var(--ink); }
.wl-link:focus-visible { outline:2px solid var(--accent); outline-offset:3px; border-radius:8px; }
.wl-info { margin:22px 0 0; color:var(--faint); font-size:.82rem; line-height:1.55; max-width:40ch; }
`;

export default function Welcome({ onStart, onHistory }) {
    return (
        <div className="sd-page wl">
            <style>{css}</style>
            <div className="wl-inner">
                <Logo />

                <div className="wl-gauge" aria-hidden="true">
                    <svg viewBox="0 0 300 165">
                        <defs>
                            <linearGradient id="wl-needle-grad" x1="0" x2="1">
                                <stop offset="0" stopColor="#f3f1ed" stopOpacity=".55" />
                                <stop offset="1" stopColor="#f3f1ed" />
                            </linearGradient>
                        </defs>
                        {TICKS.map((t, i) => (
                            <line
                                key={i}
                                x1={t.x1}
                                y1={t.y1}
                                x2={t.x2}
                                y2={t.y2}
                                stroke={t.red ? "#e5534b" : t.major ? "#bdb8b1" : "#5c5853"}
                                strokeWidth={t.major ? 3 : 1.6}
                                strokeLinecap="round"
                            />
                        ))}
                        <path d={`M ${CX - R} ${CY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`} fill="none" stroke="#2f2f2f" strokeWidth="9" strokeLinecap="round" />
                        <path d={`M ${RX} ${RY} A ${R} ${R} 0 0 1 ${CX + R} ${CY}`} fill="none" stroke="#e5534b" strokeWidth="9" strokeLinecap="round" />
                        <g className="wl-needle">
                            <polygon points={`${CX - 96},${CY} ${CX},${CY - 3.5} ${CX},${CY + 3.5}`} fill="url(#wl-needle-grad)" />
                        </g>
                        <circle cx={CX} cy={CY} r="11" fill="#1b1b1b" stroke="#d97a4e" strokeWidth="3" />
                        <circle cx={CX} cy={CY} r="3.5" fill="#f3f1ed" />
                    </svg>
                </div>

                <p className="wl-eyebrow">Проверка пред возење</p>
                <h1>Дали си спремен да возиш?</h1>
                <p className="wl-lead">
                    Четири кратки игри и калкулатор на промили ќе ти покажат дали си во форма, пред да седнеш зад воланот.
                </p>

                <ol className="wl-steps">
                    {STEPS.map((s, i) => (
                        <li key={s.title}>
                            <span className="wl-num">{i + 1}</span>
                            <strong>{s.title}</strong>
                            <span>{s.sub}</span>
                        </li>
                    ))}
                </ol>

                <button type="button" className="sd-btn wl-start" autoFocus onClick={onStart}>
                    Започни тест <span aria-hidden="true">→</span>
                </button>
                <button type="button" className="wl-link" onClick={onHistory}>
                    Историја на проверки
                </button>

                <p className="wl-info">
                    Информациите кои ќе ги преземеме тука се користат за пресметка на промилите алкохол во твојот систем и
                    да се одреди кога ја зема возачката дозвола. Не е медицинска или правна алатка и не го заменува алкотестот.
                </p>
            </div>
        </div>
    );
}
