const paths={search:'M21 21l-5-5M18 10.4a7.6 7.6 0 1 1-15.2 0 7.6 7.6 0 1 1 15.2 0',compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M16.5 7.5l-3 6-6 3 3-6z',books:'M4 4v16M8 4v16M12 4v16M16 5l4 15',mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3',next:'M9 5l7 7-7 7',prev:'M15 5l-7 7 7 7',go:'M3 12h17m-6-6 6 6-6 6',up:'M5 19 19 5M5 5h14v14',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',list:'M4 5h1M4 12h1M4 19h1M9 5h12M9 12h12M9 19h12',mix:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-3.5M14 9c1-1.5 2-3 4-3h3m-3-3 3 3-3 3',x:'M6 6l12 12M6 18 18 6',star:'M12 2v20M2 12h20M5 5l14 14M5 19 19 5',folder:'M2 6a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',tag:'M3 3h9l9 9-9 9-9-9zM7 7h.1',back:'M21 12H4m6 6-6-6 6-6',sound:'M3 10v4M7 6v12M12 2v20M17 5v14M21 10v4'};
const icon=(s,w=18)=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${paths[s]}"/></svg>`;
Object.assign(paths,{
 sun:'M8 12a4 4 0 1 1 8 0 4 4 0 0 1-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
 moon:'M21 13A9 9 0 1 1 11 3 7.3 7.3 0 0 0 21 13Z',
 focus:'M8 3H3v5M16 3h5v5M3 16v5h5m8 0h5v-5',
 book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 order:'M3 5h11M3 11h8M3 17h5M17 5v15m-4-4 4 4 4-4',
 top:'M5 15l7-7 7 7',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2'
});
let featured=[];
const artwork=['ridge','orbit','dawn','tide','arch','grove','layers','field','signal'];
function poster(id){
 const samples=['IDEA_001','IDEA_002','IDEA_003','CODE_001','CODE_002','MODEL_001','MODEL_002','WRITE_001','FORM_001','LAB_001'];
 if(samples.includes(id))return artwork[samples.indexOf(id)%artwork.length];
 const n=[...id].reduce((v,ch)=>(v*31+ch.charCodeAt(0))>>>0,0);
 return artwork[n%artwork.length];
}
const root='/';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const two=x=>String(x).padStart(2,'0');
const imageFile=f=>/\.(jpe?g|webp|png|gif|avif)$/i.test(f);
const urlFor=f=>'/asset?f='+encodeURIComponent(f);
const setting=(key,fallback)=>{try{return JSON.parse(localStorage.getItem('muse-'+key))??fallback}catch{return fallback}};
function save(key,v){try{localStorage.setItem('muse-'+key,JSON.stringify(v))}catch{}}
function cover(r){return r.images[0]?urlFor(r.images[0]):'art/'+r.art+'.webp'}
function star(){return '<img class="spark" src="mark.svg" alt="">'}
