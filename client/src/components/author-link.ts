import { authorHref } from '../utils/authors.js';

// El nombre de un autor: enlace a su ficha (/autores/:slug) o, sin ficha, texto normal. Nunca se mete dentro de otro
// enlace ni de un botón (author-link.css le da su área táctil). `inText`: va dentro de una frase, subrayado.
export function authorLink(name: string, slug: string | null | undefined, inText = false): HTMLAnchorElement | string {
  if (!slug) return name;
  const link = document.createElement('a');
  link.className = inText ? 'author-link author-link--text' : 'author-link';
  link.href = authorHref(slug);
  link.textContent = name;
  return link;
}
