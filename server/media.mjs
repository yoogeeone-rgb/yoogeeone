// Small BLOBs keep each database row below D1's 2 MB limit.
const chunkSize = 768 * 1024;

export async function storeMedia(db, id, bytes, type) {
  const create = db.prepare('INSERT INTO archive_media (id, media_type, byte_length) VALUES (?, ?, ?)');
  const write = db.prepare('INSERT INTO archive_media_chunks (media_id, sequence, data) VALUES (?, ?, ?)');
  const statements = [create.bind(id,type,bytes.length)];
  for (let offset=0; offset<bytes.length; offset+=chunkSize) {
    statements.push(write.bind(id,offset/chunkSize,bytes.slice(offset,offset+chunkSize).buffer));
  }
  await db.batch(statements);
}

export async function findMedia(db, ids) {
  if (!ids.length) return new Set();
  const placeholders = ids.map(()=>'?').join(',');
  const {results} = await db.prepare('SELECT id FROM archive_media WHERE id IN ('+placeholders+')').bind(...ids).all();
  return new Set(results.map(row=>row.id));
}

export async function readMedia(db, id, headOnly) {
  const file = await db.prepare('SELECT media_type, byte_length FROM archive_media WHERE id=?').bind(id).first();
  if (!file) return null;
  if (headOnly) return {...file,body:null};

  const {results} = await db.prepare('SELECT data FROM archive_media_chunks WHERE media_id=? ORDER BY sequence').bind(id).all();
  const buffers = results.map(row=>Uint8Array.from(row.data));
  const body = new Blob(buffers);
  return body.size === file.byte_length ? {...file,body} : null;
}

export async function deleteMedia(db, ids) {
  const remove = db.prepare('DELETE FROM archive_media WHERE id=?');
  for (let offset=0; offset<ids.length; offset+=50) {
    await db.batch(ids.slice(offset,offset+50).map(id=>remove.bind(id)));
  }
}
