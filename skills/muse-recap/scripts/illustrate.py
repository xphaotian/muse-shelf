"""Original offline chapter illustrations. No source markup is accepted."""
from muse import check
from math import cos, sin, tau

# palette tokens: k ink, p paper, a accent, b secondary, m muted, w wash
def picture(name):
    check(name in SCENES,'art 请选择 '+', '.join(SCENES))
    parts=[]
    color=lambda x:'none' if x=='-' else f'var(--{x})'
    def shape(d,f='-',s='k',w=3,opacity=1):
        parts.append(f'<path d="{d}" fill="{color(f)}" stroke="{color(s)}" stroke-width="{w}" opacity="{opacity}"/>')
    def disc(x,y,r,f='-',s='k',w=3,opacity=1):
        parts.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color(f)}" stroke="{color(s)}" stroke-width="{w}" opacity="{opacity}"/>')
    def start(t):parts.append(f'<g transform="{t}">')
    def end():parts.append('</g>')
    def glint(x,y,r=14,c='a'):
        start(f'translate({x} {y}) scale({r/12})')
        shape('M0 -15 Q1 0 12 0 Q1 1 0 15 Q-1 1 -12 0 Q-1 -1 0 -15',c,'-')
        end()
    def note(x,y,r,fg,cv=False):
        start(f'translate({x} {y}) rotate({r})')
        shape('M-103 -123H64L103 -84V123H-103Z',fg)
        shape('M64 -123V-84H103Z','w')
        if cv:
            disc(-43,-58,32,'w')
            disc(-43,-66,10,'k','-')
            shape('M-62 -37Q-58 -56 -43 -54Q-28 -55 -24 -37Q-42 -23 -62 -37','k','-')
            shape('M7 -66h37M7 -49h62','-','k',6)
        else:shape('M-70 -67H34M-70 -43H5','-','k',7)
        for j,l in enumerate([68,33,69,50,2]):
            y=j*19-4
            shape(f'M-68 {y}H{l}','-','k',3,.8)
        end()
    def pencil():
        start('translate(452 210) rotate(34)')
        shape('M-13 -127H13V83L0 115L-13 83Z','a')
        shape('M-13 83H13L0 115Z','p')
        shape('M-5 103H5L0 115Z','k')
        shape('M-13 -103H13V-91H-13Z','p')
        shape('M-5 -85V73','-','p',3)
        end()
    def hills():
        for j in range(3):
            for i in range(4):
                x=62+j*230+i*30;y=122-36*j+6*i
                shape(f'M{x} {y}q5 -6 11 1q7 -7 14 -6','-','k',2,.7)
    if name in ('order','file','book'):
        disc(324,177,150,'w','-')
        shape('M84 294Q175 278 320 292T581 280','-','k',2,.45)
        if name=='order':
            note(275,171,-14,'b')
            note(335,167,7,'p',True)
            start('translate(391 237) rotate(-13)')
            disc(0,0,46,'p','a',5);disc(0,0,38,'-','a',1.6)
            shape('M-20 -1L-5 15L20 -15','-','a',8);end()
            pencil()
            for i in range(3):
                y=285-13*i
                shape(f'M117 {y}v11c0 13 75 13 75 0v-11','b')
                shape(f'M117 {y}a37.5 10 0 1 0 75 0a37.5 10 0 1 0 -75 0','p')
            shape('M130 217l-14 -19m27 14l-3 -27m16 30l11 -18','-','a',4)
        elif name=='file':
            shape('M134 285L114 85Q112 73 125 73H243L274 101H494V285Z','b')
            note(321,159,4,'p')
            shape('M134 285L176 147H551L511 286Z','a')
            shape('M198 171h86v29h-94Z','p')
            start('translate(375 197) rotate(-8)')
            shape('M-24 -4V-27A24 24 0 1 1 24 -27V-4','-','k',13)
            shape('M-24 -4V-27A24 24 0 1 1 24 -27V-4','-','p',6)
            shape('M-43 -6H43V61H-43Z','p');disc(0,19,8,'k')
            shape('M0 22v16','-','k',7);end()
            shape('M447 172l15 -21m-2 30l26 -6','-','p',4)
        else:
            shape('M82 102Q187 63 319 119Q418 65 552 99L582 284Q411 253 320 303Q207 261 59 284Z','b')
            shape('M104 62Q217 39 319 110Q418 48 537 63L566 258Q447 227 320 289Q201 226 79 257Z','p')
            shape('M319 110V289M141 107Q244 99 286 141M137 132Q240 123 287 166M130 157Q233 148 283 190M125 182Q228 173 278 215')
            shape('M368 119Q424 92 490 100M369 146Q424 118 494 126')
            shape('M386 84L400 206L424 177L449 191L428 70Z','a');pencil()
        glint(91,110,18);glint(540,53,24,'b');glint(577,76,9)
    elif name=='moon':
        for i in range(34):
            x=(i*117+37)%630;y=(i*49+11)%176
            if (x-427)**2+(y-88)**2>66**2:disc(x,y,(i%4)*.48+.65,'k','-',0,.6)
        for radius,op in [(106,.045),(83,.085),(64,.14),(50,1)]:disc(427,88,radius,'a','-',0,op)
        shape('M0 206L98 125L173 176L294 102L381 180L485 160L566 116L640 155V215H0Z','b','-',0,.38)
        shape('M0 156Q121 181 179 206Q269 180 354 206Q520 207 640 148V215H0Z','b','-',0,.78)
        shape('M0 215H640','-','k',1.6,.75)
        for i in range(17):
            x=424+sin(i*3)*12;w=52-2*i+cos(i*4)*19
            shape(f'M{x-w} {222+i*6}h{w*2}','-','a',2+(i%2),.92-i*.037)
        for j in range(15):
            x=(j*89+30)%580;y=225+j*7
            if abs(x-400)>60:shape(f'M{x} {y}h{28+j}','-','k',1.4,.32)
        shape('M102 259Q202 279 316 256L281 281H136Z','p','k',3)
        shape('M190 265Q192 225 209 223Q223 219 237 256L252 267Z','a','p',3)
        disc(208,212,10,'k','p');shape('M222 237L249 251L266 248M249 222L292 294','-','k',4)
        shape('M146 289h132m-115 9h60','-','k',2,.6)
        glint(162,85,8,'k');glint(518,50,9,'a')
    elif name=='peak':
        disc(378,128,99,'b','-');hills()
        shape('M14 285L176 111L295 262L510 122L630 285Z','w','k',2)
        shape('M113 285L365 57L558 285Z','p')
        shape('M365 57L318 175L392 158L318 286H558Z','k')
        shape('M265 148L365 57L437 143L393 127L368 153L351 123L312 162L307 132Z','p')
        shape('M365 58V8L420 24L365 38Z','a')
        shape('M65 301Q318 272 293 242T218 216T305 169','-','a',6)
        disc(70,300,10,'a');glint(531,65,22);glint(100,175,10)
    elif name=='signal':
        for r in (138,103,74):disc(320,169,r,'w' if r==138 else '-','b',2,.65)
        for i in range(8):
            q=tau*i/8;x=320+204*cos(q);y=169+140*sin(q)
            shape(f'M320 169L{x} {y}','-','k',2)
            disc(x,y,15,'p');disc(x,y,7,'b' if i%2 else 'a','-')
        shape('M195 169Q320 38 445 169Q320 300 195 169Z','p')
        disc(320,169,55,'a');disc(320,169,26,'k');disc(334,156,9,'p','-')
        glint(532,75,17);glint(104,244,13)
    elif name=='talk':
        shape('M97 53H373Q404 53 404 84V165Q404 191 372 191H204L139 240L150 191H97Q65 191 65 157V87Q65 53 97 53Z','b')
        for x in [142,203,264]:disc(x,117,12,'p')
        shape('M309 146H536Q565 146 565 175V240Q565 266 533 266H493L504 312L432 266H309Q277 266 277 233V175Q277 146 309 146Z','p')
        shape('M364 203H478M364 227H429','-','k',7)
        shape('M442 125L478 80M469 136L517 121M420 112L431 57','-','a',7)
        glint(128,293,21);glint(206,250,9,'b')
    elif name=='garden':
        disc(298,158,137,'w','-')
        for i in range(5):
            start(f'translate(322 294) rotate({(i-2)*29})')
            h=[170,229,259,206,146][i]
            shape(f'M0 0Q-27 -90 0 {-h}','-','k',3)
            for y in range(60,h-12,49):
                shape(f'M-10 {-y}q-65 -10 -58 -58q62 3 58 58Z','b')
                shape(f'M-8 {-y-12}q65 -10 59 -58q-62 3 -59 58Z','p')
            disc(0,-h,14,'a');end()
        shape('M222 268H422L403 322H240Z','p');shape('M222 286H416')
        glint(132,76);glint(494,58,22)
    return f'<svg class="art" viewBox="0 0 640 340" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">{"".join(parts)}</svg>'

SCENES=('order','file','book','moon','peak','signal','talk','garden')
