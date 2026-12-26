import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { Input } from './input'

export interface Context {
  renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera
  /** Grupo que contiene la cámara y los mandos. Permanece siempre en el origen: es el mundo el que se desplaza. */
  rig: import('three').Group
  input: Input; ui: HTMLElement
  quality: Quality
}
export interface Quality { hdMax: number; steps: number; octaves: number; mobile: boolean }

/** Contrato de cada escenario. Para sumar uno nuevo basta implementarlo y registrarlo en main.ts. */
export interface Scenario {
  init(ctx: Context, progress: (fraction: number, label: string) => void): Promise<void>
  update(dt: number): void
  /** Se llama al entrar y al salir de realidad virtual. */
  onXR?(active: boolean): void
  dispose(): void
}
export interface ScenarioEntry { id: string; title: string; load(): Promise<Scenario> }
