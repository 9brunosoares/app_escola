import {DAYS, escapeHtml as esc} from './model.js';
import {analyzeSchedule} from './generation-model.js';

const LONG_WINDOW_MINUTES = 60;
const isLongWindow = minutes => minutes > LONG_WINDOW_MINUTES;

export function weekSummary(workspace) {
  const report = workspace.generationReport;
  const applied = report?.signature === JSON.stringify(workspace.draft);
  const metrics = analyzeSchedule(workspace.draft, {
    includeBetweenShifts: applied && report.settings?.includeBetweenShifts === true
  });
  return {metrics, applied};
}

export function duration(minutes) {
  if (minutes < 60) return minutes + ' min';
  const remainder = minutes % 60;
  return Math.floor(minutes / 60) + 'h' + (remainder ? String(remainder).padStart(2, '0') : '');
}

export function windowImpact(metrics) {
  const impact = {affected:0, longWindows:0, longest:0};
  for (const person of metrics.people) {
    const windows = person.days.flatMap(day=>day.windows);
    const longCount=windows.filter(window=>isLongWindow(window.minutes)).length;
    if (longCount) impact.affected++;
    impact.longWindows+=longCount;
    for (const window of windows) impact.longest=Math.max(impact.longest,window.minutes);
  }
  return impact;
}

export function longWindowComparison(before,after) {
  const from=windowImpact(before), to=windowImpact(after);
  return `<section class="long-window-comparison" aria-label="Comparação de janelas longas">
    <h3>Janelas de mais de 1 hora seguida</h3>
    <div class="long-window-counts">
      <div><span>Antes</span><strong>${from.affected}</strong><small>${from.affected===1?'professor ou função':'professores ou funções'}</small></div>
      <div><span>Depois</span><strong>${to.affected}</strong><small>${to.affected===1?'professor ou função':'professores ou funções'}</small></div>
    </div>
    <p>Maior intervalo de uma vez: <strong>${duration(from.longest)} antes · ${duration(to.longest)} depois</strong>.</p>
  </section>`;
}

export function windowDetails(workspace) {
  const {metrics} = weekSummary(workspace);
  const rows = metrics.people.flatMap(person => person.days.flatMap(day => {
    const shift = workspace.draft.shifts.find(s => s.id === day.shiftId);
    return day.windows.map(window=>({name:person.label, day:day.day, shift:shift?.label, wait:window.minutes}));
  })).sort((a,b) => b.wait-a.wait || a.day-b.day || a.name.localeCompare(b.name,'pt-BR'));
  return `<h2>Intervalos entre compromissos</h2><p>O app destaca as janelas de mais de 1 hora seguida. Cada linha mostra um intervalo estimado.</p>
    ${rows.length ? `<ul class="window-list">${rows.map(row=>`<li><div><strong>${esc(row.name)}</strong><span>${DAYS[row.day]}${row.shift?' · '+esc(row.shift):''}${isLongWindow(row.wait)?' · Janela longa':''}</span></div><b>${duration(row.wait)}</b></li>`).join('')}</ul>` : '<p class="review-caveat">A grade atual está sem janelas nos horários considerados.</p>'}
    <div class="modal-actions"><button class="button secondary" data-action="close-modal">Fechar</button></div>`;
}
