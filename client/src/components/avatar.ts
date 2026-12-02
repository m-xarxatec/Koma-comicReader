import { initials } from '../utils/validate.js';

// Avatar de la cuenta (2-dic), en la cabecera y en /perfil: la foto (URL firmada) o, si no hay, las iniciales sobre
// un color estable derivado del nombre (data-avatar-tone, de 0 a AVATAR_TONES - 1; los colores, en variables.css).

export const AVATAR_TONES = 6;

export function avatarTone(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return hash % AVATAR_TONES;
}

// `box` lleva dentro un elemento [data-avatar-initials] y una <img data-avatar-photo hidden>. Datos con textContent.
export function paintAvatar(box: HTMLElement, name: string, avatarUrl: string | null): void {
  box.dataset['avatarTone'] = String(avatarTone(name));
  const text = box.querySelector<HTMLElement>('[data-avatar-initials]');
  if (text) text.textContent = initials(name);
  const photo = box.querySelector<HTMLImageElement>('img[data-avatar-photo]');
  if (!photo) return;
  if (avatarUrl) {
    photo.src = avatarUrl;
    photo.hidden = false;
  } else {
    photo.removeAttribute('src');
    photo.hidden = true;
  }
}

// Avatar nuevo (la cabecera): span con las iniciales y la foto encima cuando la haya.
export function createAvatar(className: string): HTMLElement {
  const box = document.createElement('span');
  box.className = `avatar ${className}`;
  const text = document.createElement('span');
  text.className = 'avatar__initials';
  text.dataset['avatarInitials'] = '';
  text.setAttribute('aria-hidden', 'true');
  const photo = document.createElement('img');
  photo.className = 'avatar__photo';
  photo.alt = '';
  photo.hidden = true;
  photo.dataset['avatarPhoto'] = '';
  box.append(text, photo);
  return box;
}
