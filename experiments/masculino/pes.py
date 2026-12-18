"""Pé do estudo masculino em coordenadas da primeira folha."""
import numpy as np
from extremos import bell, digit, rails, section, skin, smooth, solid, xyz


def foot(emit, a, s, suffix):
    # Perfil do Aquiles, peito do pé e apoio plantar. A canela termina em 1385.
    y = rails([(0,1338),(.2,1370),(.43,1410),(.7,1437),(.9,1457),(1,1464)],
              np.linspace(0,1,74)[:,None])[0]
    rear, front, w = rails([
        (1338,-44,11,21),(1356,-52,19,26),(1375,-54,26,30),
        (1386,-57,35,31),(1403,-64,58,32),(1424,-67,88,39),
        (1438,-67,102,45),(1449,-65,107,48),(1457,-61,104,46),
        (1462,-56,98,42),(1464,-49,92,36)], y)
    q,v = section([(-1,.76),(-.96,.9),(-.66,.99),(-.14,1),(.52,.95),
                   (.91,.87),(1,.72),(.92,.58),(.81,.39),(.74,.2),
                   (.59,.07),(.28,.009),(-.24,.006),(-.57,.06),
                   (-.72,.19),(-.68,.4),(-.81,.6)],96)
    z = rear + v*(front-rear)
    # Maléolo externo mais baixo e posterior. O arco sobe no bordo interno.
    bone = bell((y-1367-7*q)/13)*bell((z+14+9*q)/18)
    arch = bell((v-.424)/.19)*smooth(-q)
    load = smooth((y-1390)/46)
    x = 90 + .117*(z+16) + q*(w+4.5*bone) + 6*arch*load
    height = y-10*arch*smooth((y-1432)/32)
    # Sulcos dos extensores se abrem em leque sobre os metatarsos.
    dorsal = smooth((v-.73)/.19)*smooth((z-17)/46)
    ridge, groove = 0., 0.
    for k in (-.63,-.17,.23,.56,.82):
        delta = q-k*(.46+.54*smooth((z-23)/82))
        ridge += bell(delta/.064)
        groove += bell((delta+.066)/.042)
    p = xyz(s*x, height-.88*ridge*dorsal, z+.7*dorsal*ridge)
    # Acentos ocres sob os maléolos e entre dedos, reflexo quente na sola.
    hollow = bell((y-1381-8*q)/10)*bell((z+12+8*q)/13)
    sole = smooth((height-1453)/10)
    roots = smooth((v-.85)/.12)*bell((y-1448)/8)
    c = skin(a,p,False)
    c += (bone*9 + dorsal*(ridge*7-groove*17))[...,None]*[.56,.92,1]
    c -= (hollow*.8 + roots*.76 + arch*load*.65 + sole*.77)[...,None]*[39,53,49]
    solid(emit,'pe.arco'+suffix,p,c)
    # Hálux largo, raios laterais com projeção progressivamente menor.
    # A polpa de cada dedo chega ao chão apesar da variação de espessura.
    for i,(x,z,r) in enumerate([(72,140,13.3),(95,137,9.8),(114,131,9.0),
                                (131,122,8.1),(146,110,7.2)]):
        floor = 1464-.78*r
        keys = [[96+(x-96)*.72,1446,65-i*1.5],[x-2,floor-5,z-24],
                [x+1,floor-1,z-12],[x+3,floor,z]]
        digit(emit,a,s,i,keys,r,False)
