import { useState, useEffect } from "react";
import {
    initDatabase,
    createTables,
    saveTestSession,
    getTestSessions,
} from "./database/db";
import Welcome from "./Welcome";
import ProfileStep from "./ProfileStep_1";
import Menu from "./Menu";
import Taxi from "./Taxi";
import Games from "./Games";
import AlcoholChatStep, { computeLocalBac, INITIAL_MESSAGES } from "./AlcoholChatStep";
import Report, { evaluateTests, getVerdict, TESTS } from "./Report";
import { fetchAdvice, toApiProfile } from "./api";
import { Shell, sdCss } from "./ui";

/*
  Тек: почеток („Внеси инфо“) -> профил -> мени (Калкулатор / Игри / Такси)
       Калкулатор -> разговор со SafeDrive; Игри -> 4 игри -> извештај; Такси -> броеви по град.
*/

const historyCss = `
.hs-head { margin:6px 0 10px; color:var(--muted); font-size:.72rem; font-weight:800; text-transform:uppercase; letter-spacing:.1em; }
.hs-item { background:var(--surface); border:1px solid var(--stroke); border-radius:16px; padding:16px; margin-bottom:10px; color:var(--ink); }
.hs-item.fail { background:var(--bad-soft); border-color:var(--bad-line); }
.hs-top { display:flex; justify-content:space-between; align-items:center; gap:8px; font-weight:700; }
.hs-date { color:var(--muted); font-size:.8rem; margin:2px 0 12px; }
.hs-scores { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; }
.hs-scores span { display:flex; flex-direction:column; gap:2px; color:var(--muted); font-size:.76rem; }
.hs-scores strong { color:var(--ink); font-size:1.2rem; font-weight:700; }
.hs-scores strong.low { color:var(--bad); }
.hs-pill { display:inline-flex; align-items:center; gap:6px; font-size:.74rem; font-weight:700; padding:4px 10px; border-radius:999px;
  background:var(--surface-2); border:1px solid var(--stroke); color:var(--muted); }
.hs-item.fail .hs-pill { background:transparent; border-color:var(--bad-line); color:var(--bad); }
.hs-item.fail .hs-pill::before { content:""; width:6px; height:6px; border-radius:50%; background:var(--bad); }
`;

export default function App() {
    const [dbReady, setDbReady] = useState(false);
    const [dbError, setDbError] = useState(null);

    useEffect(() => {
        let active = true;
        initDatabase()
            .then(() => createTables())
            .then(() => {
                if (active) setDbReady(true);
            })
            .catch((error) => {
                console.error("SQLite initialization error:", error);
                if (active) setDbError(error.message);
            });
        return () => {
            active = false;
        };
    }, []);

    const [step, setStep] = useState("welcome"); // welcome | profile | menu | chat | taxi | games | done | history
    const [profile, setProfile] = useState(null);
    const [askTest, setAskTest] = useState(false); // „Прво тестирај се за алкохол?“
    const [chatMessages, setChatMessages] = useState(INITIAL_MESSAGES);
    const [results, setResults] = useState(null);
    const [insights, setInsights] = useState(null);
    const [historySessions, setHistorySessions] = useState([]);
    const [historyError, setHistoryError] = useState(null);
    const [historyBack, setHistoryBack] = useState("welcome");
    const [drinks, setDrinks] = useState([]);
    const [elapsedHours, setElapsedHours] = useState(null);
    const [illegalBac, setIllegalBac] = useState(null);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [step]);

    const apiProfile = toApiProfile(profile);
    // Калкулаторот е искористен ако има запишан пијалок или „не пиев ништо“ (време 0)
    const calcUsed = drinks.length > 0 || elapsedHours !== null;
    const currentBac = computeLocalBac(apiProfile, drinks, elapsedHours ?? 0);

    async function handleFinish(r) {
        const bac = computeLocalBac(apiProfile, drinks, elapsedHours ?? 0);
        const { passed } = evaluateTests(r);
        const verdict = getVerdict(r, bac);

        try {
            await saveTestSession({
                profile,
                reaction: r.reaction,
                memory: r.memory,
                tracking: r.tracking,
                brake: r.brake,
                passed,
            });
        } catch (error) {
            console.error("Грешка при зачувување:", error);
        }

        // AI објаснување (без личен просек: резултатите не се праќаат за зачувување на серверот)
        const insightsPromise = fetchAdvice({
            profile: apiProfile,
            verdict,
            results: r,
            bac,
            drinks,
            baseline: null,
        }).then((advice) => ({ advice }));

        setInsights(insightsPromise);
        setResults(r);
        setStep("done");
    }

    async function openHistory(from) {
        try {
            setHistoryError(null);
            setHistorySessions(await getTestSessions());
        } catch (error) {
            console.error("Грешка при читање историја:", error);
            setHistoryError("Историјата не може да се вчита.");
        }
        setHistoryBack(from);
        setStep("history");
    }

    function resetToStart() {
        setStep("profile");
        setAskTest(false);
        setProfile(null);
        setResults(null);
        setInsights(null);
        setDrinks([]);
        setElapsedHours(null);
        setIllegalBac(null);
        setChatMessages(INITIAL_MESSAGES);
    }

    // Почни ги игрите; ако промилите се над лимитот, прво предупредување
    function goToGames() {
        if (currentBac.is_illegal) setIllegalBac(currentBac);
        else setStep("games");
    }

    // Копчето „Игри“ од менито
    function requestGames() {
        if (!calcUsed) setAskTest(true);
        else goToGames();
    }

    function noAlcoholThenGames() {
        setDrinks([]);
        setElapsedHours(0);
        setAskTest(false);
        setStep("games");
    }

    if (dbError) {
        return <div style={{ padding: 30 }}>Грешка при отворање на базата: {dbError}</div>;
    }

    if (!dbReady) {
        return (
            <div className="sd-page" style={{ justifyContent: "center", color: "#fff" }}>
                <style>{sdCss}</style>
                Се подготвува SafeDrive...
            </div>
        );
    }

    if (step === "games") return <Games onFinish={handleFinish} />;

    let screen;
    if (step === "welcome") {
        screen = <Welcome onStart={() => setStep("profile")} onHistory={() => openHistory("welcome")} />;
    } else if (step === "profile") {
        screen = (
            <ProfileStep
                onBack={() => setStep("welcome")}
                onComplete={(p) => {
                    setProfile(p);
                    setStep("menu");
                }}
            />
        );
    } else if (step === "menu") {
        screen = (
            <Menu
                calcUsed={calcUsed}
                promili={currentBac.promili}
                onCalculator={() => setStep("chat")}
                onGames={requestGames}
                onTaxi={() => setStep("taxi")}
                onBack={() => setStep("profile")}
            />
        );
    } else if (step === "taxi") {
        screen = <Taxi onBack={() => setStep("menu")} />;
    } else if (step === "chat") {
        screen = (
            <Shell
                step={1}
                actions={
                    <button type="button" className="sd-link" onClick={() => setStep("menu")}>
                        Мени
                    </button>
                }
            >
                <h1>Разговор со SafeDrive</h1>
                <p className="sd-lead">
                    Напиши со свои зборови што и колку си пиел. Вештачката интелигенција ги препознава пијалоците,
                    ги пресметува промилите и прашува ако нешто фали.
                </p>
                <AlcoholChatStep
                    profile={apiProfile}
                    drinks={drinks}
                    onDrinksChange={setDrinks}
                    elapsedHours={elapsedHours}
                    onElapsedChange={setElapsedHours}
                    onContinueToGames={goToGames}
                    onIllegal={setIllegalBac}
                    messages={chatMessages}
                    onMessagesChange={setChatMessages}
                />
            </Shell>
        );
    } else if (step === "done") {
        screen = (
            <Report
                profile={apiProfile}
                results={results}
                bac={computeLocalBac(apiProfile, drinks, elapsedHours ?? 0)}
                drinks={drinks}
                insights={insights}
                onRestart={resetToStart}
                onHistory={() => openHistory("done")}
                onTaxi={() => setStep("taxi")}
                onMenu={() => setStep("menu")}
            />
        );
    } else if (step === "history") {
        screen = (
            <Shell
                actions={
                    <button type="button" className="sd-link" onClick={() => setStep(historyBack)}>
                        Назад
                    </button>
                }
            >
                <style>{historyCss}</style>
                <h1>Историја на проверки</h1>
                <p className="sd-lead">Сите проверки зачувани на овој уред.</p>
                {historyError && <p className="sd-error">{historyError}</p>}
                {historySessions.length === 0 ? (
                    <p className="sd-lead">Сè уште нема зачувани проверки.</p>
                ) : (
                    <>
                    <p className="hs-head">Сесии</p>
                    {historySessions.map((s) => (
                        <div key={s.id} className={`hs-item ${s.passed ? "" : "fail"}`}>
                            <div className="hs-top">
                                <span>Проверка #{s.id}</span>
                                <span className="hs-pill">
                                    {s.passed ? "Положено" : "Не положено"}
                                </span>
                            </div>
                            <div className="hs-date">{new Date(s.createdAt).toLocaleString("mk-MK")}</div>
                            <div className="hs-scores">
                                {TESTS.map((t) => {
                                    const sc = s[t.key]?.score;
                                    return (
                                        <span key={t.key}>
                                            {t.name}
                                            <strong className={sc !== undefined && sc < t.min ? "low" : ""}>{sc ?? "–"}</strong>
                                        </span>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                    </>
                )}
                <button type="button" className="sd-btn yellow" style={{ marginTop: 8 }} onClick={() => setStep("profile")}>
                    Нова проверка
                </button>
            </Shell>
        );
    }

    return (
        <>
            <style>{sdCss}</style>
            {screen}

            {illegalBac && (
                <div className="sd-modal-bg">
                    <div className="sd-modal danger" role="dialog" aria-modal="true" aria-labelledby="warn-title">
                        <span className="sd-pill">ВНИМАНИЕ</span>
                        <div className="sd-alarm" aria-hidden="true">⚠</div>
                        <h2 id="warn-title">Не вози.</h2>
                        <p>Проценетите промили се над законскиот лимит за тебе.</p>
                        <div className="sd-dangercard">
                            <span className="lbl">Проценка</span>
                            <div className="big">{illegalBac.promili.toFixed(2)} ‰</div>
                            <span className="sub">До 0.00 ‰: околу {illegalBac.sober_formatted}</span>
                        </div>
                        <div className="sd-stack">
                            <button
                                type="button"
                                className="sd-btn"
                                autoFocus
                                onClick={() => {
                                    setIllegalBac(null);
                                    setStep("taxi");
                                }}
                            >
                                Викни Такси
                            </button>
                            <button
                                type="button"
                                className="sd-btn ghost"
                                onClick={() => {
                                    setIllegalBac(null);
                                    setStep("games");
                                }}
                            >
                                Продолжи кон игри
                            </button>
                            <button type="button" className="sd-btn ghost" onClick={() => setIllegalBac(null)}>
                                Назад
                            </button>
                        </div>
                        <p className="sd-faint">Законски не смееш да возиш</p>
                    </div>
                </div>
            )}

            {askTest && (
                <div className="sd-modal-bg">
                    <div className="sd-modal" role="dialog" aria-modal="true" aria-labelledby="ask-test-title">
                        <h2 id="ask-test-title">Прво провери ги промилите</h2>
                        <p>
                            Пожелно е прво да провериш колку промили алкохол имаш во системот, па потоа да ги
                            играш игрите. Така резултатот е поточен.
                        </p>
                        <div className="sd-stack">
                            <button
                                type="button"
                                className="sd-btn yellow"
                                autoFocus
                                onClick={() => {
                                    setAskTest(false);
                                    setStep("chat");
                                }}
                            >
                                Тестирај
                            </button>
                            <button
                                type="button"
                                className="sd-btn ghost"
                                onClick={() => {
                                    setAskTest(false);
                                    setStep("games");
                                }}
                            >
                                После
                            </button>
                            <button type="button" className="sd-btn ghost" onClick={noAlcoholThenGames}>
                                Немам пиено алкохол
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
