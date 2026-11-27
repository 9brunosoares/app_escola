import { improveShift } from './optimizer.js';
self.onmessage = ({ data }) => { try { self.postMessage({ ok:true, result:improveShift(data) }); } catch (error) { self.postMessage({ ok:false, error:error.message }); } };
