// Renders zombie voices off the main thread, so generating them never costs a frame.
import { renderVoice } from './zombievoice.js';
onmessage = e => { const { key, type, call, rate, seed } = e.data, data = renderVoice(type, call, rate, seed); postMessage({ key, data }, [data.buffer]); };
