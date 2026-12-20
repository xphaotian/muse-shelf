// A separate worker lets the reader stop expensive or broken legacy files.
self.onmessage=async ({data:{file,ext}})=>{
  try {
    const data=await file.arrayBuffer();
    const bytes=new Uint8Array(data);
    if(bytes[0]===0xd0 && bytes[1]===0xcf){
      if (ext!=='doc') throw Error('encrypted Word document');
      const legacy=await import('../vendor/books/word-classic.js');
      self.postMessage({kind:'doc',body:await legacy.body(data)});
    }else if(bytes[0]===0x50 && bytes[1]===0x4b){
      const {default:mammoth}=await import('../vendor/books/word-modern.js');
      const result=await mammoth.convertToHtml({arrayBuffer:data},{
        includeEmbeddedStyleMap:false,externalFileAccess:false,
        styleMap:[1,2,3,4,5,6].flatMap(n=>[
          "p[style-name='标题 "+n+"'] => h"+n+":fresh",
          "p[style-name='标题"+n+"'] => h"+n+":fresh"
        ])
      });
      self.postMessage({kind:'docx',body:result.value});
    }else throw Error('Word format');
  } catch (error){self.postMessage({message:String(error.message)});}
};
