export function Bars({ values, height, highlightLast = true, slots, floor = 1 }: { values: number[]; height: number; highlightLast?: boolean; slots?: number; floor?: number }) {
  // `floor` keeps tiny counts from filling the chart; money in fractions of a dollar passes 0 so it scales to its own max.
  const max = Math.max(floor, ...values) || 1
  const n = Math.max(slots ?? values.length, values.length)
  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height }} role="img" aria-label={values.join(', ')}>
      {Array.from({ length: n }, (_, i) => {
        const v = values[i]
        const empty = v === undefined
        return (
          <i
            key={i}
            className={`bv${highlightLast && i === values.length - 1 ? ' hi' : ''}`}
            style={{ height: empty ? 4 : `${Math.max(6, (v / max) * 100)}%`, opacity: empty ? 0.5 : 1 }}
            title={empty ? undefined : String(v)}
          />
        )
      })}
    </div>
  )
}

export function Ring({ pct, size = 104, stroke = 11, color = 'var(--accent)', label }: { pct: number | null; size?: number; stroke?: number; color?: string; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const shown = pct === null ? 0 : Math.max(pct > 0 ? 1.5 : 0, Math.min(100, pct))
  return (
    <svg className="donut" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? (pct === null ? 'Not measured' : `${Math.round(pct)}%`)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} strokeDasharray={pct === null ? '3 6' : undefined} />
      {shown > 0 && (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${((c * shown) / 100).toFixed(1)} ${c.toFixed(1)}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dasharray .6s ease' }}
        />
      )}
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontFamily="Geist" fontWeight={600} fontSize={Math.round(size * 0.2)} fill={pct === null ? 'var(--faint)' : 'var(--ink)'}>
        {label ?? (pct === null ? '–' : `${Math.round(pct)}%`)}
      </text>
    </svg>
  )
}

export function Spark({ values, height = 48 }: { values: number[]; height?: number }) {
  const w = 200
  const max = Math.max(...values)
  const min = Math.min(...values)
  const pts = values.map((v, i) => [(i * w) / Math.max(1, values.length - 1), height - 4 - ((v - min) / (max - min || 1)) * (height - 8)])
  const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L')
  return (
    <svg viewBox={`0 0 ${w} ${height}`} width="100%" height={height} preserveAspectRatio="none" role="img" aria-label="Trend">
      <path d={`${d} L${w} ${height} L0 ${height} Z`} fill="var(--accent-soft)" />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Bars split in two: the lower part `a` (accent), the upper part `b` (soft). */
export function StackBars({ a, b, height, labels }: { a: number[]; b: number[]; height: number; labels?: string[] }) {
  const max = Math.max(1, ...a.map((v, i) => v + (b[i] ?? 0)))
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height }} role="img" aria-label="Bars">
      {a.map((v, i) => {
        const total = v + (b[i] ?? 0)
        return (
          <div key={i} title={labels?.[i]} style={{ flex: 1, height: `${Math.max(3, (total / max) * 100)}%`, display: 'flex', flexDirection: 'column', borderRadius: 4, overflow: 'hidden', background: total ? undefined : 'var(--track)' }}>
            <i style={{ flex: b[i] ?? 0, background: 'var(--accent-text)', opacity: 0.35 }} />
            <i style={{ flex: v, background: 'var(--accent)' }} />
          </div>
        )
      })}
    </div>
  )
}
