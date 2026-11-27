import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pythonExecutable, projectRoot } from '../solver/runtime.mjs';
const result=spawnSync(pythonExecutable(),['-m','pip','install','--target',resolve(projectRoot,'.private','python-lib'),'-r',resolve(projectRoot,'solver','requirements.txt'),'--disable-pip-version-check','--no-warn-script-location'],{stdio:'inherit'});
if(result.error)console.error('Instale Python 3.12 ou defina APP_ESCOLA_PYTHON com o caminho do interpretador.');
process.exit(result.status??1);
