import { useState } from "react";
import { Shell } from "./ui";

const DEMO_PROFILE = { age: "24", licence: "over2", weight: "75", sex: "male" };

function Chips({ id, value, onChange, options, invalid, describedBy }) {
    return (
        <div
            className="sd-chips"
            role="group"
            aria-labelledby={id}
            aria-invalid={invalid}
            aria-describedby={describedBy}
        >
            {options.map((o) => (
                <button
                    key={o.value}
                    type="button"
                    className="sd-chip"
                    aria-pressed={value === o.value}
                    onClick={() => onChange(o.value)}
                >
                    {o.label}
                    {o.hint && <small>{o.hint}</small>}
                </button>
            ))}
        </div>
    );
}

export default function ProfileStep({ onComplete = () => {}, onBack }) {
    const [age, setAge] = useState("");
    const [licence, setLicence] = useState("");
    const [weight, setWeight] = useState("");
    const [sex, setSex] = useState("");
    const [touched, setTouched] = useState(false);

    const ageNum = Number(age);
    const weightNum = Number(weight);

    const ageError =
        age === ""
            ? "Внеси ја твојата возраст."
            : !Number.isInteger(ageNum) || ageNum < 18 || ageNum > 99
                ? "Возраста мора да биде помеѓу 18 и 99 години."
                : "";
    const licenceError = licence === "" ? "Избери колку долго имаш дозвола." : "";
    const weightError =
        weight === ""
            ? "Внеси ја твојата тежина."
            : !Number.isFinite(weightNum) || weightNum < 30 || weightNum > 300
                ? "Тежината мора да биде помеѓу 30 и 300 kg."
                : "";
    const sexError = sex === "" ? "Избери пол." : "";

    const isValid = !ageError && !licenceError && !weightError && !sexError;

    function handleSubmit(e) {
        e.preventDefault();
        setTouched(true);
        if (!isValid) return;
        onComplete({
            age: ageNum,
            licence,
            novice: licence === "under2",
            weight: weightNum,
            sex,
        });
    }

    function fillDemo() {
        setAge(DEMO_PROFILE.age);
        setLicence(DEMO_PROFILE.licence);
        setWeight(DEMO_PROFILE.weight);
        setSex(DEMO_PROFILE.sex);
    }

    const err = (cond, id, text) =>
        touched && cond ? <p id={id} className="sd-error">{text}</p> : null;

    return (
        <Shell
            step={0}
            actions={onBack && (
                <button type="button" className="sd-link" onClick={onBack}>
                    Назад
                </button>
            )}
        >
            <form onSubmit={handleSubmit} noValidate>
                <h1>Кажи ни нешто за себе</h1>
                <p className="sd-lead">
                    Четири податоци. Со нив SafeDrive ги пресметува промилите (Widmark формула) и знае кој
                    законски лимит важи за тебе.
                </p>

                <div className="sd-row">
                    <div className="sd-field">
                        <label htmlFor="age">Возраст</label>
                        <input
                            id="age"
                            className="sd-input"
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
                        {err(ageError, "age-err", ageError)}
                    </div>

                    <div className="sd-field">
                        <label htmlFor="weight">Тежина (kg)</label>
                        <input
                            id="weight"
                            className="sd-input"
                            type="number"
                            inputMode="decimal"
                            min="30"
                            max="300"
                            step="any"
                            placeholder="на пр. 75"
                            value={weight}
                            onChange={(e) => setWeight(e.target.value)}
                            aria-invalid={touched && !!weightError}
                            aria-describedby={touched && weightError ? "weight-err" : undefined}
                        />
                        {err(weightError, "weight-err", weightError)}
                    </div>
                </div>

                <div className="sd-field">
                    <span className="sd-label" id="sex-label">Пол</span>
                    <Chips
                        id="sex-label"
                        value={sex}
                        onChange={setSex}
                        invalid={touched && !!sexError}
                        describedBy={touched && sexError ? "sex-err" : undefined}
                        options={[
                            { value: "male", label: "Машко" },
                            { value: "female", label: "Женско" },
                        ]}
                    />
                    {err(sexError, "sex-err", sexError)}
                </div>

                <div className="sd-field">
                    <span className="sd-label" id="lic-label">Колку долго имаш возачка дозвола?</span>
                    <Chips
                        id="lic-label"
                        value={licence}
                        onChange={setLicence}
                        invalid={touched && !!licenceError}
                        describedBy={touched && licenceError ? "lic-err" : undefined}
                        options={[
                            { value: "under2", label: "Под 2 години", hint: "Почетник, лимит 0.00 ‰" },
                            { value: "over2", label: "2 или повеќе", hint: "Лимит 0.50 ‰" },
                        ]}
                    />
                    {err(licenceError, "lic-err", licenceError)}
                </div>

                <button type="submit" className="sd-btn">
                    Продолжи
                </button>
                <div style={{ textAlign: "center", marginTop: 8 }}>
                    <button type="button" className="sd-textlink" onClick={fillDemo}>
                        Пополни демо профил
                    </button>
                </div>

                <p className="sd-disclaimer">
                    Не бараме име ниту е-пошта. Податоците се користат само за проценката.
                </p>
            </form>
        </Shell>
    );
}
