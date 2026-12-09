import { useEffect, useRef, useState } from "react";

/*
  Три игри во случаен редослед: реакција, меморија, следење.
  <Games onFinish={(results) => ...} />

  results = {
    reaction: { trials:[{correct, ms}], falseStarts, accuracy, medianMs, score },
    memory:   { correct, total: 8, order, score },
    tracking: { onDotMs, totalMs, score }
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

  useEffect(() => {
    setPhase("wait");
    timer.current = setTimeout(() => {
      setDir(Math.random() < 0.5 ? "left" : "right");
      setMsg("");
      setPhase("go");
    }, 1000 + Math.random() * 3000); // 1-4 секунди
    return () => clearTimeout(timer.current);
  }, [round, attempt]);

  useEffect(() => {
    if (phase === "go") startAt.current = performance.now();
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

  function press(side) {
    if (phase === "wait") {
      falseStarts.current += 1;
      clearTimeout(timer.current);
      setMsg("Прерано. Чекај да позелени.");
      setAttempt((a) => a + 1);
      return;
    }
    if (phase !== "go") return;
    const ms = Math.round(performance.now() - startAt.current);
    const correct = side === dir;
    results.current.push({ correct, ms });
    setMsg(correct ? `Точно, ${ms} ms` : "Грешно");
    setPhase("feedback");
    timer.current = setTimeout(() => {
      if (round + 1 >= ROUNDS) finish();
      else {
        setMsg("");
        setRound(round + 1);
      }
    }, 800);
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
  const [left, setLeft] = useState(5);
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
const HIT_RADIUS = 46; // px: колку блиску до центарот на точката се брои

function TrackingGame({ onDone }) {
  const arena = useRef(null);
  const dot = useRef(null);
  const bar = useRef(null);
  const pointer = useRef({ down: false, x: -999, y: -999 });
  const duration = useRef(8000 + Math.random() * 5000); // 8-13 секунди
  const phase = useRef(Math.random() * 6);
  const finished = useRef(false);

  useEffect(() => {
    let raf;
    let last = performance.now();
    let elapsed = 0;
    let onDot = 0;

    function frame(now) {
      const dt = Math.min(now - last, 50);
      last = now;
      elapsed += dt;
      const el = arena.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      const t = elapsed / 1000;
      const p = phase.current;
      const cx = w * (0.5 + 0.36 * Math.sin(0.9 * t + p) + 0.08 * Math.sin(2.3 * t));
      const cy = h * (0.5 + 0.36 * Math.sin(1.3 * t + p * 1.7) + 0.08 * Math.sin(1.9 * t + 0.7));
      dot.current.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%)`;

      const { down, x, y } = pointer.current;
      const hit = down && Math.hypot(x - cx, y - cy) <= HIT_RADIUS;
      if (hit) onDot += dt;
      dot.current.classList.toggle("on", hit);
      bar.current.style.width = `${Math.min(100, (elapsed / duration.current) * 100)}%`;

      if (elapsed >= duration.current) {
        if (!finished.current) {
          finished.current = true;
          onDone({
            onDotMs: Math.round(onDot),
            totalMs: Math.round(duration.current),
            score: Math.round((onDot / duration.current) * 100),
          });
        }
        return;
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setPointer(e, down) {
    const r = arena.current.getBoundingClientRect();
    pointer.current = { down, x: e.clientX - r.left, y: e.clientY - r.top };
  }

  return (
    <div className="dg-track">
      <p className="dg-top">Држи го прстот на точката</p>
      <div
        ref={arena}
        className="dg-arena"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setPointer(e, true);
        }}
        onPointerMove={(e) => pointer.current.down && setPointer(e, true)}
        onPointerUp={(e) => setPointer(e, false)}
        onPointerCancel={(e) => setPointer(e, false)}
      >
        <div ref={dot} className="dg-dot" />
      </div>
      <div className="dg-progress"><div ref={bar} /></div>
    </div>
  );
}

/* ---------------- ОРГАНИЗАТОР ---------------- */
const GAMES = {
  reaction: {
    title: "Тест на реакција",
    text: "Екранот е црвен. Кога ќе позелени, се појавува стрелка. Притисни Лево или Десно, според насоката на стрелката, најбрзо што можеш. Има 5 обиди.",
    Game: ReactionGame,
  },
  memory: {
    title: "Тест на меморија",
    text: "Ќе видиш 8 коцки со броеви од 1 до 8. Имаш 5 секунди да ги запомниш местата. Потоа броевите се кријат, а ти ги допираш коцките по редослед од 1 до 8.",
    Game: MemoryGame,
  },
  tracking: {
    title: "Тест на следење",
    text: "По екранот се движи точка. Држи го прстот на неа додека не заврши времето и следи ја каде и да оди. Не го дигај прстот.",
    Game: TrackingGame,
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
          <p className="dg-step">Игра {idx + 1} од {order.length}</p>
          <h1>{title}</h1>
          <p className="dg-text">{text}</p>
          <button type="button" autoFocus onClick={() => setStarted(true)}>Почни</button>
        </div>
      )}
    </div>
  );
}

const css = `
.dg { --asphalt:#1c2430; --line:#f2c230; --paper:#f4f6f7; --ok:#1e8e4e; --bad:#b3261e;
  min-height:100vh; min-height:100dvh; display:flex; flex-direction:column;
  background:var(--asphalt); color:#fff; font-family:"Segoe UI",system-ui,-apple-system,Roboto,sans-serif; box-sizing:border-box; }
.dg *, .dg *::before, .dg *::after { box-sizing:border-box; }
.dg button { font:inherit; font-weight:700; border:0; border-radius:10px; padding:16px; cursor:pointer; }
.dg button:focus-visible { outline:3px solid #8ab4f8; outline-offset:2px; }
.dg-top { margin:0; padding:16px; text-align:center; font-weight:600; }
.dg-intro { margin:auto; max-width:440px; padding:24px; }
.dg-intro h1 { margin:4px 0 12px; font-size:1.7rem; }
.dg-step { margin:0; color:var(--line); font-weight:600; }
.dg-text { line-height:1.55; margin:0 0 24px; max-width:52ch; }
.dg-intro button { width:100%; background:var(--line); color:var(--asphalt); }

.dg-react { flex:1; display:flex; flex-direction:column; transition:none; }
.dg-react.wait { background:#b3261e; }
.dg-react.go { background:#1e8e4e; }
.dg-react.feedback { background:var(--asphalt); }
.dg-center { flex:1; display:grid; place-items:center; text-align:center; padding:0 16px; }
.dg-arrow { font-size:9rem; line-height:1; font-weight:700; }
.dg-msg { font-size:1.5rem; font-weight:600; }
.dg-btns { display:grid; grid-template-columns:1fr 1fr; gap:12px; padding:16px; }
.dg-btns button { background:#fff; color:var(--asphalt); padding:22px 8px; font-size:1.15rem; }

.dg-mem { flex:1; display:flex; flex-direction:column; align-items:center; }
.dg-grid { display:grid; gap:8px; width:min(92vw,380px); aspect-ratio:4/5; margin:8px 0 24px; }
.dg-tile { background:#2c3a4b; color:#fff; font-size:1.6rem; padding:0; border-radius:10px; border:2px solid #3d4d61; }
.dg-tile.tapped { background:#4a5a6e; color:var(--line); }
.dg-tile.ok { background:var(--ok); border-color:var(--ok); }
.dg-tile.bad { background:var(--bad); border-color:var(--bad); }

.dg-track { flex:1; display:flex; flex-direction:column; }
.dg-arena { flex:1; position:relative; margin:0 16px; border-radius:14px; background:#243040; touch-action:none; user-select:none; overflow:hidden; min-height:320px; }
.dg-dot { position:absolute; left:0; top:0; width:56px; height:56px; border-radius:50%; background:var(--line); border:4px solid #fff3c4; will-change:transform; }
.dg-dot.on { background:#5ee08a; border-color:#d6f8e0; }
.dg-progress { height:8px; margin:16px; background:#2c3a4b; border-radius:4px; overflow:hidden; }
.dg-progress > div { height:100%; width:0; background:var(--line); }
`;
