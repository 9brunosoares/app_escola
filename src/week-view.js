import {DAYS, escapeHtml as esc} from './model.js';
import {analyzeSchedule} from './generation-model.js';

export function weekSummary(workspace) {
  const report = workspace.generationReport;
  const applied = report?.signature === JSON.stringify(workspace.draft);
  const metrics = analyzeSchedule(workspace.draft, {
    includeBetweenShifts: applied && report.settings?.includeBetweenShifts === true
  });
  const daily = DAYS.map(() => 0);
  for (const person of metrics.people) {
    for (const day of person.days) daily[day.day] += day.gapMinutes;
  }
  return {metrics, daily, applied};
}

export function duration(minutes) {
  if (minutes < 60) return minutes + ' min';
  const remainder = minutes % 60;
  return Math.floor(minutes / 60) + 'h' + (remainder ? String(remainder).padStart(2, '0') : '');
}

// The front face of every column shares one baseline and one linear scale.
export function weekChart(daily) {
  const peak = Math.max(0, ...daily);
  const bars = daily.map((minutes, day) => {
    const x = 24 + day * 84, base = 153, width = 46, dx = 18, dy = 11;
    const height = peak ? 106 * minutes / peak : 0;
    const y = base - height;
    const seams = [];
    for (let level = 9; level < height; level += 9) {
      seams.push(`M${x} ${base-level}h${width}l${dx} -${dy}`);
    }
    return `<g class="chart-column ${minutes && minutes===peak?'peak':''}"><g class="column-body">
      <path class="column-front" d="M${x} ${base}v-${height}h${width}v${height}Z"/>
      <path class="column-side" d="M${x+width} ${base}v-${height}l${dx} -${dy}v${height}Z"/>
      <path class="column-seams" d="${seams.join(' ')}"/>
      <path class="${minutes?'column-cap':'column-zero'}" d="M${x} ${y}l${dx} -${dy}h${width}l-${dx} ${dy}Z"/>
      </g><text class="chart-value" x="${x+width/2+dx/2}" y="${y-dy-10}">${duration(minutes)}</text>
    </g><text class="chart-day" x="${x+width/2+dx/2}" y="188">${DAYS[day].slice(0,3)}</text>`;
  }).join('');
  return `<figure class="week-figure"><figcaption><span class="chart-key"></span>Espera por dia</figcaption>
    <svg viewBox="0 0 440 202" role="img" aria-label="Tempo de espera estimado na escola. ${daily.map((m,i)=>DAYS[i]+' '+duration(m)).join(', ')}">
      <defs>
        <linearGradient id="bar-front" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#74dacc"/><stop offset="1" stop-color="#277f82"/></linearGradient>
        <linearGradient id="peak-front" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#e1ff9d"/><stop offset="1" stop-color="#70bd78"/></linearGradient>
      </defs>
      <path class="chart-floor" d="M3 164l49 -30h382l-49 30Z"/>
      <path class="chart-rules" d="M16 156h382m-368 -9h382m-370 -8h382"/>
      ${bars}
    </svg></figure>`;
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
