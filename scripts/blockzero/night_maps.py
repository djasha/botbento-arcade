"""CPU-only Neon Quay and Chrome Helix art. See EXTRA_MAPS_CREDITS.md."""
import os
import sys
from math import cos, sin, pi
from pathlib import Path
from night_district import District, SODIUM, COOL
from verdant import screen, wire
from night_kit import (INK, IRON, CHROME, BONE, GOLD, TEAL, RED,
                       CYAN, PINK, AMBER, ICE, SIDES)


def crate(m,x,y,z,w=2.1,h=1.42,d=1.75,color=TEAL,tint=CYAN):
    with m.frame(x,y,z):
        m.box(0,0,0,w,h,d,color,'alloy',True)
        for s in SIDES:
            with m.frame(0,0,0,0 if s>0 else pi):
                m.box(0,.12,d/2,w-.28,h-.24,.032,INK)
                m.box(0,.18,d/2+.02,w-.39,h-.4,.032,color,'alloy')
                for i in SIDES:
                    m.box(i*(w/2-.17),.015,d/2,.18,h-.03,.1,IRON)
                m.glow(-w/2+.53,h-.28,d/2+.047,.47,.057,.02,tint,.4)
                for i in range(3):
                    m.box(w/2-.68+i*.1,.24,d/2+.041,.055,.17,.021,CHROME)
                if w>4:
                    m.sign(0,.63,d/2+.042,3.37,.84,6,ICE)
                    for j in SIDES:
                        for k in range(4):
                            m.box(j*(w/2-.58-k*.13),.23,d/2+.045,.06,h-.46,.06,IRON)
                    m.box(0,h-.15,d/2,w-.47,.099,.09,CHROME)
                m.box(w/2,h*.32,0,.04,h*.31,d*.55,INK)
                m.glow(w/2+.025,h*.45,0,.02,.046,d*.39,tint,.31)


def cargo(m,x,y,z,w,h,d,color=IRON):
    # The original box is the full collision envelope. Set the panels back
    # behind the corner castings and the two locking rods on each end.
    with m.frame(x,y,z):
        m.solid(0,0,0,w,h,d)
        m.box(0,.04,0,w-.1,h-.08,d-.1,color,'freight')
        for s in SIDES:
            with m.frame(0,0,0,0 if s>0 else pi):
                for k in SIDES:
                    m.box(k*(w/2-.079),0,d/2-.078,.158,h,.156,IRON,'metal')
                    m.box(0,0 if k<0 else h-.114,d/2-.065,w-.19,.114,.129,color,'metal')
                if w>4:
                    m.sign(-w/2+1.24,h-.81,d/2-.039,1.84,.46,6,(.2,.21,.17))
                    for k in SIDES:
                        m.box(k*(w/2-.27),.12,d/2-.052,.093,h-.24,.087,color,'metal')
                    for j in range(3):
                        m.box(w/2-.39-j*.102,h-.61,d/2-.037,.04,.24,.02,CHROME)
                with m.frame(w/2-.049,0,0,pi/2):
                    m.box(0,.07,0,d-.29,h-.14,.027,INK)
                    for k in SIDES:
                        m.box(k*(d-.33)*.25,.12,.019,(d-.38)*.5,h-.24,.022,color,'plate')
                        m.box(k*d*.28,.073,.047,.043,h-.15,.052,CHROME)
                        m.box(k*d*.22,h*.38,.059,d*.2,.054,.057,IRON)
                        for j in (.18,h-.25):
                            m.box(k*d*.28,j,.055,.121,.064,.055,IRON)


def salvage(m,x,z,w,h,d):
    # Replace a crate with a bin of the same extents. Nothing moves into the lane.
    m.solid(x,0,z,w,h,d)
    m.placements['dumpster'].append(((x,0,z),pi if z>0 else 0,
                                     (w/2.063,h/1.301,d/1.331),(5.532,0,-1.383)))


def vehicle(m,x,z,van,reverse,quay=False):
    """Stepped collision follows the bumper, belt line and passenger cell."""
    with m.frame(x,0,z,pi if reverse else 0):
        w = 1.18 if van else 1.03
        a = 2.95 if van else 2.49
        body = IRON if van else (RED if reverse else (.67,.68,.58))
        belt = 1.19 if van else .83
        top = 2.45 if van else 1.42
        tint = AMBER if van else CYAN
        m.solid(0,0,0,2*a,belt,2*w)
        # Chamfered windscreen, roof and sloped tailgate.
        lo,hi = (-2.9,2.62) if van else (-1.97,1.58)
        l,r = (-2.8,1.96) if van else (-1.1,.61)
        m.solid((l+r)/2,belt,0,r-l,top-belt,2*w-.14)
        for p,q in ((lo,l),(r,hi)):
            for j in range(3):
                mid = p+(q-p)*(j+.5)/3
                m.solid(mid,belt,0,(q-p)/3,(top-belt)*((j+.5)/3 if p==lo else (2.5-j)/3),2*w-.14)
        if quay and not van:
            # The longer hood faces local +X. Seat the tyres just below
            # the road and leave the walkable bonnet and roof nodes clear.
            m.placements['car'].append((m.at(0,-.01,0),m.angle+pi/2,(.00786,.00745,.0078),(0,0,0)))
            return
        m.box(0,.18,0,2*a,.25,2*w,INK)
        panel = 'metal' if quay else 'alloy'
        m.box(0,.43,0,2*a,belt-.43,2*w,body,panel)
        if quay:
            # Chipped grille surround, air intakes and split windscreen.
            m.box(a,.52,0,.08,.43,1.94,INK,'plate')
            for j in range(4):
                m.box(a+.05,.57+.095*j,0,.065,.027,1.74,IRON)
            m.box(a+.07,.29,0,.083,.176,.79,CHROME,'metal')
            m.beam((hi+.015,belt,0),(r+.015,top,0),.029,IRON)
            for j in SIDES:
                m.box(j*1.52,top,0,.21,.12,2.31,IRON,'metal')
        m.face('visor',[(hi,belt,w-.03),(hi,belt,-w+.03),(r,top,-w+.15),(r,top,w-.15)],(.048,.13,.18))
        m.face('visor',[(lo,belt,-w+.03),(lo,belt,w-.03),(l,top,w-.15),(l,top,-w+.15)],INK)
        m.box((l+r)/2,top-.05,0,r-l,.05,2*w-.26,body)
        for s in SIDES:
            points = [(lo,belt,s*(w-.03)),(hi,belt,s*(w-.03)),(r,top,s*(w-.15)),(l,top,s*(w-.15))]
            m.face('visor',points[::s],(.04,.11,.15))
            for i in [0,2]:
                m.beam(points[i],points[(i-1)%4],.04,body)
            m.beam((0,belt,s*(w-.03)),(0,top,s*(w-.15)),.04,body)
            m.box(0,.245,s*w,2*a-.25,.08,.05,IRON)
            if not quay:
                m.glow(0,.32,s*w,a-.45,.032,.053,tint,.29)
            if van:
                m.box(-1.04,belt,s*(w-.085),3.53,top-belt,.14,body,panel)
                if s==1:
                    m.sign(-1.02,belt+.22,s*w,2.92,.73,7,ICE)
                for j in range(5):
                    m.box(-2.6+j*.63,.46,s*w,.14,.59,.046,INK)
            for i in SIDES:
                # Tyre sidewalls, brushed hub and reflective inset rim.
                rim = (CHROME,'trim') if quay else ((*tint,.43),'glow')
                rad = .486 if van else .381
                cx = i*(a-.68)
                for j in range(16):
                    def wheel(k,r,d):
                        t = k*pi/8
                        return cx+r*cos(t),rad+r*sin(t),s*d
                    m.face('trim',[wheel(j,rad,w+.045),wheel(j+1,rad,w+.045),
                                   wheel(j+1,rad,w-.29),wheel(j,rad,w-.29)][::s],(.015,.019,.024))
                    for radius,inner,c,key in [(1,.71,(.016,.021,.029),'trim'),(.71,.62,CHROME,'trim'),
                                               (.62,.56,*rim),(.56,.17,IRON if j%2 else INK,'trim')]:
                        m.face(key,[wheel(j,radius*rad,w+.047),wheel(j+1,radius*rad,w+.047),
                                    wheel(j+1,inner*rad,w+.047),wheel(j,inner*rad,w+.047)][::s],c)
                    m.face('trim',[wheel(j,.17*rad,w+.047),wheel(j+1,.17*rad,w+.047),
                                   wheel(j,0,w+.047)][::s],CHROME)
            m.glow(a,belt-.16,s*w*.67,.04,.094,w*.54,ICE,.97)
            m.glow(-a,belt-.17,s*w*.52,.04,.105,w*.91,PINK,.61)
            # Wheel arch brows, lower air intake, handles and side cameras.
            m.box(0,belt-.11,s*w,2*a-.12,.053,.046,INK)
            m.box(-.51,belt-.23,s*w,.26,.044,.058,CHROME)
            m.box(.67,belt+.063,s*(w+.024),.25,.12,.24,body)
            m.glow(.72,belt+.081,s*(w+.145),.124,.027,.02,AMBER,.4)
            m.beam((a-.02,belt+.008,s*.57),(hi,belt+.009,s*.42),.014,INK)
            m.box(a+.01,.25,s*.75,.08,.086,.34,IRON)
            for j in range(3):
                m.box(a+.024,.314+j*.059,s*.79,.06,.027,.32,INK)
            for k in SIDES:
                m.box(k*(a-.68),rad*2,s*w,1.1,.057,.15,INK)
        m.box(a,.41,0,.06,.14,.96,INK)
        for j in range(5):
            m.box(a+.036,.434,j*.12-.24,.035,.08,.057,CHROME)
        m.box(a,.225,0,.114,.052,1.95,CHROME)
        m.glow(a+.035,belt-.142,0,.04,.032,w*.74,ICE,.32)
        m.box(-a,.36,0,.05,.18,.6,BONE)


def service_roof(m,x,y,z,angle=0):
    """Compressor, louvres, return duct and rain caps on inaccessible roofs."""
    with m.frame(x,y,z,angle):
        m.box(0,0,0,3.6,.16,1.88,INK)
        m.box(0,.16,0,3.24,1.29,1.62,CHROME,'alloy',True)
        m.box(0,1.45,0,3.36,.09,1.72,IRON)
        m.box(.27,.29,.82,2.34,.99,.045,INK)
        for j in range(7):
            m.box(.27,.34+j*.134,.858,2.29,.036,.09,IRON)
        m.glow(-1.23,.93,.835,.33,.067,.06,AMBER,.28)
        for i in SIDES:
            m.box(i*.86,1.53,0,1.02,.14,1.04,INK)
            m.box(i*.86,1.67,0,1.08,.052,1.09,CHROME)
            m.box(i*2.45,.24,0,1.65,.66,.79,IRON,'alloy')
            m.box(i*3.17,0,0,.68,.95,.84,IRON,'alloy')
            for j in range(3):
                m.box(i*(1.91+j*.41),.22,0,.057,.72,.86,CHROME)


def conduit(m,x,y,z,length,side):
    # Service conduits and messenger cables along the upper parapet only.
    for j in range(2):
        tint = CHROME if j else INK
        m.box(x,y+j*.19,z,length,.1,.106,tint,solid=True)
        for k in range(12):
            def end(i):
                f = i/12
                return x+length*(f-.5),y-.08-(.43+j*.29)*4*f*(1-f),z+.08*side
            m.beam(end(k),end(k+1),.021,INK)
    for s in SIDES:
        m.box(x+s*(length/2-.05),y-.31,z,.18,.72,.22,IRON)
        m.glow(x+s*(length/2-.05),y+.08,z,.21,.064,.24,AMBER,.46)


def shop(m,x,z,idx,side):
    tint = [(.24,.63,.64),SODIUM,(.92,.23,.14),(.87,.69,.52)][idx]
    with m.frame(x,0,z,0 if side<0 else pi):
        m.box(0,0,0,11,4.4,6,CHROME,'alloy',True)
        # Reflected light from the illuminated shop windows and fascia.
        m.lights.append((m.at(0,1.67,3.45),7.6,.37,m.angle,tint,1.21))
        if abs(x)>15:
            m.blade(-4.98,3.35,3.21)
            screen(m,2.24,5.06,2.92,4.55,4.19,idx,True)
        else:
            m.kiosk('vending' if x<0 else 'computer',-3.44,.11,3.114)
        for j in SIDES:
            m.box(j*5.38,.11,0,.28,4.29,6.09,IRON,'plate')
        m.box(0,4.4,0,11.6,.24,6.5,INK,'trim',True)
        for k in SIDES:
            with m.frame(0,0,0,pi if k<0 else 0):
                for j in [-3.4,0,3.4]:
                    if j<0 and k>0 and abs(x)<15:
                        m.box(j,.17,3,2.68,2.46,.18,INK,'plate')
                        continue
                    m.box(j,.28,3,3.23,2.42,.036,INK)
                    if j==0:
                        m.box(0,.28,3.026,2.88,2.35,.028,(.09,.19,.22),'visor')
                        m.box(0,.31,3.055,.063,2.28,.04,CHROME)
                        for d in SIDES:
                            m.box(d*.18,.95,3.068,.036,.69,.07,CHROME)
                    else:
                        m.box(j,.32,3.023,3.06,2.28,.028,(.042,.11,.15),'visor')
                        m.sign(j,1.86,3.055,3.04,.71,idx,tint,True)
                        for n in range(3):
                            m.box(j,.69+n*.35,3.055,3.04,.042,.042,IRON)
                    m.box(j,.42,3.05,2.99,.15,.06,CHROME)
                    m.box(j,1.82,3.05,3,.064,.065,IRON)
                m.box(0,0,3.39,11,.095,.78,CHROME,'slab',True)
                m.box(0,.091,3.72,11,.016,.11,CHROME)
                # Section joints and service access in the stone kerb.
                for n in range(-4,5):
                    m.box(n*1.2,.094,3.37,.021,.012,.68,INK)
                for i in SIDES:
                    m.box(i*5.24,.14,3.07,.14,2.64,.15,IRON,'metal')
                    for h in (.39,1.96,2.63):
                        m.box(i*5.24,h,3.08,.21,.067,.19,CHROME,'plate')
                m.box(0,2.79,3.47,11,.23,1.18,IRON,'metal',True)
                for i in SIDES:
                    m.box(i*5.33,2.78,3.51,.19,.28,1.23,CHROME)
                    m.box(i*5.33,3.12,3.12,.25,1.29,.2,IRON)
                    m.glow(i*5.33,3.23,3.23,.085,.15,.04,tint,.28)
                for j in (-3.4,0,3.4):
                    m.lamp(j,2.555,3.8,1.12,SODIUM if idx!=2 else COOL)
                m.sign(0,3.04,3.04,5.35,1.31,idx,tint)
                for i in SIDES:
                    m.box(i*4.17,3.18,3.04,2.41,.96,.14,INK)
                    for j in range(4):
                        m.box(i*4.17,3.3+j*.17,3.124,2.2,.045,.075,IRON)
                    m.box(i*5.34,0,3,.25,2.79,.16,IRON)
                with m.frame(5.5,0,0,pi/2):
                    m.sign(0,2.73,.043,5.07,1.27,idx,tint)
                    m.box(0,.12,0,4.87,2.37,.077,IRON,'freight')
                    for j in (-2.44,-.51,1.37,2.44):
                        m.box(j,.12,.074,.094,2.41,.12,INK,'metal')
                    m.box(0,.12,.068,4.9,.19,.16,IRON)
                    m.box(0,2.39,.092,4.96,.17,.22,IRON,'plate')
        # Rooftop mechanical penthouses on the outer shops leave the centre open.
        if abs(x)>15:
            h = 5+idx*1.8
            m.box(0,4.64,0,9.6,h,5,IRON,'alloy',True)
            service_roof(m,0,4.64+h,0)
            for i in range(2+idx):
                y = 5.12+i*1.8
                m.box(0,y,2.59,9.84,.135,.83,IRON)
                m.box(0,y+.21,2.51,9.14,1.23,.05,(.23,.39,.53),'visor')
                for k in range(-3,4):
                    m.box(k*1.38,y+.12,2.62,.096,1.62,.26,CHROME)
                    if (k+i)%3==0:
                        m.glow(k*1.38+.67,y+1.35,2.54,1.21,.073,.065,AMBER,.21)
            for i in SIDES:
                with m.frame(4.8*i,0,0,i*pi/2):
                    for j in range(2+idx):
                        y = 5.12+j*1.8
                        m.box(0,y,.22,4.91,.14,.73,IRON)
                        m.box(0,y+.22,.04,4.32,1.26,.08,(.14,.24,.32),'visor')
                        for k in (-1,0,1):
                            m.box(k*1.21,y+.18,.14,.076,1.39,.26,CHROME)
                        m.box(0,y+.55,.56,4.7,.079,.067,CHROME)
                    for k in SIDES:
                        m.box(k*2.3,4.64,.26,.19,h,.23,IRON)
                    conduit(m,0,h+4.32,.43,4.59,1)
            for j in range(3):
                m.box(-2.73+j*2.75,4.64,-2.5,2.42,h-.32,.13,IRON,'alloy')


def crane(m,x,z):
    with m.frame(x,0,z):
        for s in SIDES:
            m.beam((s*4,0,0),(s*1.6,10,0),.42,GOLD,'metal')
            m.beam((s*4,0,0),(-s*1.6,10,0),.13,IRON)
            m.beam((s*1.6,10,0),(0,17,0),.28,GOLD,'metal')
            m.beam((0,17,0),(s*13,10,0),.048,CHROME)
        # Inspection walkway, access ladder and pulley cables.
        for h in (10.41,10.96):
            m.box(0,h,-.79,27.66,.054,.05,CHROME)
        for j in range(-13,14,2):
            m.box(j,10,-.79,.055,1,.05,IRON)
        for j in range(19):
            m.box(3.79-.107*j,.48+j*.44,-.42,.58,.045,.067,CHROME)
        for j in SIDES:
            m.beam((3.9+j*.28,0,-.42),(1.77+j*.28,9,-.42),.031,IRON)
            m.beam((0,16.65,.18*j),(11.41,10.03,.18*j),.033,INK)
        m.box(0,9,0,29,1.05,1.72,GOLD,'metal')
        for j in range(14):
            u = -14+j*2
            m.beam((u,10,0),(u+1,11.45,0),.073,IRON)
            m.beam((u+1,11.45,0),(u+2,10,0),.073,IRON)
        m.box(0,11.42,0,28.1,.13,.55,GOLD,'metal')
        m.box(-11.5,10,0,4.7,1.6,2,IRON,'plate')
        m.box(-10.32,10.23,-1,1.78,1.07,.055,(.09,.19,.22),'visor')
        for j in range(5):
            m.box(-12.67,10.3+j*.219,-1.03,1.66,.093,.079,INK)
        with m.frame(0,0,0,pi):
            for i in range(-12,13,4):
                m.lamp(i,9.48,.88,.83)
            m.sign(6.5,9.14,.89,2.92,.73,6,(.4,.36,.23))
            for s in SIDES:
                m.box(s*2.96,2.23,-.11,.39,.67,1.13,INK,'metal')
                m.lamp(s*2.96,2.54,.52,.49)
        m.box(5,8.3,0,1.3,.7,1.54,IRON)
        for s in SIDES:
            m.box(5+s*.28,4.6,0,.058,3.8,.06,CHROME)
        m.box(5,4.31,0,1.18,.33,.87,GOLD)
        m.glow(0,17,0,.31,.55,.31,PINK)


def rail(m):
    m.box(0,3.14,-24,56,.46,10,IRON,'wet',True)
    m.manifest['indoor'].append([-28,0,-29,28,3.14,-19])
    for s in SIDES:
        m.stairs(37*s,-24,pi if s>0 else 0,5)
        m.stairs(s*16,-10,pi/2,4)
        for x in (6,18,26):
            m.box(s*x,0,-23,1.4,3.14,2.1,IRON,'alloy',True)
        # Leave a full-width mantle opening above the two freight steps.
        for x,w in [(4,5.5),(12,5.5),(20.15,3.8)]:
            m.box(s*x,3.6,-19.2,w,.96,.4,IRON,'alloy',True)
            m.box(s*x,4.53,-19.21,w+.03,.066,.53,CHROME)
            m.box(s*x,3.69,-19.42,w-.31,.72,.06,INK)
        cargo(m,s*11,3.6,-25,2.4,1.46,1.5,GOLD)
        cargo(m,s*23,0,-18,2.3,1.85,2)
        cargo(m,s*23,0,-16.1,2.3,.91,1.8)
        # Suspended traction rail supported by portal frames.
        for x in (8,25):
            m.box(x*s,3.6,-27.6,.52,5,.55,CHROME,'alloy',True)
            m.box(x*s,8.6,-28,.8,.45,7.2,CHROME,'alloy',True)
            m.beam((x*s,7.16,-27.53),(x*s,8.63,-25.78),.088,IRON)
            m.box(x*s,3.6,-27.6,.66,.36,.72,IRON)
        m.box(s*8,6.23,-27.29,5.21,1.36,.16,INK,'trim',True)
        m.sign(s*8,6.27,-27.18,5,1.25,4,ICE)
        for j in (-1,1):
            m.box(s*8+j*1.81,7.59,-27.29,.068,1.05,.09,CHROME)
        m.box(s*8,8.6,-27.29,4,.12,.19,IRON)
    m.box(0,8.82,-31,102,.74,1.15,IRON,'alloy',True)
    # Two articulated units, windows, doors, sill lights, destination displays.
    for i in (-1,1):
        with m.frame(i*8.08,0,-31):
            m.box(0,4.14,0,15.94,3.34,3,BONE,'alloy',True)
            m.box(0,5.16,1.51,15.92,1.42,.05,INK)
            for j in range(-3,4):
                m.box(j*2.17,5.32,1.55,1.96,1.05,.046,(.06,.17,.26),'visor')
            m.box(0,4.14,1.535,15.91,.24,.092,INK)
            m.box(0,7.02,1.53,15.93,.14,.09,TEAL)
            m.box(0,7.34,1.53,15.91,.14,.07,INK)
            m.sign(0,4.61,1.535,2.09,.52,5,ICE)
            for j in range(-3,4):
                m.box(j*2.17,5.32,1.58,.04,.99,.024,IRON)
                m.box(j*2.17,5.58,1.58,1.98,.036,.024,IRON)
            for s in SIDES:
                m.box(s*4.32,4.25,1.58,2.09,2.97,.08,TEAL)
                m.box(s*4.32,5.32,1.63,1.61,1.05,.043,INK)
                m.box(s*4.32,4.26,1.68,.05,2.95,.037,CHROME)
                m.glow(s*4.32,6.73,1.64,1.38,.071,.048,AMBER)
                m.box(s*4.32,4.21,1.61,2.14,.082,.38,IRON)
                m.box(s*4.32,4.72,1.63,.27,.32,.063,INK)
                m.box(s*5,7.47,0,1.55,1.36,1.2,IRON,'alloy',True)
                for j in range(8):
                    m.box(s*6.77,4.71+j*.04,1.53,1.29,.021,.064,IRON)
                with m.frame(s*7.97,0,0,s*pi/2):
                    m.box(0,5.22,0,2.9,1.82,.03,INK)
                    m.sign(0,6.22,.035,2.7,.67,5,AMBER)
    for x in range(-27,28,3):
        m.box(x,3.602,-28.59,2.84,.014,.26,GOLD)
        m.box(x,3.605,-20.07,2.9,.01,.084,CHROME)
        for j in range(5):
            m.box(x-1.12+j*.56,3.617,-28.59,.07,.008,.24,INK)


def quay(work):
    m = District(work,'neonquay','Neon Quay',(86,68),'Night markets between the high line and the freight piers.')
    m.placements['car'] = []
    m.perimeter()
    rail(m)
    for s in SIDES:
        for j,x in enumerate((-25,-8,8,25)):
            shop(m,x,10*s,(j+(1 if s>0 else 0))%4,s)
        for x in (-32,-17,0,17,32):
            with m.frame(x,0,5.34*s,0 if s<0 else pi):
                m.box(0,0,0,.23,5.53,.23,IRON,'trim',True)
                m.box(0,5.43,.69,.28,.24,1.55,IRON,'trim',True)
                m.glow(0,5.37,.8,.212,.09,1.25,AMBER,1)
                m.box(0,.02,0,.33,.57,.33,INK,'plate')
                if x==17*s:
                    m.placements['signal'].append((m.at(0,0,0),m.angle,1.22,(0,0,0)))
        # Gantry wires tie into the opposing mechanical penthouses.
        for a in (5.92,6.42,6.76):
            wire(m,(s*29.45,a,-7.55),(s*19.94,a+.9,7.55),a-5.28,.019)
        with m.frame(s*25,0,0,pi/2):
            conduit(m,0,8.58,0,15,1)
        # Traffic markings and inset drainage channels.
        for x in range(-40,41,5):
            m.box(x,.006,s*.18,3.2,.008,.088,(.36,.23,.084),'lane')
            m.box(x,.006,s*4.94,4.94,.009,.102,(.38,.34,.28),'lane')
            m.box(x,.005,s*5.74,4.93,.012,.32,INK,'plate')
            if x%10==0:
                m.box(x,.017,s*5.74,1.24,.009,.35,INK)
                for j in range(-6,7):
                    m.box(x+j*.093,.026,s*5.74,.04,.012,.31,IRON)
        for i in range(7):
            m.box(s*14,.006,(i-3)*1.22,2.48,.01,.53,(.37,.34,.28),'lane')
        vehicle(m,7*s,2.72*s,False,s<0,quay=True)
        vehicle(m,23*s,-2.14*s,True,s>0,quay=True)
        cargo(m,33*s,0,1.6*s,3.5,1.68,2.3,TEAL)
        for x,z,h in [(9,18,2),(23,18,1),(15,25,1),(31,27,2),(5,29,1)]:
            for j in range(h):
                cargo(m,x*s,j*2.48,z,7,2.48,3.15,[TEAL,RED,GOLD][(x+j)%3])
        for x in (4,19,34):
            m.box(s*x,0,32,.61,3.21,.61,IRON,'alloy',True)
            m.box(s*x,3.21,32,.68,.67,.68,INK,'plate')
            with m.frame(s*x,0,32,pi):
                m.lamp(0,3.39,.36,.46)
                m.lights.append((m.at(0,4.8,2.9),1.38,1.2,0,SODIUM,1.53))
        # Cold work lights hang over each stack from the quay cranes.
        for x,z in [(9,16.2),(23,19.83),(15,26.82),(31,25.31)]:
            m.lights.append(((s*x,4.28,z),2.8,.48,0,(.37,.63,1),1.7))
        crane(m,22*s,41)
        m.box(s*22,-1.6,41,15,1.62,4.61,IRON,'alloy')
        m.box(s*22,-1.6,36.4,3,1.62,5,IRON,'alloy')
        cargo(m,s*33,0,-11,2,1.52,3)
        salvage(m,s*34,14,2,1.34,3)
        # Elevated track runs beyond the playable plaza.
        with m.frame(s*47,0,0,-s*pi/2):
            m.box(0,0,0,28,6,3,IRON,'alloy')
            m.sign(0,2,1.53,10,2.5,7,(.61,.78,.8))
    m.box(0,-1.6,73,180,.35,79,(.09,.23,.33),'harbour')
    # A dark breakwater grounds the city across the water.
    m.box(0,-3,103,136,3.2,40,IRON,'alloy')
    for x in range(-60,61,6):
        m.glow(x,-.21,82.95,1.22,.085,.12,AMBER,.52)
        m.box(x,.19,83.63,.27,1.04,.33,IRON,'metal')
    for j in range(3):
        m.box(0,.6+j*.27,83.63,120,.045,.06,IRON)
    m.manifest['zones'] = [['High Line',-43,43,-34,-19],['Platform Access',-43,43,-19,-13],
                            ['Promenade',-43,43,-7,7],['Freight Pier',-43,43,14,34],
                            ['Night Market',-43,43,-13,14]]
    for name,x,y,z in [('West Market',-17,0,1),('High Line',0,3.6,-23),('East Market',17,0,-1),
                       ('Freight Pier',0,0,22),('Promenade',0,0,0)]:
        m.point(name,x,y,z)
    m.finish([(x,0,z) for x,z in [(40,-30),(39,-24),(40,-18),(36,-15),(39,-9),(36,-5),
              (40,-1),(38,4),(40,9),(37,13),(40,18),(37,21),(40,26),(37,30)]],
             [(0,0,z) for z in (-32,-19,-12,-3,7,14,27)]+
             [(x,0,z) for x,z in [(7,-16),(9,32),(15,-8),(15,7),(17,-32),(17,21),
                                   (26,29),(30,-32),(32,8)]]+
             [(5,3.6,-24),(19,3.6,-24),(20,0,-16),(28,0,2),(12,0,0),(19,0,30),(6,0,23),(27,0,22)],
             [[[-18.8,1.71,1.25],[1.3,4.5,-1.05]],[[25,5.23,-23],[4,5.86,-27.5]]])


def ring(m,y,radius,width,height,color,key='trim',steps=8):
    # Radial cross section, with the first flat face parallel to X.
    step = 2*pi/steps
    def at(i,r,h):
        a = (i-.5)*step
        return sin(a)*r,y+h,cos(a)*r
    for i in range(steps):
        # Each overhead chord blocks BR drop columns. Keep the projector
        # and floor markings permeable, including the final ring centre.
        if key == 'alloy' and y > 9:
            with m.frame(0,0,0,i*step):
                m.solid(0,y,(radius-width/2)*cos(step/2),2*radius*sin(step/2),
                        height,width*cos(step/2))
        for (r,h),(s,k) in [((radius,0),(radius,height)),((radius,height),(radius-width,height)),
                            ((radius-width,height),(radius-width,0)),((radius-width,0),(radius,0))]:
            m.face(key,[at(i,r,h),at(i+1,r,h),at(i+1,s,k),at(i,s,k)],color)


def core(m):
    # A walk-through projection. The last BR circle stays accessible beneath it.
    for level in (1,3.5,6,8.5):
        m.lights.append(((0,level,0),3.2,3.2,0,(.03,.66,1),1.6))
    for radius in (2.9,3.28,6.25,8.85):
        ring(m,.005,radius,.19,.022,CHROME)
        ring(m,.026,radius-.05,.047,.009,IRON,'metal')
    for i in range(8):
        with m.frame(0,0,0,i*pi/4):
            for j in range(-4,5):
                m.box(j*.46,.007,5.42,.069,.013,.26 if j else .54,CHROME)
            m.box(0,.009,7.81,3.76,.017,.095,INK)
    # Differential winding, two colours and pulsing horizontal scan lines.
    for i in range(48):
        a,b = i*pi/24,(i+1)*pi/24
        for r,tint in ((1.45,(.016,.34,.45)),(.63,(.51,.21,.061))):
            m.face('hologram',[(r*cos(t),y,r*sin(t)) for t,y in [(a,.03),(b,.03),(b,13),(a,13)]],tint)
    for k,tint in enumerate([(.055,.63,.82),SODIUM,(.055,.63,.82)]):
        def helix(j):
            a = j*.121+2*pi*k/3
            return 2.19*cos(a),.04+j*.119,2.19*sin(a)
        for i in range(108):
            m.beam(helix(i),helix(i+1),.039,(*tint,.74),'glow')
    for y in (2.75,6.85,11.25):
        ring(m,y,2.55,.043,.036,(.026,.46,.73,.46),'glow',32)
    for r,y,h,tint in [(3.2,12.44,.6,IRON),(4.12,13,.6,CHROME),(3.7,13.6,1.2,INK)]:
        ring(m,y,r,r-1.21,h,tint,'alloy')
        ring(m,y+.07,r+.04,.1,.091,IRON,'metal')
    for r,y in [(10.9,9.48),(15.4,12.91),(17.8,14.45)]:
        ring(m,y,r,.92,.58,IRON,'alloy')
        ring(m,y-.047,r-.16,.1,.064,CHROME,'metal')
        for j in range(8):
            with m.frame(0,0,0,j*pi/4):
                m.box(0,y-.08,(r-.5)*cos(pi/8),2.63,.11,.43,INK)
                m.box(0,y-.095,(r-.5)*cos(pi/8),2.36,.038,.24,(*COOL,.68),'glow')
                if y<10:
                    m.lights.append((m.at(0,7.4,9.25),2.42,.42,m.angle,(.35,.74,1),1.11))
    for i in range(8):
        with m.frame(0,0,0,i*pi/4):
            m.box(0,13.08,8.69,.52,.48,10.12,CHROME,'metal',True)
            for j in SIDES:
                m.beam((.37*j,13.58,4),(.37*j,13.58,13.69),.072,INK,'metal')
            for k in range(5,14,2):
                m.box(0,13.01,k,.87,.64,.18,IRON,'plate')
            m.beam((0,9.62,9.45),(0,14.79,16.4),.22,CHROME,'metal')
            for j in SIDES:
                m.beam((0,9.62,9.45),(j*2.15,12.87,13.7),.089,IRON,'metal')


def gallery(m):
    for s in SIDES:
        m.box(0,3.14,s*12.5,31,.46,6,CHROME,'wet',True)
        with m.frame(12.5*s,0,0,-s*pi/2):
            for j in SIDES:
                m.lamp(j*6.9,2.86,3.01,1.86,COOL)
        m.box(s*12.5,3.14,0,6,.46,19,CHROME,'wet',True)
        for k in SIDES:
            # Four structural piers tie the balcony corners to the crown.
            with m.frame(s*10.16,0,k*10.16):
                m.box(0,0,0,1.28,13.37,1.28,IRON,'alloy',True)
                for h in (0,3.61,9.21,12.59):
                    m.box(0,h,0,1.45,.28,1.45,IRON,'plate')
                with m.frame(0,0,0,pi if k>0 else 0):
                    m.lamp(0,7.73,.7,.89)
                    for j in SIDES:
                        m.box(j*.48,.26,.65,.081,12.76,.089,IRON)
            m.box(s*6.82,3.6,k*9.72,3.92,1.08,.44,INK,'alloy',True)
            m.box(s*9.72,3.6,k*6.82,.44,1.08,3.92,INK,'alloy',True)
            # Wraparound staircase and return landing.
            m.stairs(3*s,17.5*k,0 if s>0 else pi)
            m.box(13.75*s,3.14,17.5*k,3.5,.46,4,CHROME,'wet',True)
            m.box(15.19*s,0,19.18*k,.62,3.14,.62,IRON,'alloy',True)
            cargo(m,18.5*s,0,10*k,2.8,1.79,2,IRON)
            cargo(m,16*s,0,10*k,2.2,1.82,2,TEAL)
        # A lit, suspended lintel above each gallery. All flags anchor into the beam.
        with m.frame(0,0,s*12.5,pi if s>0 else 0):
            for i in SIDES:
                m.box(4.74*i,3.6,0,.42,3.16,.72,CHROME,'alloy',True)
            m.box(0,6.76,0,10.12,.44,1,IRON,'alloy',True)
            for j in SIDES:
                m.lamp(j*2.18,6.84,.55,1.72,COOL)
                m.lamp(j*5.93,2.86,2.91,1.23)
            m.box(0,2.35,2.88,3.32,.79,.24,INK,'trim',True)
            m.sign(0,2.37,3.01,3.08,.76,0,ICE)
    m.manifest['indoor'].append([-15.5,0,-15.5,15.5,15,15.5])


def bridge(m,s):
    # The cables share the world-space anchors of the bridgehead and piers.
    for i in SIDES:
        wire(m,(s*32.6,7.52,i*3.56),(s*10.18,9.76,i*10.14),1.37,.026)
    with m.frame(s*24.75,0,0,-s*pi/2):
        m.box(0,3.17,0,8,.43,18.5,INK,'wet',True)
        m.placements['signal'].append((m.at(-3.42,3.61,-7.42),m.angle,1.13,(0,0,0)))
        m.kiosk('computer',3.41,3.64,-7.38)
        m.lamp(0,7.39,-7.25,2.56)
        for j in SIDES:
            for k in (-7.12,-1.79,3.78,8.47):
                m.lights.append((m.at(j*3.31,3.8,k),.09,.92,m.angle,SODIUM if k<0 else COOL,.98))
        for i in SIDES:
            m.box(i*3.87,3.6,0,.25,.32,18.5,CHROME,'trim',True)
            m.box(i*3.87,3.92,0,.079,.84,18.5,ICE,'rainGlass',4)
            m.box(i*3.87,4.76,0,.18,.073,18.5,IRON,'trim',True)
            for k in (-7.12,-1.79,3.78,8.47):
                m.box(i*3.77,3.72,k,.094,.138,1.17,INK)
                m.box(i*3.78,4.64,k,.18,.16,.19,IRON,'metal')
                for h in (4.067,4.57):
                    m.box(i*3.82,h,k,.14,.067,.083,CHROME)
                m.box(i*3.718,3.748,k,.021,.078,.92,(*(SODIUM if k<0 else COOL),.67),'glow')
            for j in range(6):
                m.box(i*3.87,3.6,-8.95+j*3.59,.17,1.17,.13,CHROME)
            m.box(i*2.21,3.6,i*3.53,2.94,1.22,1.08,CHROME,'alloy',True)
            m.box(i*2.21,4.78,i*3.53,2.94,.062,1.1,IRON,'slab')
            for j in SIDES:
                m.box(i*2.21+j*1.29,4.77,i*3.53,.094,.081,1.13,IRON,'metal')
            m.box(i*2.21,3.61,i*3.53,2.96,.18,1.14,INK)
            for n in range(3):
                m.box(i*.738,3.92+n*.15,i*3.53,.036,.062,.64,INK)
            for k in SIDES:
                m.box(i*2.21,3.76,i*3.53+.55*k,2.61,.91,.032,IRON,'metal')
                m.beam((i*2.21-.74,3.8,i*3.53+.59*k),(i*2.21-.23,4.6,i*3.53+.59*k),.044,GOLD)
                m.box(i*2.21+.47,4.42,i*3.53+.59*k,1.16,.19,.072,INK)
                m.glow(i*2.21+.47,4.48,i*3.53+.63*k,1.03,.075,.042,AMBER)
                for j in SIDES:
                    m.box(i*2.21+j*1.22,3.84,i*3.53+.58*k,.056,.74,.072,IRON)
                for n in range(3):
                    m.beam((i*2.21-.92+n*.108,3.8,i*3.53+.59*k),
                           (i*2.21-.41+n*.108,4.6,i*3.53+.59*k),.018,CHROME)
                    m.box(i*2.21+.47,3.98+n*.11,i*3.53+.59*k,1.02,.038,.046,IRON)
        for n in range(-4,5):
            m.box(0,3.604,n*2,6.81,.016,.045,IRON)
            for i in SIDES:
                m.box(i*3.1,3.607,n*2,.29,.012,1.91,INK)
                m.glow(i*3.1,3.617,n*2,.07,.013,.38,AMBER,.34)
        # Two drainage trays flanking the expansion plates on the deck.
        for j in SIDES:
            for k in range(-4,5):
                m.box(j*3.54,3.612,k*2,.255,.014,1.95,IRON,'plate')
                for l in range(-4,5):
                    m.box(j*3.54,3.627,k*2+l*.197,.219,.008,.062,INK)
            for k in (-7.2,-1.94,4.67):
                m.lights.append((m.at(j*2.71,5.14,k),.18,1.39,m.angle,(.18,.58,.88),.69))
        # Bridgehead, rain screens and framed transit marker.
        for i in SIDES:
            m.box(i*3.41,0,-7.87,.62,7.3,.94,IRON,'alloy',True)
        m.box(0,7.3,-7.87,7.6,.42,1.16,CHROME,'alloy',True)
        m.box(0,6.35,-7.87,4,.95,.27,INK,'trim',True)
        m.sign(0,6.37,-7.71,3.88,.91,4 if s<0 else 5,AMBER)
    m.box(s*34.5,0,0,1,3.6,8,IRON,'alloy',True)
    m.stairs(35*s,-13,-pi/2,3.3)
    m.stairs(35*s,13,pi/2,3.3)
    m.box(s*36,3.17,0,2,.43,8,INK,'wet',True)
    # Long service ducts divide the outside flank from the underpass.
    for k in SIDES:
        m.box(25*s,0,11*k,2,2.8,11,IRON,'alloy',True)
        for j in range(5):
            m.box(25*s,.14,(6.75+2.1*j)*k,2.06,2.51,.12,CHROME)
        with m.frame(25*s,0,k*11,-s*pi/2):
            m.box(0,.16,1.01,10.55,2.42,.055,IRON,'freight')
            m.lamp(0,2.26,1.08,1.7)
        if k==s:
            salvage(m,s*29,k*18,2.4,1.43,2.7)
        else:
            cargo(m,s*29,0,k*18,2.4,1.43,2.7,IRON)
        cargo(m,s*23,0,k*24,2.9,1.64,2.7,IRON)
    m.manifest['indoor'].append([s*24.75-9.25,0,-4,s*24.75+9.25,3.17,4])


def lounge(m,s):
    vault = s<0
    tint,color = ((.12,.61,.78),BONE) if vault else (SODIUM,GOLD)
    with m.frame(0,0,29*s,0 if vault else pi):
        m.box(0,0,-6.22,41,6.51,1.02,IRON,'alloy',True)
        m.box(0,6.09,0,41,.42,12,IRON,'slab',True)
        # Mount the dispenser on the side of the pier, clear of the
        # landing directly in front of it on both navigation grids.
        with m.frame(-18+s*.57,0,5,s*pi/2):
            m.kiosk('vending',0,.03,0)
        m.blade(-6,4.21,6.09,.036)
        for j in SIDES:
            with m.frame(j*10,6.51,0):
                m.box(0,0,1.41,6.92,6.87,1.26,IRON,'metal')
                screen(m,0,.32,2.37,6.3,6.3,(2 if j<0 else 0)+(1 if s<0 else 0),True)
            for n in (-1,1):
                m.lamp(j*12+n*3,5.69,5.76,1.67,SODIUM if s>0 else COOL)
        for i in SIDES:
            service_roof(m,12*i,6.51,0)
            conduit(m,12*i,5.73,5.75,11.89,1)
        for i in range(-4,5):
            x = i*4.42
            if vault:
                m.sign(x,.55,-5.68,4.24,4.9,1,tint,True)
            else:
                m.box(x,.44,-5.68,4.12,4.91,.083,INK,'alloy')
                for j in range(5):
                    m.box(x+j*.72-1.44,.46,-5.52,.095,4.93,.31,GOLD)
        for i in SIDES:
            for x in (6,18):
                m.box(x*i,0,5,1.12,6.09,1.18,color,'alloy',True)
            m.box(11*i,0,0,5,4.11,1.45,IRON,'alloy',True)
            m.sign(11*i,.23,.75,4.76,3.64,1 if vault else 2,tint,True)
            if vault:
                cargo(m,4*i,0,-2.17,2.1,2.73,2.3,BONE)
            else:
                m.box(i*4,0,-2.17,3.7,1.06,2.3,GOLD,'alloy',True)
                m.box(i*4,1.06,-2.17,3.7,.14,2.3,BONE,'trim',True)
            cargo(m,i*30,0,1,3.12,2.17,5,color)
        # The outer landings open onto the mezzanine on either side of the sign.
        for i in SIDES:
            m.box(i*13.75,3.14,7.65,3.5,.46,3.7,CHROME,'wet',True)
            m.box(i*12,3.14,3.65,12,.46,4.3,IRON,'wet',True)
            m.box(i*12,3.6,1.67,11,.97,.34,INK,'alloy',True)
        m.box(0,4.17,5,11.06,1.9,.38,INK,'trim',True)
        m.sign(0,4.23,5.21,7.37,1.8,1 if vault else 2,tint)
    m.manifest['indoor'].append([-20.5,0,s*29-6,20.5,6.1,s*29+6])


def helix(work):
    m = District(work,'chromehelix','Chrome Helix',(78,78),'Twin skybridges above a luminous arcology core.')
    m.perimeter()
    core(m)
    gallery(m)
    for s in SIDES:
        bridge(m,s)
        lounge(m,s)
        for k in SIDES:
            cargo(m,s*19,0,k*3,2.5,1.42,2.2,TEAL)
            m.box(s*6,0,k*5.9,3.7,1.18,.76,CHROME,'alloy',True)
            with m.frame(s*6,0,k*5.9,pi if k>0 else 0):
                m.box(0,.08,0,3.74,.14,.81,IRON,'metal')
                m.box(0,1.13,0,3.74,.072,.82,IRON,'plate')
                m.lamp(-.94,.77,.389,.72)
    m.manifest['zones'] = [['Server Vault',-39,39,-39,-21],['Aurum Lounge',-39,39,21,39],
                           ['East Bridge',15,39,-5,5],['West Bridge',-39,-15,-5,5],
                           ['Core',-10,10,-10,10],['Gallery',-16,16,-21,21]]
    for name,x,y,z in [('West Bridge',-22,3.6,0),('Helix Core',0,0,0),('East Bridge',22,3.6,0),
                       ('Server Vault',0,0,-29),('Aurum Lounge',0,0,29),('North Gallery',0,3.6,-12)]:
        m.point(name,x,y,z)
    m.finish([(x,0,k*z) for k in SIDES for x,z in [(36,35),(31,35),(26,32),(36,27),(34,21),
              (30,14),(30,8),(30,2)]],
             [(0,0,z) for z in (-33,-26,-8,20,27)]+
             [(x,0,z) for x,z in [(7,-33),(8,32),(14,-33),(16,-26),(17,-13),(19,-6),(19,6),
                                   (19,13),(20,-20),(23,19),(26,-25),(27,25)]]+
             [(12,3.6,1),(24,3.6,0),(9,0,-25),(9,0,25),(17,0,33),(5,0,1)],
             [[[-12,5.27,2.8],[0,5.2,-1.25]],[[15.2,5.29,-1.3],[32,6.6,0]]])


if __name__=='__main__':
    scratch = Path.home()/'.cache/botbento-scratch/wave22c'
    scratch.mkdir(parents=True,exist_ok=True)
    os.environ.update(TMPDIR=str(scratch),BZ_SOURCE_CACHE=str(scratch))
    maps = {'neonquay':quay,'chromehelix':helix}
    for name in sys.argv[1:] or maps:
        maps[name](scratch/name)
