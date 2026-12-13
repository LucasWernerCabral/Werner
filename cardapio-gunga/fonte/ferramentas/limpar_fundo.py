"""Gera as artes de fundo sem texto (bg1.jpg, bg2.jpg e bg-blank.jpg) a partir do
PowerPoint original do cardápio. Tira os textos, os títulos das seções e as ondinhas,
que a página desenha sozinha; mantém fotos, logo, fundo da praia e ícone do Instagram.

Uso:  python3 limpar_fundo.py CARDAPIO_ORIGINAL.pptx
Depois converta com o LibreOffice e passe para JPEG (200 dpi):
  soffice --headless --convert-to pdf bg.pptx
  soffice --headless --convert-to pdf blank.pptx
  pdftoppm -r 200 -png bg.pdf hi   (e o mesmo para blank.pdf)
Precisa de: Python com lxml, LibreOffice e poppler-utils.
"""
import sys, zipfile
from lxml import etree
ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main','a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
REMOVE={1:{'object 70','object 2','object 18','object 19'},
        2:{'object 66','object 69','object 2','object 3','object 8','object 25','object 26','object 38','object 74','object 82','object 85','object 89','object 95'}}
def clean(xml, slide, blank=False):
    t=etree.fromstring(xml)
    tree=t.find('.//p:cSld/p:spTree',ns)
    for g in tree.findall('p:grpSp',ns):
        for k in list(g):
            nv=k.find('.//p:cNvPr',ns)
            if nv is not None and slide==2 and nv.get('name') in ('object 25','object 26') and etree.QName(k).localname=='pic':
                g.remove(k)
    kids=[k for k in tree if etree.QName(k).localname in ('sp','pic','grpSp','cxnSp','graphicFrame')]
    for k in kids:
        name=k.find('.//p:cNvPr',ns).get('name')
        tag=etree.QName(k).localname
        txt=''.join(k.itertext()) if tag=='sp' else ''
        if blank or name in REMOVE[slide] or tag=='graphicFrame' or (tag=='sp' and txt.strip()):
            tree.remove(k)
    return etree.tostring(t, xml_declaration=True, encoding='UTF-8', standalone=True)
def build(out, blank=False):
    zin=zipfile.ZipFile(src); zout=zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED)
    for it in zin.infolist():
        data=zin.read(it.filename)
        for s in (1,2):
            if it.filename==f'ppt/slides/slide{s}.xml': data=clean(data,s,blank)
        zout.writestr(it,data)
    zout.close()
src = sys.argv[1]
build('bg.pptx')
build('blank.pptx', blank=True)
