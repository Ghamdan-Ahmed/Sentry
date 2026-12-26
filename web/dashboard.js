import * as sfx from "./sfx.js"

const get = id => document.getElementById(id)

const sfxToggle = get("sfxToggle")
if (sfxToggle) {
    sfxToggle.addEventListener("click", () => {
        const on = sfx.toggleEnabled()
        sfxToggle.textContent = on ? "SFX: ON" : "SFX: OFF"
        sfxToggle.setAttribute("aria-pressed", String(on))
    })
}

const samples = []
const inferenceSamples = []
const incidents = []
const activity = []

let armed = false
let countdown = 0
let activeAlert = null

let currentEvent = "Idle"
let lastMotion = 0
let lastLog = ""
let lastLogTime = 0

let doorOpen = false
let locked = false

let knocks = []
let pulls = []
let reversals = []

let lastDirection = 0
let lastPosition = null
let lastReversal = 0
let lastPull = -Infinity
let lastShake = -Infinity
let previousMotion = ""
let motionSince = 0
let knockDeadline = 0

let modelConnected = false
let analyzing = false
let modelTimer = null
let modelGeneration = 0

let comparison = "Idle"
let comparisonUntil = 0
let nextIncident = 1

const color = {
    normal: "#82dbb3",
    armed: "#79afff",
    warning: "#eca64b",
    critical: "#ed5959"
}

function timestamp() {
    return new Date().toLocaleTimeString("en-GB")
}

function log(message, force = false) {
    const now = performance.now()

    if (
        !force &&
        message === lastLog &&
        now - lastLogTime < 2500
    ) return

    activity.unshift(timestamp() + "  " + message)

    if (activity.length > 8) activity.pop()

    lastLog = message
    lastLogTime = now

    get("log").textContent = activity.join("\n")
}

function showTab(name) {
    document.querySelectorAll(".tab").forEach(tab => {
        tab.hidden = tab.id !== name
    })

    document.querySelectorAll("[data-tab]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.tab === name
        )
    })
}

document.querySelectorAll("[data-tab]").forEach(button => {
    button.onclick = () => showTab(button.dataset.tab)
})

function record(sample) {
    inferenceSamples.push(sample)

    if (inferenceSamples.length > 900) {
        inferenceSamples.shift()
    }

    samples.push(sample)

    while (samples.length > 500) {
        samples.shift()
    }
}

function stats(data) {
    let peakAccel = 0
    let peakGyro = 0
    let sum = 0
    let rotation = 0

    for (const sample of data) {
        const accel = Math.hypot(
            sample.accel_x,
            sample.accel_y,
            sample.accel_z
        )

        const gyro = Math.hypot(
            sample.gyro_x,
            sample.gyro_y,
            sample.gyro_z
        )

        peakAccel = Math.max(peakAccel, accel)
        peakGyro = Math.max(peakGyro, gyro)

        sum += accel * accel
        rotation += gyro * 0.01
    }

    return {
        peakAccel,
        peakGyro,
        rms: Math.sqrt(sum / Math.max(1, data.length)),
        rotation: rotation * 180 / Math.PI
    }
}

function graph(id, values, lineColor, minimum) {
    const canvas = get(id)
    const ctx = canvas.getContext("2d")

    if (canvas.width !== 600) {
        canvas.width = 600
        canvas.height = 170
    }

    ctx.clearRect(0, 0, 600, 170)

    const scale = 70 / Math.max(
        minimum,
        ...values.map(Math.abs)
    )

    ctx.beginPath()
    ctx.strokeStyle = lineColor
    ctx.lineWidth = 3
    ctx.lineJoin = "round"

    values.forEach((value, index) => {
        const x = (500 - values.length + index) * 1.2
        const y = 85 - value * scale

        if (index === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
    })

    ctx.stroke()
}

function plot(data = samples) {
    const accel = data.map(s =>
        Math.hypot(s.accel_x, s.accel_y, s.accel_z)
    )

    const gyro = data.map(s => s.gyro_y)

    graph("acc", accel, "#e8a35f", 3)
    graph("gyro", gyro, "#85b4e5", 1)

    const result = stats(data)

    get("peakAccel").textContent =
        result.peakAccel.toFixed(2) + " m/s²"

    get("rmsAccel").textContent =
        result.rms.toFixed(2) + " m/s²"

    get("peakGyro").textContent =
        result.peakGyro.toFixed(2) + " rad/s"

    get("totalRotation").textContent =
        result.rotation.toFixed(1) + "°"
}

function exportCSV(data, name) {
    if (!data.length) return

    const columns = [
        "time",
        "accel_x",
        "accel_y",
        "accel_z",
        "gyro_x",
        "gyro_y",
        "gyro_z"
    ]

    const rows = data.map(sample =>
        columns.map(key =>
            Number(sample[key]).toFixed(6)
        ).join(",")
    )

    const csv = [columns.join(","), ...rows].join("\n")

    const blob = new Blob([csv], {
        type: "text/csv"
    })

    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")

    link.href = url
    link.download = name
    link.click()

    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

get("exportLive").onclick = () => {
    exportCSV(samples, "sentry_simulated_recording.csv")
}

function renderIncidents() {
    const list = get("incidentList")

    get("incidentCount").textContent = incidents.length

    list.replaceChildren()

    if (!incidents.length) {
        const empty = document.createElement("p")
        empty.textContent = "No incidents recorded."
        list.appendChild(empty)
        return
    }

    incidents.forEach(item => {
        const card = document.createElement("div")

        card.className = "incident " + item.severity

        const measurements = stats(item.data)

        card.innerHTML = `
            <small>INCIDENT ${String(item.id).padStart(3, "0")}</small>
            <h3>${item.title}</h3>
            <p>${item.time} · ${item.status}</p>
            <p>
                Peak acceleration ${measurements.peakAccel.toFixed(2)} m/s²<br>
                Peak rotation ${measurements.peakGyro.toFixed(2)} rad/s<br>
                Contact ${item.open ? "separated" : "maintained"}<br>
                Recording ${(item.data.length / 100).toFixed(2)} s
            </p>

            <div class="row">
                <button class="replay">Replay</button>
                <button class="download">Export CSV</button>
            </div>
        `

        card.querySelector(".replay").onclick = () => {
            if (!item.data.length) return

            window.dispatchEvent(
                new CustomEvent("sentry-replay", {
                    detail: item
                })
            )
        }

        card.querySelector(".download").onclick = () => {
            exportCSV(
                item.data,
                "sentry_simulated_incident_" + item.id + ".csv"
            )
        }

        list.appendChild(card)
    })
}

function raiseAlert(severity, title, message) {
    if (!armed) return

    const now = performance.now()

    if (activeAlert?.title === title) return

    if (
        activeAlert?.severity === "critical" &&
        severity === "warning"
    ) return

    const recent = incidents.find(item => item.title === title)

    if (
        severity === "warning" &&
        recent &&
        now - recent.created < 3500
    ) return

    if (activeAlert) activeAlert.status = "Superseded"

    const item = {
        id: nextIncident++,
        severity,
        title,
        message,
        open: doorOpen,
        locked,
        created: now,
        time: timestamp(),
        status: "Active",
        data: samples.slice(-400)
    }

    activeAlert = item
    incidents.unshift(item)

    if (incidents.length > 30) incidents.pop()

    const panel = get("securityAlert")

    panel.hidden = false
    panel.classList.toggle("warning", severity === "warning")

    get("alertSeverity").textContent =
        severity === "critical"
            ? "CRITICAL ALERT"
            : "SECURITY WARNING"

    get("alertTitle").textContent = title
    get("alertMessage").textContent = message
    get("alertTime").textContent = "Apartment 07A · " + item.time

    renderIncidents()
    log(title, true)

    const lastTime = item.data.at(-1)?.time ?? -Infinity

    setTimeout(() => {
        if (!incidents.includes(item)) return

        const after = samples.filter(s => s.time > lastTime)

        item.data = [
            ...item.data,
            ...after.slice(0, 100)
        ]

        renderIncidents()
    }, 1100)
}

function acknowledge() {
    if (!activeAlert) return

    activeAlert.status = "Acknowledged"
    activeAlert = null

    get("securityAlert").hidden = true

    renderIncidents()
    log("Alert acknowledged", true)
}

function resetGestures() {
    knocks = []
    pulls = []
    reversals = []
    lastPosition = null
    lastDirection = 0
    lastReversal = 0
    lastPull = -Infinity
    lastShake = -Infinity
    knockDeadline = 0
}

function securityPanel() {
    const remaining = Math.max(
        0,
        Math.ceil((countdown - performance.now()) / 1000)
    )

    get("securityStatus").textContent = armed
        ? "ARMED"
        : countdown
            ? "ARMING"
            : "DISARMED"

    get("securityStatus").style.color = armed
        ? color.armed
        : countdown
            ? color.warning
            : color.normal

    get("armSystem").textContent = armed
        ? "Disarm system"
        : countdown
            ? "Cancel arming · " + remaining + "s"
            : "Arm system"

    get("armSystem").classList.toggle("armed", armed)

    get("armSystem").disabled =
        doorOpen && !armed && !countdown

    get("armDescription").textContent = armed
        ? "Alerts are on."
        : countdown
            ? "Arming shortly."
            : doorOpen
                ? "Close the door before arming."
                : "Activity is logged. Alerts are off."
}

function disarm() {
    armed = false
    countdown = 0

    if (activeAlert) {
        activeAlert.status = "Disarmed"
        activeAlert = null
    }

    get("securityAlert").hidden = true

    resetGestures()
    securityPanel()
    renderIncidents()

    log("System disarmed", true)
}

get("armSystem").onclick = () => {
    if (armed) {
        disarm()
        return
    }

    if (countdown) {
        countdown = 0
        log("Arming canceled")
    } else if (!doorOpen) {
        countdown = performance.now() + 5000
        log("Arming started")
    }

    securityPanel()
}

get("acknowledge").onclick = acknowledge
get("alertDisarm").onclick = disarm

function event(name, write = true) {
    currentEvent = name
    lastMotion = performance.now()

    comparison = name
    comparisonUntil = lastMotion + 3500

    if (write) log(name)

    clearTimeout(modelTimer)

    modelTimer = setTimeout(() => {
        if (modelConnected && !analyzing) {
            classify()
        }
    }, 1100)
}

function knock(strength) {
    const now = performance.now()

    knocks = knocks.filter(t => now - t < 1200)

    knocks.push(now)
    knockDeadline = now + 750

    event("Knocking", false)
    sfx.playEvent("knock")

    if (strength > 0.88 && armed) {
        raiseAlert(
            "warning",
            "Heavy knocking",
            "A strong localized impact was detected."
        )
    }
}

function pull() {
    const now = performance.now()

    if (now - lastPull < 240) return

    lastPull = now

    pulls = pulls.filter(t => now - t < 3500)
    pulls.push(now)

    if (pulls.length >= 3) {
        event("Repeated pulling", false)

        if (armed) {
            raiseAlert(
                "critical",
                "Possible forced entry",
                "Repeated force was applied against the locked door."
            )
        } else {
            log("Repeated locked pulls")
        }

        pulls = []
        return
    }

    event("Handle resistance", false)

    if (armed) {
        raiseAlert(
            "warning",
            "Suspicious handle activity",
            "Force was applied to the locked entrance."
        )
    } else {
        log("Locked pull detected")
    }
}

function gesture(position, isLocked) {
    const now = performance.now()

    if (lastPosition === null) {
        lastPosition = position
        return
    }

    const delta = position - lastPosition

    if (Math.abs(delta) < 0.025) return

    const direction = Math.sign(delta)

    if (
        lastDirection &&
        direction !== lastDirection &&
        now - lastReversal > 65
    ) {
        reversals = reversals.filter(t => now - t < 1800)

        reversals.push(now)
        lastReversal = now
    }

    lastPosition = position
    lastDirection = direction

    if (
        reversals.length >= 4 &&
        now - lastShake > 2200
    ) {
        lastShake = now
        reversals = []

        event("Shaking", false)
        sfx.playEvent("shake")

        if (armed) {
            raiseAlert(
                "critical",
                isLocked
                    ? "Possible forced entry"
                    : "Aggressive shaking",
                "Rapid alternating forces were detected at the entrance."
            )
        } else {
            log("Shaking detected")
        }
    }
}

function endGesture() {
    lastPosition = null
    lastDirection = 0
    reversals = []
}

function slam() {
    event("Slamming", false)

    if (armed) {
        raiseAlert(
            "warning",
            "Heavy door impact",
            "A rapid door movement ended in a strong impact."
        )
    } else {
        log("Door slammed")
    }
}

function lockChanged(value) {
    locked = value

    resetGestures()

    log(value ? "Deadbolt engaged" : "Deadbolt released", true)
}

function update(angle, speed, isLocked, gap) {
    const now = performance.now()

    locked = isLocked

    const previous = doorOpen

    if (!doorOpen && gap > 0.028) doorOpen = true
    if (doorOpen && gap < 0.016) doorOpen = false

    if (countdown && doorOpen) {
        countdown = 0
        log("Arming canceled · Door open")
    }

    if (countdown && now >= countdown) {
        countdown = 0
        armed = true
        resetGestures()
        log("System armed", true)
    }

    if (!previous && doorOpen) {
        sfx.playEvent("open")
    }

    if (!previous && doorOpen && armed) {
        raiseAlert(
            "critical",
            "Unauthorized opening",
            "The door opened while Sentry was armed. Magnetic contact was lost."
        )
    }

    if (previous && !doorOpen) {
        sfx.playEvent("close")
        log("Door closed")
    }

    if (knockDeadline && now > knockDeadline) {
        const count = knocks.length

        log(count === 1 ? "Knock detected" : count + " knocks detected")

        if (count >= 3 && armed) {
            raiseAlert(
                "warning",
                "Repeated knocking",
                "Several knocks were detected at the entrance."
            )
        }

        knocks = []
        knockDeadline = 0
    }

    const moving = Math.abs(speed) > 0.08

    if (moving) {
        const name = speed > 0 ? "Opening" : "Closing"

        if (name !== previousMotion) {
            previousMotion = name
            motionSince = now
        }

        if (
            now - motionSince > 120 &&
            now - lastShake > 1500 &&
            currentEvent !== name
        ) {
            event(name)
        }

        lastMotion = now
    } else {
        if (previousMotion !== "") {
            clearTimeout(modelTimer)

            modelTimer = setTimeout(() => {
                if (modelConnected && !analyzing) {
                    classify()
                }
            }, 650)
        }

        previousMotion = ""
    }

    if (!moving && now - lastMotion > 2000) {
        currentEvent = "Idle"
    }

    let led = armed ? color.armed : color.normal

    if (countdown) led = color.warning
    if (activeAlert) led = color[activeAlert.severity]

    get("state").textContent = currentEvent
    get("state").style.color = activeAlert ? led : "#e9e9e9"

    get("detail").textContent =
        (doorOpen ? "Door open" : "Door closed") +
        " · " +
        (locked ? "Locked" : "Unlocked")

    get("monitorText").textContent = activeAlert
        ? activeAlert.title
        : armed
            ? "Armed"
            : ""

    get("angle").textContent =
        (angle * 180 / Math.PI).toFixed(1) + "°"

    get("contact").textContent =
        doorOpen ? "Separated" : "Aligned"

    get("gap").textContent =
        Math.round(gap * 1000) + " mm"

    get("deviceLight").style.background = led
    get("deviceLight").style.boxShadow = "0 0 9px " + led

    get("basicSensor").textContent =
        doorOpen ? "Open" : "Closed"

    get("smartSensor").textContent = activeAlert
        ? activeAlert.title
        : now < comparisonUntil
            ? comparison
            : currentEvent

    get("smartSensor").style.color = led

    get("comparisonText").textContent =
        !doorOpen && activeAlert
            ? "The door stayed closed, but Sentry picked up movement."
            : doorOpen
                ? "The door is open."
                : "The door is closed."

    securityPanel()

    return led
}

async function checkModel() {
    try {
        const response = await fetch("/api/status")

        if (!response.ok) throw new Error()

        const data = await response.json()

        modelConnected = data.ready

        get("modelState").textContent = data.ready
            ? "Model connected"
            : "Model unavailable"

        get("modelDescription").textContent = data.message
    } catch {
        modelConnected = false

        get("modelState").textContent = "Offline"

        get("modelDescription").textContent =
            "Start server.py to connect the trained model."
    }

    get("classify").disabled = !modelConnected
}




const analysis = get("analysis")

const predictionPanel =
    get("modelState").parentElement

const fusionPanel = document.createElement("div")

fusionPanel.className = "block"

fusionPanel.innerHTML = `
    <small>DETECTION</small>

    <h3 id="fusionDecision">
        Awaiting movement
    </h3>

    <p id="fusionReason">
        Combining sensor measurements and classification evidence.
    </p>

    <div class="readings">

        <div>
            Based on
            <strong id="fusionSource">--</strong>
        </div>

        <div>
            Net rotation
            <strong id="signedRotation">--</strong>
        </div>

        <div>
            Directional consistency
            <strong id="consistency">--</strong>
        </div>

    </div>
`

analysis.prepend(fusionPanel)

fusionPanel.after(predictionPanel)

predictionPanel.querySelector("small").textContent =
    "RANDOM FOREST"

const researchPanel = document.createElement("details")

researchPanel.className = "block"

researchPanel.innerHTML = `
    <summary style="
        cursor:pointer;
        font-size:13px;
        color:#e7a15c;
        padding-bottom:12px;
    ">
        Research and model comparison
    </summary>

    <small>LIVE MODEL OUTPUT</small>

    <div class="readings">
        <div>
            Primary model
            <strong id="baselineResult">--</strong>
        </div>

        <div>
            Experimental
            <strong id="segmentedResult">--</strong>
        </div>
    </div>

    <div class="block">

        <small>PHYSICAL RECORDING EVALUATION</small>

        <div class="readings">
            <div>
                Baseline accuracy
                <strong id="baselineAccuracy">--</strong>
            </div>

            <div>
                Segmented accuracy
                <strong id="segmentedAccuracy">--</strong>
            </div>

            <div>
                Baseline macro F1
                <strong id="baselineF1">--</strong>
            </div>

            <div>
                Active recordings
                <strong id="evaluationSamples">--</strong>
            </div>

            <div>
                Sensor features
                <strong id="evaluationFeatures">--</strong>
            </div>

        </div>

        <p>
            Five-fold cross-validation on physical recordings.
            Idle excluded from evaluation. Simulator accuracy
            and cross-device performance remain unverified.
        </p>

    </div>
`

predictionPanel.after(researchPanel)

get("classify").textContent = "Analyze motion"

get("fusionSource").style.maxWidth = "150px"
get("fusionSource").style.textAlign = "right"
get("fusionSource").style.lineHeight = "1.5"

async function loadEvaluation() {
    try {
        const response = await fetch(
            "/api/evaluation",
            { cache: "no-store" }
        )

        if (!response.ok) return

        const data = await response.json()

        get("baselineAccuracy").textContent =
            (data.baseline.accuracy * 100).toFixed(2) + "%"

        get("segmentedAccuracy").textContent =
            (data.segmented.accuracy * 100).toFixed(2) + "%"

        get("baselineF1").textContent =
            data.baseline.macro_f1.toFixed(3)

        get("evaluationSamples").textContent =
            data.active_samples

        get("evaluationFeatures").textContent =
            data.features

    } catch (error) {
        console.warn("Evaluation unavailable", error)
    }
}

loadEvaluation()

async function classify() {
    if (
        analyzing ||
        !modelConnected ||
        inferenceSamples.length < 20
    ) return

    analyzing = true

    const generation = modelGeneration

    get("modelState").textContent = "Analyzing..."

    try {
        const measurements = inferenceSamples.map(s => ({
            time: s.time,
            accel_x: s.accel_x,
            accel_y: s.accel_y,
            accel_z: s.accel_z,
            gyro_x: s.gyro_x,
            gyro_y: s.gyro_y,
            gyro_z: s.gyro_z,
            contact: s.contact
        }))

        const response = await fetch("/api/predict", {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify({
                samples: measurements
            })
        })

        const data = await response.json()

        if (!response.ok) {
            throw new Error(data.error)
        }

        if (generation !== modelGeneration) return

        const primary = data.primary
        const experimental = data.experimental
        const fusion = data.fusion
        const evidence = data.evidence

        const predictionTime =
            new Date().toLocaleTimeString("en-GB")

        get("fusionDecision").textContent =
            fusion.decision

        const uncertain = [
            "Uncertain",
            "Partial movement",
            "Contact changed"
        ].includes(fusion.decision)

        get("fusionDecision").style.color =
            uncertain ? "#e7a15c" : "#82dbb3"

        get("fusionReason").textContent =
            fusion.reason

        get("fusionSource").textContent =
            fusion.source

        const signed =
            Math.abs(evidence.signedRotation) < 0.05
                ? 0
                : evidence.signedRotation

        get("signedRotation").textContent =
            signed.toFixed(1) + "\u00B0"

        get("consistency").textContent =
            evidence.absoluteRotation < 2
                ? "N/A"
                : (evidence.consistency * 100).toFixed(1) + "%"

        get("baselineResult").textContent =
            primary.prediction + " " +
            (primary.confidence * 100).toFixed(1) + "%"

        get("segmentedResult").textContent =
            experimental.prediction + " " +
            (experimental.confidence * 100).toFixed(1) + "%"

        get("modelState").textContent =
            primary.uncertain
                ? "Inconclusive"
                : primary.prediction

        get("modelState").style.color =
            primary.uncertain
                ? "#e7a15c"
                : "#82dbb3"

        get("modelDescription").textContent =
            "Last reading \u00B7 " +
            predictionTime +
            " \u00B7 " +
            data.originalSamples +
            " samples"

        const list = get("probabilities")

        list.replaceChildren()

        Object.entries(primary.probabilities)
            .sort((a, b) => b[1] - a[1])
            .forEach(([name, probability]) => {
                const row =
                    document.createElement("div")

                row.className = "probability"

                const label =
                    document.createElement("div")

                label.className = "between"

                const text =
                    document.createElement("span")

                text.textContent = name

                const value =
                    document.createElement("strong")

                value.textContent =
                    (probability * 100).toFixed(1) + "%"

                const bar =
                    document.createElement("div")

                bar.className = "bar"

                const fill =
                    document.createElement("i")

                fill.style.width =
                    probability * 100 + "%"

                if (
                    name === primary.prediction &&
                    !primary.uncertain
                ) {
                    fill.style.background = "#82dbb3"
                }

                label.append(text, value)
                bar.appendChild(fill)
                row.append(label, bar)

                list.appendChild(row)
            })

        const diagnostics =
            document.createElement("p")

        diagnostics.style.fontFamily =
            "Consolas, monospace"

        diagnostics.style.fontSize = "11px"
        diagnostics.style.whiteSpace = "pre-line"
        diagnostics.style.lineHeight = "1.8"

        diagnostics.textContent =
            "\nMovement" +
            "\nDuration          " +
            evidence.duration.toFixed(2) + " s" +
            "\nPeak acceleration " +
            evidence.peakAccel.toFixed(2) + " m/s\u00B2" +
            "\nPeak rotation     " +
            evidence.peakGyro.toFixed(2) + " rad/s" +
            "\nTotal rotation    " +
            data.measurements.totalRotation.toFixed(1) +
            "\u00B0" +
            "\nMean gyro Y       " +
            evidence.meanGyroY.toFixed(3) + " rad/s"

        const motionDetails =
            document.createElement("details")

        motionDetails.className =
            "motionMeasurements"

        const summary =
            document.createElement("summary")

        summary.textContent =
            "Motion measurements"

        motionDetails.appendChild(summary)
        motionDetails.appendChild(diagnostics)

        list.appendChild(motionDetails)

    } catch (error) {
        if (generation !== modelGeneration) return

        get("modelState").textContent =
            "Prediction unavailable"

        get("modelDescription").textContent =
            error.message

    } finally {
        analyzing = false
    }
}

get("classify").onclick = classify

function clear() {
    samples.length = 0
    inferenceSamples.length = 0
    incidents.length = 0
    activity.length = 0

    armed = false
    countdown = 0
    activeAlert = null

    currentEvent = "Idle"
    lastMotion = 0
    lastLog = ""
    lastLogTime = 0

    doorOpen = false
    locked = false

    previousMotion = ""
    comparison = "Idle"
    comparisonUntil = 0
    nextIncident = 1

    modelGeneration++

    clearTimeout(modelTimer)

    resetGestures()

    get("securityAlert").hidden = true
    get("probabilities").replaceChildren()

    get("fusionDecision").textContent = "Awaiting movement"
    get("fusionSource").textContent = "--"
    get("signedRotation").textContent = "--"
    get("consistency").textContent = "--"
    get("baselineResult").textContent = "--"
    get("segmentedResult").textContent = "--"

    get("fusionReason").textContent =
        "Combining rotation, contact and model evidence."
    get("noiseResult").textContent = ""

    securityPanel()
    renderIncidents()

    log("Session started", true)

    checkModel()
}

clear()

export {
    record,
    plot,
    update,
    knock,
    pull,
    gesture,
    endGesture,
    slam,
    lockChanged,
    clear,
    log,
    showTab
}