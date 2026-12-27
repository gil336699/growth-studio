// The settings Explore › Variants can vary, and the four values it tries.
import { DISK_DEFAULTS } from '../physics/growingDisk'

const percent = (value: number, digits: number) => `${(value * 100).toFixed(digits)}%`

// Each with shares of its value now, what it usually is, for growth that has it at zero, and the end of its slider.
export const VARIED = {
  width: { label: 'Growth field width', factors: [0.5, 0.75, 1, 1.5], usual: 0.16, max: 0.8, format: (value: number) => percent(value, 0) },
  bending: { label: 'Bend stiffness', factors: [0.4, 0.7, 1, 1.6], usual: DISK_DEFAULTS.bending, max: 0.3, format: (value: number) => percent(value, 1) },
  growthRate: { label: 'Growth rate', factors: [0.5, 0.75, 1, 1.5], usual: DISK_DEFAULTS.growthRate, max: 0.008, format: (value: number) => percent(value, 2) },
  repelDistance: { label: 'Repel distance', factors: [0.6, 1, 1.6, 2.4], usual: DISK_DEFAULTS.repelDistance, max: 10, format: (value: number) => percent(value, 1) },
  coreStiffness: { label: 'Core firmness', factors: [0.5, 0.75, 1, 1.5], usual: 0.005, max: 0.02, format: (value: number) => percent(value, 2) },
}
export type Varied = keyof typeof VARIED

// Four different values, lowest first, none past the end of the slider: until 0.20.0 they could go past it, and then a
// project saved with one couldn't be opened again. Where some would meet at the end, they spread out below it.
export function variantValues(setting: Varied, now: number) {
  const { factors, usual, max } = VARIED[setting]
  const values = factors.map((factor, i) => now > 0 ? Math.min(max, now * factor) : i && usual * factor)
  for (let i = values.length - 1; i > 0; i--) {
    if (values[i - 1] >= values[i]) values[i - 1] = (values[i] + Math.max(0, ...values.filter(value => value < values[i]))) / 2
  }
  return values
}
