import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const projectRoot=fileURLToPath(new URL('../',import.meta.url));
export function pythonExecutable(){
  if(process.env.APP_ESCOLA_PYTHON)return process.env.APP_ESCOLA_PYTHON;
  const bundled=join(homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','python',process.platform==='win32'?'python.exe':'bin/python3');
  return existsSync(bundled)?bundled:process.platform==='win32'?'python':'python3';
}
export const solverScript=resolve(projectRoot,'solver','solve.py');
