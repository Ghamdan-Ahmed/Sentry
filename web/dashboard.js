const acceleration = []
const rotation = []

function record(accel, gyro) {
    acceleration.push(accel)
    rotation.push(gyro)

    if (acceleration.length > 500) {
        acceleration.shift()
        rotation.shift()
    }
}

function drawGraph(id, values, color) {
    const canvas = document.getElementById(id)
    const ctx = canvas.getContext("2d")

    if (canvas.width !== 600) {
        canvas.width = 600
        canvas.height = 170
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const middle = canvas.height / 2
    const peak = Math.max(0.2, ...values.map(Math.abs))
    const scale = 70 / peak

    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.lineWidth = 3
    ctx.lineJoin = "round"
    ctx.lineCap = "round"

    values.forEach((value, i) => {
        const x = (500 - values.length + i) * 1.2
        const y = middle - value * scale

        if (i === 0) {
            ctx.moveTo(x, y)
        } else {
            ctx.lineTo(x, y)
        }
    })

    ctx.stroke()
}

function plot() {
    drawGraph("acc", acceleration, "#e8a35f")
    drawGraph("gyro", rotation, "#85b4e5")
}

function clear() {
    acceleration.length = 0
    rotation.length = 0
}

export { record, plot, clear }