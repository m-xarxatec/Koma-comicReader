import { errorMessage } from '../services/api.js';
import { createReport, type ReportTarget } from '../services/reports.js';
import { REPORT_DETAILS_MAX, REPORT_REASONS, detailsProblem, isReportReason } from '../utils/reports.js';
import { announce, noticeRegion } from './confirm-dialog.js';

// Botón «Reportar» y su <dialog> (2-dic): motivo de la lista cerrada y texto opcional. Un único diálogo por página, creado
// al abrir el primero (como el detalle de ilustración) y colgado del diálogo abierto si lo hay (un diálogo modal deja
// inerte lo de fuera). Los textos se pintan con textContent.

interface Parts {
  dialog: HTMLDialogElement;
  form: HTMLFormElement;
  title: HTMLElement;
  details: HTMLTextAreaElement;
  message: HTMLElement;
  submit: HTMLButtonElement;
}

let parts: Parts | null = null;
let current: { target: ReportTarget; trigger: HTMLElement } | null = null;

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

function build(): Parts {
  const dialog = node('dialog', 'report-dialog');
  dialog.setAttribute('aria-labelledby', 'report-dialog-title');
  const form = node('form', 'report-dialog__form');
  form.noValidate = true;
  const title = node('h2', 'report-dialog__title');
  title.id = 'report-dialog-title';
  const text = node('p', 'report-dialog__text', 'Lo revisará un administrador. Solo puedes reportar cada contenido una vez.');

  const reasons = node('fieldset', 'report-dialog__reasons');
  reasons.append(node('legend', 'form__label', 'Motivo'));
  for (const [value, label] of Object.entries(REPORT_REASONS)) {
    const option = node('label', 'report-dialog__reason');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'reason';
    radio.value = value;
    radio.required = true;
    option.append(radio, ` ${label}`);
    reasons.append(option);
  }

  const field = node('div', 'form__field');
  const detailsLabel = node('label', 'form__label', `Detalles (opcional, hasta ${REPORT_DETAILS_MAX} caracteres)`);
  detailsLabel.htmlFor = 'report-dialog-details';
  const details = node('textarea', 'form__input report-dialog__details');
  details.id = 'report-dialog-details';
  details.name = 'details';
  details.rows = 3;
  details.maxLength = REPORT_DETAILS_MAX;
  field.append(detailsLabel, details);

  const message = node('p', 'report-dialog__message');
  message.setAttribute('role', 'status');
  const actions = node('div', 'report-dialog__actions');
  const cancel = node('button', 'button button--outline', 'Cancelar');
  cancel.type = 'button';
  cancel.addEventListener('click', () => dialog.close());
  const submit = node('button', 'button button--primary', 'Enviar reporte');
  submit.type = 'submit';
  actions.append(cancel, submit);

  form.append(title, text, reasons, field, message, actions);
  dialog.append(form);
  const built: Parts = { dialog, form, title, details, message, submit };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void send(built);
  });
  return built;
}

async function send({ dialog, form, details, message, submit }: Parts): Promise<void> {
  if (!current) return;
  const reason = new FormData(form).get('reason');
  if (typeof reason !== 'string' || !isReportReason(reason)) {
    message.textContent = 'Elige un motivo de la lista.';
    return;
  }
  const problem = detailsProblem(details.value);
  if (problem) {
    message.textContent = problem;
    details.focus();
    return;
  }
  submit.disabled = true;
  message.textContent = 'Enviando…';
  const result = await createReport(current.target, reason, details.value);
  submit.disabled = false;
  if (!result.ok) {
    message.textContent = result.status === 401 ? 'Inicia sesión para reportar contenido.' : errorMessage(result.error);
    return;
  }
  const { trigger } = current;
  dialog.close();
  announce(noticeRegion(trigger), 'Gracias. Un administrador revisará el reporte.');
}

export function openReportDialog(target: ReportTarget, what: string, trigger: HTMLElement): void {
  parts ??= build();
  if (parts.dialog.open) return;
  current = { target, trigger };
  parts.form.reset();
  parts.message.textContent = '';
  parts.title.textContent = `Reportar ${what}`;
  (trigger.closest('dialog[open]') ?? document.querySelector('main') ?? document.body).append(parts.dialog);
  parts.dialog.showModal();
}

// Botón discreto que abre el diálogo. `what`: «este comentario», «la obra «X»»…
export function reportButton(target: ReportTarget, what: string, className = 'report-dialog__trigger'): HTMLButtonElement {
  const button = node('button', className, 'Reportar');
  button.type = 'button';
  button.setAttribute('aria-label', `Reportar ${what}`);
  button.addEventListener('click', () => openReportDialog(target, what, button));
  return button;
}
