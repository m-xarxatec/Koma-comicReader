import { errorMessage } from '../services/api.js';
import { closeReport, listReports, type AdminReportDto } from '../services/reports.js';
import { lastPage } from '../utils/admin.js';
import { REPORT_REASONS, REPORT_STATUS_LABELS, REPORT_TARGET_LABELS, isReportTargetType, type ReportTargetType } from '../utils/reports.js';
import { announce, noticeRegion } from './confirm-dialog.js';

// Sección «Reportes» de /admin (2-dic): tres pestañas (Imágenes, Cómics, Comentarios) con su contador de pendientes,
// filtro de estado, tabla paginada y «Resolver» / «Descartar» (report.resolve, report.dismiss). Ocultar o retirar el
// contenido se hace donde ya existía (sección Comentarios, Ilustraciones o la ficha de la obra): aquí solo se enlaza.
// Todo texto de usuario va con textContent.

const dateTime = new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short' });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function cell(...children: (Node | string)[]): HTMLTableCellElement {
  const td = el('td', 'chapter-table__cell');
  td.append(...children);
  return td;
}

const MODERATE: Record<ReportTargetType, { href: string; label: string } | null> = {
  comment: { href: '#comentarios', label: 'Moderar en Comentarios' },
  illustration: { href: '#ilustraciones', label: 'Moderar en Ilustraciones' },
  comic: null, // se retira desde su ficha (enlace del objetivo)
};

export function setUpAdminReports(section: HTMLElement): void {
  const tabs = [...section.querySelectorAll<HTMLButtonElement>('[data-report-type]')];
  const status = section.querySelector<HTMLSelectElement>('[data-report-status]');
  const message = section.querySelector<HTMLElement>('[data-message="reports"]');
  const table = section.querySelector<HTMLElement>('[data-table="reports"]');
  const rows = section.querySelector<HTMLElement>('[data-rows="reports"]');
  const pager = section.querySelector<HTMLElement>('[data-pager="reports"]');
  const total = document.querySelector<HTMLElement>('[data-reports-pending]');
  const state: { type: ReportTargetType; status: string; page: number; request: number } = { type: 'illustration', status: 'pending', page: 1, request: 0 };

  function row(report: AdminReportDto): HTMLTableRowElement {
    const tr = el('tr');
    const what: Node[] = [];
    if (report.target.href) {
      const link = el('a', 'text-link', report.target.label);
      link.href = report.target.href;
      what.push(link);
    } else what.push(el('span', 'admin-page__strong', report.target.label));
    if (report.target.excerpt) what.push(el('span', 'admin-page__comment', report.target.excerpt));
    if (report.target.hidden) what.push(el('span', 'admin-page__small', 'Ya oculto o retirado'));

    const reason: Node[] = [el('span', 'admin-page__strong', REPORT_REASONS[report.reason])];
    if (report.details) reason.push(el('span', 'admin-page__comment', report.details));

    const actions = el('div', 'chapter-table__actions');
    if (report.status === 'pending') {
      for (const [decision, label, done] of [['resolve', 'Resolver', 'Reporte resuelto.'], ['dismiss', 'Descartar', 'Reporte descartado.']] as const) {
        const button = el('button', decision === 'resolve' ? 'button button--primary' : 'button button--outline', label);
        button.type = 'button';
        button.addEventListener('click', async () => {
          button.disabled = true;
          const result = await closeReport(report.id, decision);
          button.disabled = false;
          announce(noticeRegion(button), result.ok ? done : errorMessage(result.error), !result.ok);
          if (result.ok) await load();
        });
        actions.append(button);
      }
    } else {
      actions.append(el('span', 'admin-page__small', REPORT_STATUS_LABELS[report.status]));
    }
    const moderate = MODERATE[report.targetType];
    if (moderate && !report.target.hidden) {
      const link = el('a', 'text-link', moderate.label);
      link.href = moderate.href;
      actions.append(link);
    }
    tr.append(
      cell(...what),
      cell(...reason),
      cell(report.reporter.displayName, el('span', 'admin-page__small', dateTime.format(new Date(report.createdAt)))),
      cell(actions),
    );
    return tr;
  }

  async function load(): Promise<void> {
    const request = ++state.request;
    if (message) message.textContent = 'Cargando reportes…';
    const result = await listReports({ type: state.type, status: state.status, page: state.page });
    if (request !== state.request) return;
    if (!result.ok) {
      rows?.replaceChildren();
      if (table) table.hidden = true;
      if (pager) pager.hidden = true;
      if (message) message.textContent = errorMessage(result.error);
      return;
    }
    const data = result.data;
    const pages = lastPage(data.total, data.pageSize);
    if (state.page > pages) {
      state.page = pages;
      return load();
    }
    for (const tab of tabs) {
      const type = tab.dataset['reportType'] ?? '';
      if (!isReportTargetType(type)) continue;
      const count = tab.querySelector<HTMLElement>('[data-report-count]');
      if (count) count.textContent = String(data.pending[type]);
    }
    const pending = data.pending.comment + data.pending.comic + data.pending.illustration;
    if (total) total.textContent = pending > 0 ? `${pending} ${pending === 1 ? 'pendiente' : 'pendientes'}` : '';
    rows?.replaceChildren(...data.reports.map(row));
    if (table) table.hidden = data.reports.length === 0;
    if (message) message.textContent = data.reports.length === 0 ? `No hay reportes en ${REPORT_TARGET_LABELS[state.type]} con este estado.` : '';
    if (pager) {
      pager.hidden = data.total <= data.pageSize;
      const label = pager.querySelector<HTMLElement>('[data-page="label"]');
      if (label) label.textContent = `Página ${data.page} de ${pages} · ${data.total} en total`;
      const prev = pager.querySelector<HTMLButtonElement>('[data-page="prev"]');
      const next = pager.querySelector<HTMLButtonElement>('[data-page="next"]');
      if (prev) {
        prev.disabled = data.page <= 1;
        prev.onclick = () => { state.page -= 1; void load(); };
      }
      if (next) {
        next.disabled = data.page >= pages;
        next.onclick = () => { state.page += 1; void load(); };
      }
    }
  }

  for (const tab of tabs) {
    tab.disabled = false;
    tab.addEventListener('click', () => {
      const type = tab.dataset['reportType'] ?? '';
      if (!isReportTargetType(type)) return;
      state.type = type;
      state.page = 1;
      for (const other of tabs) other.setAttribute('aria-pressed', String(other === tab));
      void load();
    });
  }
  if (status) {
    status.disabled = false;
    status.addEventListener('change', () => {
      state.status = status.value;
      state.page = 1;
      void load();
    });
  }
  void load();
}
