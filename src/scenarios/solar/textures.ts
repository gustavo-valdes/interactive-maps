import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, ClampToEdgeWrapping } from 'three'

const BASE = import.meta.env.BASE_URL
type Kind = 'color' | 'data' | 'gray'

/** Carga y decodifica fuera del hilo principal para no interrumpir el vuelo. */
export async function loadTexture(file: string, kind: Kind, max = 16384): Promise<Texture> {
  const res = await fetch(`${BASE}tex/${file}`)
  if (!res.ok) throw new Error(`No se pudo cargar ${file} (${res.status})`)
  const blob = await res.blob()
  const opts: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }
  let bmp = await createImageBitmap(blob, opts)
  if (bmp.width > max) {
    const small = await createImageBitmap(blob, { ...opts, resizeWidth: max, resizeHeight: Math.max(1, Math.round(bmp.height * max / bmp.width)), resizeQuality: 'medium' })
    bmp.close(); bmp = small
  }
  const t = new Texture(bmp as unknown as HTMLImageElement)
  t.flipY = false; t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8
  t.colorSpace = kind === 'color' ? SRGBColorSpace : NoColorSpace
  if (kind === 'gray') t.format = RedFormat
  t.addEventListener('dispose', () => bmp.close())
  t.needsUpdate = true
  return t
}

export function pixel(r: number, g: number, b: number, a = 255) {
  const t = new DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.needsUpdate = true; return t
}
export const WHITE = pixel(255, 255, 255), BLACK = pixel(0, 0, 0), FLAT = pixel(128, 128, 0)

/** Perfil radial de anillos angostos: [radio km, ancho km, opacidad]. */
export function ringProfile(inner: number, outer: number, bands: [number, number, number][], color: number[]) {
  const W = 4096, d = new Uint8Array(W * 4), px = (outer - inner) / W
  for (let i = 0; i < W; i++) {
    const r = inner + (i + .5) * px; let a = 0
    for (const [c, w, o] of bands) { const x = Math.abs(r - c), h = Math.max(w, px) / 2; a = Math.max(a, o * Math.min(1, w / px) * (x < h ? 1 : Math.exp(-(((x - h) / (h * .5)) ** 2)))) }
    d.set([color[0] * 255, color[1] * 255, color[2] * 255, a * 255], i * 4)
  }
  const t = new DataTexture(d, W, 1, RGBAFormat)
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  return t
}
