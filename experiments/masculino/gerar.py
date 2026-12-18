"""Uma captura independente. Execute python3 gerar.py a partir desta pasta."""
import sys
sys.dont_write_bytecode=True
from pathlib import Path
import argparse, os, subprocess, json, base64, gzip, tempfile
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.ndimage import distance_transform_edt
import cv2
here=Path(__file__).resolve().parent
os.chdir(here)
def audit():
    subprocess.run(['node','scripts/verify-no-burla.mjs'],cwd=here.parents[1],check=True)
def ler(arquivo):
    img=cv2.imread(str(here.parent/'assets'/arquivo))
    if img is None or img.shape!=(1536,1024,3): raise ValueError(f'Confira nome e dimensões de {arquivo}')
    return cv2.cvtColor(img,cv2.COLOR_BGR2RGB)

def fade(x):
    a=np.clip(x,0,1)
    return a*a*(3-2*a)
def bell(x):return np.exp(-x*x)

# Interseções dos traços com uma linha, em pixels. Pular o fundo também
# entre os membros. A profundidade vem do outro desenho, não da largura.
def medir(img,y):
    x=np.flatnonzero(img[y].min(axis=1)<207)
    return [(int(p[0]),int(p[-1])) for p in np.split(x,np.where(np.diff(x)>5)[0]+1) if len(p)>2]

def corpo(a,emit):
    # Somente pigmento cutâneo, sem vazar branco do fundo ou tecido da sunga.
    R,G,B=a.astype(float).transpose(2,0,1)
    pele=(R>169)&(R>B+29)&(G>B+7)&(G>111)&(G<238)
    cor=a[tuple(distance_transform_edt(~pele,return_distances=False,return_indices=True))]
    def tinta(x,y,z,frente,perfil=0,membro=False):
        def amostra(px):
            return cv2.remap(cor,np.clip(px,0,1023).astype('f'),y.astype('f'),cv2.INTER_LINEAR).astype(float)
        f=amostra(x+290)
        l=amostra(765-z)
        # No perfil parte do tronco fica atrás do braço. A cor ali é estimada.
        neutro=np.array([253,217,190])*(1-.083*bell((y-476)/39)-.057*bell((y-1000)/37))[...,None]
        w=fade((frente+.07)/.58)[...,None]
        t=(perfil*fade((frente+.85)/.51))[...,None]
        if membro:
            # Atenuar na tangente antes de cruzar a linha escura do desenho.
            f=neutro+(f-neutro)*fade((frente-.03)/.58)[...,None]
            l=neutro+(l-neutro)*.46
        return f*w+(l*t+(1-t)*neutro)*(1-w)
    def altura(table,steps):
        yy=np.concatenate([np.linspace(r[0],q[0],max(2,int(np.ceil((q[0]-r[0])/steps))),endpoint=False) for r,q in zip(table,table[1:])]+[[table[-1][0]]])
        return yy,PchipInterpolator(table[:,0],table[:,1:],axis=0)(yy)
    # Trilhos sagitais. De frente ao dorso, os controles acompanham
    # esterno, peitoral, serrátil, flanco, escápula e coluna.
    dados=np.array([
    # y  meia-largura, z frente, z costas, eixo lateral
    [216,38,29,-49,-9],[258,43,32,-57,-11],[299,42,39,-61,-10],
    [313,61,43,-69,-11],[331,106,51,-79,-10],[344,139,58,-86,-9],
    [363,151,67,-89,-7],[396,140,78,-94,-3],[428,128,84,-93,-1],
    [456,120,87,-88,1],[480,116,81,-83,1],[511,111,83,-76,5],
    [548,101,85,-66,8],[583,96,84,-60,10],[617,99,86,-59,12],
    [654,104,91,-62,12],[688,111,91,-72,9],[725,119,93,-84,4],
    [750,123,95,-84,3],[783,97,91,-72,6],[810,22,63,-35,13],[814,4,38,-17,13]],float)
    for row in dados:
        y=int(row[0])
        if y in (548,583,617,654,688,725,750):
            spans=medir(a,y)
            l,r=next(v for v in spans if v[0]<290<v[1])
            row[1]=(r-l)/2
            row[2]=765-spans[-1][0]
    h,d=altura(dados,2.05)
    w,f,b,c=d.T
    rails=np.array([[0,1],[.24,.99],[.53,.92],[.78,.71],[.94,.39],[1,0],[.95,-.42],[.77,-.77],[.46,-.96],[.18,-1],[0,-.97]])
    u=np.linspace(0,10,133)
    rx,rz=CubicSpline(np.arange(11),rails)(u).T
    x=w[:,None]*rx
    z=c[:,None]+np.where(rz>0,(f-c)[:,None],(c-b)[:,None])*rz
    y=np.broadcast_to(h[:,None],z.shape).copy()
    # Pregar a axila, dobrar a clavícula e descer o cós na linha média.
    y+=6*bell((y-344)/23)*bell(x/36)+12*bell((y-704)/40)*bell(x/73)
    y-=24*bell((y-775)/39)*fade(x/90)
    def spot(cx,cy,sx,sy):return bell((x-cx)/sx)*bell((y-cy)/sy)
    z+=fade(rz/.44)*(13*spot(67,431,47,43)-5*spot(0,430,11,52)-5*spot(62,477-.0025*(x-59)**2,42,7)+3*spot(60,351-.075*x,55,5)-4*spot(0,615,4,7)-2*spot(0,553,8,79)+3*spot(36,529,24,20)+3*spot(34,566,24,19))
    z+=fade(-rz/.58)*(6*spot(0,486,9,140)-6*spot(66,409,38,52)-9*spot(53,750,40,45))
    def seam(v,neg=False):return np.c_[(-1 if neg else 1)*v[:,1:][:,::-1],v]
    x=seam(x,True);y=seam(y);z=seam(z)
    def briefs(rgb,x,y,z):
        q=np.abs(x)
        belt=681+15*bell(q/99)
        row=815-109*fade(q/121)**.68
        m=fade((y-belt+1)/2)*fade((row-y+2)/3)
        cloth=(1-.39*bell((y-belt-13)/1.6)-.31*bell((y-row+5)/2)+.21*bell((q-52)/25)-.22*bell(q/4))[...,None]*[34,33,36]
        return rgb*(1-m[...,None])+cloth*m[...,None]
    torso=np.stack((x,y,z),-1)
    r=tinta(x,y,z,(z-6)/86,.20)
    sem_contorno=fade((y-293)/19)
    r=r*sem_contorno[...,None]+(1-sem_contorno[...,None])*[244,202,171]
    r=briefs(r,x,y,z)
    k=np.searchsorted(h,363)
    # A mesma clavícula continua sob a gola. Com roupa ocultamos o
    # volume coberto, conservando a borda de pele no decote.
    neck=torso[:k+1].copy()
    mask=fade((neck[...,1]-284)/20)
    neck[...,0]*=1-mask*(1-43/np.maximum(43,w[:k+1,None]))
    neck[...,2]=np.clip(neck[...,2],-54,39)
    emit('colo.base',torso[:k+1],r[:k+1],vestir=neck-torso[:k+1])
    emit('tronco.base',torso[k:],r[k:])
    # Perfil de ombro até o punho. Cada marco guarda os limites x,
    # eixo de profundidade, distância anterior e posterior independentes.
    arm=np.array([[343,127,133,0,6,8],[350,113,155,0,26,28],[369,104,168,-1,41,49],
    [399,110,179,0,47,53],[423,116,180,0,46,50],[451,114,178,2,44,46],
    [487,115,184,5,44,44],[525,121,186,8,39,42],[560,130,188,11,33,39],
    [582,134,192,12,34,37],[612,134,199,16,40,39],[644,135,201,22,39,38],
    [682,143,199,29,34,33],[724,155,196,37,28,30],[760,159,197,43,25,26],[784,159,197,43,24,24]],float)
    leg=np.array([[700,28,104,4,56,60],[731,9,118,5,73,78],[765,2,124,3,80,85],
    [798,4,127,6,79,80],[830,6,130,8,79,74],[862,10,131,10,76,69],
    [915,19,129,11,68,61],[970,29,120,10,59,54],[1007,32,114,9,53,49],[1039,36,114,7,51,52],
    [1074,44,116,-1,47,56],[1116,48,124,-9,44,57],[1167,46,129,-20,46,57],
    [1215,51,123,-22,45,51],[1270,60,114,-20,37,43],[1322,65,112,-18,31,37],
    [1351,62,118,-16,33,36],[1385,60,119,-10,39,37]],float)
    from extremos import skin
    for hand,table in ((True,arm),(False,leg)):
        for row in table:
            yy=int(row[0])
            if (hand and 535<yy<760) or (not hand and 820<yy<1330):
                spans=medir(a,yy)
                pairs=[p for p in spans if 290<p[0]<505 and p[1]-p[0]>22]
                if not pairs:continue
                l,r=pairs[-1 if hand else 0]
                if abs(l-290-row[1])<9:row[1:3]=[l-290,r-290]
        h,d=altura(table,2.25)
        l,r,c,front,back=d.T
        # Rádio, borda ulnar e tríceps ou tíbia, panturrilhas e tendão.
        controls=np.array([[-.12,1],[.43,.88],[.84,.53],[1,.04],[.91,-.48],[.56,-.86],[.06,-1],[-.57,-.84],[-.91,-.48],[-1,.09],[-.78,.66],[-.12,1]])
        t=np.linspace(0,11,115 if hand else 153)
        X,Z=CubicSpline(np.arange(12),controls,bc_type='periodic')(t).T
        y=np.broadcast_to(h[:,None],(len(h),len(t))).copy()
        x=((l+r)[:,None]+(r-l)[:,None]*X)/2
        z=c[:,None]+np.where(Z>0,front[:,None],back[:,None])*Z
        if hand:
            y-=11*X*bell((y-444)/54)+6*X*bell((y-561)/28)
            z+=4*bell((y-484)/46)*fade(Z)-6*bell((y-565)/10)*fade(Z)
        else:
            y+=21*(1-X)*bell((y-756)/58)-7*X*bell((y-1032)/33)
            z+=fade(Z)*(6*bell((y-1020)/19)*bell(X/.52)+3.4*bell((y-1140)/82)*bell((X+.15)/.25))
            z-=fade(-Z)*(6*bell((y-1145)/53)*bell((X+.4)/.36)+4*bell((y-747)/50))
        for s,side in [(-1,'D'),(1,'E')]:
            body=np.stack([s*x,y,z],axis=-1)
            shade=tinta(s*x,y,z,Z,.52 if not hand else .18,True)
            # Evita projetar a linha de contorno da folha ao longo da tíbia
            # e do rádio. Usa o mesmo pincel filtrado dos pés e das mãos.
            start=640 if hand else 1120
            mask=h>=start
            blend=fade((y[mask]-start)/(76 if hand else 115))[...,None]
            shade[mask]+=blend*(skin(a,body[mask],hand)-shade[mask])
            if hand:
                k=np.searchsorted(h,412)
                emit('ombro.'+side,body[:k+1],shade[:k+1])
                emit('braco.'+side,body[k:],shade[k:])
            else:
                emit('perna.'+side,body,briefs(shade,s*x,y,z))

UNIT=1.68/971
SCALE=1.80/(1464-97)
def grade(h,w):
    k=np.arange((h-1)*w).reshape(h-1,w)[:,:-1].ravel()
    return np.stack([k,k+w,k+1,k+1,k+w,k+w+1],1).reshape(-1,3)

def montar(a,b):
    import rosto,extremos,roupa
    partes=[]
    data=bytearray()
    total=0
    def emit(nome,xyz,rgb,tri=None,**poses):
        nonlocal total
        assert not any(r['nome']==nome for r in partes),nome
        pos=np.asarray(xyz,dtype=float)
        cor=np.broadcast_to(rgb,pos.shape).reshape(-1,3)
        p=pos.reshape(-1,3)
        assert np.isfinite(p).all() and np.isfinite(cor).all(),nome
        n=len(p)
        q=grade(*pos.shape[:2]) if tri is None else np.asarray(tri).reshape(-1,3)
        assert q.min()>=0 and q.max()<n,nome
        # Mantemos correspondência 1:1 entre pontos e vértices, inclusive
        # nas bordas de material e entre as duas margens móveis da boca.
        local=(p-[0,1464,0])*[1,-1,1]*SCALE/UNIT
        rec=np.empty(n,dtype=[('xyz','<i2',3),('rgb','u1',3),('d','u1')])
        assert np.max(np.abs(local*16))<32767
        rec['xyz']=np.rint(local*16)
        rec['rgb']=np.rint(cor.clip(0,255))
        d=np.zeros(n)
        for i in range(3):
            j,k=q[:,i],q[:,(i+1)%3]
            delta=np.linalg.norm(local[j]-local[k],axis=1)
            np.maximum.at(d,j,delta)
            np.maximum.at(d,k,delta)
        rec['d']=np.rint((d*114).clip(20,255))
        assert rec.nbytes==10*n
        data.extend(rec.tobytes())
        if tri is not None:data.extend(q.astype('<u4').tobytes())
        for nomePose,m in poses.items():
            v=np.broadcast_to(m,pos.shape).reshape(-1,3)*[1,-1,1]
            assert np.isfinite(v).all() and np.abs(v).max()<512,(nome,nomePose)
            data.extend(np.rint(v*64).astype('<i2').tobytes())
        partes.append(dict(nome=nome,inicio=total,n=n,w=pos.shape[1] if tri is None else 0,indices=q.size,poses=list(poses)))
        total+=n
    corpo(a,emit)
    extremos.gerar(a,b,emit)
    zonas=['cabeca','mao','pe']
    if b is None:
        rosto.gerar1(a,emit)
    else:
        rosto.gerar(a,b,emit)
        roupa.gerar(a,b,emit)
        zonas+=['cabelo','tenis','manga','camisa','jeans']
    for zona in zonas:
        assert any(m['nome'].startswith(zona+'.') for m in partes),zona
    print(f'{total:,} pigmentos, {len(partes)} peças, {sum(v["indices"] for v in partes)//3:,} triângulos nas duas folhas')
    return partes,data

def main():
    audit()
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--corpo',action='store_true',help='Fazer apenas a captura da folha 1')
    parser.add_argument('--saida',type=Path,help='Arquivo HTML, por padrão index.html ou corpo.html')
    args=parser.parse_args()
    saida=args.saida or here/('corpo.html' if args.corpo else 'index.html')
    if saida.suffix!='.html':parser.error('A saída precisa terminar em .html')
    a=ler('masculino.webp')
    b=None if args.corpo else ler('masc folha 2')
    for img in (a,b):
        if img is None:continue
        print('Marcos brutos',[(y,medir(img,y)) for y in (200,540,740,1040,1350)])
    partes,dados=montar(a,b)
    audit()
    # Nenhum raster entra no pacote. A tabela define o cursor e os canais.
    meta=json.dumps(dict(partes=partes,escala=SCALE,unit=UNIT,completo=b is not None),separators=(',',':'))
    encoded=base64.b64encode(gzip.compress(dados,compresslevel=5,mtime=0)).decode()
    script=subprocess.check_output(['../../node_modules/.bin/esbuild','palco.js','--bundle','--minify','--legal-comments=none']).decode()
    html=f"""<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Estudo masculino · Duas folhas</title>
    <body style="margin:0;background:#eae7df"><main id="loading">Preparando o personagem…</main>
    <script type="application/json" id="meta">{meta}</script><script type="application/octet-stream" id="pigmentos">{encoded}</script><script>{script}</script></body></html>"""
    with tempfile.NamedTemporaryFile(mode='w',dir=saida.parent,delete=False) as f:f.write(html)
    os.replace(f.name,saida)
    os.chmod(saida,0o644)
    print('Pronto',saida)
if __name__=='__main__':main()
