import { useState } from "react";
import ProfileStep from "./ProfileStep (1)";
import Games from "./Games";
import AlcoholChatStep, { computeLocalBac } from "./AlcoholChatStep";

const API_BASE = import.meta?.env?.VITE_API_URL || "http://127.0.0.1:8000";

const css = `
.app-shell {
  min-height: 100vh;
  background: #1c2430;
  color: #1c2430;
  font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
  padding: 20px 16px;
  display: flex;
  flex-direction: column;
  align-items: center;
  box-sizing: border-box;
}
.app-shell *, .app-shell *::before, .app-shell *::after { box-sizing: border-box; }
.app-card {
  width: 100%;
  max-width: 500px;
  background: #f4f6f7;
  border-radius: 14px;
  padding: 24px;
  position: relative;
  overflow: hidden;
}
.app-card::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 8px;
  background: repeating-linear-gradient(
    to bottom, #f2c230 0 22px, transparent 22px 36px
  );
}
.app-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 18px;
}
.app-tab {
  font: inherit;
  font-weight: 700;
  padding: 11px 12px;
  border-radius: 8px;
  border: 2px solid #1c2430;
  background: #fff;
  color: #1c2430;
  cursor: pointer;
}
.app-tab.active {
  background: #1c2430;
  color: #f2c230;
}
.app-top-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  font-size: 0.85rem;
  color: #5d6b7a;
}
.app-new-user-btn {
  font: inherit;
  font-weight: 700;
  font-size: 0.82rem;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #1c2430;
  background: transparent;
  color: #1c2430;
  cursor: pointer;
}
.app-modal-bg { position:fixed; inset:0; background:rgba(10,15,22,.72); display:grid; place-items:center; padding:16px; z-index:20; }
.app-modal { background:#f4f6f7; color:#1c2430; border-radius:14px; padding:24px; width:100%; max-width:420px; font-family:"Segoe UI",system-ui,sans-serif; }
.app-modal h2 { margin:0 0 8px; font-size:1.25rem; }
.app-modal p { margin:0 0 18px; line-height:1.5; color:#5d6b7a; }
.app-modal .warn-box { background:#ffebee; border:1px solid #ef9a9a; color:#b3261e; border-radius:8px; padding:10px 12px; margin-bottom:16px; font-weight:600; font-size:0.9rem; }
.app-modal .row { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.app-modal button { font:inherit; font-weight:700; padding:12px; border-radius:8px; border:2px solid #1c2430; cursor:pointer; }
.app-modal .primary { background:#1c2430; color:#fff; }
.app-modal .secondary { background:transparent; color:#1c2430; }
.app-done { min-height:100vh; display:grid; place-items:center; background:#1c2430; color:#fff; padding:24px; font-family:"Segoe UI",system-ui,sans-serif; width:100%; }
.app-done .inner { max-width:440px; width:100%; }
.app-done li { margin:6px 0; }
.app-done .restart-btn { width:100%; margin-top:16px; padding:13px; border-radius:8px; border:0; background:#f2c230; color:#1c2430; font:inherit; font-weight:700; cursor:pointer; }
`;

export default function App() {
  // stage: "profile" | "hub" | "games" | "done"
  const [stage, setStage] = useState("profile");
  const [activeTab, setActiveTab] = useState("games"); // "games" | "bac_chat"
  const [profile, setProfile] = useState(null);
  const [driverId, setDriverId] = useState(null);
  const [drinks, setDrinks] = useState([]);
  const [elapsedHours, setElapsedHours] = useState(null);
  const [bacInfo, setBacInfo] = useState({ promili: 0, is_illegal: false });
  const [showIllegalWarning, setShowIllegalWarning] = useState(false);
  const [results, setResults] = useState(null);
  const [formKey, setFormKey] = useState(0);

  async function handleProfileComplete(p) {
    setProfile(p);
    setDrinks([]);
    setElapsedHours(null);
    setBacInfo({ promili: 0, is_illegal: false });
    setResults(null);

    try {
      const resp = await fetch(`${API_BASE}/api/profiles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      if (resp.ok) {
        const data = await resp.json();
        setDriverId(data.driver_id ?? null);
      }
    } catch {
      // локален тек продолжува и без активен backend
    }

    setActiveTab("games");
    setStage("hub");
  }

  function requestStartGames() {
    const currentBac = computeLocalBac(profile, drinks, elapsedHours ?? 0);
    setBacInfo(currentBac);
    if (currentBac.is_illegal) {
      setShowIllegalWarning(true);
    } else {
      setStage("games");
    }
  }

  async function handleFinishGames(r) {
    setResults(r);
    setStage("done");

    if (profile) {
      try {
        await fetch(`${API_BASE}/api/sessions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            driver_id: driverId,
            profile,
            mode: "baseline",
            is_sober_rested: !bacInfo.is_illegal,
            results: r,
          }),
        });
      } catch {
        // игнорирај мрежна грешка во офлајн режим
      }
    }
  }

  function startNewSessionAsNewUser() {
    try {
      localStorage.removeItem("driveCheckProfile");
    } catch {
      // игнорирај
    }
    setProfile(null);
    setDriverId(null);
    setDrinks([]);
    setElapsedHours(null);
    setBacInfo({ promili: 0, is_illegal: false });
    setShowIllegalWarning(false);
    setResults(null);
    setActiveTab("games");
    setFormKey((k) => k + 1);
    setStage("profile");
  }

  if (stage === "profile") {
    return (
      <ProfileStep
        key={formKey}
        onComplete={handleProfileComplete}
      />
    );
  }

  if (stage === "games") {
    return <Games onFinish={handleFinishGames} />;
  }

  if (stage === "done") {
    return (
      <div className="app-done">
        <style>{css}</style>
        <div className="inner">
          <h1>Тестовите се завршени</h1>
          {results && (
            <ul>
              <li>Реакција: {results.reaction?.score ?? 0}/100</li>
              <li>Меморија: {results.memory?.score ?? 0}/100</li>
              <li>Следење: {results.tracking?.score ?? 0}/100</li>
              <li>Brake or Go: {results.brake?.score ?? 0}/100</li>
            </ul>
          )}
          <button type="button" className="restart-btn" onClick={startNewSessionAsNewUser}>
            Нова сесија (нов профил)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <style>{css}</style>
      <div className="app-card">
        <div className="app-top-bar">
          <span>
            Профил: <strong>{profile?.sex === "female" ? "жена" : "маж"}</strong>, {profile?.weight_kg} kg, {profile?.age} год.
          </span>
          <button type="button" className="app-new-user-btn" onClick={startNewSessionAsNewUser}>
            Нов профил
          </button>
        </div>

        <div className="app-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "games"}
            className={`app-tab ${activeTab === "games" ? "active" : ""}`}
            onClick={() => setActiveTab("games")}
          >
            Игра
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bac_chat"}
            className={`app-tab ${activeTab === "bac_chat" ? "active" : ""}`}
            onClick={() => setActiveTab("bac_chat")}
          >
            Калкулатор на промили
          </button>
        </div>

        {activeTab === "games" ? (
          <div>
            <h1 style={{ margin: "0 0 8px", fontSize: "1.45rem" }}>Тестирање на рефлекси</h1>
            <p style={{ margin: "0 0 18px", color: "#5d6b7a", lineHeight: 1.5 }}>
              Следуваат 4 кратки игри (реакција, меморија, следење и BRAKE or GO).
            </p>
            <button
              type="button"
              onClick={requestStartGames}
              style={{
                width: "100%",
                font: "inherit",
                fontWeight: 700,
                padding: "13px",
                border: 0,
                borderRadius: 8,
                background: "#1c2430",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              Започни игри
            </button>
          </div>
        ) : (
          <AlcoholChatStep
            profile={profile}
            drinks={drinks}
            onDrinksChange={setDrinks}
            elapsedHours={elapsedHours}
            onElapsedChange={setElapsedHours}
            onBacUpdate={setBacInfo}
            onContinueToGames={requestStartGames}
          />
        )}
      </div>

      {showIllegalWarning && (
        <div className="app-modal-bg">
          <div className="app-modal" role="dialog" aria-modal="true">
            <h2>Предупредување за возење</h2>
            <div className="warn-box">
              Проценето ниво: {bacInfo.promili.toFixed(2)} ‰ — Моментално предлагаме да не возиш бидејќи нивото на алкохол е против законот во Македонија.
            </div>
            <p>
              Оваа симулација е само за информирање и тестирање. Дали сепак сакаш да продолжиш кон игрите?
            </p>
            <div className="row">
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setShowIllegalWarning(false);
                  setActiveTab("bac_chat");
                }}
              >
                Назад во калкулатор
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setShowIllegalWarning(false);
                  setStage("games");
                }}
              >
                Продолжи кон игри
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
