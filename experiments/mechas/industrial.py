"""Robô industrial. Guia frontal centrada em 600, perfil centrado em 1580."""


def build(g):
    B, H, S, R = g.box, g.hull, g.side, g.beam
    yel, ink, metal = 'yellow', 'black', 'dark'
    graphite, trim, amber = '#383733', '#62605b', '#df900d'

    def screw(x,y,z):
        R((x,y,z-1),(x,y,z+1.8),2.1,metal,6)

    def vent(x,y,z,w):
        for j in range(4):
            t = y+11*j
            B(x,t,z,w,10,5,ink,2)
            B(x,t+3,z+2,w-3,2,3,trim,.7)

    g.joint=1
    # Lower service panel, separate top and bottom weather seals.
    B(0,477,1,302,216,332,yel,16)
    B(0,380,0,298,14,329,graphite,4)
    B(0,374,1,300,20,332,'#f8b819',5)
    B(0,582,-4,267,8,302,ink,3)
    vent(-92,514,167,39)
    for x in [-109,-76,105,129]:
        screw(x,558 if x<0 else 374,167)

    # Pilothouse. Profile shows an inclined trapezoidal windscreen.
    S([(-164,364),(131,364),(131,309),(110,201),(77,177),
       (-151,177),(-164,192)],-145,145,yel)
    B(0,187,-10,290,34,294,yel,11)
    B(0,200,126,253,10,30,ink,4)
    S([(149,305),(129,203),(113,202),(125,306)],-125,125,ink)
    S([(147,297),(131,212),(123,211),(135,297)],-116,116,'glass')
    S([(147.8,296),(132,215),(128,215),(145,296)],-103,105,'#202321')
    R((70,292,149),(97,250,142),2,graphite,6)
    R((89,250,142),(100,265,145),2,ink,6)
    B(0,304,140,266,9,21,yel,3)
    B(0,337,142,262,56,32,metal,4)
    B(-96,353,156,56,23,13,yel,2)
    B(-97,323,159,51,16,6,ink,2)
    B(-97,323,163,41,9,4,'#e7d8be',1)
    B(85,357,159,54,7,6,ink,2)
    B(0,163,-18,112,16,85,graphite,4)
    B(0,153,-18,29,4,28,metal,1)
    B(0,145,-18,21,13,20,'orange',4)
    B(0,140,-18,15,4,15,'#ffd886',1)
    # Rear equipment bay and ventilation.
    B(0,268,-164,244,157,9,amber,4)
    B(0,267,-170,227,137,10,metal,6)
    for j in range(8):
        B(0,215+14*j,-175,204,8,10,graphite,2)
    for x in (-65,65):
        B(x,476,-165,116,158,9,'#edac0d',4)
        B(x,412,-171,39,9,8,metal,2)

    g.joint=0
    B(0,590,-3,224,18,208,ink,3)
    B(0,643,-1,153,97,251,metal,9)
    B(0,639,125,143,74,9,graphite,4)
    B(0,639,130,113,69,3,'#2b2926',1)
    screw(-56,665,132)

    for s in [-1,1]:
        g.joint=1
        B(s*119,189,137,23,13,9,ink,2)
        B(s*135,253,135,13,112,21,yel,5)
        B(s*127,264,142,6,80,11,metal,2)
        S([(117,494),(34,454),(34,556),(117,556)],s*149,s*153,metal)
        # Mounting flange, drive housing, upper arm.
        for lo,hi,rad,col in [(140,165,48,trim),(164,178,52,ink),
                              (178,208,49,metal)]:
            R((s*lo,250,-20),(s*hi,250,-20),rad,col,14)
        g.joint=3 if s>0 else 9
        B(s*237,249,-21,118,112,145,metal,15)
        B(s*236,235,-21,122,89,162,yel,7)
        R((s*216,298,-22),(s*283,298,-22),34,graphite,12)
        R((s*278,298,-22),(s*286,298,-22),29,metal,12)
        B(s*253,325,-22,60,59,59,ink,5)
        g.joint=4 if s>0 else 10
        # Articulated forearm casing with exposed elbow.
        B(s*238,464,-22,51,265,85,metal,10)
        B(s*265,461,-22,65,263,107,yel,10)
        R((s*203,372,-19),(s*239,372,-19),41,graphite,12)
        R((s*201,372,-19),(s*207,372,-19),33,ink,12)
        B(s*222,523,-32,21,128,66,graphite,6)
        for yy in [342,555]:
            for xx in [245,279]:
                screw(s*xx,yy,32)
            for zz in [-51,10]:
                R((296*s,yy,zz),(299*s,yy,zz),2.1,metal,6)
        g.joint=5 if s>0 else 11
        # Gripper, four independently curled links and opposing thumb.
        B(s*250,607,-23,50,48,60,ink,5)
        B(s*266,622,-23,30,59,62,yel,6)
        B(s*246,633,-23,33,55,65,graphite,6)
        for i in range(4):
            z = -45+i*15
            path = [(266,643),(257,660),(244,669),(229,668),(223,662)]
            for j,((a,b),(c,d)) in enumerate(zip(path,path[1:])):
                R((s*a,b,z),(s*c,d,z),7,metal if j%2 else graphite,6)
                R((s*a,b,z-7),(s*a,b,z+7),5,ink,8)
                R((s*a,b,z+6),(s*a,b,z+8),3,trim,6)
        for (a,b,z),(c,d,w) in [((242,611,6),(229,624,25)),
                                 ((229,624,25),(222,639,32)),
                                 ((222,639,32),(220,655,35))]:
            R((s*a,b,z),(s*c,d,w),8,graphite,7)
            R((s*a,b,z-5),(s*a,b,z+6),6,ink,8)

        g.joint=6 if s>0 else 12
        # Hip spindle, chamfered lateral fairing and removable shin plate.
        R((s*72,656,12),(s*158,656,12),43,ink,14)
        B(s*119,658,8,56,91,144,metal,7)
        B(s*119,675,81,47,50,11,graphite,4)
        H([(s*x,y,z) for x,y in [(142,615),(159,615),(182,642),(182,855),
                                (159,900),(142,866)] for z in (-97,90)]
          +[(s*x,y,110) for x,y in [(147,641),(174,662),(174,849),(147,899)]],yel)
        B(s*100,802,6,122,210,203,yel,6)
        B(s*41,806,6,11,209,195,'#eaa50f',3)
        for x in [55,144]:
            for y in [716,890]:
                screw(s*x,y,108)
        if s<0:
            vent(-119,726,108,35)
        B(s*104,926,-16,131,56,170,graphite,4)
        g.joint=8 if s>0 else 14
        B(s*104,951,-20,144,10,180,ink,3)
        S([(-98,851),(60,851),(60,952),(39,999),(22,1014),
           (-89,1014),(-98,1001)],s*48,s*159,yel)
        B(s*110,1010,-23,114,17,145,ink,5)
        # Toe and heel split by recessed running gear.
        S([(80,1004),(80,951),(132,951),(160,961),(160,1000)],s*51,s*161,yel)
        B(s*106,1005,118,109,22,86,metal,4)
        B(s*106,1016,118,102,7,79,ink,2)
        R((s*151,958,43),(s*183,958,43),57,metal,12)
        R((s*182,958,43),(s*184,958,43),42,ink,12)
        for j in range(5):
            B(s*171,920+j*17,93-abs(j-2)*6,23,6,9,ink,2)

    g.joint=1
    # Asymmetric roof assembly. Profile slopes toward the upper left.
    B(178,179,-89,43,77,159,yel,6)
    g.joint=2
    B(230,184,-93,91,48,136,ink,7)
    def tube(a,b,r,col):
        def axis(z):
            return 229+.041*z,134-.225*z,z
        R(axis(a),axis(b),r,col,16)
    for x,w,col in [(230,81,metal),(296,53,graphite)]:
        S([(-164,130),(-28,99),(-12,175),(-147,205)],x-w/2,x+w/2,col)
        B(x,163,-95,w-5,63,82,metal,6)
    S([(-145,139),(-40,113),(-31,158),(-132,184)],319,325,metal)
    tube(-25,11,29,ink)
    tube(8,26,23,graphite)
    tube(23,52,19,metal)
    tube(48,223,14,graphite)
    tube(178,189,15,metal)
    tube(193,222,15,metal)
    tube(221,224,11,ink)
