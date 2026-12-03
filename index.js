import express from "express"
import os from "os"
import { statfs } from "node:fs/promises"
import { readFile } from "node:fs/promises"
import path from "path"
import { fileURLToPath } from "url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT ?? 8080

app.use(express.static(path.join(__dirname, "public")))

app.get("/api/hello", (req, res) => {
    res.json({ msg: "Hello from the server motherfucker!" })
})

app.get("/api/status", (req, res) => {
    res.json({
        host: os.hostname(),
        node: process.version,
        platform: `${os.platform()} ${os.arch()}`,
        uptime: Math.floor(process.uptime()),
        memMB: Math.round(process.memoryUsage().rss / 1024 / 1024),
        time: new Date().toISOString(),
    })
})

// Linux system counters visible from the Docker container.
async function cpuCounters() {
    const line = (await readFile('/proc/stat', 'utf8')).split('\n')[0]
    const values = line.trim().split(/\s+/).slice(1, 9).map(Number)
    return { total: values.reduce((a,b)=>a+b,0), idle: values[3]+values[4] }
}
let previous = null, cpu = null
async function sampleCPU() {
    try {
        const now = await cpuCounters()
        if (previous && now.total > previous.total) cpu = Math.max(0, Math.min(100, 100*(1-(now.idle-previous.idle)/(now.total-previous.total))))
        previous = now
    } catch { cpu = null; previous = null }
}
sampleCPU()
setInterval(sampleCPU, 2000).unref()
app.get('/api/health', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    let memory = null, disk = null
    try {
        const info = await readFile('/proc/meminfo', 'utf8')
        const total = Number(info.match(/^MemTotal:\s+(\d+)/m)?.[1])
        const available = Number(info.match(/^MemAvailable:\s+(\d+)/m)?.[1])
        if (total > 0 && Number.isFinite(available)) memory = Math.max(0, Math.min(100, 100*(1-available/total)))
    } catch {}
    try {
        const fs = await statfs('/')
        if (fs.blocks > 0) disk = 100*(1-fs.bavail/fs.blocks)
    } catch {}
    res.json({ systemUptime: Math.floor(os.uptime()), appUptime: Math.floor(process.uptime()), cpu, memory, disk, load: os.loadavg()[0] })
})

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`)
})