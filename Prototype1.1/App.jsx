import { useState } from "react";
import ProfileStep from "./ProfileStep (1)";
import Games from "./Games";

/*
  Тек: профил -> попап „Подготвен ли си?“ -> 3 игри -> следен чекор (ќе се додаде).
*/

const css = `
.app-modal-bg { position:fixed; inset:0; background:rgba(10,15,22,.72); display:grid; place-items:center; padding:16px; z-index:10; }
.app-modal { background:#f4f6f7; color:#1c2430; border-radius:14px; padding:26px 24px; width:100%; max-width:400px; font-family:"Segoe UI",system-ui,sans-serif; }
.app-modal h2 { margin:0 0 8px; font-size:1.3rem; }
.app-modal p { margin:0 0 20px; line-height:1.5; color:#5d6b7a; }
.app-modal .row { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.app-modal button { font:inherit; font-weight:700; padding:13px; border-radius:8px; border:2px solid #1c2430; cursor:pointer; }
.app-modal .primary { background:#1c2430; color:#fff; }
.app-modal .secondary { background:transparent; color:#1c2430; }
.app-modal button:focus-visible { outline:3px solid #1a73e8; outline-offset:2px; }
.app-done { min-height:100vh; display:grid; place-items:center; background:#1c2430; color:#fff; padding:24px; font-family:"Segoe UI",system-ui,sans-serif; }
.app-done div { max-width:420px; width:100%; }
.app-done li { margin:6px 0; }
`;

export default function App() {
    const [step, setStep] = useState("profile"); // profile | games | done
    const [profile, setProfile] = useState(null);
    const [askReady, setAskReady] = useState(false);
    const [results, setResults] = useState(null);
    const [formKey, setFormKey] = useState(0); // нов key = празна форма

    function handleFinish(r) {
        setResults(r);
        setStep("done");

        // Така изгледаат податоците за backend (/api/assess):
        const current = {
            reflex_ms: r.reaction.medianMs ?? 0,
            memory_correct: r.memory.correct,
            memory_total: r.memory.total,
        };
        console.log({ profile, results: r, current });
        // Следниот чекор ќе се додаде подоцна.
    }

    function resetToStart() {
        setAskReady(false);
        setProfile(null);
        setFormKey((k) => k + 1);
    }

    if (step === "games") return <Games onFinish={handleFinish} />;

    if (step === "done") {
        return (
            <div className="app-done">
                <style>{css}</style>
                <div>
                    <h1>Тестовите се завршени</h1>
                    <ul>
                        <li>Реакција: {results.reaction.score}/100</li>
                        <li>Меморија: {results.memory.score}/100</li>
                        <li>Следење: {results.tracking.score}/100</li>
                        <li>Brake or Go: {results.brake.score}/100</li>
                    </ul>
                </div>
            </div>
        );
    }

    return (
        <>
            <style>{css}</style>
            <ProfileStep
                key={formKey}
                onComplete={(p) => {
                    setProfile(p);
                    setAskReady(true);
                }}
            />
            {askReady && (
                <div className="app-modal-bg">
                    <div className="app-modal" role="dialog" aria-modal="true" aria-labelledby="ready-title">
                        <h2 id="ready-title">Подготвен ли си за тестовите?</h2>
                        <p>Следуваат 4 кратки игри, околу 3 минути. Седи удобно и држи го телефонот стабилно.</p>
                        <div className="row">
                            <button type="button" className="secondary" onClick={resetToStart}>Не сум подготвен</button>
                            <button type="button" className="primary" autoFocus onClick={() => setStep("games")}>Подготвен сум</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
