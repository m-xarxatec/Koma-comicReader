import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { paths } from '../../config/paths.js';

// /comunidad y /perfil tras el encargo del 1-dic (RN-22): el panel de arriba de /comunidad lleva el botón principal
// según la sesión, el formulario se abre en un <dialog> y «Mis ilustraciones» pasa a /perfil como componente
// (components/own-illustrations.ts). Se carga el JS compilado (client/dist); HTML y CSS se leen de client/public.

type Status = 'pending' | 'approved' | 'rejected';
interface ClientIllustrations {
  shareAction: (user: { role: string } | null) => 'guest' | 'share' | 'admin';
  legacyHashAction: (hash: string) => 'share' | 'mine' | null;
  ownIllustrationState: (illustration: { status: Status; rejectionReason: string | null }) => {
    label: string;
    modifier: string;
    reason: string | null;
  };
  OWN_ILLUSTRATIONS_URL: string;
}
const load = () => import(pathToFileURL(path.join(paths.clientDistDir, 'utils', 'illustrations.js')).href) as Promise<ClientIllustrations>;
const read = (...parts: string[]) => readFileSync(path.join(...parts), 'utf8');
const dist = (...parts: string[]) => read(paths.clientDistDir, ...parts);
const pub = (...parts: string[]) => read(paths.publicDir, ...parts);
const withoutComments = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

test('RN-22: el botón principal de /comunidad depende de la sesión: entrar, compartir o, para el admin (D4), su panel', async () => {
  const { shareAction } = await load();
  assert.equal(shareAction(null), 'guest');
  assert.equal(shareAction({ role: 'user' }), 'share');
  assert.equal(shareAction({ role: 'admin' }), 'admin');
});

test('RN-22: los enlaces antiguos #compartir y #mis-ilustraciones de /comunidad se reconocen; los demás, no', async () => {
  const { legacyHashAction, OWN_ILLUSTRATIONS_URL } = await load();
  assert.equal(legacyHashAction('#compartir'), 'share');
  assert.equal(legacyHashAction('#mis-ilustraciones'), 'mine');
  assert.equal(legacyHashAction('#tablero'), null);
  assert.equal(legacyHashAction(''), null);
  assert.equal(OWN_ILLUSTRATIONS_URL, '/perfil#mis-ilustraciones');
});

test('RN-22: «Mis ilustraciones» muestra el estado en revisión, publicada o rechazada, y el motivo solo del rechazo', async () => {
  const { ownIllustrationState } = await load();
  assert.deepEqual(ownIllustrationState({ status: 'pending', rejectionReason: null }), { label: 'En revisión', modifier: 'status-badge--warning', reason: null });
  assert.deepEqual(ownIllustrationState({ status: 'approved', rejectionReason: null }), { label: 'Publicada', modifier: 'status-badge--success', reason: null });
  assert.deepEqual(ownIllustrationState({ status: 'rejected', rejectionReason: 'Contenido +18' }), {
    label: 'Rechazada',
    modifier: 'status-badge--danger',
    reason: 'Motivo: Contenido +18',
  });
  assert.equal(ownIllustrationState({ status: 'rejected', rejectionReason: null }).reason, null);
});

test('Seguridad: la lógica de «Mis ilustraciones» vive solo en components/own-illustrations.ts, sin copia en community.ts', () => {
  const component = dist('components', 'own-illustrations.js');
  assert.match(component, /getOwnIllustrations/);
  assert.match(component, /withdrawIllustration/);
  assert.match(component, /Reintentar/);
  assert.match(component, /Todavía no has compartido ninguna ilustración/);
  const community = dist('pages', 'community.js');
  for (const gone of ['getOwnIllustrations', 'withdrawIllustration', 'confirm-dialog', 'loadMine', 'own-illustration']) {
    assert.ok(!community.includes(gone), `community.js sin ${gone}`);
  }
});

test('Seguridad: /perfil carga «Mis ilustraciones» con el componente, salvo para el admin (data-plan="admin")', () => {
  const profile = dist('pages', 'profile.js');
  assert.ok(profile.includes(`from '../components/own-illustrations.js'`));
  assert.match(profile, /'admin'/);
  const html = withoutComments(pub('pages', 'profile.html'));
  assert.match(html, /<section class="profile-card profile-card--wide own-illustrations" id="mis-ilustraciones" [^>]*hidden/);
  for (const sheet of ['own-illustrations.css', 'status-badge.css', 'catalog-pagination.css', 'confirm-dialog.css']) {
    assert.ok(html.includes(`<link rel="stylesheet" href="/styles/components/${sheet}">`), sheet);
  }
});

test('Seguridad: el panel de arriba de /comunidad, sin «Ver tablero» ni la columna de herramientas, con el texto nuevo', () => {
  const html = withoutComments(pub('pages', 'community.html'));
  assert.ok(html.includes('<p class="community__lead">Comparte tus dibujos y descubre arte que te inspire.</p>'));
  for (const gone of ['Ver tablero', 'community__board-link', 'community__tools', 'id="compartir"', 'id="mis-ilustraciones"', '<details class="community__fold community__fold--share"']) {
    assert.ok(!html.includes(gone), gone);
  }
  const intro = html.slice(html.indexOf('<header class="community__intro">'), html.indexOf('</header>', html.indexOf('community__intro')));
  assert.match(intro, /<a class="button button--primary button--large community__cta" href="\/entrar\?next=\/comunidad" data-share-guest>Entra para compartir<\/a>/);
  assert.match(intro, /<button class="button button--primary button--large community__cta" type="button" aria-haspopup="dialog" aria-controls="share-dialog" data-share-open hidden>[^]*Compartir ilustración/);
  assert.match(intro, /<a class="button button--primary button--large community__cta" href="\/admin" data-share-admin hidden>Ir al panel de administración<\/a>/);
  assert.match(intro, /role="status" data-share-status/);
});

test('Seguridad: el formulario de publicación va en un <dialog> modal, con Cancelar, y no se cierra a medias durante el envío', () => {
  const html = withoutComments(pub('pages', 'community.html'));
  const dialog = html.slice(html.indexOf('<dialog class="share-dialog"'), html.indexOf('</dialog>', html.indexOf('<dialog class="share-dialog"')));
  assert.match(dialog, /<dialog class="share-dialog" id="share-dialog" aria-labelledby="share-dialog-title">/);
  assert.match(dialog, /<form [^>]*method="post"[^>]*data-share-form/);
  assert.match(dialog, /data-share-cancel>Cancelar<\/button>/);
  const community = dist('pages', 'community.js');
  assert.match(community, /\.showModal\(\)/);
  assert.match(community, /'cancel'/, 'Escape se bloquea durante el envío');
  assert.match(community, /aria-busy/);
  assert.match(community, /OWN_ILLUSTRATIONS_URL/, 'el aviso enlaza a «Mis ilustraciones»');
  assert.match(community, /location\.replace\(/, '#mis-ilustraciones lleva a /perfil');
});

test('Seguridad: (CSS) sin restos de la columna ni de «Mis ilustraciones» en community-page.css; cada componente en su hoja', () => {
  const css = pub('styles', 'components', 'community-page.css');
  for (const gone of ['community__tools', 'community__panel', 'community__board-link', 'community__guest', 'own-illustration', 'community__fold--share', 'community__fold--mine', '.confirm-dialog']) {
    assert.ok(!css.includes(gone), gone);
  }
  const variables = pub('styles', 'variables.css');
  assert.ok(!variables.includes('--community-rail-width'));
  assert.ok(!variables.includes('--community-own-'));
  for (const sheet of ['share-dialog.css', 'own-illustrations.css']) {
    assert.ok(existsSync(path.join(paths.publicDir, 'styles', 'components', sheet)), sheet);
    assert.match(pub('styles', 'components', sheet), /prefers-reduced-motion: reduce/, `${sheet}: reduced-motion`);
  }
});
