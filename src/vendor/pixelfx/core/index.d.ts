/**
 * Types for the four pixelfx calls `src/render/hit-fx.ts` makes.
 *
 * Not part of pixelfx: the copy beside this file is plain JS. With this file
 * present the compiler reads these types and does not check that JS, which
 * `tsconfig.legacy.json` would otherwise reach through `game.js`.
 */
export interface Frame {
  readonly w: number;
  readonly h: number;
}
export interface Fx {
  update(dt: number): void;
  draw(frame: Frame): void;
}
export interface FxModule {
  readonly meta: { readonly duration: number; readonly fps: number };
}
export function createFrame(w: number, h: number): Frame;
export function clearFrame(frame: Frame): Frame;
export function createFx(mod: FxModule, options?: Readonly<Record<string, unknown>>): Fx;
export function composite<T extends Uint8ClampedArray>(frame: Frame, out: T, bg: null): T;
