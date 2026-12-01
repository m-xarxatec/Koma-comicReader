import type { AdminAuthorDto } from '../services/authors.js';
import { AUTHOR_BIO_MAX, AUTHOR_LINK_FIELDS, AUTHOR_LINK_LABELS, AUTHOR_RULES, authorKindLabel } from '../utils/authors.js';
import { bindForm, type SubmitOutcome } from '../utils/validate.js';

// Edición en línea de una ficha de autor en /admin (1-dic): tipo (solo en las importadas), biografía y enlaces. Los
// valores van en los campos, nunca como HTML.

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

// Etiqueta, campo, pista y error, como los formularios escritos en el HTML (bindForm busca `<id>-error`).
function fieldOf(authorId: number, name: string, labelText: string, input: Field, hintText = ''): HTMLDivElement {
  const box = element('div', 'form__field');
  const id = `author-${authorId}-${name}`;
  const label = element('label', 'form__label', labelText);
  label.htmlFor = id;
  input.id = id;
  input.name = name;
  const error = element('p', 'form__error');
  error.id = `${id}-error`;
  error.hidden = true;
  box.append(label, input);
  if (hintText) {
    const hint = element('p', 'form__hint', hintText);
    hint.id = `${id}-hint`;
    box.append(hint);
  }
  input.setAttribute('aria-describedby', hintText ? `${id}-hint ${id}-error` : `${id}-error`);
  box.append(error);
  return box;
}

export interface AuthorEditHandlers {
  onSave: (values: Record<string, string>) => Promise<SubmitOutcome>;
  onCancel: () => void;
}

export function authorEditForm(author: AdminAuthorDto, { onSave, onCancel }: AuthorEditHandlers): HTMLFormElement {
  const form = element('form', 'form admin-authors__form');
  form.setAttribute('aria-label', `Editar la ficha de ${author.name}`);

  if (!author.isAccount) {
    const kind = element('select', 'form__input');
    for (const value of ['person', 'publisher'] as const) kind.append(new Option(authorKindLabel(value), value));
    kind.value = author.kind;
    form.append(fieldOf(author.id, 'kind', 'Tipo', kind));
  }

  const bio = element('textarea', 'form__input form__textarea');
  bio.rows = 4;
  bio.value = author.bio ?? '';
  form.append(fieldOf(author.id, 'bio', 'Biografía (opcional)', bio, `Hasta ${AUTHOR_BIO_MAX} caracteres.`));

  const row = element('div', 'form__row');
  for (const name of AUTHOR_LINK_FIELDS) {
    const input = element('input', 'form__input');
    input.type = 'url';
    input.inputMode = 'url';
    input.autocomplete = 'off';
    input.value = author.links[name] ?? '';
    row.append(fieldOf(author.id, name, `${AUTHOR_LINK_LABELS[name]} (opcional)`, input));
  }

  const error = element('p', 'form__error form__error--form');
  error.setAttribute('role', 'alert');
  error.setAttribute('data-form-error', '');
  error.hidden = true;
  const save = element('button', 'button button--primary', 'Guardar ficha');
  save.type = 'submit';
  const cancel = element('button', 'button button--outline', 'Cancelar');
  cancel.type = 'button';
  cancel.addEventListener('click', onCancel);
  const actions = element('div', 'admin-page__form-actions');
  actions.append(save, cancel);
  form.append(row, error, actions);
  bindForm(form, AUTHOR_RULES, onSave);
  return form;
}
