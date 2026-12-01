// `npm run ilustraciones` (-- <opciones>): lanza tools/import_illustrations.py con las variables que npm ya ha
// cargado con `node --env-file-if-exists`, como demo:data y demo:activity. Así el script de Python recibe en su
// entorno SEED_ADMIN_PASSWORD y SEED_READER_PASSWORD y no hay que escribirlas. Este archivo no lee ningún archivo
// de variables ni imprime nada de ellas: solo hereda el entorno y pasa los argumentos.
//
// Python: el de la variable PYTHON o, si no está, `python` en Windows y `python3` en el resto.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const script = path.join(import.meta.dirname, 'import_illustrations.py');
const result = spawnSync(python, [script, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });

if (result.error) {
  console.error(`No se pudo ejecutar ${python} (${result.error.message}). Instala Python 3.10 o más reciente, o indica su ruta con la variable PYTHON.`);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
