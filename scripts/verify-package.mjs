import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { normalize } from 'node:path';
import { listPackage, extractFile } from '@electron/asar';

const root = 'release/win-unpacked';
const archive = `${root}/resources/app.asar`;
const entries = listPackage(archive).map((entry) =>
  entry.replaceAll('\\', '/'),
);
for (const entry of entries) {
  assert.ok(
    !/^\/(data|samples|\.git|\.aws|\.codex)(\/|$)/.test(entry),
    `Archivo privado: ${entry}`,
  );
  assert.ok(!/^\/\.env($|\.)/.test(entry), 'No empaquetar variables privadas');
}
for (const file of [
  'src/desktop/main/main.cjs',
  'src/desktop/preload/preload.cjs',
  'dist/renderer/index.html',
  'dist/core/adapters/windows/windows-pdf-printer.js',
  'resources/branding/sazora.ico',
  'resources/branding/sazora.png',
]) {
  assert.ok(entries.includes(`/${file}`), `Falta ${file}`);
}
const metadata = JSON.parse(extractFile(archive, 'package.json').toString());
assert.equal(metadata.main, 'src/desktop/main/main.cjs');
for (const file of [
  metadata.main,
  'dist/renderer/index.html',
  'resources/branding/sazora.ico',
]) {
  assert.deepEqual(
    extractFile(archive, normalize(file)),
    await readFile(file),
    `El paquete debe incluir la versión actual de ${file}`,
  );
}
assert.ok(
  extractFile(archive, normalize(metadata.main))
    .toString()
    .includes("mkdirSync(app.getPath('userData')"),
  'La aplicación debe preparar su carpeta de datos',
);
await access(
  `${root}/resources/app.asar.unpacked/node_modules/pdf-to-printer/dist/SumatraPDF-3.4.6-32.exe`,
);
assert.ok(
  (await readFile(`${root}/Manual de usuario.md`, 'utf8')).includes(
    'Recepción manual y diagnóstico',
  ),
);
console.log(
  'Paquete verificado: motor, interfaz, auxiliar PDF, manual y exclusión de datos privados.',
);
