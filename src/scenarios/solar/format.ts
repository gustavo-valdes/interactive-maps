import { AU } from './ephemeris'
const nf = (d: number) => new Intl.NumberFormat('es-CL', { maximumFractionDigits: d, minimumFractionDigits: 0 })
export const num = (x: number, d = 0) => nf(d).format(x)
export function distance(km: number) {
  if (km < 1) return `${num(km * 1000)} m`
  if (km < 100) return `${num(km, 1)} km`
  if (km < 1e6) return `${num(km)} km`
  if (km < 5e7) return `${num(km / 1e6, 2)} millones de km`
  return `${num(km / AU, 2)} ua`
}
export function velocity(kms: number) {
  if (kms < 1) return `${num(kms * 1000)} m/s`
  if (kms < 29979) return `${num(kms, kms < 100 ? 1 : 0)} km/s`
  return `${num(kms / 299792.458, kms < 3e6 ? 1 : 0)} × c`
}
export function duration(s: number) {
  if (s < 90) return `${num(s)} s`
  if (s < 5400) return `${num(s / 60)} min`
  if (s < 172800) return `${num(s / 3600, 1)} h`
  return `${num(s / 86400, 1)} días`
}
export const RATES = [1, 60, 600, 3600, 21600, 86400, 604800, 2592000, 31557600]
const NAMES = ['tiempo real', '1 minuto por segundo', '10 minutos por segundo', '1 hora por segundo', '6 horas por segundo', '1 día por segundo', '1 semana por segundo', '1 mes por segundo', '1 año por segundo']
export const rateName = (i: number) => (i < 0 ? 'retroceso, ' : '') + NAMES[Math.abs(i) - 1]
const df = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const tf = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'UTC' })
export const dateText = (ms: number) => df.format(ms)
export const timeText = (ms: number) => tf.format(ms) + ' UTC'
