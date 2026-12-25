"""Blender 5.3. Coordinates below use Three.js axes and full extents.
Bake vertex-painted rigid parts plus the small synchronous gallery recipe."""
import bpy, json, math, bmesh
from mathutils import Matrix, Vector, Euler
from pathlib import Path

root=Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
ink='17203b'; tire='25283d'; milk='fff4db'; ivory='ffffff'; steel='a0bdd7'
gold='ffbd25'; paint='ff0000'; orange='ff7025'; pink='ff7e95'; blue='20efff'
parts={}
def shape(kind,c,x,y,z,w,h,d,rz=0,rx=0,ry=0):
    parts.setdefault(part,[]).append([kind,c,x,y,z,w,h,d,rz,rx,ry])
def ball(*a): shape('ball',*a)
def box(*a): shape('box',*a)
def cyl(*a): shape('cyl',*a)
def cone(*a): shape('cone',*a)
part='body'
box(ink,0,.39,0,1.84,.35,2.85)
box(paint,0,.65,.05,1.68,.68,2.55)
box(ink,0,1,.26,1.18,.32,1.38)
box(ink,0,1.06,.64,1.13,.78,.28)
box(paint,0,.75,-.93,1.58,.63,1.17,0,-10)
box(milk,0,.81,-1.02,.42,.58,1.11,0,-10)
box(gold,0,.4,-1.48,1.84,.19,.21)
box(ink,0,.59,-1.545,.72,.2,.1)
box(gold,0,.83,-1.54,.39,.3,.1)
box(ink,0,.61,1.33,1.28,.3,.16)
box(gold,0,.61,1.425,.62,.2,.06)
for i in [-1,1]:
    box(milk,i*.58,.76,-1.486,.33,.2,.13,i*12)
    box(gold,i*.88,.51,0,.26,.21,1)
    box(paint,i*.88,.75,0,.26,.32,1.02)
    box(milk,i*.92,.75,0,.23,.33,.19)
    box(ink,i*.62,1.03,1.07,.12,.64,.14,0,12)
    box(paint,i*.92,1.33,1.16,.14,.36,.59,0,8)
    box('ff3347',i*.48,.81,1.345,.3,.14,.08)
box(paint,0,1.3,1.16,1.81,.16,.48,0,8)
box(milk,0,1.32,1.16,.39,.165,.49,0,8)
ball(paint,0,1.23,.09,1.04,.99,.88)
ball(milk,0,1.22,-.17,.75,.74,.58)
ball(gold,0,1.61,.1,1.2,.34,1.01)
for i in [-1,1]:
    ball(paint,i*.48,1.25,-.15,.38,.38,.77,0,15)
part='bar'
cyl(ink,0,0,0,.105,1.23,.105,90)
for i in [-1,1]:
    ball(milk,i*.47,0,0,.34,.35,.33)
    ball(ink,i*.61,0,0,.13,.16,.16)
part='scarf'
box(gold,.17,0,.41,.36,.12,.97,-12,-16,22)
box(gold,-.1,0,.28,.3,.1,.75,10,-7,-20)
part='pipes'
for i in [-1,1]:
    cyl(steel,i*.64,0,0,.42,.6,.42,0,90)
    cyl(ink,i*.64,0,.31,.32,.05,.32,0,90)
    cyl(orange,i*.64,0,.34,.2,.02,.2,0,90)
part='wheel'
cyl(tire,0,0,0,.94,.54,.94,90)
for i in [-1,1]:
    cyl(ink,i*.24,0,0,.81,.08,.81,90)
    cyl(gold,i*.29,0,0,.59,.04,.59,90)
    cyl(ink,i*.318,0,0,.46,.03,.46,90)
    for j in range(3):
        box(steel,i*.34,0,0,.045,.42,.073,0,j*60)
    cyl(paint,i*.38,0,0,.21,.06,.21,90)
for j in range(12):
    a=j*math.pi/6
    box('34374b',0,.463*math.cos(a),.463*math.sin(a),.48,.029,.062,0,j*30)
for animal,fur in [('kibo',orange),('nori','454777'),('mochi','c47941'),('saki','fff6e8')]:
    part=animal
    ball(fur,0,0,0,1.9,1.61,1.57)
    ball(milk,0,-.285,-.43,1.57,.83,.75)
    for i in [-1,1]:
        ball(milk,i*.43,-.26,-.49,.78,.59,.57,i*18)
        ball(ink,i*.356,.01,-.739,.194,.285,.104,0,0,-i*20)
        ball(ivory,i*.356-.022,.067,-.792,.069,.08,.042)
        ball(pink,i*.57,-.195,-.718,.21,.105,.07)
        ball(ink,i*.076,-.35,-.798,.18,.055,.046,i*23)
        ball(ink,i*.38,.264,-.675,.24,.066,.064,-i*9)
        if animal=='nori':
            for j in range(2): box(milk,i*.79,-.23+j*.13,-.55,.36,.034,.045,i*(j*25-12))
    ball(ink,0,-.22,-.841,.236,.162,.127)
    # Retro race goggles pushed up on the brow
    ball(ink,0,.396,0,1.79,.31,1.45)
    for i in [-1,1]:
        ball(gold,i*.339,.47,-.544,.72,.47,.29,i*7,14)
        ball('244267',i*.339,.47,-.602,.594,.354,.26,i*7,14)
        ball(blue,i*.339-.072,.514,-.722,.29,.088,.04,18)
    part=animal+'Ears'
    for i in [-1,1]:
        if animal in ['mochi','saki']:
            h=.64 if animal=='mochi' else 1.28
            ball(fur,i*.61,h*.26,0,.57,h,.44,-i*17)
            ball(pink,i*.61,h*.26,-.13,.365,h*.74,.22,-i*17)
        else:
            cone(fur,i*.656,.202,0,.89,.98,.69,-i*22)
            cone('8c3854',i*.672,.22,-.145,.557,.7,.52,-i*22)
            if animal=='kibo': cone(ink,i*.803,.56,0,.3,.33,.26,-i*22)

# A single glTF primitive per moving part. Red is the livery mask.
def linear(ch):
    v=int(ch,16)/255
    return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4
for name,recipe in parts.items():
    mesh=bpy.data.meshes.new(name)
    vertices=[]; faces=[]; colors=[]; normals=[]
    for kind,c,x,y,z,w,h,d,rz,rx,ry in recipe:
        bm=bmesh.new()
        if kind=='ball':
            bmesh.ops.create_uvsphere(bm,u_segments=14,v_segments=9,radius=.5)
        elif kind=='box':
            bmesh.ops.create_cube(bm,size=1)
        else:
            bmesh.ops.create_cone(bm,cap_ends=True,cap_tris=False,segments=18,radius1=.5,
                radius2=.5 if kind=='cyl' else .055,depth=1)
        bmesh.ops.scale(bm,vec=Vector((w,d,h)),verts=bm.verts[:])
        if kind in ['box','cyl']:
            bmesh.ops.bevel(bm,geom=bm.edges[:],offset=min(w,h,d)*.21,segments=2,affect='EDGES')
        mat=Euler([math.radians(a) for a in (rx,-rz,ry)],'XZY').to_matrix()
        bmesh.ops.rotate(bm,cent=Vector((0,0,0)),matrix=mat,verts=bm.verts[:])
        bm.normal_update()
        bm.verts.index_update()
        base=len(vertices)
        for v in bm.verts:
            vertices.append(v.co+Vector((x,-z,y)))
            normals.append(v.normal.copy())
            colors.append(tuple(linear(c[i:i+2]) for i in (0,2,4))+(1,))
        faces.extend([[v.index+base for v in f.verts] for f in bm.faces])
        bm.free()
    mesh.from_pydata(vertices,[],faces)
    mesh.shade_smooth()
    mesh.normals_split_custom_set_from_vertices(normals)
    color=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    for i,v in enumerate(colors): color.data[i].color=v
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
bpy.ops.export_scene.gltf(filepath=str(root/'public/turbokart/pepper.glb'),export_format='GLB',
    export_materials='NONE',export_vertex_color='ACTIVE',export_all_vertex_colors=True,
    export_normals=True,export_yup=True)
with (root/'src/games/turbokart/assets.js').open('w') as f:
    f.write('// Generated by scripts/turbokart/kart.py for synchronous, DOM-free export.\nexport const parts = {\n')
    for key,rows in parts.items():
        f.write('  '+key+': [\n')
        for row in rows:
            f.write('    '+json.dumps([round(x,5) if isinstance(x,float) else x for x in row])+',\n')
        f.write('  ],\n')
    f.write('};\n')
