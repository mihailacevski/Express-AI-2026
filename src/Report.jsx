import { useEffect, useState } from "react";
import { Shell } from "./ui";

export const TESTS = [
    { key: "reaction", name: "Реакција", skill: "Колку брзо реагираш кога нешто се менува на патот", min: 40 },
    { key: "memory", name: "Меморија", skill: "Паметење на распоред, како знаци и раскрсници", min: 30 },
    { key: "tracking", name: "Следење", skill: "Мирна рака и фокус, како држење на лентата", min: 35 },
    { key: "brake", name: "BRAKE or GO", skill: "Да сопреш кога треба, а да не сопреш кога не треба", min: 45 },
];

export function evaluateTests(results) {
    const failed = TESTS.filter((t) => (results?.[t.key]?.score ?? 0) < t.min);
    return { passed: failed.length === 0, failed };
}

// go | wait | stop
export function getVerdict(results, bac) {
    const { failed } = evaluateTests(results);
    if (bac?.is_illegal || failed.length >= 2) return "stop";
    if (failed.length === 1 || (bac?.promili ?? 0) > 0.004) return "wait";
    return "go";
}

const VERDICTS = {
    go: { title: "Спремен си за возење", sub: "Тестовите се во ред и немаш алкохол над дозволеното.", icon: "✓" },
    wait: { title: "Почекај пред да возиш", sub: "Нешто отстапува. Подобро направи пауза и провери повторно.", icon: "!" },
    stop: { title: "Не вози", sub: "Резултатите покажуваат дека сега не е безбедно да возиш.", icon: "✕" },
};

function localAdvice(verdict, results, bac) {
    const { failed } = evaluateTests(results);
    const weak = failed.map((t) => t.name.toLowerCase()).join(" и ");
    if (verdict === "stop" && bac?.is_illegal) {
        return `Промилите (${bac.promili.toFixed(2)} ‰) се над дозволеното. Не вози: повикај такси или трезен возач. До 0.00 ‰ треба околу ${bac.sober_formatted}`;
    }
    if (verdict === "stop") return `Повеќе тестови се под минимумот (${weak}). Одмори се и не вози додека не се почувствуваш подобро.`;
    if (verdict === "wait" && failed.length) return `Тестот за ${weak} е под минимумот. Направи пауза и повтори ја проверката пред да возиш.`;
    if (verdict === "wait") return `Имаш ${bac.promili.toFixed(2)} ‰. Во дозволеното си, но алкохолот го успорува реагирањето. Ако можеш, почекај.`;
    return "Сите четири теста се над минимумот. Вози внимателно и направи пауза на подолг пат.";
}

const css = `
.rp-head { display:flex; justify-content:space-between; align-items:center; gap:10px; }
.rp-head h1 { margin:0; }
.rp-sub { margin:6px 0 18px; color:var(--muted); font-size:.95rem; }
.rp-verdict { border-radius:16px; padding:16px; display:grid; grid-template-columns:28px 1fr; gap:12px; align-items:start; margin-bottom:12px; border:1px solid; }
.rp-verdict.go { background:var(--ok-soft); border-color:rgba(95,179,127,.45); }
.rp-verdict.wait { background:var(--warn-soft); border-color:rgba(226,166,78,.45); }
.rp-verdict.stop { background:var(--bad-soft); border-color:var(--bad-line); box-shadow:0 0 30px rgba(229,83,75,.12); }
.rp-icon { font-size:1.2rem; font-weight:800; line-height:1.3; text-align:center; }
.rp-verdict.go .rp-icon, .rp-verdict.go strong { color:var(--ok); }
.rp-verdict.wait .rp-icon, .rp-verdict.wait strong { color:var(--warn); }
.rp-verdict.stop .rp-icon, .rp-verdict.stop strong { color:var(--bad); }
.rp-verdict strong { display:block; font-size:1.02rem; margin-bottom:3px; }
.rp-verdict p { margin:0; color:var(--ink); font-size:.88rem; line-height:1.45; }
.rp-grid { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:12px; }
.rp-test { background:var(--surface); border:1px solid var(--stroke); border-radius:16px; padding:14px; }
.rp-test.bad { background:var(--bad-soft); border-color:var(--bad-line); }
.rp-test-name { font-size:.86rem; font-weight:600; }
.rp-score { margin:6px 0 10px; font-family:var(--serif); font-size:2.1rem; font-weight:700; line-height:1; }
.rp-test.bad .rp-score { color:var(--bad); }
.rp-score small { font-family:var(--sans); font-size:.8rem; font-weight:500; color:var(--muted); margin-left:3px; }
.rp-bar { position:relative; height:3px; border-radius:3px; background:var(--stroke-2); margin:0 0 9px; overflow:visible; }
.rp-fill { height:100%; border-radius:3px; transition:width .9s cubic-bezier(.2,.8,.2,1); }
.rp-min { position:absolute; top:-5px; bottom:-5px; width:2px; background:var(--ink); }
.rp-skill { display:block; color:var(--muted); font-size:.76rem; line-height:1.35; }
.rp-test.bad .rp-skill { color:#e79a94; }
.rp-card { background:var(--surface); border:1px solid var(--stroke); border-radius:16px; padding:16px; margin-bottom:12px; }
.rp-ai-tag { display:block; font-size:.7rem; font-weight:800; color:var(--accent); letter-spacing:.12em; margin-bottom:8px; }
.rp-ai p { margin:0; line-height:1.6; font-size:.95rem; }
.rp-skel { height:12px; border-radius:6px; background:linear-gradient(90deg,#2b2b2b 25%,#363636 50%,#2b2b2b 75%); background-size:200% 100%;
  animation:rp-shine 1.2s infinite linear; margin:8px 0; }
@keyframes rp-shine { to { background-position:-200% 0; } }
.rp-bac { display:flex; justify-content:space-between; align-items:baseline; gap:10px; }
.rp-bac strong { font-family:var(--serif); font-size:1.8rem; }
.rp-muted { color:var(--muted); font-size:.85rem; line-height:1.5; margin:6px 0 0; }
.rp-actions { display:grid; gap:10px; margin-top:18px; }
`;

export default function Report({ profile, results, bac, drinks, insights, onRestart, onHistory, onTaxi, onMenu }) {
    const verdict = getVerdict(results, bac);
    const v = VERDICTS[verdict];
    const [advice, setAdvice] = useState(null);
    const [aiUsed, setAiUsed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [animate, setAnimate] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => setAnimate(true), 80);
        return () => clearTimeout(t);
    }, []);

    useEffect(() => {
        let active = true;
        Promise.resolve(insights)
            .then((res) => {
                if (!active) return;
                setAiUsed(Boolean(res?.advice));
                setAdvice(res?.advice || localAdvice(verdict, results, bac));
            })
            .catch(() => active && setAdvice(localAdvice(verdict, results, bac)))
            .finally(() => active && setLoading(false));
        return () => {
            active = false;
        };
    }, [insights]);

    // Ако тестот не е поминат, веднаш се отвора предупредување со такси
    const notPassed = evaluateTests(results).failed.length > 0 || Boolean(bac?.is_illegal);
    const [warn, setWarn] = useState(notPassed);

    const novice = Boolean(profile?.novice || profile?.licence === "under2");
    const drank = (drinks?.length ?? 0) > 0;

    return (
        <Shell step={3}>
            <style>{css}</style>

            <div className="rp-head">
                <h1>Резултати</h1>
                <span className="sd-badge">Зачувано</span>
            </div>
            <p className="rp-sub">{v.sub}</p>

            <div className={`rp-verdict ${verdict}`} role="status">
                <span className="rp-icon" aria-hidden="true">{verdict === "go" ? "✓" : "⚠"}</span>
                <div>
                    <strong>{v.title}</strong>
                    <p>
                        {evaluateTests(results).failed.length
                            ? `Под минимумот: ${evaluateTests(results).failed.map((t) => t.name).join(" и ")}`
                            : "Сите четири игри се над минимумот."}
                    </p>
                </div>
            </div>

            <div className="rp-grid">
                {TESTS.map((t) => {
                    const score = results?.[t.key]?.score ?? 0;
                    const ok = score >= t.min;
                    return (
                        <div className={`rp-test ${ok ? "" : "bad"}`} key={t.key}>
                            <span className="rp-test-name">{t.name}</span>
                            <div className="rp-score">{score}<small>/100</small></div>
                            <div className="rp-bar" role="img" aria-label={`${t.name}: ${score} од 100, минимум ${t.min}`}>
                                <div
                                    className="rp-fill"
                                    style={{ width: animate ? `${score}%` : 0, background: ok ? "var(--muted)" : "var(--bad)" }}
                                />
                                <span className="rp-min" style={{ left: `${t.min}%` }} title={`Минимум ${t.min}`} />
                            </div>
                            <span className="rp-skill">{ok ? `Минимум ${t.min}` : `−${t.min - score} од минимумот ${t.min}`}</span>
                        </div>
                    );
                })}
            </div>

            <section className="rp-card rp-ai" aria-busy={loading}>
                <span className="rp-ai-tag">{aiUsed || loading ? "AI СОВЕТ" : "СОВЕТ"}</span>
                {loading ? (
                    <>
                        <p className="rp-muted">SafeDrive ги анализира твоите резултати...</p>
                        <div className="rp-skel" style={{ width: "95%" }} />
                        <div className="rp-skel" style={{ width: "80%" }} />
                    </>
                ) : (
                    <p>{advice}</p>
                )}
            </section>

            <section className="rp-card">
                <div className="rp-bac">
                    <h2 style={{ margin: 0 }}>Алкохол</h2>
                    <strong style={{ color: bac?.is_illegal ? "var(--bad)" : drank ? "var(--warn)" : "var(--ink)" }}>
                        {(bac?.promili ?? 0).toFixed(2)} ‰
                    </strong>
                </div>
                <p className="rp-muted">
                    {drank
                        ? `${drinks.map((d) => `${d.quantity}× ${d.name}`).join(", ")}. До 0.00 ‰: ${bac.sober_formatted} Твојот лимит: ${novice ? "0.00 ‰ (почетник)" : "0.50 ‰"}.`
                        : `Не пријави алкохол. Твојот лимит: ${novice ? "0.00 ‰ (почетник)" : "0.50 ‰"}.`}
                </p>
            </section>
            <div className="rp-actions">
                {(verdict === "stop" || notPassed) && onTaxi && (
                    <button type="button" className="sd-btn" onClick={onTaxi}>
                        Викни Такси
                    </button>
                )}
                {onMenu && (
                    <button type="button" className={`sd-btn ${(verdict === "stop" || notPassed) && onTaxi ? "ghost" : ""}`} onClick={onMenu}>
                        Назад во менито
                    </button>
                )}
                <button type="button" className={`sd-btn ${onMenu ? "ghost" : "yellow"}`} onClick={onRestart}>
                    Нова проверка
                </button>
                <button type="button" className="sd-btn ghost" onClick={onHistory}>
                    Историја на проверки
                </button>
            </div>

            <p className="sd-disclaimer">
                SafeDrive не е алкотест ниту медицинска алатка. Проценката е информативна. Ако се сомневаш, не вози.
            </p>

            {warn && (
                <div className="sd-modal-bg">
                    <div className="sd-modal danger" role="dialog" aria-modal="true" aria-labelledby="rp-warn-title">
                        <span className="sd-pill">ВНИМАНИЕ</span>
                        <div className="sd-alarm" aria-hidden="true">⚠</div>
                        <h2 id="rp-warn-title">Тестот не е поминат</h2>
                        <p>{v.sub}</p>
                        <div className="sd-stack">
                            <button type="button" className="sd-btn" autoFocus onClick={onTaxi}>
                                Викни Такси
                            </button>
                            <button type="button" className="sd-btn ghost" onClick={() => setWarn(false)}>
                                Назад
                            </button>
                        </div>
                        <p className="sd-faint">Не е препорачливо да возиш</p>
                    </div>
                </div>
            )}
        </Shell>
    );
}
