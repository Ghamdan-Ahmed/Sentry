import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x171a1e)
scene.fog = new THREE.Fog(0x171a1e, 7, 18)

const camera = new THREE.PerspectiveCamera(
    36, innerWidth / innerHeight, 0.01, 100
)

camera.position.set(2.7, 2.3, 5.3)

const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(innerWidth, innerHeight)
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.15

document.getElementById("scene").appendChild(renderer.domElement)

const environment = new THREE.PMREMGenerator(renderer)
scene.environment = environment.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.55

const controls = new OrbitControls(camera, renderer.domElement)
controls.target.set(0, 1.15, 0)
controls.enableDamping = true
controls.minDistance = 1.5
controls.maxDistance = 9
controls.maxPolarAngle = Math.PI / 2 - 0.02
controls.update()
controls.saveState()

function material(color, roughness, metalness = 0) {
    return new THREE.MeshStandardMaterial({
        color, roughness, metalness
    })
}

function box(parent, w, h, d, x, y, z, mat, radius = 0.004) {
    const geometry = new RoundedBoxGeometry(w, h, d, 3, radius)
    const mesh = new THREE.Mesh(geometry, mat)

    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)

    return mesh
}

function cylinder(parent, radius, height, x, y, z, mat) {
    const geometry = new THREE.CylinderGeometry(
        radius, radius, height, 40
    )

    const mesh = new THREE.Mesh(geometry, mat)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)

    return mesh
}

function woodTexture() {
    const canvas = document.createElement("canvas")
    canvas.width = 1024
    canvas.height = 2048

    const ctx = canvas.getContext("2d")
    ctx.fillStyle = "#593b2b"
    ctx.fillRect(0, 0, 1024, 2048)

    for (let i = 0; i < 6500; i++) {
        const x = Math.random() * 1024
        const offset = Math.random() * 20
        const wave = 3 + Math.random() * 12

        ctx.beginPath()
        ctx.lineWidth = Math.random() * 2 + 0.3

        ctx.strokeStyle = Math.random() > 0.5
            ? `rgba(27,12,5,${Math.random() * 0.19})`
            : `rgba(185,122,75,${Math.random() * 0.13})`

        for (let y = 0; y <= 2048; y += 16) {
            const grain = x + Math.sin(y * 0.005 + offset) * wave
                + Math.sin(y * 0.013 + x * 0.02) * 3

            if (y === 0) ctx.moveTo(grain, y)
            else ctx.lineTo(grain, y)
        }

        ctx.stroke()
    }

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy()

    return texture
}

function concreteTexture() {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1024

    const ctx = canvas.getContext("2d")
    const pixels = ctx.createImageData(1024, 1024)

    for (let i = 0; i < pixels.data.length; i += 4) {
        const shade = 145 + (Math.random() - 0.5) * 45

        pixels.data[i] = shade
        pixels.data[i + 1] = shade
        pixels.data[i + 2] = shade - 3
        pixels.data[i + 3] = 255
    }

    ctx.putImageData(pixels, 0, 0)

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping

    return texture
}

const grain = woodTexture()
const cement = concreteTexture()

const wood = new THREE.MeshStandardMaterial({
    map: grain,
    roughness: 0.54,
    bumpMap: grain,
    bumpScale: 0.001
})

const concrete = new THREE.MeshStandardMaterial({
    map: cement,
    roughness: 0.95,
    bumpMap: cement,
    bumpScale: 0.003
})

const steel = material(0x252729, 0.42, 0.7)
const silver = material(0xb9b9b6, 0.27, 0.9)
const black = material(0x111315, 0.55, 0.35)
const floor = material(0x35383b, 0.8)
const dark = material(0x1b1d20, 0.9)

box(scene, 3.7, 0.12, 2.6, 0, -0.06, 0, floor, 0.018)

box(scene, 1.01, 2.65, 0.22, -1.045, 1.325, 0, concrete)
box(scene, 1.01, 2.65, 0.22, 1.045, 1.325, 0, concrete)
box(scene, 1.08, 0.43, 0.22, 0, 2.435, 0, concrete)

box(scene, 0.065, 2.22, 0.25, -0.5075, 1.11, 0, steel)
box(scene, 0.065, 2.22, 0.25, 0.5075, 1.11, 0, steel)
box(scene, 0.95, 0.065, 0.25, 0, 2.1875, 0, steel)

box(scene, 0.95, 0.012, 0.23, 0, 0.006, 0, silver)

const door = new THREE.Group()
door.position.set(-0.47, 0, 0.125)
scene.add(door)

box(door, 0.938, 2.125, 0.052, 0.469, 1.0825, -0.026, wood, 0.006)

for (const y of [0.25, 1.08, 1.91]) {
    cylinder(door, 0.012, 0.135, 0, y, 0.006, silver)

    box(door, 0.04, 0.12, 0.004, 0.023, y, 0.002, silver)
    box(scene, 0.04, 0.12, 0.004, -0.495, y, 0.127, silver)

    for (const offset of [-0.035, 0.035]) {
        const screw = cylinder(
            door, 0.003, 0.004, 0.03, y + offset, 0.005, black
        )
        screw.rotation.x = Math.PI / 2
    }
}

const handleBase = cylinder(
    door, 0.038, 0.014, 0.84, 1.01, 0.007, silver
)
handleBase.rotation.x = Math.PI / 2

const handleStem = cylinder(
    door, 0.014, 0.055, 0.84, 1.01, 0.036, silver
)
handleStem.rotation.x = Math.PI / 2

box(door, 0.155, 0.027, 0.025, 0.775, 1.01, 0.065, silver, 0.012)

const lock = cylinder(
    door, 0.038, 0.018, 0.84, 1.19, 0.009, silver
)
lock.rotation.x = Math.PI / 2

box(door, 0.008, 0.025, 0.004, 0.84, 1.19, 0.02, black)

box(door, 0.068, 0.135, 0.024, 0.075, 1.57, 0.012, black, 0.009)

const led = new THREE.MeshStandardMaterial({
    color: 0xff9944,
    emissive: 0xff6600,
    emissiveIntensity: 2
})

box(door, 0.026, 0.003, 0.002, 0.075, 1.61, 0.025, led)

const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(50, 50),
    dark
)

ground.rotation.x = -Math.PI / 2
ground.position.y = -0.125
ground.receiveShadow = true
scene.add(ground)

const grid = new THREE.GridHelper(24, 60, 0x3a3d40, 0x292c30)
grid.position.y = -0.123
scene.add(grid)

const light = new THREE.DirectionalLight(0xffe9d4, 2.8)
light.position.set(-3, 5, 4)
light.castShadow = true
light.shadow.mapSize.set(2048, 2048)
light.shadow.normalBias = 0.008

Object.assign(light.shadow.camera, {
    left: -4,
    right: 4,
    top: 4,
    bottom: -4,
    near: 0.1,
    far: 15
})

light.shadow.camera.updateProjectionMatrix()
scene.add(light)

const fill = new THREE.DirectionalLight(0xc3d5ff, 1.1)
fill.position.set(4, 3, -3)
scene.add(fill)

scene.add(new THREE.HemisphereLight(0xffffff, 0x343638, 0.55))

let targetAngle = 0
let velocity = 0

const toggle = document.getElementById("toggle")

toggle.onclick = () => {
    targetAngle = targetAngle === 0 ? -Math.PI / 2 : 0
    toggle.textContent = targetAngle === 0 ? "Open door" : "Close door"
}

document.getElementById("reset").onclick = () => {
    controls.reset()
    targetAngle = 0
    toggle.textContent = "Open door"
}

const clock = new THREE.Clock()

function animate() {
    const dt = Math.min(clock.getDelta(), 0.033)

    const acceleration = (targetAngle - door.rotation.y) * 35
        - velocity * 11

    velocity += acceleration * dt
    door.rotation.y += velocity * dt

    controls.update()
    renderer.render(scene, camera)
}

renderer.setAnimationLoop(animate)

window.addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(innerWidth, innerHeight)
})