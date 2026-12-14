/*
 * Gera index.html (página única) a partir de src/: junta os módulos na ordem
 * e acrescenta as bibliotecas de PDF e Excel carregadas do CDN.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const MODULOS = ['util.js', 'parametros.js', 'calendario.js', 'motor-salario.js', 'motor-noturno.js', 'motor-horas-extras.js', 'exportar-xlsx.js', 'exportar-pdf.js', 'app.js'];
const LIBS = [
  'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'
];
let html = src('index.src.html');
const scripts = MODULOS.map((m) => {
  const codigo = src(m);
  if (/<\/script/i.test(codigo)) throw new Error('Sequência proibida em ' + m);
  return '<script>\n/* ==== ' + m + ' ==== */\n' + codigo + '\n</script>';
}).join('\n') + '\n' + LIBS.map((u) => '<script defer src="' + u + '"></script>').join('\n');
if (html.indexOf('<!-- SCRIPTS -->') < 0) throw new Error('Marcador de scripts ausente');
html = html.replace('<!-- SCRIPTS -->', () => scripts);
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log('index.html gerado: ' + (html.length / 1024).toFixed(0) + ' KB');
