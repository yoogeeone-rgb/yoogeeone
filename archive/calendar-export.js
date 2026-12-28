/* Sends the private schedule to other calendars without any server:
   a Google Calendar "add event" link for one event, and an .ics file
   (made in the browser, never uploaded) that Google Calendar and the Mac
   Calendar app can import in one go. */

const TZ = 'Asia/Seoul';
const pad = n => String(n).padStart(2, '0');
const compactDate = date => date.replaceAll('-', '');

function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/* Start and end as local Seoul wall-clock values; timed events last one hour. */
function span(event) {
  if (!event.time) return {allDay:true, start:compactDate(event.date), end:compactDate(addDays(event.date, 1))};
  const [h, m] = event.time.split(':').map(Number);
  const endHour = h + 1;
  const endDate = endHour >= 24 ? addDays(event.date, 1) : event.date;
  return {allDay:false, start:`${compactDate(event.date)}T${pad(h)}${pad(m)}00`, end:`${compactDate(endDate)}T${pad(endHour % 24)}${pad(m)}00`};
}

export function googleLink(event) {
  const {start, end} = span(event);
  const params = new URLSearchParams({action:'TEMPLATE', text:event.title || '일정', dates:`${start}/${end}`, ctz:TZ});
  if (event.memo) params.set('details', event.memo);
  return 'https://calendar.google.com/calendar/render?' + params;
}

const escapeText = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/* iCalendar lines may be at most 75 bytes; longer ones continue on lines starting with a space. */
function fold(line) {
  const bytes = new TextEncoder();
  const out = [];
  let current = '';
  for (const char of line) {
    if (bytes.encode(current + char).length > (out.length ? 74 : 75)) {
      out.push(current);
      current = char;
    } else {
      current += char;
    }
  }
  out.push(current);
  return out.join('\r\n ');
}

export function icsFor(events, name = 'YOOGEEONE 일정') {
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//YOOGEEONE//Archive Admin//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(name)}`, `X-WR-TIMEZONE:${TZ}`,
    'BEGIN:VTIMEZONE', `TZID:${TZ}`, 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0900', 'TZOFFSETTO:+0900', 'TZNAME:KST', 'END:STANDARD', 'END:VTIMEZONE',
  ];
  for (const event of events) {
    const {allDay, start, end} = span(event);
    lines.push('BEGIN:VEVENT', `UID:${event.id}@yoogeeone.kr`, `DTSTAMP:${now}`,
      allDay ? `DTSTART;VALUE=DATE:${start}` : `DTSTART;TZID=${TZ}:${start}`,
      allDay ? `DTEND;VALUE=DATE:${end}` : `DTEND;TZID=${TZ}:${end}`,
      `SUMMARY:${escapeText(event.title || '일정')}`,
      ...(event.memo ? [`DESCRIPTION:${escapeText(event.memo)}`] : []),
      'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function downloadIcs(events, filename) {
  const url = URL.createObjectURL(new Blob([icsFor(events)], {type:'text/calendar;charset=utf-8'}));
  const link = Object.assign(document.createElement('a'), {href:url, download:filename});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
