"""Gera glyphs.json: o contorno de cada letra das fontes usadas no cardápio.
Com isso a página desenha os textos como curvas, igual na tela, no PDF, no SVG e nas imagens.

Fontes (todas de licença livre SIL OFL 1.1):
  narrow = Liberation Sans Narrow (mesmas medidas da Arial Narrow) - nomes dos pratos
  sans   = Liberation Sans (medidas da Arial)                       - descrições
  bold   = Liberation Sans Bold                                     - preços e títulos
  comic  = Comic Relief (medidas da Comic Sans MS)                  - "CARDÁPIO"
Ajuste os caminhos em FONTS para onde as fontes estão no seu computador.

Uso:  python3 contornos_fontes.py      (grava ../../glyphs.json)
Precisa de: Python com fontTools.
"""
import json
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
FONTS={
 'narrow':'/usr/share/fonts/truetype/liberation/LiberationSansNarrow-Regular.ttf',
 'sans':'/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
 'bold':'/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
 'comic':'/usr/share/fonts/truetype/google-fonts/ofl/comicrelief/ComicRelief-Regular.ttf',
}
chars=[chr(c) for c in range(32,127)]+[chr(c) for c in range(160,256)]+list('–—‘’‚“”„•…€™‹›ŒœŠšŽžŸƒ†‡‰ˆ˜·')
class P(BasePen):
    def __init__(s,gs): super().__init__(gs); s.o=[]
    def _moveTo(s,p): s.o.append('M%d %d'%p)
    def _lineTo(s,p): s.o.append('L%d %d'%p)
    def _curveToOne(s,a,b,c): s.o.append('C%d %d %d %d %d %d'%(round(a[0]),round(a[1]),round(b[0]),round(b[1]),round(c[0]),round(c[1])))
    def _closePath(s): s.o.append('Z')
out={}
for k,f in FONTS.items():
    ft=TTFont(f); cmap=ft.getBestCmap(); gs=ft.getGlyphSet(); hm=ft['hmtx']
    hh=ft['hhea']; os2=ft['OS/2']
    g={}
    for ch in chars:
        gn=cmap.get(ord(ch))
        if not gn: continue
        p=P(gs); gs[gn].draw(p)
        g[ch]=[hm[gn][0],''.join(p.o)]
    out[k]={'upm':ft['head'].unitsPerEm,'asc':hh.ascent,'desc':hh.descent,'cap':getattr(os2,'sCapHeight',0) or int(ft['head'].unitsPerEm*0.716),'g':g}
    print(k,len(g),out[k]['upm'],out[k]['asc'],out[k]['desc'],out[k]['cap'])
s=json.dumps(out,separators=(',',':'),ensure_ascii=False)
from pathlib import Path
(Path(__file__).resolve().parents[2] / 'glyphs.json').write_text(s, encoding='utf-8'); print(len(s)//1024,'KB')
