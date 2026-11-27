import {chooseMove} from '../shared/cpu.js';
import type {State,Move} from '../shared/rules.js';

// DOM-only tsconfig: describe the small worker interface explicitly.
const scope=globalThis as unknown as {
  onmessage: ((event:MessageEvent<State>)=>void)|null;
  postMessage: (move:Move|null)=>void;
};
scope.onmessage=event=>scope.postMessage(chooseMove(event.data));
