import { useEffect, useRef, useState } from "react";

/*
  Четири игри во случаен редослед: реакција, меморија, следење и BRAKE or GO.
  <Games onFinish={(results) => ...} />

  results = {
    reaction: { trials:[{correct, ms, timedOut}], falseStarts, accuracy, medianMs, score },
    memory:   { correct, total: 8, order, score },
    tracking: { onDotMs, totalMs, score },
    brake:    { early, falseBrakes, missed, reactionTimes, points, score }
  }
  Секој score е 0-100.
*/

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const median = (arr) => {
    if (!arr.length) return null;
    const s = [...arr].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const shuffle = (arr) => {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
};

/* ---------------- 1. РЕАКЦИЈА ---------------- */
const ROUNDS = 5;
const REACTION_TIMEOUT = 1500; // ms: без одговор обидот се снима како 1500 ms (промашен) и оди на следниот

function ReactionGame({ onDone }) {
    const [round, setRound] = useState(0);
    const [attempt, setAttempt] = useState(0); // се зголемува по предвремено притискање
    const [phase, setPhase] = useState("wait"); // wait | go | feedback
    const [dir, setDir] = useState("left");
    const [msg, setMsg] = useState("");
    const results = useRef([]);
    const falseStarts = useRef(0);
    const startAt = useRef(0);
    const timer = useRef(null);
    const roundRef = useRef(0);
    roundRef.current = round;

    useEffect(() => {
        setPhase("wait");
        timer.current = setTimeout(() => {
            setDir(Math.random() < 0.5 ? "left" : "right");
            setMsg("");
            setPhase("go");
        }, 1000 + Math.random() * 3000); // 1-4 секунди
        return () => clearTimeout(timer.current);
    }, [round, attempt]);

    // Кога се појави стрелката: почни мерење + лимит од 1.5 сек
    useEffect(() => {
        if (phase !== "go") return;
        startAt.current = performance.now();
        const limit = setTimeout(() => {
            record(false, REACTION_TIMEOUT, "Преспоро (над 1,5 сек)", true);
        }, REACTION_TIMEOUT);
        return () => clearTimeout(limit); // притисок го чисти лимитот
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [phase]);

    function finish() {
        const r = results.current;
        const okMs = r.filter((x) => x.correct).map((x) => x.ms);
        const pts = r.map((x) => (x.correct ? clamp(1 - (x.ms - 300) / 700, 0, 1) : 0));
        onDone({
            trials: r,
            falseStarts: falseStarts.current,
            accuracy: okMs.length / r.length,
            medianMs: median(okMs),
            score: Math.round((100 * pts.reduce((a, b) => a + b, 0)) / r.length),
        });
    }

    // Зачувај го обидот и автоматски префрли на следниот
    function record(correct, ms, text, timedOut = false) {
        results.current.push({ correct, ms, timedOut });
        setMsg(text);
        setPhase("feedback");
        timer.current = setTimeout(() => {
            const next = roundRef.current + 1;
            if (next >= ROUNDS) finish();
            else {
                setMsg("");
                setRound(next);
            }
        }, 800);
    }

    function press(side) {
        if (phase === "wait") {
            falseStarts.current += 1;
            clearTimeout(timer.current);
            setMsg("Прерано. Чекај да позелени.");
            setAttempt((a) => a + 1);
            return;
        }
        if (phase !== "go") return;
        const ms = Math.min(Math.round(performance.now() - startAt.current), REACTION_TIMEOUT);
        const correct = side === dir;
        record(correct, ms, correct ? `Точно, ${ms} ms` : "Грешно");
    }

    return (
        <div className={`dg-react ${phase}`}>
            <p className="dg-top">Обид {round + 1} од {ROUNDS}</p>
            <div className="dg-center" aria-live="polite">
                {phase === "go" ? (
                    <span className="dg-arrow">{dir === "left" ? "←" : "→"}</span>
                ) : (
                    <span className="dg-msg">{msg || (phase === "wait" ? "Чекај зелено" : "")}</span>
                )}
            </div>
            <div className="dg-btns">
                <button type="button" onClick={() => press("left")}>← Лево</button>
                <button type="button" onClick={() => press("right")}>Десно →</button>
            </div>
        </div>
    );
}

/* ---------------- 2. МЕМОРИЈА ---------------- */
const COLS = 4;
const ROWS = 5;

function MemoryGame({ onDone }) {
    const [tiles] = useState(() =>
        shuffle([...Array(COLS * ROWS).keys()])
            .slice(0, 8)
            .map((cell, i) => ({ cell, n: i + 1 }))
    );
    const [phase, setPhase] = useState("show"); // show | recall | review
    const [left, setLeft] = useState(7);
    const [taps, setTaps] = useState([]);

    useEffect(() => {
        if (phase !== "show") return;
        if (left <= 0) {
            setPhase("recall");
            return;
        }
        const t = setTimeout(() => setLeft((l) => l - 1), 1000);
        return () => clearTimeout(t);
    }, [phase, left]);

    function tap(n) {
        if (phase !== "recall" || taps.includes(n)) return;
        const next = [...taps, n];
        setTaps(next);
        if (next.length === 8) {
            setPhase("review");
            const correct = next.filter((v, i) => v === i + 1).length;
            setTimeout(
                () => onDone({ correct, total: 8, order: next, score: Math.round((correct / 8) * 100) }),
                1800
            );
        }
    }

    const title =
        phase === "show"
            ? `Запомни ги броевите и местата. Уште ${left} сек.`
            : phase === "recall"
                ? `Допри по редослед од 1 до 8 (${taps.length}/8)`
                : "Резултат";

    return (
        <div className="dg-mem">
            <p className="dg-top" aria-live="polite">{title}</p>
            <div className="dg-grid" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gridTemplateRows: `repeat(${ROWS}, 1fr)` }}>
                {tiles.map((t) => {
                    const tapIdx = taps.indexOf(t.n);
                    const tapped = tapIdx !== -1;
                    const showNum = phase === "show" || phase === "review";
                    const cls = phase === "review" ? (tapIdx + 1 === t.n ? "ok" : "bad") : tapped ? "tapped" : "";
                    return (
                        <button
                            key={t.n}
                            type="button"
                            className={`dg-tile ${cls}`}
                            style={{ gridColumn: (t.cell % COLS) + 1, gridRow: Math.floor(t.cell / COLS) + 1 }}
                            onClick={() => tap(t.n)}
                            aria-label={showNum ? `Коцка ${t.n}` : "Коцка"}
                        >
                            {showNum ? t.n : tapped ? "✓" : ""}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/* ---------------- 3. СЛЕДЕЊЕ ---------------- */
const HIT_RADIUS = 45; // px: колку блиску мора да дојде прстот за да „се фати“ точката
const KEEP_RADIUS = 60; // px: откако е фатена, важи додека прстот не се оддалечи повеќе од ова
const GRACE_MS = 120; // ms: пократко губење на допирот не се казнува
const COUNTDOWN_MS = 3000; // 3, 2, 1 тече само додека прстот е на точката

// Позиција на точката во момент t (секунди)
function dotPos(t, w, h, p) {
    return {
        x: w * (0.5 + 0.36 * Math.sin(1.2 * t + p) + 0.08 * Math.sin(2.9 * t)),
        y: h * (0.5 + 0.36 * Math.sin(1.65 * t + p * 1.7) + 0.08 * Math.sin(2.5 * t + 0.7)),
    };
}

function TrackingGame({ onDone }) {
    const arena = useRef(null);
    const dot = useRef(null);
    const bar = useRef(null);
    const touches = useRef(new Map()); // pointerId -> { x, y, samples }, координати на екранот
    const active = useRef(null); // прстот што ја следи точката
    const duration = useRef(8000 + Math.random() * 5000); // 8-13 секунди
    const phase = useRef(Math.random() * 6);
    const finished = useRef(false);
    const [stage, setStage] = useState("count"); // count | play
    const [count, setCount] = useState(3);
    const [holding, setHolding] = useState(false);

    useEffect(() => {
        let raf;
        let last = performance.now();
        let hold = 0;
        let elapsed = 0;
        let onDot = 0;
        let playing = false;
        let locked = false; // дали точката моментално е фатена
        let gap = 0; // траење на тековното губење

        function frame(now) {
            const dt = Math.max(0, Math.min(now - last, 50));
            last = now;
            const el = arena.current;
            if (!el) return;
            if (playing) elapsed += dt;
            const c = dotPos(elapsed / 1000, el.clientWidth, el.clientHeight, phase.current);
            dot.current.style.transform = `translate(${c.x}px, ${c.y}px) translate(-50%, -50%)`;

            // местото на arena се чита секој frame, бидејќи текстот горе може да ја помести
            const r = el.getBoundingClientRect();
            const tx = r.left + c.x;
            const ty = r.top + c.y;
            const near = (t, radius) =>
                [t, ...t.samples].some((s) => Math.hypot(s.x - tx, s.y - ty) <= radius);

            const current = touches.current.get(active.current);
            let hit = !!current && near(current, locked ? KEEP_RADIUS : HIT_RADIUS);
            if (!hit) {
                // друг прст се прифаќа само ако е на точката (дланка и случајни допири се игнорираат)
                for (const [id, t] of touches.current) {
                    if (near(t, HIT_RADIUS)) {
                        active.current = id;
                        hit = true;
                        break;
                    }
                }
            }
            touches.current.forEach((t) => (t.samples = []));

            let gained = 0;
            if (hit) {
                gained = dt + gap;
                gap = 0;
                locked = true;
            } else if (locked) {
                gap += dt;
                if (gap > GRACE_MS) {
                    locked = false;
                    gap = 0;
                }
            }
            dot.current.classList.toggle("on", locked);

            if (!playing) {
                hold += gained;
                setHolding(locked);
                setCount(clamp(Math.ceil((COUNTDOWN_MS - hold) / 1000), 1, 3));
                if (hold >= COUNTDOWN_MS) {
                    playing = true;
                    gap = 0;
                    setStage("play");
                }
            } else {
                onDot += gained;
                bar.current.style.width = `${Math.min(100, (elapsed / duration.current) * 100)}%`;
                if (elapsed >= duration.current) {
                    if (!finished.current) {
                        finished.current = true;
                        onDone({
                            onDotMs: Math.round(Math.min(onDot, duration.current)),
                            totalMs: Math.round(duration.current),
                            score: Math.round(clamp(onDot / duration.current, 0, 1) * 100),
                        });
                    }
                    return;
                }
            }
            raf = requestAnimationFrame(frame);
        }
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const point = (e) => ({ x: e.clientX, y: e.clientY });

    function pointerDown(e) {
        try {
            e.currentTarget.setPointerCapture(e.pointerId);
        } catch (err) {
            // следењето работи и без capture
        }
        touches.current.set(e.pointerId, { ...point(e), samples: [] });
    }

    function pointerMove(e) {
        const t = touches.current.get(e.pointerId);
        if (!t) return;
        (e.nativeEvent.getCoalescedEvents?.() || []).forEach((c) => t.samples.push(point(c)));
        Object.assign(t, point(e));
    }

    function pointerEnd(e) {
        touches.current.delete(e.pointerId);
        if (active.current === e.pointerId) active.current = null;
    }

    const top =
        stage === "play"
            ? "Следи ја точката"
            : holding
                ? "Држи го прстот на точката"
                : "Стави го прстот на точката за да почне одбројувањето";

    return (
        <div className="dg-track">
            <p className="dg-top">{top}</p>
            <p className="dg-count" aria-live="polite">{stage === "count" ? count : ""}</p>
            <div
                ref={arena}
                className={`dg-arena ${stage}`}
                style={{ WebkitUserSelect: "none", WebkitTouchCallout: "none", WebkitTapHighlightColor: "transparent" }}
                onPointerDown={pointerDown}
                onPointerMove={pointerMove}
                onPointerUp={pointerEnd}
                onPointerCancel={pointerEnd}
                onLostPointerCapture={pointerEnd}
                onContextMenu={(e) => e.preventDefault()}
            >
                <div ref={dot} className="dg-dot" />
            </div>
            <div className="dg-progress"><div ref={bar} /></div>
        </div>
    );
}



/* ---------------- 4. BRAKE OR GO ---------------- */

const BRAKE_TOTAL = 10;        // број на обиди
const TRIAL_POINTS = 10;       // максимум поени по обид (10 x 10 = 100)
const FAST_MS = 350;           // до ова време = сите поени
const SLOW_MS = 900;           // над ова време = 0 поени
const BRAKE_TIMEOUT = 1500;    // ms: нема притисок на BRAKE -> -10 поени и следен обид
const MISS_PENALTY = 10;       // казна за BRAKE кој не е притиснат до 1,5 сек
const GO_SHOWN = 1200;         // ms: колку стои знакот со GO
const GO_CORRECT_POINTS = 10;  // поени кога GO правилно се игнорира

// Бои како на вистинските сообраќајни знаци
const SIGN_RED = "#d62828";
const SIGN_BLUE = "#1b5fb4";
const SIGN_YELLOW = "#ffcc00";
const INK_DARK = "#1c2430";

// Само облици од знаците (без цртежи внатре) — внатре пишува само BRAKE или GO.
// fs = големина на фонт за BRAKE, fsGo = за GO, ty = вертикална позиција, ink = боја на текстот
const BRAKE_SHAPES = [
    { name: "stop (octagon)", type: "octagon", fs: 38, fsGo: 54, ty: 102, ink: "#ffffff" },
    { name: "give way (inverted triangle)", type: "yield", fs: 22, fsGo: 30, ty: 62, ink: INK_DARK },
    { name: "warning (triangle)", type: "triangle", fs: 22, fsGo: 30, ty: 132, ink: INK_DARK },
    { name: "prohibition (circle, red ring)", type: "prohibit", fs: 34, fsGo: 50, ty: 100, ink: INK_DARK },
    { name: "mandatory (blue circle)", type: "mandatory", fs: 34, fsGo: 50, ty: 100, ink: "#ffffff" },
    { name: "no parking (blue circle, red ring)", type: "blueRing", fs: 32, fsGo: 48, ty: 100, ink: "#ffffff" },
    { name: "warning (yellow diamond)", type: "diamond", fs: 28, fsGo: 42, ty: 100, ink: INK_DARK },
    { name: "information (blue square)", type: "square", fs: 36, fsGo: 52, ty: 100, ink: "#ffffff" },
];

function brakePolygonPoints(number, radius, rotation) {
    const points = [];

    for (let i = 0; i < number; i++) {
        const angle =
            (rotation + (i * 360) / number) * Math.PI / 180;

        points.push(
            `${(100 + radius * Math.cos(angle)).toFixed(1)},${(
                100 + radius * Math.sin(angle)
            ).toFixed(1)}`
        );
    }

    return points.join(" ");
}

function BrakeTrafficShape({ shape, word }) {
    let sign;

    switch (shape.type) {
        case "octagon": // STOP
            sign = (
                <>
                    <polygon points={brakePolygonPoints(8, 94, -67.5)} fill={SIGN_RED} stroke={SIGN_RED} strokeWidth="3" strokeLinejoin="round" />
                    <polygon points={brakePolygonPoints(8, 83, -67.5)} fill="none" stroke="#fff" strokeWidth="4" strokeLinejoin="round" />
                </>
            );
            break;
        case "yield": // Give way: надолу свртен триаголник, црвен раб
            sign = (
                <polygon points="18,30 182,30 100,174" fill="#fff" stroke={SIGN_RED} strokeWidth="16" strokeLinejoin="round" />
            );
            break;
        case "triangle": // Предупредување: триаголник, црвен раб
            sign = (
                <polygon points="100,18 186,172 14,172" fill="#fff" stroke={SIGN_RED} strokeWidth="16" strokeLinejoin="round" />
            );
            break;
        case "prohibit": // Забрана: бел круг, црвен прстен
            sign = <circle cx="100" cy="100" r="84" fill="#fff" stroke={SIGN_RED} strokeWidth="18" />;
            break;
        case "mandatory": // Задолжителен: син круг
            sign = (
                <>
                    <circle cx="100" cy="100" r="92" fill={SIGN_BLUE} />
                    <circle cx="100" cy="100" r="83" fill="none" stroke="#fff" strokeWidth="4" />
                </>
            );
            break;
        case "blueRing": // Син круг со црвен прстен (како „No parking“)
            sign = <circle cx="100" cy="100" r="84" fill={SIGN_BLUE} stroke={SIGN_RED} strokeWidth="14" />;
            break;
        case "diamond": // Жолт дијамант со црн раб
            sign = (
                <>
                    <polygon points="100,6 194,100 100,194 6,100" fill={SIGN_YELLOW} stroke={INK_DARK} strokeWidth="5" strokeLinejoin="round" />
                    <polygon points="100,22 178,100 100,178 22,100" fill="none" stroke={INK_DARK} strokeWidth="3" strokeLinejoin="round" />
                </>
            );
            break;
        case "square": // Информативен: син квадрат
            sign = (
                <>
                    <rect x="10" y="10" width="180" height="180" rx="16" fill={SIGN_BLUE} />
                    <rect x="21" y="21" width="158" height="158" rx="9" fill="none" stroke="#fff" strokeWidth="4" />
                </>
            );
            break;
        default:
            sign = null;
    }

    return (
        <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
            {sign}

            <text
                x="100"
                y={shape.ty}
                textAnchor="middle"
                dominantBaseline="central"
                fill={shape.ink}
                fontFamily="system-ui, sans-serif"
                fontWeight="900"
                fontSize={word === "GO" ? shape.fsGo : shape.fs}
                letterSpacing="1"
            >
                {word}
            </text>
        </svg>
    );
}

// ≤350 ms = 10 поени, ≥900 ms = 0 поени, помеѓу = линеарно
function calculateBrakePoints(reactionTime) {
    if (reactionTime <= FAST_MS) return TRIAL_POINTS;
    if (reactionTime >= SLOW_MS) return 0;

    const p = (TRIAL_POINTS * (SLOW_MS - reactionTime)) / (SLOW_MS - FAST_MS);
    return Math.round(p * 10) / 10;
}

function BrakeGame({ onDone }) {
    const [round, setRound] = useState(0);
    const [phase, setPhase] = useState("wait");
    const [stimulus, setStimulus] = useState(null);
    const [message, setMessage] = useState("");
    const [messageColor, setMessageColor] = useState("");

    const phaseRef = useRef("wait");
    const stimulusRef = useRef(null);
    const startAt = useRef(0);
    const timers = useRef([]);
    const roundRef = useRef(0);
    const order = useRef([]);
    const shapes = useRef([]);
    const results = useRef({
        early: 0,
        falseBrakes: 0,
        missed: 0,
        reactionTimes: [],
        points: 0,
    });
    const onDoneRef = useRef(onDone);

    useEffect(() => {
        onDoneRef.current = onDone;
    }, [onDone]);

    function updatePhase(next) {
        phaseRef.current = next;
        setPhase(next);
    }

    function clearTimers() {
        timers.current.forEach(clearTimeout);
        timers.current = [];
    }

    function later(callback, milliseconds) {
        const timer = setTimeout(callback, milliseconds);
        timers.current.push(timer);
    }

    function finish() {
        clearTimers();
        updatePhase("done");

        const r = results.current;
        const maxPoints = BRAKE_TOTAL * TRIAL_POINTS;
        const score = clamp(Math.round((r.points / maxPoints) * 100), 0, 100);

        onDoneRef.current({
            early: r.early,
            falseBrakes: r.falseBrakes,
            missed: r.missed,
            reactionTimes: [...r.reactionTimes],
            points: Math.round(r.points * 10) / 10,
            score,
        });
    }

    function nextTrial(index) {
        if (index >= BRAKE_TOTAL) {
            finish();
            return;
        }

        roundRef.current = index;
        setRound(index);
        setStimulus(null);
        setMessage("");
        setMessageColor("");
        updatePhase("wait");

        later(showStimulus, 900 + Math.random() * 1400);
    }

    function endTrial(text, good) {
        clearTimers();
        setStimulus(null);
        setMessage(text);
        setMessageColor(good ? "var(--ok)" : "var(--bad)");
        updatePhase("between");

        const currentRound = roundRef.current;
        later(() => nextTrial(currentRound + 1), text ? 900 : 500);
    }

    function showStimulus() {
        const word = order.current[roundRef.current];
        const shape = shapes.current[roundRef.current];

        const nextStimulus = { word, shape };

        stimulusRef.current = nextStimulus;
        setStimulus(nextStimulus);
        setMessage("");
        setMessageColor("");
        startAt.current = performance.now();
        updatePhase("show");

        if (word === "BRAKE") {
            later(() => {
                if (phaseRef.current !== "show") return;

                // Над 1,5 сек без притисок: -10 поени и автоматски следен обид
                results.current.missed += 1;
                results.current.points -= MISS_PENALTY;
                endTrial(`Преспоро (над 1,5 сек): -${MISS_PENALTY} поени`, false);
            }, BRAKE_TIMEOUT);
        } else {
            later(() => {
                if (phaseRef.current !== "show") return;
                // GO правилно игнориран
                results.current.points += GO_CORRECT_POINTS;
                endTrial(`Точно: +${GO_CORRECT_POINTS} поени`, true);
            }, GO_SHOWN);
        }
    }

    function pressBrake() {
        if (phaseRef.current === "wait") {
            results.current.early += 1;
            setMessage("Прерано!");
            setMessageColor("var(--bad)");
            return;
        }

        if (phaseRef.current !== "show" || !stimulusRef.current) return;

        const reactionTime = Math.round(performance.now() - startAt.current);

        if (stimulusRef.current.word === "BRAKE") {
            results.current.reactionTimes.push(reactionTime);

            const points = calculateBrakePoints(reactionTime);
            results.current.points += points;

            endTrial(`${reactionTime} ms: ${points} поени`, points > 0);
        } else {
            // Притиснато на GO = грешка, 0 поени
            results.current.falseBrakes += 1;
            endTrial("Грешка, тоа беше GO: 0 поени", false);
        }
    }

    useEffect(() => {
        // Од 10 обиди, 4 или 6 се BRAKE, остатокот GO (случаен редослед).
        const brakeCount = Math.random() < 0.5 ? 4 : 6;
        order.current = shuffle([
            ...Array(brakeCount).fill("BRAKE"),
            ...Array(BRAKE_TOTAL - brakeCount).fill("GO"),
        ]);

        // Знаците се редат случајно, секој се појавува пред да се повтори
        shapes.current = [...shuffle(BRAKE_SHAPES), ...shuffle(BRAKE_SHAPES)].slice(0, BRAKE_TOTAL);
        nextTrial(0);

        function handleKeyDown(event) {
            if (
                event.code === "Space" &&
                !event.repeat &&
                (phaseRef.current === "wait" || phaseRef.current === "show")
            ) {
                event.preventDefault();
                pressBrake();
            }
        }

        document.addEventListener("keydown", handleKeyDown);

        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            clearTimers();
        };
        // The game initializes once when this component mounts.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div className="dg-brake">
            <p className="dg-top">
                {phase === "done"
                    ? "Завршено"
                    : `Рунда ${round + 1} од ${BRAKE_TOTAL}`}
            </p>

            <div className="dg-brake-stage">
                {stimulus && phase === "show" && (
                    <div className="dg-brake-shape">
                        <BrakeTrafficShape shape={stimulus.shape} word={stimulus.word} />
                    </div>
                )}

                <div
                    className="dg-brake-message"
                    style={{ color: messageColor }}
                    aria-live="polite"
                >
                    {message}
                </div>
            </div>

            <button
                type="button"
                className="dg-brake-button"
                disabled={phase !== "wait" && phase !== "show"}
                onPointerDown={(event) => {
                    event.preventDefault();
                    pressBrake();
                }}
            >
                BRAKE
            </button>
        </div>
    );
}

/* ---------------- ОРГАНИЗАТОР ---------------- */
const SKILLS = {
    reaction: "колку брзо реагираш кога нешто се менува на патот",
    memory: "паметење на распоред, како знаци и раскрсници",
    tracking: "мирна рака и фокус, како држење на лентата",
    brake: "да сопреш кога треба, а да не сопреш кога не треба",
};

const GAMES = {
    reaction: {
        title: "Тест на реакција",
        text: "Екранот е црвен. Кога ќе позелени, се појавува стрелка. Притисни Лево или Десно, според насоката на стрелката, најбрзо што можеш. Има 5 обиди. Ако не одговориш за 1,5 секунди, обидот се брои како промашен и автоматски се оди на следниот.",
        Game: ReactionGame,
    },
    memory: {
        title: "Тест на меморија",
        text: "Ќе видиш 8 коцки со броеви од 1 до 8. Имаш 5 секунди да ги запомниш местата. Потоа броевите се кријат, а ти ги допираш коцките по редослед од 1 до 8.",
        Game: MemoryGame,
    },
    tracking: {
        title: "Тест на следење",
        text: "Ќе ја видиш точката на нејзината почетна позиција. Стави го прстот на неа и почекај одбројување 3, 2, 1 (ако го дигнеш прстот, одбројувањето застанува). Потоа точката почнува да се движи: следи ја со прстот додека не заврши времето и не го дигај.",
        Game: TrackingGame,
    },
    brake: {
        title: "BRAKE or GO",
        text: "На екранот ќе се појави сообраќаен знак со збор BRAKE или GO. Притисни го копчето BRAKE само кога ќе го видиш зборот BRAKE. Ако пишува GO, не притискај ништо. Читај го само зборот, обликот на знакот не е важен. Има 10 рунди, секоја носи до 10 поени. Ако на BRAKE не притиснеш за 1,5 секунди, губиш 10 поени и се оди на следната рунда.",
        Game: BrakeGame,
    },
};

export default function Games({ onFinish = () => {} }) {
    const [order] = useState(() => shuffle(Object.keys(GAMES)));
    const [idx, setIdx] = useState(0);
    const [started, setStarted] = useState(false);
    const results = useRef({});

    const key = order[idx];
    const { title, text, Game } = GAMES[key];

    function done(res) {
        results.current[key] = res;
        if (idx + 1 >= order.length) onFinish(results.current);
        else {
            setIdx(idx + 1);
            setStarted(false);
        }
    }

    return (
        <div className="dg">
            <style>{css}</style>
            {started ? (
                <Game key={key} onDone={done} />
            ) : (
                <div className="dg-intro">
                    <div className="dg-gameprog" aria-hidden="true">
                        {order.map((k, i) => (
                            <span key={k} className={i < idx ? "done" : i === idx ? "now" : ""} />
                        ))}
                    </div>
                    <p className="dg-step">Игра {idx + 1} од {order.length}</p>
                    <h1>{title}</h1>
                    {SKILLS[key] && <p className="dg-skill">Мери: {SKILLS[key]}</p>}
                    <p className="dg-text">{text}</p>
                    <button type="button" autoFocus onClick={() => setStarted(true)}>Почни</button>
                </div>
            )}
        </div>
    );
}

const css = `
.dg { --asphalt:#1b1b1b; --line:#d97a4e; --paper:#232323; --ok:#3f8f5f; --bad:#c2413b; --btn-border:#333333; --surface:#232323; --surface-2:#2b2b2b; --muted:#a29e98;
  min-height:100vh; min-height:100dvh; display:flex; flex-direction:column;
  background:var(--asphalt); color:#f3f1ed; font-family:"Inter","Segoe UI",system-ui,-apple-system,Roboto,sans-serif; box-sizing:border-box; }
.dg *, .dg *::before, .dg *::after { box-sizing:border-box; }
.dg button { font:inherit; font-weight:700; border:1px solid var(--btn-border); border-radius:14px; padding:16px; cursor:pointer; background:var(--surface); color:#f3f1ed; }
.dg button:focus-visible { outline:2px solid var(--line); outline-offset:3px; }
.dg-top { margin:0; padding:16px; text-align:center; font-weight:600; }
.dg-intro { margin:auto; max-width:440px; padding:24px; }
.dg-intro h1 { margin:6px 0 14px; font-family:"Iowan Old Style","Source Serif 4","Noto Serif",Georgia,serif; font-size:2rem; font-weight:700; color:#f3f1ed; }
.dg-step { margin:0; color:var(--muted); font-weight:700; font-size:.74rem; text-transform:uppercase; letter-spacing:.1em; }
.dg-intro { text-align:left; }
.dg-gameprog { display:grid; grid-template-columns:repeat(4,1fr); gap:6px; margin-bottom:18px; }
.dg-gameprog span { height:3px; border-radius:3px; background:#3d3d3d; }
.dg-gameprog span.done { background:var(--muted); } .dg-gameprog span.now { background:var(--line); }
.dg-skill { margin:0 0 14px; padding:10px 14px; border:1px solid #333; border-radius:12px; background:var(--surface); color:#f3f1ed; font-weight:600; font-size:.9rem; }
.dg-text { line-height:1.6; margin:0 0 26px; max-width:52ch; color:var(--muted); }
.dg-intro button { width:100%; background:#f5f3ef; color:#1b1b1b; border-color:#f5f3ef; }

.dg-react { flex:1; display:flex; flex-direction:column; transition:none; }
.dg-react.wait { background:#b3261e; }
.dg-react.go { background:#1e8e4e; }
.dg-react.feedback { background:var(--asphalt); }
.dg-center { flex:1; display:grid; place-items:center; text-align:center; padding:0 16px; }
.dg-arrow { font-size:9rem; line-height:1; font-weight:700; }
.dg-msg { font-size:1.5rem; font-weight:600; }
.dg-btns { display:grid; grid-template-columns:1fr 1fr; gap:12px; padding:16px; }
.dg-btns button { padding:22px 8px; font-size:1.15rem; }

.dg-mem { flex:1; display:flex; flex-direction:column; align-items:center; }
.dg-grid { display:grid; gap:8px; width:min(92vw,380px); aspect-ratio:4/5; margin:8px 0 24px; }
.dg-tile { background:var(--surface); color:#f3f1ed; font-size:1.6rem; padding:0; border-radius:12px; border:1px solid var(--btn-border); }
.dg-tile.tapped { background:rgba(217,122,78,.12); border-color:rgba(217,122,78,.55); color:var(--line); }
.dg-tile.ok { background:var(--ok); border-color:var(--ok); }
.dg-tile.bad { background:var(--bad); border-color:var(--bad); }

.dg-track { flex:1; display:flex; flex-direction:column; }
.dg-arena { flex:1; position:relative; margin:0 16px; border-radius:14px; background:var(--surface); border:1px solid #333; touch-action:none; user-select:none; overflow:hidden; min-height:320px; }
.dg-dot { position: absolute;
  left: 0;
  top: 0;
  width: 65px;
  height: 65px;
  border-radius: 50%;
  background: #d97a4e;
  border: 4px solid #f3c7b1;
  will-change: transform; }
.dg-dot.on { background:#5fb37f; border-color:#cfead9; }
.dg-count { margin:0; height:84px; display:grid; place-items:center; font-size:4rem; font-weight:800; line-height:1; color:var(--line); }
.dg-arena.count .dg-dot { box-shadow:0 0 0 12px rgba(217,122,78,.25); }
@keyframes dg-pulse { 0%,100% { box-shadow:0 0 0 8px rgba(217,122,78,.3); } 50% { box-shadow:0 0 0 18px rgba(217,122,78,.1); } }
@media (prefers-reduced-motion: no-preference) { .dg-arena.count .dg-dot { animation:dg-pulse 1.2s ease-in-out infinite; } }
.dg-progress { height:4px; margin:18px 16px; background:#3d3d3d; border-radius:4px; overflow:hidden; }
.dg-progress > div { height:100%; width:0; background:var(--line); }

.dg-brake { flex:1; min-height:calc(100vh - 34px); min-height:calc(100dvh - 34px); display:flex; flex-direction:column; }
.dg-brake-stage { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:16px; min-height:0; }
.dg-brake-shape { width:min(78vw,300px); height:min(78vw,300px); display:flex; align-items:center; justify-content:center; }
.dg-brake-shape svg { width:100%; height:100%; overflow:visible; }
.dg-brake-message { margin-top:10px; height:1.4em; font-size:18px; font-weight:600; }
.dg-brake-button { margin:0 18px 18px; padding:30px 0 !important; font-size:34px !important; font-weight:800 !important; letter-spacing:.08em; border-radius:20px !important; background:var(--surface); color:#f3f1ed; }
.dg-brake-button:active { transform:scale(.98); }
.dg-brake-button:disabled { opacity:.35; cursor:not-allowed; }
`;