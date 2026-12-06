import { readFileSync, writeFileSync } from 'node:fs';

const base64 = readFileSync(new URL('core/clearcell.wasm', import.meta.url)).toString('base64');
const web = new URL('web/', import.meta.url);
const wasmData = '// Generated from core/clearcell.wasm by build-web.mjs.\n' +
  'globalThis.CLEARCELL_WASM_BASE64 = ' + JSON.stringify(base64) + ';\n';
writeFileSync(new URL('wasm-data.js', web), wasmData);

const destination = process.argv[2];
if (destination) {
  const read = (file) => readFileSync(new URL(file, web), 'utf8').replace(/^\uFEFF/u, '');
  const license = readFileSync(new URL('LICENSE', import.meta.url), 'utf8').trim();
  let html = read('index.html').replace('<!doctype html>', () => '<!doctype html>\n<!--\n' + license + '\n-->');
  html = html.replace('<link rel="stylesheet" href="styles.css">', () => '<style>\n' + read('styles.css') + '\n</style>');
  for (const file of ['wasm-data.js', 'scene.js', 'app.js']) {
    const code = read(file);
    if (/<\/script/iu.test(code)) throw new Error('Cannot embed ' + file);
    html = html.replace('<script defer src="' + file + '"></script>', '');
    html = html.replace('</body>', () => '<script>\n' + code + '\n</script>\n</body>');
  }
  writeFileSync(destination, html);
}
