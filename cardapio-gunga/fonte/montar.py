"""Monta a página: junta index.src.html (HTML e CSS) com app.js (JavaScript)
e grava ../index.html, o arquivo que é publicado.

Uso:  python3 montar.py
"""
from pathlib import Path

aqui = Path(__file__).resolve().parent
html = (aqui / 'index.src.html').read_text(encoding='utf-8')
js = (aqui / 'app.js').read_text(encoding='utf-8')
assert '</script' not in js, 'app.js não pode ter a sequência </script'
saida = html.replace('<script src="app.js"></script>', '<script>\n' + js + '\n</script>')
(aqui.parent / 'index.html').write_text(saida, encoding='utf-8')
print('index.html montado:', len(saida.encode('utf-8')), 'bytes')
