"""Structured drawing primitives. Only trusted geometry creates markup."""
import math
from html import escape
from unicodedata import east_asian_width
from muse import check, text
from pictograms import PATHS

INK='var(--ink)'
ACC='var(--a)'
MUT='var(--mut)'
SOFT='var(--wash)'
FADE='var(--line)'
BG='var(--bg)'
ALT='var(--second)'
MID='var(--mid)'
NONE='none'


def labels(b,lo,hi,length=8):
    a=b['items']
    check(isinstance(a,list) and lo<=len(a)<=hi,f'需要 {lo}–{hi} 个短标签')
    return [text(v,length) for v in a]


def line(x,y,X,Y,c=INK,w=2,dash=''):
    return f'<line x1="{x:g}" y1="{y:g}" x2="{X:g}" y2="{Y:g}" stroke="{c}" stroke-width="{w}" stroke-dasharray="{dash or NONE}"/>'


def path(d,c=INK,w=2,f=NONE):
    return f'<path d="{d}" stroke="{c}" stroke-width="{w}" fill="{f}"/>'


def dot(x,y,r,c=INK,s=NONE,w=2):
    return f'<circle cx="{x:g}" cy="{y:g}" r="{r:g}" fill="{c}" stroke="{s}" stroke-width="{w}"/>'


def box(x,y,w,h,f=BG,s=FADE,r=10,sw=1.6):
    return f'<rect x="{x:g}" y="{y:g}" width="{w:g}" height="{h:g}" rx="{r}" fill="{f}" stroke="{s}" stroke-width="{sw}"/>'


def width(s):return sum(1 if east_asian_width(v) in 'WFA' else .66 if v.isupper() else .56 for v in s)


def label(x,y,s,limit=150,c=INK,size=20,bold=600):
    s=text(s,40);units=width(s)
    check(units*14<=limit+1,f'图内标签太长，请缩短：{s}')
    size=min(size,limit/(units+.10))
    return f'<text x="{x:g}" y="{y:g}" dy=".34em" fill="{c}" font-size="{size:.2f}" font-weight="{bold}" text-anchor="middle">{escape(s)}</text>'


def icon(k,x,y,size=34,c=ACC):
    check(k in PATHS,'未知图标 '+str(k))
    return f'<g transform="translate({x-size/2:g} {y-size/2:g}) scale({size/24:g})">'+path(PATHS[k],c,1.65)+'</g>'


def arrow(x,y,X,Y,c=ACC,w=2.5):
    ang=math.atan2(Y-y,X-x)
    def wing(a):return f'{X-9*math.cos(ang+a):g} {Y-9*math.sin(ang+a):g}'
    return line(x,y,X,Y,c,w)+path(f'M{wing(.55)} L{X:g} {Y:g} {wing(-.55)}',c,w)


def frame(b,p,h,desc=''):
    caption=b.get('caption','');alt=b['title']+'。'+desc
    cap=f'<figcaption>{escape(text(caption,68))}</figcaption>' if caption else ''
    return (f'<figure class="diagram {b["type"]}"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 {h}" role="img" aria-label="{escape(alt)}">'
            +p+'</svg>'+cap+'</figure>')


def balance(b):
    side=b['heavier'];check(side in ('left','right','equal'),'heavier 选 left/right/equal')
    a=[b['left'],b['right']]
    check(all(isinstance(o,dict) for o in a),'天平的 left 和 right 都要填 label、description')
    notes=[o.get('outcome') for o in a]
    check(all(notes) or not any(notes),'天平两端的 outcome 请成对填写')
    tilt={'left':-34,'right':34,'equal':0}[side]
    p=line(270,120,270,270,MUT,9)+path('M241 279 L260 250 H280 L299 279Z',NONE,0,INK)+box(198,274,144,10,INK,NONE,5)
    p+=line(108,120-tilt,432,120+tilt,INK,8)+dot(270,120,11,BG,INK,4)+dot(270,120,4,ACC)
    for j,(x,y) in enumerate([(108,120-tilt),(432,120+tilt)]):
        heavy=side==('left','right')[j];c=ACC if heavy else MUT
        p+=label(x,y-61,a[j]['label'],198,ACC if heavy else INK,22,700)+label(x,y-33,a[j]['description'],186,MUT,17,400)
        p+=path(f'M{x-51} {y+78}L{x} {y}L{x+51} {y+78}',c,2)+dot(x,y,5,INK)
        p+=path(f'M{x-60} {y+78} h120 q-10 25 -60 25 t-60 -25Z',c,2.6,SOFT if heavy else BG)
        for n in range(3 if heavy else 1):
            dx=[-33,1,-16][n] if heavy else -16
            p+=box(x+dx,y-23*(1+int(n==2))+77,32,21,c,NONE,4)
        if all(notes):p+=label(x,315,notes[j],204,c,17,500)
    return frame(b,p,340 if all(notes) else 300,'，'.join(o['label']+'，'+o['description']+'，'+o.get('outcome','') for o in a)+('，两边相当' if tilt==0 else '，更重的一端是'+a[int(tilt>0)]['label']))


def hub(b):
    a=labels(b,2,8,10);center=b['center'];n=(len(a)+1)//2;h=n*80+84;cy=h/2+16
    p=f'<rect x="8" y="7" width="524" height="{h-14}" rx="18" fill="none" stroke="{MUT}" stroke-opacity=".72" stroke-width="1.7" stroke-dasharray="7 8"/>'
    p+=label(270,36,b.get('boundary','系统边界'),480,MUT,18,500);nodes=''
    for i,s in enumerate(a):
        count=n if i%2==0 else len(a)//2
        x=106 if i%2==0 else 434;y=cy+80*(i//2-(count-1)/2)
        p+=line(270,cy,x,y,MID,2.2)
        nodes+=box(x-78,y-22,156,44,SOFT)+label(x,y,s,140,INK,19,500)
    p+=nodes+box(210,cy-26,120,52,INK,NONE,12)+label(270,cy,center,106,BG,21,700)
    return frame(b,p,h,b.get('boundary','系统边界')+'。'+center+'与'+'、'.join(a)+'相连')


def curve(b):
    a=b['items'];check(3<=len(a)<=7 and all(isinstance(x,list) and len(x)==3 for x in a),'curve 需要 3–7 个 [阶段,说明,示意高度]')
    focus=b.get('highlight');check(focus is None or (type(focus)==int and 1<=focus<=len(a)),'highlight 从 1 开始')
    step=530/len(a);p=line(8,220,532,220,MID);points=[];desc=[]
    for i,(name,sub,v) in enumerate(a):
        check(type(v)==int and 0<=v<=5,'高度仅为0–5级示意，不是实测数值');check(width(text(name,10))<=step/14 and width(text(sub,10))<=step/14,'曲线标签过长，请压短或用 caption 补充')
        x=5+(i+.5)*step;y=200-v*32;points.append((x,y));desc.append(text(name)+'，'+text(sub)+('（重点）' if i+1==focus else '')+('，上行' if i and v>a[i-1][2] else '，下行' if i and v<a[i-1][2] else ''))
        p+=line(x,225,x,y,MID,1.3,'3 5')+label(x,249,name,step-5,ACC if i+1==focus else INK,20,700)+label(x,276,sub,step-5,MUT,17,400)
    x,y=points[0];d=f'M{x} {y}'
    for X,Y in points[1:]:
        m=(x+X)/2;d+=f'C{m} {y} {m} {Y} {X} {Y}';x,y=X,Y
    p+=path(d+f'L{x} 220H{points[0][0]}Z',NONE,0,SOFT)+path(d,INK,2.6)
    for i,(x,y) in enumerate(points):
        if i+1==focus:p+=dot(x,y,14,BG,ACC,2.6)+dot(x,y,7,ACC)
        else:p+=dot(x,y,6,INK,BG,2)
    p+=label(270,315,'阶段示意 · 非实测数据',460,MUT,16,400)
    return frame(b,p,335,'阶段示意，非实测数据。'+'；'.join(desc))


def actor(x,y,c,direction):
    hand=1 if direction=='right' else -1
    p=path('M-30 46Q-31 14 -13 13H13Q31 14 30 46Z',NONE,0,c)
    p+=path('M-8 13L0 25L8 13Z',NONE,0,BG)+dot(0,-7,17,BG,INK,2.5)
    p+=path('M-18 -9Q-19 -27 -2 -27Q16 -27 18 -13L7 -18Q-3 -7 -18 -9Z',INK,1.8,INK)+dot(7,-6,1.6)+path('M7 2q4 2 7 -1',INK,1.5)
    return f'<g transform="translate({x} {y}) scale({hand} 1)">{p}</g>'


def story(b):
    a=labels(b,2,6,11);who=b['people'];check(isinstance(who,list) and len(who)==2,'people 需要两个人物名')
    p=box(91,9,358,180,SOFT,MID,18)+line(91,41,449,41,MID)
    for j,c in enumerate([ACC,ALT,MID]):p+=dot(111+15*j,25,4,c)
    p+=icon(b.get('icon','office'),419,25,20,MUT)+path('M270 43V187',FADE,1.4)
    p+=actor(180,142,ACC,'right')+actor(360,142,ALT,'left')
    p+=path('M204 53H336Q348 53 348 65V85Q348 97 336 97H229L204 109L211 97H204Q192 97 192 85V65Q192 53 204 53Z',INK,1.8,BG)+label(270,75,b['speech'],136,INK,18)
    p+=label(180,211,who[0],158,MUT,18,500)+label(360,211,who[1],158,MUT,18,500)
    prev=None
    for i,s in enumerate(a):
        j=i//2;x=135 if i%2==0 else 405;y=274+92*j;focus=i==len(a)-1
        if prev:
            u,v=prev
            if v==y:
                sign=1 if x>u else -1;p+=arrow(u+115*sign,y,x-116*sign,y)
            else:p+=path(f'M{u} {v+27}V{v+46}H{x}V{y-38}',ACC,2.5)+arrow(x,y-40,x,y-29)
        p+=box(x-110,y-26,220,52,SOFT if focus else BG,ACC if focus else MID,12,2)
        p+=dot(x-85,y,15,ACC if focus else INK)+label(x-85,y,str(i+1),21,BG,17)+label(x+16,y,s,162,ACC if focus else INK,18)
        prev=x,y
    return frame(b,p,y+39,'、'.join(who)+'。'+b['speech']+'。'+'，然后'.join(a))


def metaphor(b):
    k=b['type'];a=labels(b,2,2,12);p='';h=280
    if k=='iceberg':
        p=box(8,106,524,164,SOFT,NONE,8)+path('M52 106L95 67L128 15L180 63L213 106L171 201L105 254L64 170Z',ALT,2,BG)
        p+=path('M52 106L125 80L128 15L155 85L213 106L163 134L105 254L119 139Z',NONE,0,MID)
        p+=line(0,106,540,106,ALT)+line(149,64,269,64,MUT,1.4,'5 4')+line(150,180,269,180,MUT,1.4,'5 4')
        for i,y in enumerate([60,177]):p+=label(391,y-17,['水面上','水面下'][i],200,MUT,16)+label(391,y+15,a[i],225,ACC if i else INK,21)
    elif k=='lever':
        p=path('M148 239L197 150L246 239Z',INK,2,SOFT)+line(36,183,501,73,INK,8)+dot(197,145,9,ACC,BG)
        p+=box(49,109,44,62,ACC,NONE,6)+arrow(456,20,456,63)+arrow(43,156,43,84,ALT)
        p+=label(405,142,a[0],237,ACC)+label(112,59,a[1],218)+line(53,240,487,240,MID)
    elif k=='bridge':
        p=box(10,184,145,80,SOFT,NONE)+box(385,184,145,80,SOFT,NONE)+path('M80 182Q270 -43 460 182',ACC,6)+line(60,183,480,183,INK,7)
        for x in range(118,453,38):p+=line(x,181,x,70+112*((x-270)/190)**2,MUT)
        p+=label(270,32,b['via'],360,ACC,22)
        for x,v in zip([84,456],a):p+=label(x,222,v,140)
    elif k=='reservoir':
        p=path('M162 66V243H378V66',INK,5)+path('M165 139Q221 118 270 139T375 139V240H165Z',NONE,0,SOFT)+path('M165 139Q221 118 270 139T375 139',ALT,3)
        p+=arrow(34,84,227,84,ALT,4)+arrow(315,203,510,203,ACC,4)+label(126,49,a[0],227,ALT)+label(426,166,a[1],203,ACC)+label(270,184,b['center'],162)
    elif k=='venn':
        p=dot(187,138,126,SOFT,ACC)+dot(353,138,126,NONE,ALT)+path('M270 43A126 126 0 0 1 270 233A126 126 0 0 1 270 43',NONE,0,MID)
        p+=label(147,138,a[0],144)+label(393,138,a[1],144)+label(270,138,b['shared'],76,INK,18,700)
    elif k=='bottleneck':
        p=path('M16 48H153C225 48 208 123 254 123H286C332 123 315 48 387 48H524M16 226H153C225 226 208 151 254 151H286C332 151 315 226 387 226H524',INK,3)
        for j in range(3):p+=arrow(44,92+45*j,160,92+45*j,ALT)
        p+=arrow(225,137,315,137)+arrow(374,137,488,137)+line(270,56,270,112,ACC,2,'4 4')+label(270,30,b['limit'],207,ACC)
        p+=label(106,254,a[0],200)+label(434,254,a[1],200)
    elif k=='gears':
        for i,(x,y,r) in enumerate([(203,138,85),(342,138,48)]):
            c=[INK,ACC][i]
            for j in range(12):
                q=math.pi*(j+i*.5)/6;dx=math.cos(q);dy=math.sin(q);p+=line(x+(r-6)*dx,y+(r-6)*dy,x+(r+8)*dx,y+(r+8)*dy,c,12)
            p+=dot(x,y,r,BG,c,9)+dot(x,y,r*.40,SOFT,c,3)+dot(x,y,7,c)
        p+=label(177,258,a[0],184)+label(375,258,a[1],184,ACC)
    extra='，'.join(b[q] for q in ['limit','shared','center','via'] if q in b)
    return frame(b,p,h,'，'.join(a)+('，'+extra if extra else ''))


def layers(b):
    k=b['type'];a=labels(b,3,5,10);n=len(a);h=64*n+24;p=''
    if k in ('pyramid','funnel'):
        for i,v in enumerate(a):
            j=i if k=='pyramid' else n-1-i;y=12+64*i;delta=176/n
            r=86+delta*j;R=r+delta
            if k=='funnel':r,R=R,r
            p+=path(f'M{270-r} {y}H{270+r}L{270+R} {y+58}H{270-R}Z',FADE,1,INK if i==n-1 else SOFT)+label(270,y+29,v,166+delta*j*2,BG if i==n-1 else INK)
    elif k=='stairs':
        w=514/n
        for i,v in enumerate(a):
            x=13+w*i;y=h-64*(i+1)+9
            p+=box(x+2,y,w-4,h-y-8,ACC if i==n-1 else SOFT,FADE,5)+label(x+w/2,y+23,v,w-10,BG if i==n-1 else INK)
    elif k in ('target','rings'):
        h=326
        for i,v in enumerate(a):
            r=(n-i)*148/n;c=ACC if i==n-1 else MUT;y=40+240*i/(n-1)
            if k=='target':p+=dot(164,162,r,ACC if i==n-1 else (SOFT if i%2 else BG),c,1.8)
            else:p+=box(164-r,162-r,2*r,2*r,ACC if i==n-1 else SOFT,c,10)
            x=164+r-72/n;p+=path(f'M{x} 162L323 {y}H350',c,1.5)+dot(x,162,4,BG,c)+label(441,y,v,174,c)
    elif k=='tree':
        h=76*n+10;p=box(10,h/2-32,158,64,INK,NONE)+label(89,h/2,b['center'],145,BG)
        p+=line(168,h/2,237,h/2,MUT)+line(237,43,237,h-43,MUT)
        for i,v in enumerate(a):
            y=43+i*76;p+=line(237,y,304,y,MUT)+dot(237,y,4,ACC)+box(304,y-24,220,48,SOFT)+label(414,y,v,201)
    elif k=='flywheel':
        h=360;nodes=[]
        for i,v in enumerate(a):
            q=2*math.pi*i/n-math.pi/2;nodes.append((270+179*math.cos(q),180+139*math.sin(q)))
        for (x,y),(X,Y) in zip(nodes,nodes[1:]+nodes[:1]):
            f=max(abs(X-x)/78,abs(Y-y)/28);p+=arrow(x,y,X-(X-x)/f,Y-(Y-y)/f,MUT,2.5)
        for (x,y),v in zip(nodes,a):p+=box(x-72,y-23,144,46,SOFT,MID,23)+label(x,y,v,131)
        p+=label(270,180,b['center'],156,ACC,21,700)
    elif k=='bucket':
        h=300;weak=b['weak'];check(type(weak)==int and 1<=weak<=n,'weak 从1开始');w=430/n
        for i,v in enumerate(a):
            y=148 if i+1==weak else 32;x=55+i*w
            p+=box(x+1,y,w-2,228-y,SOFT if y==32 else ACC,FADE,5)+label(x+w/2,260,v,w-4,ACC if y==148 else INK,18)
        p+=line(16,148,524,148,ACC,2,'6 5')+icon('water',55+(weak-.5)*w,117,32)
    return frame(b,p,h,(b['center']+'，' if 'center' in b else '')+'，'.join(a)+('，短板是'+a[weak-1] if k=='bucket' else ''))


def relation(b):
    k=b['type'];p=''
    if k=='matrix':
        a=labels(b,4,4,12);h=366;focus=b.get('highlight')
        check(focus is None or type(focus)==int and 1<=focus<=4,'矩阵 highlight 从1到4')
        for j,s in enumerate(a):
            x=158+234*(j%2);y=97+(j//2)*140
            p+=box(x-111,y-64,222,128,SOFT if j+1==focus else BG,FADE,6)+label(x,y,s,200,ACC if j+1==focus else INK)
        p+=arrow(29,311,29,20,MUT)+arrow(29,311,522,311,MUT)+label(112,16,b['y'],152,MUT,17)+label(427,340,b['x'],198,MUT,17)
    elif k=='roadmap':
        a=labels(b,3,6,10);h=75*len(a)+8;markers=''
        for i,v in enumerate(a):
            y=42+75*i;x=270+(-1)**i*40
            if i:p+=path(f'M{540-x} {y-75} C{540-x} {y-38} {x} {y-38} {x} {y}',MID,7)
            markers+=dot(x,y,19,ACC if i==len(a)-1 else INK)+label(x,y,str(i+1),25,BG,17)+label(105 if i%2==0 else 435,y,v,186)
        p+=markers
    elif k=='network':
        a=labels(b,3,6,7);h=356;nodes=[]
        for i,v in enumerate(a):
            q=i*math.tau/len(a)-math.pi/2;nodes.append((270+180*math.cos(q),178+139*math.sin(q)))
        edges=b['edges'];seen=set();check(isinstance(edges,list) and 1<=len(edges)<=14,'edges 连线数 1–14')
        for edge in edges:
            check(isinstance(edge,list) and len(edge)==2,'每条连接写 [起点,终点]');u,v=edge
            check(all(type(j)==int and 1<=j<=len(a) for j in (u,v)) and u!=v,'网络编号从1开始，不可自连')
            pair=tuple(sorted(edge));check(pair not in seen,'无向连线重复');seen.add(pair)
            p+=line(*nodes[u-1],*nodes[v-1],MID,2.8)
        for (x,y),v in zip(nodes,a):p+=box(x-72,y-23,144,46,SOFT,MID,23)+label(x,y,v,130)
    elif k=='lanes':
        a=b['items'];h=72*len(a)+68;check(2<=len(a)<=5 and isinstance(b['people'],list) and len(b['people'])==2,'两条泳道，每步同一行')
        for i,v in enumerate(b['people']):p+=label(133+i*274,28,v,235,[INK,ACC][i],22)
        for j,row in enumerate(a):
            check(isinstance(row,list) and len(row)==2,'每步两项');y=88+72*j
            for i,v in enumerate(row):
                x=133+i*274
                if j:p+=arrow(x,y-48,x,y-26,MUT)
                p+=box(x-123,y-23,246,46,SOFT if i else BG)+label(x,y,v,228)
        a=[v for row in a for v in row]
    elif k=='converge':
        a=labels(b,2,4,9);h=len(a)*74+14
        for i,v in enumerate(a):
            y=44+74*i;p+=box(10,y-24,196,48,SOFT)+label(108,y,v,176)+path(f'M206 {y} C255 {y} 260 {h/2} 308 {h/2}',MUT)
        p+=arrow(308,h/2,347,h/2)+box(352,h/2-35,182,70,INK,NONE)+label(443,h/2,b['center'],166,BG)
    alt='，'.join(a)
    if k=='network':alt='；'.join(a[u-1]+'连接'+a[v-1] for u,v in edges)
    if k=='matrix':alt='横轴'+b['x']+'，纵轴'+b['y']+'。按左上、右上、左下、右下顺序：'+alt
    if k=='lanes':alt=' / '.join(b['people'])+'。'+alt
    return frame(b,p,h,b.get('center','')+'。'+alt)


def visual_flow(b):
    a=b['items'];check(2<=len(a)<=5 and all(isinstance(item,list) and len(item)==2 for item in a),'图标流程需要2–5步，每步写 [图标,短标签]');p='';w=530/len(a)
    for i,(k,v) in enumerate(a):
        x=5+w*(i+.5);c=ACC if i==len(a)-1 else INK
        if i:p+=arrow(x-w+43,62,x-43,62,MUT)
        p+=dot(x,62,30,SOFT,FADE)+icon(k,x,62,35,c)+label(x,127,v,w-7,c,18)
    return frame(b,p,155,'，'.join(v for _,v in a))


def custom(b):
    # This is a small drawing language. No user-supplied tags, CSS, paths or URLs.
    shapes=b['shapes'];check(isinstance(shapes,list) and 2<=len(shapes)<=40,'shapes 需要 2–40 行')
    paints={'ink':INK,'accent':ACC,'soft':SOFT,'muted':MUT,'second':ALT,'paper':BG,'line':MID}
    p='';alt=[]
    for sh in shapes:
        check(isinstance(sh,list) and len(sh)==5,'每行写 [类型,x,y,内容,色名]')
        op,x,y,v,paint=sh;check(paint in paints,'未知色名');c=paints[paint]
        def num(a,b):return type(a)==int and 0<=a<=b
        check(num(x,540) and num(y,320),'坐标超出画布')
        if op in ('arrow','line','box'):
            check(isinstance(v,list) and len(v)==2,'终点写 [x,y]');X,Y=v;check(num(X,540) and num(Y,320),'终点超出范围')
            if op=='arrow':check(math.hypot(X-x,Y-y)>=12 and 6<=X<=534 and 6<=Y<=314,'箭头过短或太靠边')
            if op=='box':
                check(X>x and Y>y,'矩形两角顺序不对');p+=box(x,y,X-x,Y-y,c)
            else:p+=(arrow if op=='arrow' else line)(x,y,X,Y,c)
        elif op in ('icon','circle'):
            r=22 if op=='icon' else v;check(num(r,150) and 0<r<=min(x,540-x,y,320-y),'圆或图标越界')
            p+=icon(v,x,y,40,c) if op=='icon' else dot(x,y,r,c)
        elif op=='text':
            check(14<=y<=306,'文字超出范围');p+=label(x,y,v,min(2*x,1080-2*x),c,19);alt.append(v)
        else:raise ValueError('支持 text、icon、circle、box、line、arrow')
    check(alt,'请为图形添加文字说明');return frame(b,p,320,'，'.join(alt))


def sourced(n,unit,src):
    import re
    if type(n) not in (int,float) or not 0<=n<=1e24 or not math.isfinite(n):return False
    token=re.escape(str(n))
    if isinstance(n,float) and n.is_integer():token=str(int(n))+r'(?:\.0+)?'
    suffix=r'\s*[%％]' if unit in ('%','％') else r'(?!\s*[%％])'
    return bool(re.search(r'(?<![\d.\-−])(?<!\d,)'+token+r'(?!\d|[.,]\d)'+suffix,src))


def data_plot(b,src):
    k=b['type'];a=b['items'];unit=text(b['unit'],8).replace('％','%');basis=text(b['basis'],68)
    check(2<=len(a)<=6,'请给 2–6 组数据')
    vs=[];names=[]
    for v in a:
        check(isinstance(v,list) and len(v)==2,'每个数据项写 [名称,数字]')
        name,n=v;names.append(text(name,10));vs.append(n)
        check(sourced(n,unit,src),'每个数都需要非负、完整、连续的原文依据')
    check(len(set(names))==len(names),'数据项名称不能重复');check(max(vs)>0,'不可全为零');p='';m=100 if unit=='%' and max(vs)<=100 else max(vs);n=len(a);w=522/n
    if k in ('portion','donut'):
        check(unit=='%' and all(0<=v<=100 for v in vs) and abs(sum(vs)-100)<.00001,'占比图仅接受原文给出的完整百分比，总计100%')
        colors=[ACC,ALT,INK,MUT,MID,FADE];x=0;h=340
        for i,(v,name) in enumerate(zip(vs,names)):
            c=colors[i];y=50+46*i
            if k=='portion':
                p+=box(10+x*5.2,12,v*5.2,29,c,NONE,0);y+=24;xl=27
            else:
                p+=f'<circle cx="133" cy="168" r="91" pathLength="100" fill="none" stroke="{c}" stroke-width="30" stroke-linecap="butt" stroke-dasharray="{v} {100-v}" stroke-dashoffset="{-x}" transform="rotate(-90 133 168)"/>';xl=273
            p+=dot(xl,y,7,c)+label(xl+84,y,name,140)+label(480,y,str(v)+'%',94);x+=v
        if k=='donut':p+=label(133,168,'100%',130,INK,27)
        else:h=60+n*46
    else:
        h=308;w=484/n;pts=[];mark='';p+=line(38,237,520,237,MID)
        for j,(name,v) in enumerate(a):
            x=38+(484/n)*(j+.5);y=237-181*v/m;pts.append((x,y));c=ACC if v==max(vs) else MUT
            if k=='columns':p+=box(x-w*.28,y,w*.56,237-y,c,NONE,3)
            else:mark+=dot(x,y,6,c,BG)
            mark+=label(x,268,name,w-6)+label(x,y-22,str(v)+unit,w-4,c,18)
        if k!='columns':
            d='M'+' L'.join(f'{x:g} {y:g}' for x,y in pts)
            if k=='area':p+=path(d+f'V237H{pts[0][0]}Z',NONE,0,SOFT)
            p+=path(d,ACC,3)
        p+=mark
    return frame({**b,'caption':basis},p,h,'，'.join(f'{k} {v}{unit}' for k,v in a))

DRAW={'balance':balance,'hub':hub,'curve':curve,'story':story,'iconflow':visual_flow,'canvas':custom}
for fn,kinds in ((metaphor,'iceberg lever bridge reservoir venn bottleneck gears'),
                 (layers,'pyramid funnel stairs target rings tree flywheel bucket'),
                 (relation,'matrix roadmap network lanes converge')):
    DRAW.update({k:fn for k in kinds.split()})
PLOTS={'columns','donut','portion','line','area'}
TYPES=set(DRAW)|PLOTS


def draw(b,src):
    check(isinstance(b,dict) and isinstance(b.get('type'),str) and b['type'] in TYPES,'请从图形目录选 type')
    text(b.get('title'),36)
    check(isinstance(b.get('items',[]),list),'items 需数组')
    try:
        if b['type'] in PLOTS:return data_plot(b,src)
        return DRAW[b['type']](b)
    except KeyError as exc:raise ValueError(f'{b["type"]} 缺少字段 {exc}') from None
    except (TypeError,IndexError) as exc:raise ValueError(f'{b["type"]} 数据结构不符，查看图形示例') from exc
