import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerBody } from '../../modules/auth/auth.schema.js';
import { DEMO_ILLUSTRATORS } from '../../scripts/demo-data.js';

// Las 10 cuentas de ilustradores que crea `npm run demo:data` para tools/import_illustrations.py (RN-22: una
// ilustración la publica una cuenta registrada). Se crean por SQL porque el registro admite 3 altas por hora (RN-13).

test('RN-22: demo:data define 10 cuentas de ilustradores, todas @demo.test y sin repetir correo ni nombre', () => {
  assert.equal(DEMO_ILLUSTRATORS.length, 10);
  assert.equal(new Set(DEMO_ILLUSTRATORS.map((a) => a.email.toLowerCase())).size, 10);
  assert.equal(new Set(DEMO_ILLUSTRATORS.map((a) => a.displayName)).size, 10);
  for (const account of DEMO_ILLUSTRATORS) assert.match(account.email, /^ilustrador([1-9]|10)@demo\.test$/);
});

test('RN-12: el correo y el nombre visible de cada cuenta de ilustrador cumplen las reglas del registro', () => {
  for (const account of DEMO_ILLUSTRATORS) {
    const parsed = registerBody.safeParse({ ...account, password: 'Contraseña-valida-2026' });
    assert.ok(parsed.success, `${account.email}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`);
  }
});
