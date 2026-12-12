import { Capacitor } from '@capacitor/core'

/*
  Врска со FastAPI backend-от (папка /backend).
  Локалната SQLite база (src/database/db.js) останува главна; backend-от е
  дополнение, па апликацијата работи и кога backend-от не е достапен.
*/

const fromEnv = import.meta.env.VITE_API_URL

// Android емулаторот го гледа компјутерот на 10.0.2.2
const fallback =
    Capacitor.getPlatform() === 'android'
        ? 'http://10.0.2.2:8000'
        : 'http://127.0.0.1:8000'

export const API_BASE = (fromEnv || fallback).replace(/\/$/, '')

// Профилот од ProfileStep_1 ја чува тежината како `weight`, а backend-от очекува `weight_kg`.
export function toApiProfile(profile) {
    if (!profile) return null
    return {
        age: profile.age,
        licence: profile.licence,
        novice: Boolean(profile.novice),
        sex: profile.sex,
        weight_kg: profile.weight_kg ?? profile.weight,
    }
}

const DRIVER_KEY = 'safedrive_driver_id'

function storedDriverId() {
    try {
        return localStorage.getItem(DRIVER_KEY)
    } catch {
        return null
    }
}

async function postSession(driverId, profile, results, isSoberRested) {
    return fetch(`${API_BASE}/api/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            driver_id: driverId,
            profile: toApiProfile(profile),
            mode: 'baseline',
            is_sober_rested: isSoberRested,
            results,
        }),
    })
}

/*
  Го праќа завршениот обид до backend-от и го памти driver_id на уредот,
  за да се гради личен просек (baseline) од трезни проверки.
  Враќа { driver_id, baseline, needed_for_baseline } или null. Никогаш не фрла грешка.
*/
export async function syncSessionToBackend(profile, results, isSoberRested) {
    try {
        let resp = await postSession(storedDriverId(), profile, results, isSoberRested)
        if (resp.status === 404 || resp.status === 400) {
            // Зачуваниот возач не постои (на пр. нова база): почни одново.
            resp = await postSession(null, profile, results, isSoberRested)
        }
        if (!resp.ok) return null
        const data = await resp.json()
        try {
            if (data.driver_id != null) localStorage.setItem(DRIVER_KEY, String(data.driver_id))
        } catch {
            /* localStorage не е достапен */
        }
        return data
    } catch (error) {
        console.warn('Backend не е достапен, сесијата е зачувана само локално.', error)
        return null
    }
}

// Кратко AI објаснување за извештајот. Враќа текст или null.
export async function fetchAdvice(payload, timeoutMs = 60000) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs)
    try {
        const resp = await fetch(`${API_BASE}/api/advice`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: ctrl.signal,
        })
        if (!resp.ok) return null
        const data = await resp.json()
        return data.advice || null
    } catch {
        return null
    } finally {
        clearTimeout(timer)
    }
}
