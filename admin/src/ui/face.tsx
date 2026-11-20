import type { FeedbackAnswer } from '../../shared/types'

// The week question's face (Yves approved 20 Nov 2026): word blocks on the app icon's dark green tile. Two tall
// blocks for eyes and three word blocks for a mouth that smiles, sits flat or frowns. Okay's middle block is dashed
// like an um Sayd removes, and Not good's whole mouth is dashed. The same drawing as the Android app's.

const COLOR = { great: '#4ADE80', okay: '#E7B04A', bad: '#F08A8A' } as const
const SOLID = { great: [1, 1, 1], okay: [1, 0, 1], bad: [0, 0, 0] } as const
const SIGN = { great: 1, okay: 0, bad: -1 } as const

export function Face({ answer, size = 28 }: { answer: 'great' | 'okay' | 'bad'; size?: number }) {
  const c = COLOR[answer]
  const widths = [18, 26, 18]
  const gap = 4
  const total = widths.reduce((a, b) => a + b) + gap * (widths.length - 1)
  const depth = 16
  let x = 80 - total / 2
  const mouth = widths.map((w, i) => {
    const cx = x + w / 2
    const t = (cx - 80) / (total / 2)
    const s = SIGN[answer]
    const y = 106 + s * depth * (1 - t * t) - s * depth * 0.5
    const angle = (Math.atan2((-s * depth * 2 * t) / (total / 2), 1) * 180) / Math.PI * 0.7
    x += w + gap
    return SOLID[answer][i] ? (
      <rect key={i} x={cx - w / 2} y={y - 6.5} width={w} height={13} rx={6.5} fill={c} transform={`rotate(${angle} ${cx} ${y})`} />
    ) : (
      <rect key={i} x={cx - w / 2 + 1} y={y - 5.5} width={w - 2} height={11} rx={5.5} fill="none" stroke={c} strokeWidth={2} strokeDasharray="3.5 2.5" transform={`rotate(${angle} ${cx} ${y})`} />
    )
  })
  return (
    <svg viewBox="0 0 160 160" width={size} height={size} aria-hidden="true" style={{ flex: 'none' }}>
      <rect x="6" y="6" width="148" height="148" rx="48" fill="#0F3D25" />
      <rect x="47" y="44" width="20" height="30" rx="10" fill={c} />
      <rect x="93" y="44" width="20" height="30" rx="10" fill={c} />
      {mouth}
    </svg>
  )
}

export const ANSWER_LABEL: Record<FeedbackAnswer, string> = { great: 'Great', okay: 'Okay', bad: 'Not good', up: 'Thumbs up', down: 'Thumbs down' }
