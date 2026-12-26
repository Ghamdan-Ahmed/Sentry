const COOLDOWN_MS = 850

let ctx = null
let enabled = true
const lastPlayed = Object.create(null)

function getAudioContext() {
    if (ctx) return ctx
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    ctx = new AudioCtx()
    return ctx
}

export function unlockAudio() {
    const audio = getAudioContext()
    if (!audio) return
    if (audio.state === "suspended") {
        audio.resume().catch(() => {})
    }
}

function setupAutoUnlock() {
    const events = ["pointerdown", "keydown", "touchstart", "click"]
    const handleUnlock = () => {
        unlockAudio()
        for (const ev of events) {
            window.removeEventListener(ev, handleUnlock, true)
        }
    }
    for (const ev of events) {
        window.addEventListener(ev, handleUnlock, { capture: true, passive: true })
    }
}

setupAutoUnlock()

export function isEnabled() {
    return enabled
}

export function setEnabled(value) {
    enabled = Boolean(value)
    if (enabled) unlockAudio()
    return enabled
}

export function toggleEnabled() {
    return setEnabled(!enabled)
}

function createNoiseBuffer(audio, durationSec) {
    const length = Math.max(1, Math.floor(audio.sampleRate * durationSec))
    const buffer = audio.createBuffer(1, length, audio.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1
    }
    return buffer
}

function playOpen(audio, now) {
    // Latch click
    const clickOsc = audio.createOscillator()
    const clickGain = audio.createGain()
    clickOsc.type = "triangle"
    clickOsc.frequency.setValueAtTime(520, now)
    clickOsc.frequency.exponentialRampToValueAtTime(180, now + 0.045)
    clickGain.gain.setValueAtTime(0.14, now)
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    clickOsc.connect(clickGain).connect(audio.destination)
    clickOsc.start(now)
    clickOsc.stop(now + 0.055)

    // Subtle rising wood/hinge sweep
    const sweepOsc = audio.createOscillator()
    const sweepGain = audio.createGain()
    sweepOsc.type = "sine"
    sweepOsc.frequency.setValueAtTime(140, now + 0.03)
    sweepOsc.frequency.exponentialRampToValueAtTime(240, now + 0.24)
    sweepGain.gain.setValueAtTime(0.001, now + 0.03)
    sweepGain.gain.linearRampToValueAtTime(0.08, now + 0.08)
    sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26)
    sweepOsc.connect(sweepGain).connect(audio.destination)
    sweepOsc.start(now + 0.03)
    sweepOsc.stop(now + 0.27)
}

function playClose(audio, now) {
    // Low door thud
    const thudOsc = audio.createOscillator()
    const thudGain = audio.createGain()
    thudOsc.type = "sine"
    thudOsc.frequency.setValueAtTime(135, now)
    thudOsc.frequency.exponentialRampToValueAtTime(42, now + 0.14)
    thudGain.gain.setValueAtTime(0.28, now)
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    thudOsc.connect(thudGain).connect(audio.destination)
    thudOsc.start(now)
    thudOsc.stop(now + 0.17)

    // Short latch/frame impact noise
    const noise = audio.createBufferSource()
    noise.buffer = createNoiseBuffer(audio, 0.07)
    const filter = audio.createBiquadFilter()
    filter.type = "lowpass"
    filter.frequency.setValueAtTime(650, now)
    const noiseGain = audio.createGain()
    noiseGain.gain.setValueAtTime(0.16, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065)
    noise.connect(filter).connect(noiseGain).connect(audio.destination)
    noise.start(now)
    noise.stop(now + 0.07)
}

function playKnock(audio, now) {
    // Resonant wood knock
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = "triangle"
    osc.frequency.setValueAtTime(210, now)
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.075)
    gain.gain.setValueAtTime(0.26, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085)
    osc.connect(gain).connect(audio.destination)
    osc.start(now)
    osc.stop(now + 0.09)

    // Crisp transient tap
    const noise = audio.createBufferSource()
    noise.buffer = createNoiseBuffer(audio, 0.04)
    const filter = audio.createBiquadFilter()
    filter.type = "bandpass"
    filter.frequency.setValueAtTime(900, now)
    filter.Q.setValueAtTime(1.8, now)
    const noiseGain = audio.createGain()
    noiseGain.gain.setValueAtTime(0.18, now)
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035)
    noise.connect(filter).connect(noiseGain).connect(audio.destination)
    noise.start(now)
    noise.stop(now + 0.04)
}

function playShake(audio, now) {
    // Rapid rattling bursts
    const offsets = [0, 0.065, 0.135, 0.21]
    for (let i = 0; i < offsets.length; i++) {
        const t = now + offsets[i]
        const osc = audio.createOscillator()
        const gain = audio.createGain()
        osc.type = "square"
        osc.frequency.setValueAtTime(110 + (i % 2) * 30, t)
        osc.frequency.exponentialRampToValueAtTime(55, t + 0.045)
        gain.gain.setValueAtTime(0.09, t)
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05)
        osc.connect(gain).connect(audio.destination)
        osc.start(t)
        osc.stop(t + 0.055)
    }
}

export function playEvent(name) {
    if (!enabled) return
    const key = String(name || "").trim().toLowerCase()
    if (!key || key === "idle") return

    const nowMs = performance.now()
    const prevMs = lastPlayed[key] || 0
    if (nowMs - prevMs < COOLDOWN_MS) return

    const audio = getAudioContext()
    if (!audio) return
    if (audio.state === "suspended") {
        audio.resume().catch(() => {})
    }

    lastPlayed[key] = nowMs
    const now = audio.currentTime

    if (key === "open") {
        playOpen(audio, now)
    } else if (key === "close") {
        playClose(audio, now)
    } else if (key === "knock") {
        playKnock(audio, now)
    } else if (key === "shake") {
        playShake(audio, now)
    }
}
