import {DAYS, escapeHtml as esc} from './model.js';
import {analyzeSchedule} from './generation-model.js';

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

export function windowDetails(workspace) {
  const {metrics} = weekSummary(workspace);
  const rows = metrics.people.flatMap(person => person.days.filter(day => day.windows.length).map(day => {
    const shift = workspace.draft.shifts.find(s => s.id === day.shiftId);
    return {name:person.label, day:day.day, shift:shift?.label, wait:day.gapMinutes, count:day.windows.length};
  })).sort((a,b) => a.day-b.day || b.wait-a.wait || a.name.localeCompare(b.name,'pt-BR'));
  return `<h2>Janelas por professor</h2><p>Tempo estimado entre dois compromissos no mesmo dia. Os intervalos da escola são descontados.</p>
    ${rows.length ? `<ul class="window-list">${rows.map(row=>`<li><div><strong>${esc(row.name)}</strong><span>${DAYS[row.day]}${row.shift?' · '+esc(row.shift):''} · ${row.count} ${row.count===1?'janela':'janelas'}</span></div><b>${duration(row.wait)}</b></li>`).join('')}</ul>` : '<p class="review-caveat">A grade atual está sem janelas nos horários considerados.</p>'}
    <div class="modal-actions"><button class="button secondary" data-action="close-modal">Fechar</button></div>`;
}
