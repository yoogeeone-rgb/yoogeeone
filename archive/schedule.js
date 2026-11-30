export function parseSchedule(csv) {
  const rows = [['']];
  let quoted = false;
  let closed = false;
  for (let i = 0; i < csv.length; i++) {
    const character = csv[i];
    const row = rows.at(-1);
    const field = row.length - 1;
    if (i === 0 && character === '\uFEFF') continue;
    if (character === '"') {
      if (quoted && csv[i+1] === '"') {
        row[field] += '"';
        i++;
      } else if (quoted) {
        closed = true;
        quoted = false;
      } else if (!closed && row[field] === '') {
        quoted = true;
      } else {
        throw new Error('CSV 따옴표 형식을 확인해 주세요.');
      }
    } else if (!quoted && character === ',') {
      row.push('');
      closed = false;
    } else if (!quoted && (character === '\r' || character === '\n')) {
      if (character === '\r' && csv[i+1] === '\n') i++;
      rows.push(['']);
      closed = false;
    } else if (closed) {
      throw new Error('CSV 따옴표 형식을 확인해 주세요.');
    } else {
      row[field] += character;
    }
  }
  if (quoted) throw new Error('CSV 따옴표 형식을 확인해 주세요.');

  const records = rows.filter(row => row.some(cell => cell.trim()));
  const header = records.shift()?.map(cell => cell.trim().toLowerCase()) ?? [];
  const dateColumn = header.findIndex(cell => ['date','날짜'].includes(cell));
  const titleColumn = header.findIndex(cell => ['title','일정'].includes(cell));
  if (dateColumn < 0 || titleColumn < 0) throw new Error('첫 행에 날짜와 일정 열을 만들어 주세요.');
  return records.map((row,index) => {
    const date = row[dateColumn]?.trim() ?? '';
    const title = row[titleColumn]?.trim() ?? '';
    if (!validDate(date) || !title || title.length > 160) throw new Error(`CSV ${index+2}번째 데이터 줄의 날짜와 일정을 확인해 주세요.`);
    return {date,title};
  });
}

export function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date +'T00:00:00.000Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === date;
}
