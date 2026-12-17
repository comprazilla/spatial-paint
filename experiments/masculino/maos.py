"""Mãos medidas na folha masculina frontal e lateral."""
import numpy as np


def hand(emit, a, s, suffix):
    from extremos import bell, smooth, rails, section, xyz, solid, skin, digit

    # O rádio termina em y=784. A base da palma envolve essa emenda.
    y = np.linspace(755, 842, 56)[:, None]
    x, z, w, d = rails([
        (755,178,43,17,21), (770,178,43,19,25), (784,178,43,21,29),
        (797,176,41,23,34), (810,175,39,24,38), (824,178,37,21,40),
        (833,179,36,18,39), (842,180,36,10,35)], y)
    q, r = section([
        (-.98,-.29), (-.93,-.74), (-.61,-.96), (.02,-1),
        (.67,-.89), (.91,-.62), (1,-.17), (.96,.31), (.81,.70),
        (.5,.93), (.05,1), (-.72,.87), (-1,.49), (-.79,.08)], 96)
    back = smooth((q-.25)/.55)
    palm = smooth((-q-.34)/.5)
    fan = smooth((y-768)/60)
    # Os extensores divergem do punho até as quatro cabeças metacarpais.
    ridge = valley = joint = 0.
    for center, height in ((.71,832),(.22,835),(-.26,832),(-.71,825)):
        delta = r-center*(.44+.56*fan)
        ridge += bell(delta/.085)*bell((y-807)/22)
        valley += bell((delta+.108)/.062)*bell((y-813)/19)
        joint += bell(delta/.17)*bell((y-height)/7)
    thenar = palm*bell((r-.54)/.37)*bell((y-803)/19)
    ulna = bell((y-782)/8)*bell((r+.57)/.26)*back
    X = x+q*w+back*(1.25*ridge+3.4*joint)+2.3*ulna-3.5*thenar
    Y = y+smooth((y-810)/32)*(1-8*r*r+3*r)
    p = xyz(s*X,Y,z+d*r)
    crease = palm*(bell((y-821+7*r)/1.6)+bell((y-810-11*r)/1.7)
                   +bell((y-786-3*r)/1.4))
    shade = back*(.12*valley-.042*ridge-.055*joint)
    shade += .16*crease+.07*thenar+.09*bell((Y-841)/6)
    c = skin(a,p,True)*(1-shade[...,None])
    c -= (joint*back)[...,None]*[0,11,13]
    solid(emit,'mao.palma'+suffix,p,c)

    # O polegar opõe-se ao indicador. O médio termina abaixo dos outros dedos.
    fingers = [
        (10.8, [[160,795,57],[151,818,67],[150,842,74],[149,869,76]]),
        (9.45, [[181,826,64],[180,860,64],[167,884,61],[146,900,58]]),
        (9.7,  [[185,829,45],[184,864,44],[169,890,41],[146,907,39]]),
        (9.15, [[186,827,26],[185,861,24],[172,885,22],[150,902,20]]),
        (8.1,  [[185,821,9],[187,850,6],[177,873,4],[158,887,2]])]
    for i, (radius, keys) in enumerate(fingers):
        digit(emit,a,s,i,keys,radius,True)
