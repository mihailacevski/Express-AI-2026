import { useState } from "react";

/*
  Прв екран: возраст + искуство со возачка дозвола + пол + тежина.
  Кога корисникот ќе продолжи, се повикува onComplete(profile) и профилот
  се зачувува во localStorage (клуч "driveCheckProfile").

  profile = {
    age: 25,
    licence: "under2" | "over2",
    novice: true | false,
    sex: "male" | "female",
    weight_kg: 75
  }
*/

const STORAGE_KEY = "driveCheckProfile";

const css = `
.dc {
  --asphalt: #1c2430;
  --line: #f2c230;
  --paper: #f4f6f7;
  --ink: #1c2430;
  --muted: #5d6b7a;
  --danger: #b3261e;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px 16px;
  background: var(--asphalt);
  font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif;
  color: var(--ink);
  box-sizing: border-box;
}
.dc *, .dc *::before, .dc *::after { box-sizing: border-box; }
.dc-card {
  width: 100%;
  max-width: 440px;
  background: var(--paper);
  border-radius: 14px;
  padding: 32px 28px 28px;
  position: relative;
  overflow: hidden;
}
.dc-card::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 8px;
  background: repeating-linear-gradient(
    to bottom, var(--line) 0 22px, transparent 22px 36px
  );
}
.dc h1 { margin: 0 0 8px; font-size: 1.6rem; line-height: 1.2; }
.dc-lead { margin: 0 0 24px; color: var(--muted); line-height: 1.5; max-width: 52ch; }
.dc-field { margin-bottom: 20px; }
.dc-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.dc label { display: block; font-weight: 600; margin-bottom: 6px; }
.dc input, .dc select {
  width: 100%;
  font: inherit;
  padding: 12px 14px;
  border: 2px solid #c5ced6;
  border-radius: 8px;
  background: #fff;
  color: var(--ink);
}
.dc input:focus-visible, .dc select:focus-visible, .dc button:focus-visible {
  outline: 3px solid #1a73e8;
  outline-offset: 2px;
}
.dc [aria-invalid="true"] { border-color: var(--danger); }
.dc-error { margin: 6px 0 0; color: var(--danger); font-size: 0.9rem; }
.dc-hint { margin: 6px 0 0; color: var(--muted); font-size: 0.9rem; }
.dc button {
  width: 100%;
  font: inherit;
  font-weight: 700;
  padding: 14px;
  border: 0;
  border-radius: 8px;
  background: var(--asphalt);
  color: #fff;
  cursor: pointer;
}
.dc button:hover { background: #2c3a4b; }
.dc-disclaimer { margin: 18px 0 0; font-size: 0.8rem; color: var(--muted); line-height: 1.4; }
@media (prefers-reduced-motion: no-preference) {
  .dc button { transition: background 0.15s; }
}
`;

export default function ProfileStep({ onComplete = () => {} }) {
  const [age, setAge] = useState("");
  const [licence, setLicence] = useState("");
  const [sex, setSex] = useState("");
  const [weight, setWeight] = useState("");
  const [touched, setTouched] = useState(false);

  const ageNum = Number(age);
  const ageError =
    age === ""
      ? "Внеси ја твојата возраст."
      : !Number.isInteger(ageNum) || ageNum < 18 || ageNum > 99
        ? "Возраста мора да биде помеѓу 18 и 99 години."
        : "";

  const licenceError = licence === "" ? "Избери колку долго имаш дозвола." : "";
  const sexError = sex === "" ? "Избери пол." : "";

  const weightNum = Number(weight);
  const weightError =
    weight === ""
      ? "Внеси телесна тежина."
      : Number.isNaN(weightNum) || weightNum < 30 || weightNum > 300
        ? "Тежината мора да биде помеѓу 30 и 300 kg."
        : "";

  const isValid = !ageError && !licenceError && !sexError && !weightError;

  function handleSubmit() {
    setTouched(true);
    if (!isValid) return;

    const result = {
      age: ageNum,
      licence, // "under2" или "over2"
      novice: licence === "under2",
      sex, // "male" или "female"
      weight_kg: Math.round(weightNum * 10) / 10,
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
    } catch (e) {
      // ако зачувувањето не успее, продолжуваме без него
    }
    onComplete(result);
  }

  return (
    <div className="dc">
      <style>{css}</style>
      <main className="dc-card">
        <h1>Провери дали си способен да возиш</h1>
        <p className="dc-lead">
          Кратко поставување на профилот, па следуваат тестови за реакција и
          меморија. Резултатите ги споредуваме со твојата нормала.
        </p>

        <div className="dc-row">
          <div className="dc-field">
            <label htmlFor="age">Возраст</label>
            <input
              id="age"
              type="number"
              inputMode="numeric"
              min="18"
              max="99"
              placeholder="на пр. 25"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              aria-invalid={touched && !!ageError}
              aria-describedby={touched && ageError ? "age-err" : undefined}
            />
            {touched && ageError && (
              <p id="age-err" className="dc-error">{ageError}</p>
            )}
          </div>

          <div className="dc-field">
            <label htmlFor="sex">Пол</label>
            <select
              id="sex"
              value={sex}
              onChange={(e) => setSex(e.target.value)}
              aria-invalid={touched && !!sexError}
              aria-describedby={touched && sexError ? "sex-err" : undefined}
            >
              <option value="">Избери</option>
              <option value="male">маж</option>
              <option value="female">жена</option>
            </select>
            {touched && sexError && (
              <p id="sex-err" className="dc-error">{sexError}</p>
            )}
          </div>
        </div>

        <div className="dc-field">
          <label htmlFor="weight">Тежина (kg)</label>
          <input
            id="weight"
            type="number"
            inputMode="decimal"
            min="30"
            max="300"
            step="0.5"
            placeholder="на пр. 75"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            aria-invalid={touched && !!weightError}
            aria-describedby={touched && weightError ? "weight-err" : undefined}
          />
          {touched && weightError && (
            <p id="weight-err" className="dc-error">{weightError}</p>
          )}
        </div>

        <div className="dc-field">
          <label htmlFor="licence">Колку долго имаш возачка дозвола?</label>
          <select
            id="licence"
            value={licence}
            onChange={(e) => setLicence(e.target.value)}
            aria-invalid={touched && !!licenceError}
            aria-describedby={touched && licenceError ? "lic-err" : "lic-hint"}
          >
            <option value="">Избери</option>
            <option value="under2">Под 2 години</option>
            <option value="over2">Над 2 години</option>
          </select>
          {touched && licenceError ? (
            <p id="lic-err" className="dc-error">{licenceError}</p>
          ) : (
            <p id="lic-hint" className="dc-hint">
              За возачи со помалку од 2 години искуство примениме построги критериуми.
            </p>
          )}
        </div>

        <button type="button" onClick={handleSubmit}>
          Продолжи
        </button>

        <p className="dc-disclaimer">
          Ова не е медицинска или правна алатка и не го заменува алкотестот.
        </p>
      </main>
    </div>
  );
}
