"""Anota as quatro vistas preservando as folhas em resolução nativa."""
from pathlib import Path
import json
import cv2 as cv
import numpy as np

BASE=Path(__file__).resolve().parent
font=cv.FONT_HERSHEY_SIMPLEX
front=dict(olhos=[[227,117],[270,116]],queixo=[[249,168]],pescoco=[[250,181]],
 claviculas=[[219,195],[277,195]],ombros=[[181,218],[319,218]],cotovelos=[[161,330],[339,330]],
 punhos=[[119,444],[378,444]],nos=[[105,479],[392,479]],torax=[[248,262]],cintura=[[248,336]],
 pelve=[[249,416]],joelhos=[[198,635],[301,635]],maleolos=[[187,812],[311,812]],
 calcanhares=[[190,859],[309,859]],pontas=[[178,888],[322,888]])
hair=dict(front,olhos=[[226,118],[269,117]],queixo=[[248,169]],cotovelos=[[161,330],[337,330]],
 punhos=[[120,444],[376,444]],maleolos=[[188,812],[310,812]],pontas=[[178,886],[321,886]])
back=dict(pescoco=[[251,180]],claviculas=[[218,193],[283,193]],ombros=[[179,219],[318,219]],
 cotovelos=[[165,337],[335,337]],punhos=[[126,445],[374,445]],nos=[[108,477],[391,477]],
 torax=[[248,262]],cintura=[[252,336]],pelve=[[249,420]],joelhos=[[193,635],[306,635]],
 maleolos=[[180,812],[325,812]],calcanhares=[[178,884],[326,884]],pontas=[[151,870],[353,870]])
side=dict(olhos=[[214,109]],queixo=[[210,163]],pescoco=[[251,173]],claviculas=[[232,196]],
 ombros=[[274,212]],cotovelos=[[292,330]],punhos=[[322,442]],nos=[[336,476]],torax=[[210,262]],
 cintura=[[221,336]],pelve=[[236,418]],joelhos=[[245,635]],maleolos=[[261,819]],
 calcanhares=[[283,878]],pontas=[[170,872]])
# Intervalos da esquerda para a direita.
fr={215:[[163,188],[189,310],[311,338]],260:[[159,183],[184,312],[313,341]],
 336:[[142,176],[202,294],[323,357]],366:[[131,167],[189,308],[332,367]],420:[[116,140],[168,330],[359,382]],
 479:[[85,120],[160,242],[254,338],[377,408]],635:[[174,220],[278,324]],812:[[174,202],[296,326]]}
hc={215:fr[215],260:fr[260],336:[[142,176],[202,293],[322,353]],366:[[132,167],[189,307],[330,366]],
 420:[[117,140],[168,329],[357,381]],479:[[86,120],[160,242],[254,337],[376,407]],635:[[175,220],[278,323]],812:[[173,204],[295,325]]}
bk={215:[[162,188],[189,311],[312,336]],260:[[159,191],[192,306],[307,339]],
 336:[[145,180],[208,296],[319,353]],366:[[135,168],[197,305],[328,364]],420:[[122,145],[170,328],[355,377]],
 479:[[93,128],[160,241],[255,338],[372,407]],635:[[170,216],[283,329]],812:[[167,193],[312,337]]}
pr={215:[[207,270],[249,296]],260:[[166,270],[258,298]],336:[[185,253],[277,311]],366:[[182,256],[284,319]],
 420:[[186,294],[305,328]],479:[[184,281],[312,354]],635:[[213,272]],812:[[228,277]]}
doc=dict(altura_m_estimada=1.68,guia=[498,896],origem='canto superior esquerdo',unidade='px da guia. Para pixels nativos multiplicar por escala_xy.',
 mundo='s=1.68/(piso-coroa), X=(u-249)*s na frente e invertido nas costas, Y=(piso-v)*s, Z=(225-u)*s no perfil esquerdo',
 pose='A baixa, dedos abertos. No perfil o braço recua. Na vista posterior a cabeça gira para a direita.',
 diferencas='Na linha 635, contornos dos joelhos nas frentes diferem até 1 px. Tornozelos nas costas 7 e 14 px mais externos. Barra do short posterior cerca de 7 px abaixo.',
 intervalos='Da esquerda para a direita. Até 420 braço, tronco, braço. Em 479 mão, pernas, mão. Abaixo, pernas. Perfil corpo sem braço e depois braço quando presente.',
 vistas={})
panels=[]
for name,src,pts,rows,box,face,top,floor,hidden,est in [
 ('Frente','frente careca',front,fr,[69,34,427,892],[199,34,300,168],34,891,'calcanhares, nuca, costas, solas',['calcanhares']),
 ('Frente com cabelo','frente cabelo.webp',hair,hc,[71,7,425,890],[199,33,300,169],34,889,'coroa, orelhas, nuca, costas, solas',['calcanhares']),
 ('Costas','costa.webp',back,bk,[72,12,427,886],[199,37,303,170],38,886,'rosto, braço e ombro esquerdos da imagem sob a cauda, pontas dos pés e solas',['claviculas','ombros','cotovelos','pontas']),
 ('Perfil esquerdo','lateral.webp',side,pr,[166,10,444,888],[180,34,294,165],36,887,'olho, braço e perna distantes, dorso sob braço e cabelo, solas',['claviculas'])]:
 path=BASE.parent.parent/'src/assets/images'/('luna '+src)
 raw=cv.imread(str(path))
 h,w=raw.shape[:2]
 a=cv.resize(raw,(498,896),interpolation=cv.INTER_AREA)
 view=doc['vistas'][name]=dict(arquivo=path.name,resolucao=[w,h],escala_xy=[w/498,h/896],piso=floor,coroa=top,
  origem_coroa='observada' if pts is front else 'estimada',m_por_px=1.68/(floor-top),corpo=box,cabeca=face,oculto=hidden,
  marcos_observados={k:v for k,v in pts.items() if k not in est},marcos_estimados={k:v for k,v in pts.items() if k in est},
  intervalos=rows,estimativas='separação braço/tronco em 215 e 260, contorno sob cabelo, dorso em perfil até 366 e articulações internas')
 if pts is side: view['z_frente_fundo_px']={y:[225-x for x in bands[0]] for y,bands in rows.items()}
 for x,y,r,b in [box,face]:
  cv.rectangle(a,(x,y),(r,b),(165,110,50))
 for y,bands in rows.items():
  for i,(l,r) in enumerate(bands):
   cv.line(a,(l,y),(r,y),[(216,132,0),(62,156,4)][i%2],1,cv.LINE_AA)
  cv.putText(a,str(y),(6,y+4),font,.45,(90,85,50),1,cv.LINE_AA)
 for key,points in pts.items():
  for p in points: cv.circle(a,p,3,(0,128,255) if key in est else (145,22,192),-1,cv.LINE_AA)
 for y in [top,floor]:cv.line(a,(0,y),(497,y),(91,110,26))
 cv.putText(a,name,(8,23),font,.59,(68,60,18),1,cv.LINE_AA)
 panels.append(a)
(BASE/'marcos.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2)+'\n')
cv.imwrite(str(BASE/'mapa.jpg'),np.hstack(panels),[cv.IMWRITE_JPEG_QUALITY,96])
