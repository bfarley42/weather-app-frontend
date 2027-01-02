export function distribution(points: {value: number; year: number}[], axis: number[], current: number) {
  const lo = Math.min(axis[0], ...points.map(p => p.value))
  const hi = Math.max(lo + 1, axis[1], ...points.map(p => p.value))
  const x = (value: number) => (value - lo) * 100 / (hi - lo)
  const bandwidth = (hi - lo) / 16
  const curve = Array.from({ length: 91 }, (_, i) => {
    const t = lo + (hi - lo) * i / 90
    return points.reduce((sum, p) => sum + Math.exp(-0.5 * ((t - p.value) / bandwidth) ** 2), 0)
  })
  const peak = Math.max(...curve)
  const edge = (side: number) => curve.map((v,i) => [i * 100 / 90, 83 + side * v / peak * 79].join(' '))
  const path = 'M' + edge(-1).concat(edge(1).reverse()).join('L') + 'Z'
  const placed: {pos:number; row:number; year:number}[] = []
  for (const p of [...points].sort((a,b) => Number(b.year === current) - Number(a.year === current) || a.value - b.value)) {
    const pos = x(p.value)
    let n = 0
    while (placed.some(d => d.row === n && Math.abs(pos - d.pos) < 5)) n++
    placed.push({pos, row:n, year:p.year})
  }
  const spacing = Math.min(15, 72 / Math.max(1,...placed.map(p => Math.ceil(p.row/2))))
  const dots = placed.map(p => ({...p, offset: p.row === 0 ? 0 : (p.row % 2 ? 1 : -1) * Math.ceil(p.row/2) * spacing}))
  const step = hi-lo < 10 ? Math.ceil((hi-lo)*2)/10 : Math.ceil((hi-lo) / 35) * 5
  const ticks = []
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(Number(t.toFixed(2)))
  return { x, path, dots, ticks }
}

// Align every season on the same October–May axis, including February 29.
export function seasonDay(date: string) {
  const [, month, day] = date.split('-').map(Number)
  return (Date.UTC(month >= 10 ? 1999 : 2000, month-1, day) - Date.UTC(1999,9,1)) / 86400000
}
