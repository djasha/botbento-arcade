"""Bind-space field equipment. All dimensions here are millimetres.
UV cells index the sixteen physical finishes in rocketbox_paint.armour.
"""
from math import cos, sin, pi, tau
import numpy as np


def equipment(look, far, atlas):
    points, faces, uv, joints = [], [], [], []
    hood = look in (1, 4)
    heavy = look == 2
    helmet = 1 if look != 3 else 8
    n = 10 if far else 28

    def grid(bone, finish, rows, cols, point):
        for j in range(rows+1):
            v = j/rows
            for i in range(cols+1):
                u = i/cols
                points.append(point(u, v))
                uv.append(((finish%4+.035+.93*u)/4, (finish//4+.965-.93*v)/4))
                joints.append(bone)
                if j and i:
                    d = len(points)-1
                    a = d-cols-2
                    faces.extend([(a,a+1,d),(a,d,d-1)])

    def shell(rows, finish, bone=5, folds=False, seg=n):
        def at(u,v):
            a = (u-.5)*tau
            h,w,d,z = rows[round(v*(len(rows)-1))]
            if folds:
                k = sin(a*6+v*3)+.45*cos(a*14-v*5)
                w += 4*k
                d += 4*k
                h -= (1-v)**3 * (25*cos(a*2)+7*k)
                # Deep folded seams taper into a shorter throat protector.
                h -= 39*v + 14*v*cos(a) + 8*sin(2*a+v*3)
                w -= 12*v
                d -= 21*v
            return sin(a)*w,h,z+d*cos(a)
        grid(bone,finish,len(rows)-1,seg,at)

    # A folded chamfered perimeter, with rolled edges and a flush front.
    def pad(bone,finish,x,y,z,w,h,d,bevel=4,turn=0,bank=0):
        r = min(bevel,w*.38,h*.38)
        edge = [(w/2,-h/2+r),(w/2,h/2-r),(w/2-r,h/2),(-w/2+r,h/2),
                (-w/2,h/2-r),(-w/2,-h/2+r),(-w/2+r,-h/2),(w/2-r,-h/2)]
        def at(u,v):
            a,b=edge[round(u*8)%8]
            scale,c=[(.001,-.5),(1,-.49),(1,.32),(.94,.5),(.001,.5)][round(v*4)]
            a,b,c=(a*cos(bank)-b*sin(bank))*scale,(a*sin(bank)+b*cos(bank))*scale,c*d
            return x+cos(turn)*a+sin(turn)*c,y+b,z+cos(turn)*c-sin(turn)*a
        if not far:
            grid(bone,finish,4,8,at)
        else:
            grid(bone,finish,1,1,lambda u,v:(x+w*(u-.5),y+h*(v-.5),z+d*.5))

    def pipe(bone,finish,path,r,seg=6):
        p = np.array(path,float)
        tangents = np.gradient(p,axis=0)
        right = np.cross(tangents,[0,0,1])
        if np.linalg.norm(right,axis=1).min()<.001:
            right = np.cross(tangents,[0,1,0])
        up = np.cross(right,tangents)
        for v in (up,right): v /= np.maximum(.0001,np.linalg.norm(v,axis=1,keepdims=True))
        def at(u,v):
            j=round(v*(len(p)-1))
            return p[j]+r*(right[j]*sin(tau*u)+up[j]*cos(tau*u))
        grid(bone,finish,len(p)-1,seg,at)

    def lens(finish,x,y,z,r,d):
        rings=[(r*.94,-d),(r,0),(r*.85,3),(.1,3)]
        def at(u,v):
            a=u*tau
            radius,depth=rings[round(v*3)]
            return x+radius*cos(a),y+radius*sin(a),z+depth
        grid(5,finish,3,8 if far else 16,at)

    # Continuous liner descends behind the collar. No skin or hair cards.
    shell([(1430,70,78,-20),(1540,88,96,1),(1605,93,114,4),
           (1700,99,114,0),(1765,88,91,-4),(1795,2,2,-9)],0)
    # Folded ballistic collar. Its lower seam is attached to the carrier.
    shell([(1395,134,139,-8),(1438,157,164,-14),(1462,152,157,-8),
           (1474,128,126,-5),(1496,146,161,-9),(1510,119,123,-7),
           (1538,128,137,-4),(1567,112,128,-4),(1578,92,99,-8)],5,4,True)
    if hood:
        # The opening narrows at the crown, leaving room for the optic bridge.
        rows=[(1425,172,185,-16,.36),(1485,159,171,-15,.63),(1540,139,154,-16,.84),
              (1610,125,157,-12,.93),(1690,128,166,-12,.92),(1737,122,173,-15,.76),
              (1772,110,166,-14,.25),(1798,85,126,-14,0),(1819,48,77,-9,0),(1823,1,1,-8,0)]
        def drape(u,v):
            h,w,d,z,cut=rows[round(v*9)]
            a=cut+u*(tau-2*cut)
            k=sin(8*a+v*5)+.55*sin(15*a-3*v)
            return (w+k*5)*sin(a),h+7*k-33*(1-v)**2*cos(2*a),z+(d+5*k)*cos(a)
        grid(5,11,9,10 if far else 36,drape)
        if not far:
            for u in (0,1):
                pipe(5,9,[drape(u,k/9) for k in range(8)],5)
    else:
        widen = 12 if heavy else 0
        rows=[(1656,113,118,-8),(1706,118,137,-5),(1731,119,141,-3),(1757,113,134,-5),
              (1780,96,115,-6),(1797,70,88,-6),(1807,39,51,-8),(1809,1,1,-9)]
        def dome(u,v):
            a=(u-.5)*tau
            y,w,d,z=rows[round(v*7)]
            brow=max(0,cos(a))**.65
            y += (75*brow-31*max(0,-cos(a)))*(1-v)**5
            return (w+widen*(1-v))*sin(a),y,z+(d+widen)*cos(a)
        grid(5,helmet,7,n,dome)
        if not far:
            pipe(5,6,[dome(j/32,0) for j in range(33)],6,7)
            for side in (-1,1):
                pipe(5,0,[(side*58,1739,119),(side*56,1777,91),(side*46,1803,48),
                          (side*45,1807,-29),(side*55,1780,-90)],8)
                pad(5,0,side*111,1724,-9,155,36,14,10,side*pi/2,-.06*side)
                for j in (-1,0,1):
                    pad(5,2,side*121,1724,40*j-10,16,9,4,2,side*pi/2)
                pad(5,6,side*111,1640,-13,86,110,30,26,side*pi/2)
                pad(5,1,side*129,1642,-13,73,91,23,21,side*pi/2)
                pipe(5,2,[(side*132,1611,20),(side*137,1683,19),(side*128,1713,7)],3)
            pipe(5,6,[(-131,1646,-6),(-129,1606,62),(-85,1582,119),(-51,1588,137)],3)
            pad(5,0,-49,1587,137,34,15,14)
            # Front shroud and release tab.
            pad(5,0,0,1757,126+widen,59,54,14,11)
            pad(5,2,0,1756,135+widen,39,35,9,6)
            pad(5,6,0,1758,140+widen,26,21,5)
            pad(5,8,0,1747,145+widen,27,7,5)

    # Double curvature, recessed nose bridge, rubber gasket and edge seal.
    def shield(mat,width,height,depth,y,angle=1.31):
        def at(u,v):
            a=(u-.5)*2*angle
            r=1-.11*abs(2*v-1)**4
            return (width*r*sin(a),y+height*(v-.5)-8*sin(a)**2+15*max(0,1-abs(a)*3)*(1-v)**3,
                    19+depth*(1-.048*(2*v-1)**2-.49*(1-cos(a))))
        grid(5,mat,3 if far else 6,10 if far else 26,at)
    shield(6,112,98 if heavy else 83,119,1684)
    shield([3,12,12,12,12][look],107,80 if heavy else 65,124,1685)
    if look==3:
        shield(4,109,12,128,1687)
        shield(15,96,3,130,1688)
    if look==1:
        pad(5,8,0,1720,147,119,20,21)
        for side in (-1,1):
            lens(6,side*43,1681,186,37,67)
            if not far: lens(2,side*43,1681,191,31,7)
            lens(4,side*43,1681,196,25,7)
            if not far: lens(12,side*43,1681,201,20,6)
    if heavy:
        for side in (-1,1):
            pad(5,2,side*96,1640,94,61,134,23,12,side*.74)
        pad(5,1,0,1612,118,152,60,18,13)
    # Moulded nose cup and tapered jaw plate.
    shell([(1535,32,39,31),(1555,58,65,48),(1592,79,78,53),
           (1622,86,77,51),(1640,73,61,55),(1660,28,36,79)],8 if look!=4 else 2)
    if not far:
        for k in range(4):
            pad(5,6,0,1574+k*13,128-abs(k-2)*4,49+k*6,6,8,2)
        for side in (-1,1):
            pad(5,1,side*62,1609,103,43,64,15,10,side*.64,side*.37)
            if look in (1,2,4):
                lens(0,side*58,1591,126,24,25)
                lens(2,side*58,1591,131,18,9)
                lens(6,side*58,1591,136,14,9)
            if look==4:
                for j in (0,1,2):
                    pad(5,13,side*(6+j*11),1588,136-j*3,7,38-j*4,3,2,side*.17)
    # Shoulder protection, cummerbund, radio and magazines.
    pad(3,5,0,1294,95,304,292,76,35)
    pad(3,1,0,1322,144,248,182,31,30)
    if not far:
        for side,bone,shin in ((1,7,11),(-1,15,19)):
            pad(3,5,side*110,1418,80,52,140,41,9,0,-side*.16)
            pad(3,6,side*105,1428,123,48,43,16)
            pad(3,2,side*105,1428,132,30,21,6)
            pad(shin,1,side*89,505,95,111,123,38,24)
            pad(shin,0,side*89,510,117,91,89,18,23)
            if heavy or look==3:
                for j in range(3):
                    pad(bone,1 if not j else 8,side*(222+j*36),1455,-5,81,135-j*12,88,24,side*.32)
                pad(shin,2,side*89,333,65,83,222,30,16)
        for k in range(3):
            pad(3,9,0,1319+k*29,158,235,17,10)
        for j in (-2,-1,0,1,2):
            pad(3,0,j*42,1349,166,8,75,6,2)
        pad(3,6,0,1397,159,110,29,12)
        for j in (-1,0,1):
            pad(3,7 if look==0 else 14,j*21,1397,167,13,19,4,2,0,-.42)
        for j in (-1,0,1):
            pad(2,0,j*83,1200,144,81,148,67,12)
            pad(2,5,j*83,1217,176,76,92,15,7)
            pad(2,9,j*83,1215,186,19,113,9)
            pad(2,2,j*83,1186,192,17,16,6)
        pad(3,0,-167,1367,-129,61,153,74)
        pipe(3,6,[(-166,1443,-128),(-174,1582,-137),(-191,1717,-164)],4)
        pad(3,6,-166,1443,-128,16,37,18)
        if heavy: pad(3,1,0,1288,-195,318,331,122,33)
        if look==4:
            for j in range(9):
                pad(3,7,-134+j*28,1408-j*24,170,13,46,15,5,0,-.72)
    return np.array(points)*.001,np.array(faces),atlas(uv),np.eye(22)[joints]
