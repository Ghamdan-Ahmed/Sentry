import * as THREE from "three"

import {
    scene, camera, renderer, canvas, apartment,
    door, slab, sensor, magnetGroup,
    ledMaterial, handle, bolt,
    assembly, assemblyParts,
    assemblyLight, rimLight, partInfo
} from "./apartment.js"

import * as security from "./dashboard.js"

const get = id => document.getElementById(id)

const pointer = new THREE.Vector2()
const raycaster = new THREE.Raycaster()

let angle = 0
let speed = 0
let target = 0

let locked = false
let tool = "hand"
let mode = "door"

let drag = null
let charging = null
let vibration = 0
let resistance = 0
let handleMotion = 0

let pullRegistered = false
let previousDragY = 0

let time = 0
let zoom = 0
let explosion = 0

let selectedPart = "cover"
let sensorX = 0.884
let sensorY = 1.76

let impactX = 0
let impactY = 0
let impactStrength = 0
let impactAge = 10

let noise = null
let replay = null

let ledColor = "#82dbb3"

const placements = {
    upper: {
        x: 0.884,
        y: 1.76
    },

    middle: {
        x: 0.884,
        y: 1.34
    },

    lower: {
        x: 0.884,
        y: 0.47
    },

    hinge: {
        x: 0.032,
        y: 1.76
    }
}

const handlePivot = new THREE.Group()

handlePivot.position.set(0.83, 0.98, 0.073)

door.add(handlePivot)

handlePivot.attach(handle)

handle.position.set(-0.06, 0, 0)

const overlayMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,

    uniforms: {
        sensorPosition: {
            value: new THREE.Vector2(sensorX, sensorY)
        },

        impactPosition: {
            value: new THREE.Vector2(0, 0)
        },

        showHeat: {
            value: 0
        },

        showWaves: {
            value: 1
        },

        waveAge: {
            value: 10
        },

        strength: {
            value: 0
        }
    },

    vertexShader: `
        varying vec2 vUv;

        void main() {
            vUv = uv;

            gl_Position = projectionMatrix
                * modelViewMatrix
                * vec4(position, 1.0);
        }
    `,

    fragmentShader: `
        varying vec2 vUv;

        uniform vec2 sensorPosition;
        uniform vec2 impactPosition;

        uniform float showHeat;
        uniform float showWaves;
        uniform float waveAge;
        uniform float strength;

        void main() {
            vec2 point = vec2(
                vUv.x * 0.916,
                vUv.y * 2.09 + 0.007
            );

            float dist = distance(point, sensorPosition);

            float response = exp(-0.72 * dist);

            vec3 low = vec3(0.96, 0.42, 0.15);
            vec3 middle = vec3(0.97, 0.79, 0.28);
            vec3 high = vec3(0.24, 0.94, 0.62);

            vec3 heat = mix(
                low,
                middle,
                smoothstep(0.14, 0.52, response)
            );

            heat = mix(
                heat,
                high,
                smoothstep(0.52, 0.93, response)
            );

            float contours = pow(
                0.5 + 0.5 * cos(dist * 24.0),
                18.0
            );

            float alpha =
                showHeat * (0.20 + contours * 0.13);

            float d = distance(point, impactPosition);

            float wave = 0.0;

            for (int i = 0; i < 3; i++) {
                float radius = waveAge * 2.4 - float(i) * 0.105;

                if (radius > 0.0) {
                    float delta = abs(d - radius);

                    wave += exp(-delta * 75.0)
                        * exp(-waveAge * 3.0);
                }
            }

            wave *= showWaves * strength;

            vec3 outputColor = mix(
                heat,
                vec3(1.0, 0.76, 0.45),
                clamp(wave * 3.0, 0.0, 1.0)
            );

            gl_FragColor = vec4(
                outputColor,
                clamp(alpha + wave, 0.0, 0.85)
            );
        }
    `
})

const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(0.915, 2.089),
    overlayMaterial
)

overlay.position.set(0.458, 1.052, 0.0015)
overlay.renderOrder = 3

door.add(overlay)

const fistCursor =
    'url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2736%27 height=%2736%27%3E%3Cpath fill=%27%23e3b38a%27 stroke=%27%23282625%27 stroke-width=%272%27 stroke-linejoin=%27round%27 d=%27M5 21V10Q8 4 12 9Q15 2 19 8Q23 4 26 10Q32 7 32 15V23L27 31H11ZM12 9V16M19 8V16M26 10V16M6 21Q7 15 19 18L20 22L13 24%27/%3E%3C/svg%3E") 18 15, crosshair'

function sensitivity(x, y) {
    const distance = Math.hypot(
        x - sensorX,
        y - sensorY
    )

    return 0.25 + 0.75 * Math.exp(-0.72 * distance)
}

function applyImpact(x, y, strength) {
    impactX = x
    impactY = y
    impactStrength = strength
    impactAge = 0

    const response = sensitivity(x, y)

    vibration = Math.max(
        vibration,
        (3 + strength * 19) * response
    )

    security.knock(strength)
}

function mountSensor(name) {
    const position = placements[name]

    sensorX = position.x
    sensorY = position.y

    sensor.position.set(sensorX, sensorY, 0)

    const magnetX = name === "hinge"
        ? -0.478
        : 0.478

    magnetGroup.position.set(magnetX, sensorY, 0)

    overlayMaterial.uniforms.sensorPosition.value.set(
        sensorX,
        sensorY
    )

    assembly.position.set(
        sensorX - 0.46,
        sensorY,
        0
    )

    assemblyParts.magnet.userData.start.x =
        magnetX - (sensorX - 0.46)

    get("placementNote").textContent = name === "hinge"
        ? "Near the hinge, rotational displacement is smaller. Contact separation may occur later."
        : "The sensor and frame magnet are aligned at this mounting height."

    security.log("Sensor position changed")
}

get("placement").onchange = event => {
    if (mode !== "door") return

    mountSensor(event.target.value)
}

get("heatmap").onchange = () => {
    get("heatLegend").hidden = !get("heatmap").checked
}

function updateOverlay() {
    const uniforms = overlayMaterial.uniforms

    uniforms.showHeat.value =
        get("heatmap").checked ? 1 : 0

    uniforms.showWaves.value =
        get("waves").checked ? 1 : 0

    uniforms.waveAge.value = impactAge
    uniforms.strength.value = impactStrength

    uniforms.impactPosition.value.set(
        impactX,
        impactY
    )

    overlay.visible =
        mode === "door" || mode === "replay"

    get("heatLegend").hidden =
        !get("heatmap").checked || mode !== "door"
}

function selectPart(name) {
    selectedPart = name

    get("partName").textContent = partInfo[name].name

    get("partDescription").textContent =
        partInfo[name].description

    document.querySelectorAll("[data-part]").forEach(button => {
        button.classList.toggle(
            "selected",
            button.dataset.part === name
        )
    })

    Object.entries(assemblyParts).forEach(([key, part]) => {
        part.children.forEach(child => {
            if (child.material.emissive) {
                child.material.emissive.set(
                    key === name ? 0x392616 : 0x000000
                )
            }
        })
    })
}

document.querySelectorAll("[data-part]").forEach(button => {
    button.onclick = () => selectPart(button.dataset.part)
})

function updateControls() {
    const normal = mode === "door"
    const inspecting = mode === "inspect"
    const exploring = mode === "assembly"
    const replaying = mode === "replay"

    get("normalControls").hidden = !normal
    get("inspectControls").hidden = !inspecting
    get("assemblyControls").hidden = !exploring
    get("replayControls").hidden = !replaying

    get("regularPanel").hidden = !(normal || replaying)
    get("inspectionPanel").hidden = !inspecting
    get("hardwarePanel").hidden = !exploring

    get("hand").classList.toggle("selected", tool === "hand")
    get("fist").classList.toggle("selected", tool === "fist")

    get("lock").textContent = locked
        ? "Unlock door"
        : "Lock door"

    if (normal) {
        get("sectionNumber").textContent =
            "01 / TEST ENVIRONMENT"

        get("viewTitle").textContent = "Apartment 07A"
        get("viewSubtitle").textContent = "Interior entrance"

        get("hint").textContent = tool === "fist"
            ? "Hold to increase impact strength. Release to knock."
            : locked
                ? "Pull or rapidly move the handle up and down."
                : "Drag down to pull. Drag up to push."

        canvas.style.cursor = tool === "hand"
            ? "grab"
            : fistCursor
    }

    if (inspecting) {
        get("sectionNumber").textContent =
            "02 / DEVICE INSPECTION"

        get("viewTitle").textContent = "Sentry"
        get("viewSubtitle").textContent =
            "Interior mounting position"

        get("hint").textContent =
            "Explore the enclosure and magnetic contact."

        canvas.style.cursor = "default"
    }

    if (exploring) {
        get("sectionNumber").textContent =
            "03 / HARDWARE"

        get("viewTitle").textContent = "Exploded assembly"
        get("viewSubtitle").textContent = "Enclosure concept"

        get("hint").textContent =
            "Select an individual component."

        canvas.style.cursor = "pointer"
    }

    if (replaying) {
        get("sectionNumber").textContent =
            "04 / INCIDENT REPLAY"

        get("viewTitle").textContent = replay.item.title

        get("viewSubtitle").textContent =
            "Recorded simulation · " + replay.item.time

        canvas.style.cursor = "default"
    }
}

function changeMode(next) {
    drag = null
    charging = null
    resistance = 0

    get("powerMeter").hidden = true

    security.endGesture()

    if (next !== "door") {
        speed = 0
    }

    mode = next

    if (mode === "assembly") {
        selectPart("cover")
    }

    updateControls()
}

get("hand").onclick = () => {
    tool = "hand"
    updateControls()
}

get("fist").onclick = () => {
    tool = "fist"
    updateControls()
}

get("lock").onclick = () => {
    if (angle > 0.001) return

    locked = !locked
    resistance = 0
    pullRegistered = false

    security.lockChanged(locked)
    updateControls()
}

get("inspect").onclick = () => {
    if (angle < 0.001) changeMode("inspect")
}

get("explore").onclick = () => changeMode("assembly")
get("back").onclick = () => changeMode("door")
get("reassemble").onclick = () => changeMode("inspect")
get("exitAssembly").onclick = () => changeMode("door")

function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect()

    pointer.x =
        2 * (event.clientX - rect.left) / rect.width - 1

    pointer.y =
        1 - 2 * (event.clientY - rect.top) / rect.height
}

canvas.addEventListener("pointermove", event => {
    pointerPosition(event)

    if (!drag || drag.id !== event.pointerId) return

    const rect = canvas.getBoundingClientRect()
    const movement = event.clientY - drag.y
    const displacement = movement / rect.height
    const delta = event.clientY - previousDragY

    previousDragY = event.clientY

    security.gesture(displacement, locked)

    target = THREE.MathUtils.clamp(
        drag.angle + displacement * 4.8,
        0,
        1.49
    )

    if (locked) {
        resistance = THREE.MathUtils.clamp(
            displacement * 8,
            -1,
            1
        )

        handleMotion = THREE.MathUtils.clamp(
            delta * 0.009,
            -0.18,
            0.18
        )

        if (Math.abs(delta) > 2) {
            vibration = Math.max(
                vibration,
                Math.min(Math.abs(delta) * 0.2, 8)
            )
        }

        if (displacement > 0.065 && !pullRegistered) {
            pullRegistered = true
            vibration = Math.max(vibration, 4)

            security.pull()
        }

        if (displacement < 0.018) {
            pullRegistered = false
        }
    }
})

canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return

    pointerPosition(event)

    raycaster.setFromCamera(pointer, camera)

    if (mode === "assembly") {
        const hits = raycaster.intersectObjects(
            assembly.children,
            true
        )

        if (hits.length) {
            const part = hits[0].object.userData.part

            if (part) selectPart(part)
        }

        return
    }

    if (
        mode !== "door" ||
        drag ||
        charging ||
        zoom > 0.05
    ) return

    const hits = raycaster.intersectObjects(
        [door, magnetGroup],
        true
    ).filter(hit => hit.object !== overlay)

    if (!hits.length) return

    const hit = hits[0]
    const object = hit.object

    if (
        (object.parent === sensor ||
        object.parent === magnetGroup) &&
        angle < 0.001 &&
        tool === "hand"
    ) {
        changeMode("inspect")
        return
    }

    if (object.parent === magnetGroup) return

    canvas.setPointerCapture(event.pointerId)

    if (tool === "fist") {
        const local = door.worldToLocal(hit.point.clone())

        charging = {
            start: performance.now(),
            id: event.pointerId,
            x: local.x,
            y: local.y
        }

        const rect = canvas.getBoundingClientRect()
        const meter = get("powerMeter")

        meter.style.left = event.clientX - rect.left + "px"
        meter.style.top = event.clientY - rect.top + "px"
        meter.hidden = false

        return
    }

    drag = {
        id: event.pointerId,
        y: event.clientY,
        angle
    }

    target = angle
    previousDragY = event.clientY
    pullRegistered = false

    security.gesture(0, locked)

    canvas.style.cursor = "grabbing"
})

function release(event, canceled = false) {
    if (charging?.id === event.pointerId) {
        if (!canceled) {
            const duration = performance.now() - charging.start

            const strength = THREE.MathUtils.clamp(
                duration / 1000,
                0.12,
                1
            )

            applyImpact(
                charging.x,
                charging.y,
                strength
            )
        }

        charging = null
        get("powerMeter").hidden = true
    }

    if (drag?.id === event.pointerId) {
        drag = null
        resistance = 0
        handleMotion = 0
        pullRegistered = false

        security.endGesture()
        updateControls()
    }
}

canvas.addEventListener("pointerup", event => release(event))

canvas.addEventListener(
    "pointercancel",
    event => release(event, true)
)

canvas.addEventListener(
    "lostpointercapture",
    event => release(event, true)
)

function updatePower() {
    if (!charging) return

    const strength = THREE.MathUtils.clamp(
        (performance.now() - charging.start) / 1000,
        0.12,
        1
    )

    const percent = Math.round(strength * 100)

    get("powerValue").textContent = percent + "%"

    get("powerMeter").style.background =
        `conic-gradient(#e7a15c ${percent}%, #343638 0)`
}

const environmentalTests = {
    footsteps: {
        name: "Nearby footsteps",
        amplitude: 0.23,
        duration: 2.5,
        frequency: 12
    },

    neighbor: {
        name: "Neighboring door impact",
        amplitude: 1.2,
        duration: 1.2,
        frequency: 35
    },

    hvac: {
        name: "HVAC vibration",
        amplitude: 0.07,
        duration: 4,
        frequency: 22
    },

    touch: {
        name: "Accidental contact",
        amplitude: 0.52,
        duration: 0.45,
        frequency: 18
    }
}

document.querySelectorAll("[data-noise]").forEach(button => {
    button.onclick = () => {
        if (mode !== "door") return

        noise = {
            ...environmentalTests[button.dataset.noise],
            type: button.dataset.noise,
            start: time
        }

        get("noiseResult").textContent =
            noise.name + " · Testing..."

        security.log(noise.name)
    }
})

function environmentalSignal() {
    if (!noise) return 0

    const elapsed = time - noise.start

    if (elapsed > noise.duration) {
        get("noiseResult").textContent =
            noise.name + " · Simulated interference completed."

        noise = null
        return 0
    }

    let envelope = 1

    if (noise.type === "footsteps") {
        envelope = Math.exp(-14 * (elapsed % 0.5))
    }

    if (noise.type === "neighbor" || noise.type === "touch") {
        envelope = Math.exp(-5 * elapsed)
    }

    return Math.sin(
        elapsed * Math.PI * 2 * noise.frequency
    ) * noise.amplitude * envelope
}

function calculateGap(value) {
    const hingeSide = sensorX < 0.1

    const edge = hingeSide ? 0.002 : 0.914
    const frameEdge = hingeSide ? -0.003 : 0.923

    const gap = Math.hypot(
        frameEdge - edge * Math.cos(value),
        edge * Math.sin(value)
    )

    if (hingeSide) {
        return Math.hypot(
            0.009,
            2 * sensorX * Math.sin(value / 2)
        )
    }

    return gap
}


const physicalCalibration = await fetch("./calibration.json", {
    cache: "no-store"
}).then(response => {
    if (!response.ok) {
        throw new Error("Unable to load sensor calibration")
    }

    return response.json()
})

const gyroSign = physicalCalibration.gyroSign

const openCalibration =
    physicalCalibration.classes.Opening

const closeCalibration =
    physicalCalibration.classes.Closing

const normalVelocity =
    physicalCalibration.normalPeakGyro

const normalAcceleration =
    physicalCalibration.normalPeakAccel

const backgroundAccel = THREE.MathUtils.clamp(
    physicalCalibration.idleAccel / 1.6,
    0,
    0.15
)

const backgroundGyro = THREE.MathUtils.clamp(
    physicalCalibration.idleGyro / 1.6,
    0,
    0.03
)

let filteredAcceleration = 0
let filteredVelocity = 0
let previousTarget = 0
let gestureVelocity = 0
let lastImpactTime = -10

function gaussianNoise() {
    const a = Math.max(Math.random(), 0.000001)
    const b = Math.random()

    return Math.sqrt(-2 * Math.log(a))
        * Math.cos(2 * Math.PI * b)
}

function physics() {
    const dt = 0.01

    time += dt
    impactAge += dt

    const oldSpeed = speed
    const maximumAngle = 1.49

    const inputVelocity = Math.abs(
        target - previousTarget
    ) / dt

    previousTarget = target

    gestureVelocity += (
        Math.min(inputVelocity, 12) - gestureVelocity
    ) * 0.12

    const openingMotion =
        drag ? target >= angle : speed >= 0

    const motionProfile = openingMotion
        ? openCalibration
        : closeCalibration

    const calibratedVelocity = THREE.MathUtils.clamp(
        motionProfile["Peak Gyro"],
        0.15,
        2.5
    )

    const calibratedAccel = THREE.MathUtils.clamp(
        motionProfile["Peak Accel"],
        0.2,
        8
    )

    const aggressive = (
        drag &&
        gestureVelocity > 4.0
    )

    const velocityLimit = aggressive
        ? Math.max(
            physicalCalibration.slamPeakGyro * 1.4,
            2.6
        )
        : calibratedVelocity * 1.15

    const accelerationLimit = aggressive
        ? 12
        : THREE.MathUtils.clamp(
            calibratedAccel / Math.max(sensorX, 0.4),
            0.6,
            3.5
        )

    if (locked) {
        speed = 0
        angle = 0
    } else {
        let desiredSpeed

        if (drag) {
            const difference = target - angle

            desiredSpeed = THREE.MathUtils.clamp(
                difference * 9,
                -velocityLimit,
                velocityLimit
            )
        } else {
            desiredSpeed = 0
        }

        let acceleration = drag
            ? (desiredSpeed - speed) * 12
            : -speed * 4.2

        acceleration = THREE.MathUtils.clamp(
            acceleration,
            -accelerationLimit,
            accelerationLimit
        )

        speed += acceleration * dt

        const remainingDistance = speed > 0
            ? maximumAngle - angle
            : angle

        if (!aggressive) {
            const brakingSpeed = Math.sqrt(
                Math.max(0, 2 * accelerationLimit * remainingDistance)
            )

            if (Math.abs(speed) > brakingSpeed) {
                speed = Math.sign(speed) * brakingSpeed
            }
        }

        angle += speed * dt

        if (
            angle < 0.003 &&
            Math.abs(speed) < 0.12 &&
            (!drag || target < 0.003)
        ) {
            angle = 0
            speed = 0
        }

        if (angle <= 0 || angle >= maximumAngle) {
            const collisionSpeed = Math.abs(speed)

            if (
                collisionSpeed > Math.max(
                    2.2,
                    normalVelocity * 1.4
                ) &&
                time - lastImpactTime > 0.5
            ) {
                lastImpactTime = time

                vibration = Math.max(
                    vibration,
                    collisionSpeed * 3.5
                )

                impactX = 0.86
                impactY = 1.05
                impactAge = 0
                impactStrength = 0.95

                security.slam()
            } else if (collisionSpeed > 0.15) {
                vibration = Math.max(
                    vibration,
                    collisionSpeed * 0.35
                )
            }

            angle = THREE.MathUtils.clamp(
                angle,
                0,
                maximumAngle
            )

            speed = 0
        }
    }

    vibration *= 0.91
    handleMotion *= 0.86

    if (!drag) {
        resistance *= 0.83
    }

    const pulse = vibration * Math.sin(time * 143)

    const ambient = environmentalSignal()

    const flex = locked
        ? resistance * 0.002 + pulse * 0.00035
        : 0

    door.rotation.y = -angle - flex

    slab.position.z = -0.025 + pulse * 0.00014

    let handleTarget = drag ? 0.23 : 0

    if (locked && drag) {
        handleTarget =
            0.1 +
            Math.abs(resistance) * 0.18 +
            handleMotion
    }

    handlePivot.rotation.z +=
        (handleTarget - handlePivot.rotation.z) * 0.19

    const boltTarget = locked ? Math.PI / 2 : 0

    bolt.rotation.z +=
        (boltTarget - bolt.rotation.z) * 0.18

    const rawAcceleration = (speed - oldSpeed) / dt

    filteredAcceleration += (
        rawAcceleration - filteredAcceleration
    ) * 0.16

    filteredVelocity += (
        speed - filteredVelocity
    ) * 0.35

    const tangential = sensorX * filteredAcceleration

    const radial =
        sensorX * filteredVelocity * filteredVelocity

    const gyroY = gyroSign * filteredVelocity

    const accelX =
        -radial +
        pulse * 0.18 +
        ambient * 0.4 +
        gaussianNoise() * backgroundAccel

    const accelY =
        pulse * 0.08 +
        ambient * 0.25 +
        gaussianNoise() * backgroundAccel

    const accelZ =
        tangential +
        pulse +
        ambient +
        gaussianNoise() * backgroundAccel

    const gyroX =
        pulse * 0.008 +
        gaussianNoise() * backgroundGyro

    const measuredGyroY =
        gyroY +
        pulse * 0.015 +
        gaussianNoise() * backgroundGyro

    const gyroZ =
        handleMotion * 0.4 +
        pulse * 0.005 +
        gaussianNoise() * backgroundGyro

    security.record({
        time,
        contact: calculateGap(angle) < 0.022,

        accel_x: accelX,
        accel_y: accelY,
        accel_z: accelZ,

        gyro_x: gyroX,
        gyro_y: measuredGyroY,
        gyro_z: gyroZ,

        angle,
        flex,
        locked,

        handle: handlePivot.rotation.z,
        bolt: bolt.rotation.z,

        sensorX,
        sensorY,

        impactX,
        impactY,
        impactAge,
        impactStrength,

        ledColor
    })
}


function updateMonitor() {
    const gap = calculateGap(angle)

    ledColor = security.update(
        angle,
        speed,
        locked,
        gap
    )

    ledMaterial.color.set(ledColor)

    assemblyParts.led.children[0].material.color.set(ledColor)

    get("lock").disabled =
        angle > 0.001 || !!drag

    get("inspect").disabled =
        angle > 0.001 || !!drag

    get("placement").disabled =
        mode !== "door" || angle > 0.001 || !!drag
}

const view = new THREE.Vector3()
const focus = new THREE.Vector3()

function updateCamera(dt, now) {
    const explosionTarget = mode === "assembly" ? 1 : 0

    explosion += (explosionTarget - explosion)
        * (1 - Math.exp(-dt * 5))

    if (explosion < 0.002 && !explosionTarget) {
        explosion = 0
    }

    const zoomTarget =
        mode === "inspect" ||
        mode === "assembly" ||
        explosion > 0.01 ? 1 : 0

    zoom += (zoomTarget - zoom)
        * (1 - Math.exp(-dt * 6))

    view.set(
        0.52 + (drag ? 0 : pointer.x * 0.08),
        1.35 + (drag ? 0 : pointer.y * 0.045),
        Math.max(3.55, 1.94 / camera.aspect)
    )

    const centerX = sensorX - 0.46
    const sign = sensorX < 0.1 ? -1 : 1

    const inspectView = new THREE.Vector3(
        centerX + sign * 0.125,
        sensorY + 0.046,
        Math.max(0.34, 0.18 / camera.aspect)
    )

    const inspectFocus = new THREE.Vector3(
        centerX + sign * 0.02,
        sensorY,
        0.02
    )

    const explodedView = new THREE.Vector3(
        centerX + 0.056 + pointer.x * 0.022,
        sensorY + 0.025 + pointer.y * 0.018,
        Math.max(0.375, 0.43 / camera.aspect)
    )

    view.lerp(inspectView, zoom)
    view.lerp(explodedView, explosion)

    focus.set(0, 1.03, 0)
    focus.lerp(inspectFocus, zoom)

    focus.lerp(
        new THREE.Vector3(centerX + 0.01, sensorY, 0.01),
        explosion
    )

    camera.position.lerp(
        view,
        1 - Math.exp(-dt * 18)
    )

    camera.lookAt(focus)

    get("explore").disabled = zoom < 0.95 || explosion > 0.02

    const visible = explosion > 0.002

    assembly.visible = visible
    apartment.visible = !visible

    assemblyLight.visible = visible
    rimLight.visible = visible

    if (!visible) return

    const eased = explosion * explosion * (3 - 2 * explosion)

    assembly.rotation.y = -0.32 * eased
    assembly.rotation.x = 0.06 * eased

    assembly.position.x = centerX

    assembly.position.y =
        sensorY + Math.sin(now * 0.0011) * 0.003 * eased

    Object.values(assemblyParts).forEach((part, index) => {
        const { start, end } = part.userData

        part.position.lerpVectors(start, end, eased)

        part.position.y += Math.sin(
            now * 0.0013 + index * 0.9
        ) * 0.0018 * eased

        part.rotation.y = -0.12 * eased

        if (part.userData.name === selectedPart) {
            part.position.z += 0.012 * eased
        }
    })
}

window.addEventListener("sentry-replay", event => {
    const item = event.detail

    if (!item.data.length || replay) return

    replay = {
        item,
        cursor: 0,
        paused: false,
        rate: 0.5,

        saved: {
            angle,
            speed,
            handle: handlePivot.rotation.z,
            bolt: bolt.rotation.z,
            sensorX,
            sensorY
        }
    }

    get("securityAlert").hidden = true

    get("armSystem").disabled = true
    get("placement").disabled = true
    get("classify").disabled = true

    get("pauseReplay").textContent = "Pause"
    get("replaySpeed").textContent = "0.5×"

    security.showTab("monitor")

    changeMode("replay")
})

function updateReplay(dt) {
    const data = replay.item.data

    if (!replay.paused) {
        replay.cursor += dt * 100 * replay.rate
    }

    const index = Math.min(
        data.length - 1,
        Math.floor(replay.cursor)
    )

    const sample = data[index]

    door.rotation.y = -sample.angle - sample.flex

    handlePivot.rotation.z = sample.handle
    bolt.rotation.z = sample.bolt

    sensor.position.set(sample.sensorX, sample.sensorY, 0)

    magnetGroup.position.set(
        sample.sensorX < 0.1 ? -0.478 : 0.478,
        sample.sensorY,
        0
    )

    impactX = sample.impactX
    impactY = sample.impactY
    impactAge = sample.impactAge
    impactStrength = sample.impactStrength

    ledMaterial.color.set(sample.ledColor)

    overlayMaterial.uniforms.sensorPosition.value.set(
        sample.sensorX,
        sample.sensorY
    )

    const distance = sample.sensorX < 0.1
        ? Math.hypot(
            0.009,
            2 * sample.sensorX * Math.sin(sample.angle / 2)
        )
        : Math.hypot(
            0.923 - 0.914 * Math.cos(sample.angle),
            0.914 * Math.sin(sample.angle)
        )

    get("angle").textContent =
        (sample.angle * 180 / Math.PI).toFixed(1) + "°"

    get("contact").textContent =
        distance > 0.028 ? "Separated" : "Aligned"

    get("gap").textContent =
        Math.round(distance * 1000) + " mm"

    get("state").textContent = "Replay"

    get("detail").textContent = replay.item.title

    get("hint").textContent =
        (index / 100).toFixed(2) +
        " s / " +
        (data.length / 100).toFixed(2) + " s"

    security.plot(data.slice(0, index + 1))

    if (index === data.length - 1) {
        replay.paused = true
        get("pauseReplay").textContent = "Restart"
    }
}

get("pauseReplay").onclick = () => {
    if (!replay) return

    if (replay.cursor >= replay.item.data.length - 1) {
        replay.cursor = 0
        replay.paused = false
    } else {
        replay.paused = !replay.paused
    }

    get("pauseReplay").textContent =
        replay.paused ? "Resume" : "Pause"
}

get("replaySpeed").onclick = () => {
    if (!replay) return

    replay.rate = replay.rate === 0.5
        ? 1
        : replay.rate === 1 ? 0.25 : 0.5

    get("replaySpeed").textContent =
        replay.rate + "×"
}

function exitReplay() {
    if (!replay) return

    const saved = replay.saved

    angle = saved.angle
    speed = saved.speed

    handlePivot.rotation.z = saved.handle
    bolt.rotation.z = saved.bolt

    sensor.position.set(saved.sensorX, saved.sensorY, 0)

    magnetGroup.position.set(
        saved.sensorX < 0.1 ? -0.478 : 0.478,
        saved.sensorY,
        0
    )

    overlayMaterial.uniforms.sensorPosition.value.set(
        saved.sensorX,
        saved.sensorY
    )

    impactAge = 10

    replay = null

    get("classify").disabled = false

    changeMode("door")
    security.showTab("incidents")
}

get("stopReplay").onclick = exitReplay

get("reset").onclick = () => {
    replay = null
    drag = null
    charging = null

    angle = 0
    target = 0
    speed = 0

    filteredAcceleration = 0
    filteredVelocity = 0
    previousTarget = 0
    gestureVelocity = 0
    lastImpactTime = -10

    resistance = 0
    vibration = 0
    handleMotion = 0

    locked = false
    pullRegistered = false

    tool = "hand"
    noise = null
    impactAge = 10

    get("heatmap").checked = false
    get("waves").checked = true
    get("placement").value = "upper"

    mountSensor("upper")

    security.clear()
    security.showTab("monitor")

    changeMode("door")
}

let last = performance.now()
let remaining = 0
let lastGraph = 0

camera.position.set(0.52, 1.35, 3.55)

function animate(now) {
    const dt = Math.min(0.15, (now - last) / 1000)

    last = now

    if (replay) {
        updateReplay(dt)
    } else {
        remaining += dt

        while (remaining >= 0.01) {
            physics()
            remaining -= 0.01
        }

        updateMonitor()

        if (now - lastGraph > 50) {
            security.plot()
            lastGraph = now
        }
    }

    updateCamera(dt, now)
    updateOverlay()
    updatePower()

    renderer.render(scene, camera)

    requestAnimationFrame(animate)
}

updateControls()
selectPart("cover")

requestAnimationFrame(animate)