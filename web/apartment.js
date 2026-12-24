import * as THREE from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"

const get = id => document.getElementById(id)
const container = get("scene")

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(46, 1, 0.01, 40)

const renderer = new THREE.WebGLRenderer({
    antialias: true
})

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace

container.appendChild(renderer.domElement)

const canvas = renderer.domElement

function resize() {
    const width = container.clientWidth
    const height = container.clientHeight

    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
}

window.addEventListener("resize", resize)
resize()

const apartment = new THREE.Group()
scene.add(apartment)

const assembly = new THREE.Group()
scene.add(assembly)
assembly.visible = false

function material(color, metalness = 0, roughness = 0.65) {
    return new THREE.MeshStandardMaterial({
        color,
        metalness,
        roughness
    })
}

function mesh(parent, geometry, mat, x, y, z) {
    const object = new THREE.Mesh(geometry, mat)

    object.position.set(x, y, z)
    object.castShadow = true
    object.receiveShadow = true

    parent.add(object)

    return object
}

function box(parent, mat, x, y, z, w, h, d, radius = 0) {
    const geometry = radius
        ? new RoundedBoxGeometry(w, h, d, 3, radius)
        : new THREE.BoxGeometry(w, h, d)

    return mesh(parent, geometry, mat, x, y, z)
}

function cylinder(parent, mat, x, y, z, radius, height) {
    return mesh(
        parent,
        new THREE.CylinderGeometry(radius, radius, height, 32),
        mat, x, y, z
    )
}

function texture(color, type = "wall") {
    const image = document.createElement("canvas")
    image.width = image.height = 1024

    const ctx = image.getContext("2d")

    ctx.fillStyle = color
    ctx.fillRect(0, 0, 1024, 1024)

    if (type === "wood") {
        for (let i = 0; i < 2300; i++) {
            const x = Math.random() * 1024
            const y = Math.random() * 1024

            ctx.beginPath()

            ctx.strokeStyle = Math.random() > 0.5
                ? "rgba(255,210,170,0.08)"
                : "rgba(25,12,4,0.14)"

            ctx.lineWidth = Math.random() * 2

            ctx.moveTo(x, y)

            ctx.bezierCurveTo(
                x + Math.random() * 8,
                y + 110,
                x - Math.random() * 8,
                y + 250,
                x,
                y + 420
            )

            ctx.stroke()
        }
    }

    if (type === "rug") {
        for (let i = 0; i < 1024; i += 5) {
            ctx.fillStyle = "rgba(255,255,255,0.07)"
            ctx.fillRect(i, 0, 2, 1024)

            ctx.fillStyle = "rgba(0,0,0,0.12)"
            ctx.fillRect(0, i, 1024, 2)
        }

        ctx.strokeStyle = "#393832"
        ctx.lineWidth = 25
        ctx.strokeRect(28, 28, 968, 968)

        ctx.strokeStyle = "#8d8576"
        ctx.lineWidth = 6
        ctx.strokeRect(55, 55, 914, 914)
    }

    for (let i = 0; i < 65000; i++) {
        ctx.fillStyle = Math.random() < 0.5
            ? "rgba(255,255,255,0.06)"
            : "rgba(0,0,0,0.075)"

        ctx.fillRect(
            Math.random() * 1024,
            Math.random() * 1024,
            Math.random() * 3,
            Math.random() * 3
        )
    }

    const map = new THREE.CanvasTexture(image)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4

    return new THREE.MeshStandardMaterial({
        map,
        roughness: type === "wood" ? 0.57 : 0.94
    })
}

const plaster = texture("#8b857b")
const hallwayWall = texture("#77746e")
const walnut = texture("#70432e", "wood")
const rackWood = texture("#63432e", "wood")
const rugMaterial = texture("#666158", "rug")

const black = material(0x202124, 0.2)
const trim = material(0x353432)
const steel = material(0xb9b7ae, 0.55, 0.3)
const housing = material(0x242528, 0.22, 0.4)
const white = material(0xd5d0c4)
const rubber = material(0x292928)

const background = new THREE.Color(0x17181a)
scene.background = background

const ambient = new THREE.HemisphereLight(
    0xeaf1ff,
    0xb49f92,
    1.05
)

scene.add(ambient)

const sunlight = new THREE.DirectionalLight(0xffead1, 1.35)

sunlight.position.set(-2.5, 3, 3)
sunlight.castShadow = true
sunlight.shadow.mapSize.set(2048, 2048)
sunlight.shadow.normalBias = 0.001

Object.assign(sunlight.shadow.camera, {
    left: -3.5,
    right: 3.5,
    top: 3.5,
    bottom: -2
})

sunlight.shadow.camera.updateProjectionMatrix()
scene.add(sunlight)

function light(x, y, z, color, intensity, distance) {
    const lamp = new THREE.PointLight(color, intensity, distance)
    lamp.position.set(x, y, z)
    apartment.add(lamp)
    return lamp
}

light(-1.25, 2.24, 0.65, 0xffcf98, 2.5, 3.5)
light(1.15, 2.18, 0.8, 0xffd6a9, 2, 3.5)
light(0, 2.3, -1.35, 0xe0e8ff, 3.2, 4)

for (const side of [-1, 1]) {
    box(apartment, plaster,
        side * 2.51, 1.55, -0.139,
        4, 3.1, 0.22)

    box(apartment, trim,
        side * 0.489, 1.06, -0.055,
        0.058, 2.12, 0.128, 0.003)

    box(apartment, trim,
        side * 0.527, 1.08, -0.006,
        0.026, 2.16, 0.055, 0.002)

    box(apartment, trim,
        side * 2.525, 0.055, -0.008,
        4, 0.11, 0.043)

    box(apartment, trim,
        side * 2.525, 0.115, -0.006,
        4, 0.012, 0.04)
}

box(apartment, plaster, 0, 2.65, -0.139,
    1.02, 1.1, 0.22)

box(apartment, trim, 0, 2.129, -0.055,
    1.04, 0.06, 0.13)

box(apartment, trim, 0, 2.166, -0.006,
    1.08, 0.025, 0.055)

box(apartment, white, 0, 3, 0, 10, 0.1, 10)

const floorColors = [
    "#503b30",
    "#574035",
    "#49372e",
    "#594336"
]

const boards = floorColors.map(color => texture(color, "wood"))

box(apartment, black, 0, -0.032, 2, 10, 0.04, 4)

for (let i = -22; i <= 22; i++) {
    for (let j = 0; j < 3; j++) {
        const board = boards[Math.floor(Math.random() * boards.length)]

        const plank = box(
            apartment,
            board,
            i * 0.175,
            -0.01,
            j * 1.55 + 0.775,
            0.1735,
            0.02,
            1.548
        )

        plank.receiveShadow = true
    }
}

box(apartment, steel, 0, 0.003, -0.05,
    0.92, 0.006, 0.13)

box(apartment, rugMaterial, 0.01, 0.0035, 0.65,
    1.13, 0.006, 0.78, 0.002)

function makeShoe(parent, x, y, z, color, turn) {
    const shoe = new THREE.Group()

    shoe.position.set(x, y, z)
    shoe.rotation.y = turn
    parent.add(shoe)

    const fabric = material(color, 0, 0.9)

    box(shoe, rubber, 0, 0.012, 0,
        0.093, 0.024, 0.245, 0.011)

    box(shoe, fabric, 0, 0.037, -0.005,
        0.089, 0.054, 0.227, 0.026)

    box(shoe, fabric, 0, 0.061, -0.055,
        0.083, 0.058, 0.115, 0.025)

    box(shoe, black, 0, 0.09, -0.073,
        0.052, 0.004, 0.059, 0.002)

    for (let i = 0; i < 4; i++) {
        box(shoe, white, 0, 0.069 - i * 0.001,
            -0.005 + i * 0.015,
            0.052, 0.003, 0.004)
    }
}

function shoeRack() {
    const rack = new THREE.Group()

    rack.position.set(-1.19, 0, 0.22)
    apartment.add(rack)

    for (const x of [-0.37, 0.37]) {
        for (const z of [-0.14, 0.14]) {
            box(rack, black, x, 0.245, z,
                0.023, 0.49, 0.023, 0.003)
        }
    }

    for (const y of [0.065, 0.255, 0.47]) {
        box(rack, rackWood, 0, y, 0,
            0.8, 0.025, 0.355, 0.005)
    }

    makeShoe(rack, -0.23, 0.078, 0, 0x212224, 0.05)
    makeShoe(rack, -0.11, 0.078, 0.01, 0x212224, -0.06)

    makeShoe(rack, 0.095, 0.078, 0, 0x635647, 0.08)
    makeShoe(rack, 0.218, 0.078, -0.012, 0x635647, 0.02)

    makeShoe(rack, -0.16, 0.268, 0, 0xaaa9a1, -0.07)
    makeShoe(rack, -0.03, 0.268, 0.01, 0xaaa9a1, 0.05)

    const tray = material(0x353535, 0.2)

    box(rack, tray, 0.19, 0.495, 0,
        0.22, 0.026, 0.145, 0.009)

    const keyring = mesh(
        rack,
        new THREE.TorusGeometry(0.021, 0.002, 8, 28),
        steel,
        0.17, 0.513, 0.01
    )

    keyring.rotation.x = Math.PI / 2

    const key = box(rack, steel, 0.208, 0.513, 0.01,
        0.057, 0.004, 0.012)

    key.rotation.y = 0.24
}

shoeRack()

function switchPanel(x, y) {
    box(apartment, white, x, y, -0.011,
        0.084, 0.137, 0.037, 0.005)

    box(apartment, material(0xbcb8ae), x, y, 0.009,
        0.047, 0.085, 0.01, 0.003)

    const rocker = box(apartment, white, x, y, 0.017,
        0.038, 0.073, 0.012, 0.003)

    rocker.rotation.x = -0.12
}

switchPanel(0.72, 1.13)

function wallArt() {
    const picture = document.createElement("canvas")

    picture.width = 512
    picture.height = 640

    const ctx = picture.getContext("2d")

    const sky = ctx.createLinearGradient(0, 0, 0, 640)

    sky.addColorStop(0, "#aba69c")
    sky.addColorStop(1, "#575956")

    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 512, 640)

    for (let layer = 0; layer < 3; layer++) {
        for (let i = 0; i < 16; i++) {
            const x = Math.random() * 512
            const height = 80 + Math.random() * 350

            ctx.fillStyle = ["#666963", "#474a47", "#292d2c"][layer]

            ctx.fillRect(
                x,
                640 - height + layer * 60,
                28 + Math.random() * 50,
                height
            )
        }
    }

    const map = new THREE.CanvasTexture(picture)
    map.colorSpace = THREE.SRGBColorSpace

    box(apartment, black, 1.25, 1.54, 0,
        0.49, 0.635, 0.045, 0.004)

    box(apartment, white, 1.25, 1.54, 0.024,
        0.454, 0.599, 0.005)

    box(apartment, new THREE.MeshStandardMaterial({ map }),
        1.25, 1.54, 0.028,
        0.39, 0.53, 0.005)
}

wallArt()

const corridorFloor = texture("#5a5856", "rug")
const corridorDoor = texture("#49382b", "wood")

box(apartment, hallwayWall, 0, 1.5, -2.65,
    10, 3, 0.15)

box(apartment, corridorFloor, 0, -0.02, -1.4,
    10, 0.04, 2.8)

box(apartment, trim, 0, 0.06, -2.55,
    10, 0.12, 0.055)

for (const x of [-2.25, 0, 2.25]) {
    box(apartment, black, x, 1.065, -2.55,
        1.02, 2.13, 0.09)

    box(apartment, corridorDoor, x, 1.04, -2.495,
        0.91, 2.08, 0.05)

    box(apartment, steel, x + 0.36, 0.98, -2.44,
        0.13, 0.022, 0.07, 0.005)
}

function doorNumber(text, x, y, z) {
    const image = document.createElement("canvas")

    image.width = 512
    image.height = 256

    const ctx = image.getContext("2d")

    ctx.fillStyle = "#242424"
    ctx.fillRect(0, 0, 512, 256)

    ctx.font = "130px Arial"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillStyle = "#e7d3ae"
    ctx.fillText(text, 256, 136)

    const map = new THREE.CanvasTexture(image)
    map.colorSpace = THREE.SRGBColorSpace

    box(apartment, new THREE.MeshStandardMaterial({ map }),
        x, y, z, 0.27, 0.135, 0.025)
}

doorNumber("07B", -0.69, 1.5, -2.53)

const door = new THREE.Group()
door.position.x = -0.46
apartment.add(door)

const slab = box(door, walnut,
    0.458, 1.052, -0.025,
    0.916, 2.09, 0.05, 0.003)

for (const y of [0.23, 1.05, 1.87]) {
    cylinder(door, steel, 0.001, y, 0.005, 0.01, 0.115)

    box(door, steel, 0.018, y, 0.003,
        0.031, 0.107, 0.005, 0.002)

    for (const offset of [-0.032, 0.032]) {
        const screw = cylinder(
            door, black, 0.021, y + offset, 0.007,
            0.003, 0.002
        )

        screw.rotation.x = Math.PI / 2
    }
}

function disc(x, y, radius, z = 0.009, mat = steel) {
    const part = cylinder(
        door, mat, x, y, z, radius, 0.02
    )

    part.rotation.x = Math.PI / 2

    return part
}

disc(0.83, 0.98, 0.034)
disc(0.83, 1.14, 0.032)
disc(0.46, 1.56, 0.012)
disc(0.46, 1.56, 0.006, 0.012, black)

const bolt = box(door, steel, 0.83, 1.14, 0.029,
    0.045, 0.014, 0.023, 0.005)

box(door, steel, 0.83, 0.98, 0.042,
    0.024, 0.025, 0.06, 0.006)

const handle = box(door, steel, 0.77, 0.98, 0.073,
    0.15, 0.025, 0.025, 0.009)

function enclosureGeometry() {
    const shape = new THREE.Shape()

    shape.moveTo(-0.026, -0.064)
    shape.lineTo(-0.016, -0.074)
    shape.lineTo(0.016, -0.074)
    shape.lineTo(0.026, -0.064)
    shape.lineTo(0.026, 0.064)
    shape.lineTo(0.016, 0.074)
    shape.lineTo(-0.016, 0.074)
    shape.lineTo(-0.026, 0.064)
    shape.closePath()

    return new THREE.ExtrudeGeometry(shape, {
        depth: 0.019,
        bevelEnabled: true,
        bevelSegments: 1,
        bevelThickness: 0.005,
        bevelSize: 0.004
    })
}

const sensor = new THREE.Group()
sensor.position.set(0.884, 1.76, 0)
door.add(sensor)

const mountingPlate = box(sensor, black,
    0, 0, 0.003,
    0.054, 0.149, 0.006, 0.003)

const cover = mesh(sensor,
    enclosureGeometry(),
    housing,
    0, 0, 0.011)

const ledMaterial = new THREE.MeshBasicMaterial({
    color: 0x68ffc4
})

const ledSlot = box(sensor, black,
    0, 0, 0.035,
    0.005, 0.023, 0.002, 0.001)

const indicator = box(sensor, ledMaterial,
    0, 0, 0.036,
    0.0027, 0.02, 0.002, 0.001)

const magnetGroup = new THREE.Group()
magnetGroup.position.set(0.478, 1.76, 0)
apartment.add(magnetGroup)

const magnet = box(magnetGroup, housing,
    0, 0, 0.019,
    0.03, 0.094, 0.02, 0.006)

box(magnetGroup, black,
    0, 0, 0.01,
    0.029, 0.092, 0.004, 0.002)

const partInfo = {
    cover: {
        name: "Front enclosure",
        description:
            "The protective outer housing surrounds the internal electronics. Chamfered edges follow the proposed Sentry enclosure design."
    },

    led: {
        name: "Status indicator",
        description:
            "A recessed vertical indicator communicates device status, magnetic contact changes and detected impacts."
    },

    plate: {
        name: "Mounting plate",
        description:
            "The rear plate provides a mounting surface between the enclosure and the interior face of the door."
    },

    magnet: {
        name: "Magnetic contact",
        description:
            "The smaller housing stays attached to the doorframe. Its separation from the main sensor provides a reference for determining whether the door is open."
    }
}

const assemblyParts = {}

function addPart(name, originals, start, end) {
    const group = new THREE.Group()

    originals.forEach(original => {
        const copy = original.clone()

        copy.material = original.material.clone()
        copy.userData.part = name

        group.add(copy)
    })

    group.position.copy(start)

    group.userData = {
        name,
        start,
        end
    }

    assembly.add(group)
    assemblyParts[name] = group

    return group
}

addPart(
    "cover",
    [cover, ledSlot],
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.036, 0.005, 0.025)
)

addPart(
    "led",
    [indicator],
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.11, 0.005, 0.04)
)

addPart(
    "plate",
    [mountingPlate],
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.047, 0, -0.015)
)

addPart(
    "magnet",
    magnetGroup.children,
    new THREE.Vector3(0.054, 0, 0),
    new THREE.Vector3(0.127, 0, -0.025)
)

assembly.position.set(0.424, 1.76, 0)

const assemblyLight = new THREE.DirectionalLight(0xffffff, 2.4)

assemblyLight.position.set(2, 4, 3)
assemblyLight.visible = false

scene.add(assemblyLight)

const rimLight = new THREE.DirectionalLight(0xb5c7e2, 2)

rimLight.position.set(-3, 2, -2)
rimLight.visible = false

scene.add(rimLight)


export {
    scene, camera, renderer, canvas, apartment,
    door, slab, sensor, magnetGroup,
    ledMaterial, handle, bolt,
    assembly, assemblyParts, assemblyLight, rimLight,
    partInfo, cover, mountingPlate, indicator
}
