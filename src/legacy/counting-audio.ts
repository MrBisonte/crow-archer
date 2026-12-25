/**
 * Counts every sound the game starts, at the browser's end of the synth.
 *
 * Import it before game.js, which makes its AudioContext once, as it loads. The
 * suite runs in node, where there is none and the synth returns early. Call
 * `removeWindow` after the imports: `window` exists only for that load, so
 * nothing else can mistake node for a browser.
 */

export const audio = { started: 0 };

class CountingContext {
  state = 'running';
  destination = {};
  createBuffer(_channels: number, length: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    return { buffer: null, connect: () => {}, start: () => { audio.started += 1; } };
  }
}

Object.defineProperty(globalThis, 'window', {
  configurable: true, value: { AudioContext: CountingContext },
});

export function removeWindow(): void {
  Reflect.deleteProperty(globalThis, 'window');
}
