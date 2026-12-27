const paths={search:'M21 21l-5-5M18 10.4a7.6 7.6 0 1 1-15.2 0 7.6 7.6 0 1 1 15.2 0',compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M16.5 7.5l-3 6-6 3 3-6z',books:'M4 4v16M8 4v16M12 4v16M16 5l4 15',mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',next:'M9 5l7 7-7 7',prev:'M15 5l-7 7 7 7',go:'M3 12h17m-6-6 6 6-6 6',up:'M5 19 19 5M5 5h14v14',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',list:'M4 5h1M4 12h1M4 19h1M9 5h12M9 12h12M9 19h12',mix:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-3.5M14 9c1-1.5 2-3 4-3h3m-3-3 3 3-3 3',x:'M6 6l12 12M6 18 18 6',star:'M12 2v20M2 12h20M5 5l14 14M5 19 19 5',folder:'M2 6a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',tag:'M3 3h9l9 9-9 9-9-9zM7 7h.1',back:'M21 12H4m6 6-6-6 6-6',sound:'M3 10v4M7 6v12M12 2v20M17 5v14M21 10v4'};
const icon=(s,w=18)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${paths[s]}"/></svg>`;
Object.assign(paths,{
 sun:'M8 12a4 4 0 1 1 8 0 4 4 0 0 1-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
 moon:'M21 13A9 9 0 1 1 11 3 7.3 7.3 0 0 0 21 13Z',
 focus:'M8 3H3v5M16 3h5v5M3 16v5h5m8 0h5v-5',
 book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 file:'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
 order:'M3 5h11M3 11h8M3 17h5M17 5v15m-4-4 4 4 4-4',
 top:'M5 15l7-7 7 7',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'
});
let featured=[];
const root='/';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const two=x=>String(x).padStart(2,'0');
const imageFile=f=>/\.(jpe?g|webp|png|gif|avif)$/i.test(f);
const urlFor=f=>'/asset?f='+encodeURIComponent(f);
const setting=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('muse-'+key))??fallback}catch{return fallback}};
function save(key,v){try{localStorage.setItem('muse-'+key,JSON.stringify(v))}catch{}}
function originalCover(r){return r.images[0]?urlFor(r.images[0]):''}
function star(){return '<img class="spark" src="mark.svg" alt="">'}


// Shared rounded line icons for desktop and smaller controls.
Object.assign(paths,{
 refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
 books:'M3 4h5v16H3zM3 8h5m3-4v16M14 5l4-1 4 15-4 1zM16 11l3-1',
 folder:'M2 8V6a2 2 0 0 1 2-2h5l2.4 2.5H20a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2ZM2 10h20',
 compare:'M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M12 3v18M6 11h3m6 1h3m-1.5-1.5v3',
 plus:'M5 12h14M12 5v14',
 pin:'M8 4h8M9 4v5l-3 4v2h12v-2l-3-4V4m-3 11v6',
 grid:'M4 3h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM15 3h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1V4q0-1 1-1ZM4 14h5q1 0 1 1v5q0 1-1 1H4q-1 0-1-1v-5q0-1 1-1ZM15 14h5q1 0 1 1v5q0 1-1 1h-5q-1 0-1-1v-5q0-1 1-1Z'
});
