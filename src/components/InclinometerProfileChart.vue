<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'

const props = defineProps({
  axis: { type: String, required: true },
  rows: { type: Array, required: true }
})
const canvas = ref(null)
const chartLabel = () => `Axis ${props.axis.toUpperCase()} displacement by depth`
const series = [
  { key: 'baseline', label: 'Baseline', color: '#285c69', dash: [5, 4] },
  { key: 'current', label: 'Current', color: '#ad4828', dash: [] }
]
const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 })
const height = 405
let observer

// 将坐标轴量程取整为适合工程报告的整刻度（保证半刻度也为规整数值）
function niceRange(extreme) {
  if (!extreme || !Number.isFinite(extreme)) return 1
  const target = extreme * 1.12
  const exp = Math.floor(Math.log10(target))
  const base = 10 ** exp
  const norm = target / base
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  const step = steps.find(candidate => candidate >= norm) ?? 10
  return Number((step * base).toPrecision(12))
}

function draw() {
  const element = canvas.value
  if (!element) return
  const ctx = element.getContext('2d')
  if (!ctx) return
  const width = Math.max(240, Math.round(element.getBoundingClientRect().width))
  const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 1))
  element.width = width * scale
  element.height = height * scale
  ctx.scale(scale, scale)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)

  const readings = props.rows.flatMap(row => series.map(item => row[item.key]?.[props.axis])).filter(value => value != null)
  const x0 = width < 360 ? 58 : 67
  const x1 = width - 24
  const y0 = 112
  const y1 = height - 41
  ctx.fillStyle = '#24343e'
  ctx.font = '700 17px system-ui, sans-serif'
  ctx.fillText(`Axis ${props.axis.toUpperCase()}`, 16, 26)
  ctx.font = '13px system-ui, sans-serif'
  ctx.fillStyle = '#526571'
  ctx.fillText('Displacement (mm)', x0, 80)
  for (const [i, item] of series.entries()) {
    const x = 16 + i * 104
    ctx.strokeStyle = item.color
    ctx.lineWidth = 2
    ctx.setLineDash(item.dash)
    ctx.beginPath()
    ctx.moveTo(x, 48)
    ctx.lineTo(x + 20, 48)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#526571'
    ctx.fillText(item.label, x + 26, 52)
  }

  if (!readings.length) {
    ctx.fillStyle = '#526571'
    ctx.fillText('No valid readings for this axis.', 16, 150)
    return
  }

  const extreme = readings.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
  const range = niceRange(extreme)
  const firstDepth = props.rows[0].depth
  const lastDepth = props.rows.at(-1).depth
  const minDepth = firstDepth === lastDepth ? Math.max(0, firstDepth - .5) : firstDepth
  const maxDepth = firstDepth === lastDepth ? lastDepth + .5 : lastDepth
  const toX = value => x0 + ((value + range) / (2 * range)) * (x1 - x0)
  const toY = depth => y0 + ((depth - minDepth) / (maxDepth - minDepth)) * (y1 - y0)

  ctx.fillStyle = '#f7f9fa'
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  ctx.lineWidth = 1
  for (let i = 0; i <= 4; i++) {
    const fraction = i / 4
    const x = x0 + fraction * (x1 - x0)
    const y = y0 + fraction * (y1 - y0)
    ctx.strokeStyle = '#dce4e8'
    ctx.beginPath()
    ctx.moveTo(x, y0)
    ctx.lineTo(x, y1)
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
    ctx.stroke()
    ctx.fillStyle = '#425661'
    ctx.font = '11px system-ui, sans-serif'
    ctx.textAlign = 'center'
    const xLabel = number.format(range * (fraction * 2 - 1)).replaceAll(',', '')
    if (width >= 390 || i % 2 === 0) ctx.fillText(xLabel, x, y0 - 8)
    ctx.textAlign = 'right'
    ctx.fillText(number.format(minDepth + fraction * (maxDepth - minDepth)).replaceAll(',', ''), x0 - 5, y + 4, x0 - 23)
  }
  ctx.textAlign = 'left'
  ctx.save()
  ctx.translate(14, (y0 + y1) / 2)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'center'
  ctx.font = '12px system-ui, sans-serif'
  ctx.fillText('Depth (m)', 0, 0)
  ctx.restore()

  ctx.setLineDash([2, 4])
  ctx.strokeStyle = '#82959e'
  ctx.beginPath()
  ctx.moveTo(toX(0), y0)
  ctx.lineTo(toX(0), y1)
  ctx.stroke()
  for (const item of series) {
    ctx.strokeStyle = item.color
    ctx.lineWidth = 2
    ctx.setLineDash(item.dash)
    ctx.beginPath()
    let connected = false
    for (const row of props.rows) {
      const value = row[item.key]?.[props.axis]
      if (value == null) {
        connected = false
      } else {
        const x = toX(value)
        const y = toY(row.depth)
        if (connected) ctx.lineTo(x, y)
        else ctx.moveTo(x, y)
        connected = true
      }
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = item.color
    for (const row of props.rows) {
      const value = row[item.key]?.[props.axis]
      if (value == null) continue
      if (props.rows.length > 400) ctx.fillRect(toX(value) - .7, toY(row.depth) - .7, 1.4, 1.4)
      else {
        ctx.beginPath()
        ctx.arc(toX(value), toY(row.depth), 2.6, 0, 2 * Math.PI)
        ctx.fill()
      }
    }
  }
}

function downloadChart() {
  canvas.value?.toBlob((blob) => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `inclinometer-axis-${props.axis}.png`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
}

onMounted(() => {
  draw()
  observer = new ResizeObserver(draw)
  observer.observe(canvas.value)
})
onUnmounted(() => observer?.disconnect())
watch(() => [props.axis, props.rows], draw, { flush: 'post' })
</script>

<template>
  <figure class="csv-chart">
    <canvas ref="canvas" role="img" :aria-label="chartLabel()" width="580" height="405">
      {{ chartLabel() }}. Values are available in the comparison CSV.
    </canvas>
    <figcaption>
      <button type="button" class="csv-chart-save" @click="downloadChart">Download Axis {{ axis.toUpperCase() }} PNG ↓</button>
    </figcaption>
  </figure>
</template>

<style scoped>
.csv-chart { margin: 0; min-width: 0; border: 1px solid #dce4e8; border-radius: 8px; background: #fff; overflow: hidden; }
.csv-chart canvas { display: block; width: 100%; height: 405px; }
.csv-chart figcaption { padding: .6rem 1rem; border-top: 1px solid #dce4e8; }
.csv-chart-save { min-height: 42px; color: #9a3d24; font-weight: 700; text-align: start; }
.csv-chart-save:hover { text-decoration: underline; }
</style>
