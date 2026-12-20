// Developer tool. No build or package manager is needed at runtime.
// Pass a working folder containing node_modules and a pinned foliate-js checkout.
const fs = require('node:fs'), path = require('node:path');
const work = path.resolve(process.argv[2] || __dirname);
const modules = path.join(work, 'node_modules');
const esbuild = require(path.join(modules, 'esbuild'));
const out = path.join(__dirname, '../../vendor/books');
const read = p => fs.readFileSync(p, 'utf8');
const write = (p, bytes) => fs.writeFileSync(path.join(out, p), bytes);
const foliate = path.join(work, 'foliate-js');
const pin = '78914aef4466eb960965702401634c2cb348e9b1';
if (require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{cwd:foliate,encoding:'utf8'}).trim() !== pin)
    throw Error('Expected foliate-js at '+pin);
fs.mkdirSync(out,{recursive:true});
const packages = new Set(['@zip.js/zip.js','fflate','pdfjs-dist']);
async function bundle(name, source, plugins=[]) {
    const result = await esbuild.build({
        absWorkingDir:work, stdin:{contents:source, resolveDir:work},
        platform:'browser', bundle:true, format:'esm', minify:true, target:'chrome110',
        alias:{stream:'readable-stream'}, plugins, metafile:true,
        inject:name.startsWith('word')?[path.join(__dirname,'globals.mjs')]:[],
        nodePaths:[modules], outfile:path.join(out,name+'.js')
    });
    for (const key of Object.keys(result.metafile.inputs)) {
        const match=key.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/);
        if(match) packages.add(match[1]);
    }
}
async function main(){
    // Local Chromium/WebView2 can handle events without scripted book frames.
    await bundle('foliate', "export {makeBook} from './foliate-js/view.js'", [{
        name:'offline-ebook',setup(build) {
            build.onLoad({filter:/[\\/]foliate-js[\\/][^\\/]+\.js$/},({path:p})=>{
                let code = read(p).replaceAll('allow-same-origin allow-scripts','allow-same-origin')
                    .replace("await import('./pdf.js')","{makePDF(){throw Error('Use PDF.js directly')}}")
                    .replace("await import('./vendor/zip.js')","await import('@zip.js/zip.js')")
                    .replace("await import('./vendor/fflate.js')","await import('fflate')")
                    .replace('const { compression } = palmdoc',"if(palmdoc.encryption)throw Error('Encrypted MOBI'); const { compression } = palmdoc")
                    .replace('const map = new Map(entries.map', "if(entries.length>50000||entries.some(e=>e.uncompressedSize>134217728))throw Error('Archive too large'); const map = new Map(entries.map")
                    .replace('// replace hrefs in XML processing instructions', "doc.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv]').forEach(el=>el.remove())")
                    .replace("name.endsWith(ext)","name.toLowerCase().endsWith(ext)")
                    .replace("entry.filename.endsWith('.fb2')","entry.filename.toLowerCase().endsWith('.fb2')");
                return {contents:code,loader:'js'};
            });
        }
    }]);
    await bundle('word-classic', "import Extractor from 'word-extractor/lib/word-ole-extractor';"+
        "import Reader from 'word-extractor/lib/buffer-reader';"+
        "export async function body(data){return (await new Extractor().extract(new Reader(Buffer.from(data)))).getBody()}");
    await bundle('word-modern', "import mammoth from 'mammoth'; export default mammoth");
    const pdf = path.join(modules,'pdfjs-dist');
    for (const name of ['pdf','pdf.worker']) write(name+'.js',fs.readFileSync(path.join(pdf,'legacy/build',name+'.min.mjs')));
    const pdfCSS=read(path.join(pdf,'web/pdf_viewer.css'));
    write('pdf-text.css','/* PDF.js, Apache-2.0. Text selection only; see NOTICES.txt. */\n'+
        pdfCSS.slice(pdfCSS.indexOf('.textLayer {'),pdfCSS.indexOf('  .highlight {',pdfCSS.indexOf('.textLayer {')))+'}\n');
    for(const dir of ['cmaps','standard_fonts','wasm','iccs']) {
        fs.mkdirSync(path.join(out,dir),{recursive:true});
        for(const f of fs.readdirSync(path.join(pdf,dir))){
            if(!/^LICENSE|[.](bcmap|pfb|wasm|icc)$/.test(f)||/liberation|quickjs/i.test(f)) continue;
            const source=path.join(pdf,dir,f);
            if(f.startsWith('LICENSE'))write(path.join(dir,f),read(source).replace(/\r\n/g,'\n').replace(/[ \t]+$/gm,'').trimEnd()+'\n');
            else fs.copyFileSync(source,path.join(out,dir,f));
        }
    }
    const notices=['foliate-js '+pin+' (Chromium sandbox, local dependencies, case handling and PDF dispatch adapted)\n'+read(path.join(foliate,'LICENSE'))];
    for (const name of [...packages].sort()){
        const dir = path.join(modules,name);
        const pkg=JSON.parse(read(path.join(dir,'package.json')));
        const file=fs.readdirSync(dir).find(f=>/^licen[sc]e(\..+)?$/i.test(f));
        if(!file) throw Error('Check license of '+name);
        notices.push(name+' '+pkg.version+'\n'+read(path.join(dir,file)));
    }
    write('NOTICES.txt',notices.join('\n\n------\n\n').replace(/\r\n/g,'\n').replace(/[ \t]+$/gm,'').trim()+'\n');
    console.log('Reader libraries:',[...packages]);
}
main().catch(error=>{console.error(error);process.exitCode=1});
