/**
 * Copia TODO el Storage de Supabase (todos los buckets) a una carpeta local.
 *
 * Por qué existe: los backups diarios de Supabase cubren la base de datos pero
 * NO los archivos de Storage (la base solo guarda la metadata). Si se borra un
 * objeto, ningún backup de Supabase lo devuelve. Acá viven las fotos IA del menú,
 * que cuestan plata y horas regenerar.
 *
 * Es incremental: si el archivo ya existe localmente con el mismo tamaño, lo
 * saltea. Nunca borra nada local aunque se haya borrado en Supabase: una copia
 * que replica los borrados no protege contra borrados.
 *
 * Uso:  node scripts/backup-storage.mjs [carpeta-destino]
 *   por defecto: %USERPROFILE%\OneDrive\MENIUS-backups\storage
 * Lee NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY de .env.local.
 */
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { createClient } from '@supabase/supabase-js';

function envVar(name) {
  const fromEnv = (process.env[name] ?? '').trim();
  if (fromEnv) return fromEnv;
  try {
    const m = readFileSync('.env.local', 'utf8').match(new RegExp(`^${name}\\s*=\\s*(.+)$`, 'm'));
    if (m) return m[1].trim().replace(/^["']|["']$/g, '').replace(/\r$/, '');
  } catch {}
  return null;
}

const url = envVar('NEXT_PUBLIC_SUPABASE_URL');
const key = envVar('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !key) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local');
  process.exit(1);
}

const DEST = process.argv[2] ?? join(homedir(), 'OneDrive', 'MENIUS-backups', 'storage');
const CONCURRENCY = 6;
const PAGE = 1000;

const supabase = createClient(url, key, { auth: { persistSession: false } });

/** Lista recursivamente un bucket. Las "carpetas" vienen con id === null. */
async function listAll(bucket, prefix = '') {
  const files = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`list ${bucket}/${prefix}: ${error.message}`);
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await listAll(bucket, path)));
      else files.push({ path, size: item.metadata?.size ?? null });
    }
    if (data.length < PAGE) break;
  }
  return files;
}

async function download(bucket, file) {
  const target = join(DEST, bucket, ...file.path.split('/'));
  if (existsSync(target) && file.size !== null && statSync(target).size === file.size) return 'skip';
  const { data, error } = await supabase.storage.from(bucket).download(file.path);
  if (error) throw new Error(error.message);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, Buffer.from(await data.arrayBuffer()));
  return 'ok';
}

const { data: buckets, error } = await supabase.storage.listBuckets();
if (error) {
  console.error('No pude listar buckets:', error.message);
  process.exit(1);
}

const summary = { fecha: new Date().toISOString(), destino: DEST, buckets: {} };
let failed = 0;

for (const b of buckets) {
  const files = await listAll(b.name);
  const stats = { archivos: files.length, bajados: 0, salteados: 0, errores: [] };
  let i = 0;
  async function worker() {
    while (i < files.length) {
      const f = files[i++];
      try {
        const r = await download(b.name, f);
        if (r === 'ok') stats.bajados++;
        else stats.salteados++;
      } catch (e) {
        stats.errores.push(`${f.path}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  failed += stats.errores.length;
  summary.buckets[b.name] = stats;
  console.log(`${b.name}: ${stats.archivos} archivos — ${stats.bajados} bajados, ${stats.salteados} ya estaban, ${stats.errores.length} errores`);
}

mkdirSync(DEST, { recursive: true });
writeFileSync(join(DEST, '_ultimo-backup.json'), JSON.stringify(summary, null, 2));
console.log(`\nListo → ${DEST}`);
if (failed) {
  console.error(`${failed} archivos fallaron (detalle en _ultimo-backup.json)`);
  process.exit(1);
}
