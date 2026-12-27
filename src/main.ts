import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-500.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './ui/style.css'
import { Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { Input } from './core/input'
import { Gyro } from './core/gyro'
import type { Context, Quality, Scenario, ScenarioEntry } from './core/scenario'

/** Catálogo de escenarios. Cada uno se descarga solo cuando se abre. */
const SCENARIOS: ScenarioEntry[] = [
  { id: 'sistema-solar', title: 'Sistema solar', load: async () => new (await import('./scenarios/solar')).SolarScenario() },
]

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const status = $('estado'), bar = $('avance'), start = $<HTMLButtonElement>('explorar'), tour = $<HTMLButtonElement>('recorrido'), palace = $<HTMLButtonElement>('topkapi'), vr = $<HTMLButtonElement>('vr'), intro = $('intro')

async function boot() {
  const canvas = $<HTMLCanvasElement>('vista')
  let renderer: WebGLRenderer
  try { renderer = new WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' }) }
  catch { throw new Error('Este navegador no tiene WebGL 2 disponible. Actívalo en la configuración o prueba con otro navegador.') }
  const headset = /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent), mobile = headset || matchMedia('(pointer: coarse)').matches
  const quality: Quality = mobile ? { hdMax: 4096, steps: 9, octaves: 3, mobile } : { hdMax: Math.min(8192, renderer.capabilities.maxTextureSize), steps: 16, octaves: 6, mobile }
  const scene = new Scene(), camera = new PerspectiveCamera(55, 1, .1, 1e14), rig = new Group()
  rig.add(camera); scene.add(rig)
  let ratio = Math.min(devicePixelRatio, mobile ? 1.5 : 2)
  const resize = () => {
    if (renderer.xr.isPresenting) return
    renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 68 : 55; camera.updateProjectionMatrix()
  }
  addEventListener('resize', resize); resize()
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); renderer.xr.setFoveation(.6)

  const ctx: Context = { renderer, scene, camera, rig, quality, ui: $('interfaz'), input: new Input(canvas, renderer, camera, rig) }
  const entry = SCENARIOS.find(s => s.id === location.hash.slice(1)) ?? SCENARIOS[0]
  const scenario: Scenario = await entry.load()
  await scenario.init(ctx, (f, l) => { bar.style.transform = `scaleX(${f})`; status.textContent = l })

  let last = performance.now(), slow = 0, frames = 0
  renderer.setAnimationLoop(now => {
    const dt = Math.max(0, (now - last) / 1000); last = now
    scenario.update(dt); renderer.render(scene, camera)
    // Si el equipo no sostiene unos 30 cuadros por segundo, baja la resolución interna
    if (!renderer.xr.isPresenting && document.visibilityState === 'visible' && ++frames > 90) { slow = slow * .97 + (dt > .034 ? .03 : 0); if (slow > .6 && ratio > .75) { ratio = Math.max(.75, ratio * .8); slow = 0; frames = 0; resize() } }
  })

  document.body.classList.add('listo'); status.textContent = ''
  const enter = () => { intro.hidden = true; document.body.classList.add('volando') }
  start.disabled = tour.disabled = palace.disabled = false
  start.onclick = enter
  tour.onclick = () => { enter(); (scenario as { startTour?: () => void }).startTour?.() }

  palace.onclick = () => { enter(); (scenario as { visit?: (id: string) => void }).visit?.('topkapi') }

  const giro = $('giro'), motion = scenario as { toggleGyro?: () => void }
  if (Gyro.supported && motion.toggleGyro) { giro.hidden = false; giro.onclick = () => { enter(); motion.toggleGyro!() } }

  const xr = navigator.xr
  if (xr && await xr.isSessionSupported('immersive-vr').catch(() => false)) {
    vr.hidden = false; $('nota-vr').hidden = true
    vr.onclick = async () => {
      if (renderer.xr.isPresenting) return void renderer.xr.getSession()?.end()
      try {
        const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] })
        await renderer.xr.setSession(session); enter(); scenario.onXR?.(true)
        session.addEventListener('end', () => { scenario.onXR?.(false); setTimeout(resize) })
      } catch (e) { $('nota-vr').hidden = false; $('nota-vr').textContent = `No se pudo iniciar la realidad virtual: ${(e as Error).message}` }
    }
  }
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).app = { scenario, ctx }
}
boot().catch(e => { console.error(e); status.textContent = e.message; bar.hidden = true; document.body.classList.add('error') })
