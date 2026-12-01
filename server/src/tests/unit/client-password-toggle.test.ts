import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';

// Botón para ver u ocultar la contraseña en /entrar (solo el login). Se comprueba la plantilla, la hoja, el sprite
// y el módulo compilado (client/dist) con objetos de prueba, sin navegador.

const root = path.resolve(paths.clientDistDir, '..', '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const html = read('client/public/pages/auth.html');
const css = read('client/public/styles/components/password-toggle.css');
const source = read('client/src/components/password-toggle.ts');
const authTs = read('client/src/pages/auth.ts');
const sprite = read('client/public/icons/sprite.svg');

interface FakeInput {
  type: string;
  value: string;
  selectionStart: number | null;
  selectionEnd: number | null;
  setSelectionRange: (start: number, end: number) => void;
}
interface FakeButton {
  attrs: Map<string, string>;
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
}
interface Toggle {
  setPasswordVisible: (input: FakeInput, button: FakeButton, visible: boolean) => void;
}

const loginForm = html.slice(html.indexOf('id="login-form"'), html.indexOf('</form>', html.indexOf('id="login-form"')));
const registerForm = html.slice(html.indexOf('id="register-form"'));
const button = /<button\b[^>]*class="password-toggle__button"[^>]*>/.exec(loginForm)?.[0] ?? '';

const fakeInput = (): FakeInput => {
  const input: FakeInput = {
    type: 'password',
    value: 'secreto-largo',
    selectionStart: 3,
    selectionEnd: 7,
    setSelectionRange(start, end) {
      input.selectionStart = start;
      input.selectionEnd = end;
    },
  };
  return input;
};
const fakeButton = (): FakeButton => {
  const attrs = new Map<string, string>([['aria-label', 'Mostrar contraseña'], ['aria-pressed', 'false']]);
  return { attrs, setAttribute: (name, value) => void attrs.set(name, value), getAttribute: (name) => attrs.get(name) ?? null };
};

test('Seguridad: (login) el botón de la contraseña es type="button", llega hidden, con nombre fijo, aria-pressed y aria-controls', () => {
  assert.ok(button, 'botón .password-toggle__button en el formulario de login');
  assert.match(button, /type="button"/);
  assert.match(button, /\shidden[\s>]/);
  assert.match(button, /aria-label="Mostrar contraseña"/);
  assert.match(button, /aria-pressed="false"/);
  assert.match(button, /aria-controls="login-password"/);
  const wrap = /<div class="password-toggle">([\s\S]*?)<\/div>/.exec(loginForm)?.[1] ?? '';
  assert.match(wrap, /id="login-password"/, 'el campo y el botón comparten contenedor');
  assert.match(wrap, /password-toggle__button/);
  assert.match(loginForm, /<use href="\/icons\/sprite\.svg#icon-eye"\/>/);
  assert.match(loginForm, /<use href="\/icons\/sprite\.svg#icon-eye-off"\/>/);
});

test('Seguridad: (login) el campo sigue igual para bindForm y los gestores de contraseñas', () => {
  const input = /<input\b[^>]*id="login-password"[^>]*>/.exec(loginForm)?.[0] ?? '';
  assert.match(input, /type="password"/);
  assert.match(input, /name="password"/);
  assert.match(input, /autocomplete="current-password"/);
  assert.match(input, /aria-describedby="login-password-error"/);
  assert.match(input, /password-toggle__input/);
});

test('Seguridad: (login) solo el login lleva el botón; ni el registro ni otra plantilla', () => {
  assert.doesNotMatch(registerForm, /password-toggle/);
  assert.match(html, /<link rel="stylesheet" href="\/styles\/components\/password-toggle\.css">/);
  assert.match(authTs, /from '\.\.\/components\/password-toggle\.js'/);
});

test('Seguridad: (CSS) botón de 44 px a la derecha, el texto no queda debajo, foco visible y sin el ojo propio de Edge', () => {
  assert.match(css, /width:\s*var\(--touch-target\)/);
  assert.match(css, /height:\s*var\(--touch-target\)/);
  assert.match(css, /padding-inline-end:\s*[^;]*var\(--touch-target\)/);
  assert.match(css, /\.password-toggle__button:focus-visible\s*\{[^}]*outline:/);
  assert.match(css, /::-ms-reveal\s*\{[^}]*display:\s*none/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\d+px/i, 'valores visuales solo de variables.css');
});

test('Seguridad: el sprite tiene el ojo y el ojo tachado', () => {
  assert.match(sprite, /<symbol id="icon-eye" /);
  assert.match(sprite, /<symbol id="icon-eye-off" /);
});

test('Seguridad: alternar conserva el valor y el cursor, cambia aria-pressed y no el nombre', async () => {
  const toggle = (await import(pathToFileURL(path.join(paths.clientDistDir, 'components/password-toggle.js')).href)) as Toggle;
  const input = fakeInput();
  const btn = fakeButton();
  toggle.setPasswordVisible(input, btn, true);
  assert.equal(input.type, 'text');
  assert.equal(input.value, 'secreto-largo');
  assert.deepEqual([input.selectionStart, input.selectionEnd], [3, 7]);
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.equal(btn.getAttribute('aria-label'), 'Mostrar contraseña');
  toggle.setPasswordVisible(input, btn, false);
  assert.equal(input.type, 'password');
  assert.equal(btn.getAttribute('aria-pressed'), 'false');
});

test('Seguridad: el módulo vuelve a ocultar al enviar, muestra el botón y no guarda ni registra nada', () => {
  assert.match(source, /addEventListener\('submit'/);
  assert.match(source, /hidden = false/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|console\.|innerHTML|fetch\(/);
});
