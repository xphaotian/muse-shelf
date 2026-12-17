// Loaded only when a reader starts editing. Marked supplies the same GFM
// tokens as the reader. Unchanged blocks keep their original Markdown bytes.
import {
  Schema, EditorState, EditorView, TextSelection, Selection,
  nodes, marks, orderedList, bulletList, listItem, keymap, baseKeymap, chainCommands,
  toggleMark, setBlockType, wrapIn, lift, wrapInList, liftListItem, splitListItem, sinkListItem,
  exitCode, history, closeHistory, undo, redo, undoDepth, redoDepth,
  MarkdownSerializer, defaultMarkdownSerializer as md
} from './vendor/prosemirror.min.js';

const palette = {color:'color', highlight:'background-color', size:'font-size'};
const safeLink = href => /^https?:\/\//i.test(href || '');
const okStyle = /^(?:(?:color|background-color):#[a-fA-F0-9]{6}|font-size:(?:1[02468]|2[0248]|3[26]|40)px)$/;
const def = value => ({default:value});
const map = (arr, cb) => Array.from({length:arr.childCount}, (_,i)=>cb(arr.child(i),i));
const styleMark = prop => ({
  attrs:{value:{}},
  parseDOM:[{tag:'span[data-ink]', getAttrs(dom) {
    const style = dom.dataset.ink;
    return okStyle.test(style) && style.startsWith(prop+':') ? {value:style.split(':')[1]} : false;
  }}],
  toDOM(mark) {
    const style = prop+':'+mark.attrs.value;
    return ['span',okStyle.test(style)?{style,'data-ink':style}:{},0];
  }
});
const opaque = inline => ({
  inline, group:inline?'inline':'block', atom:true, selectable:true,
  attrs:{raw:{}, label:{}},
  toDOM: node=>[inline?'span':'div',{class:'mde-opaque',contenteditable:'false',title:'此部分按原件保留'},node.attrs.label]
});
const specs = {
  ...nodes,
  code_block:{...nodes.code_block,attrs:{params:def('')}},
  image:{...nodes.image,attrs:{raw:{},alt:def(''),local:def('')},parseDOM:[],draggable:false,
    toDOM:({attrs:a})=>a.local ? ['img',{src:urlFor(a.local), alt:a.alt, loading:'lazy'}] :
      ['span',{class:'mde-attachment',title:'保留原始图片地址'},'▧  '+(a.alt || '图片')]},
  soft_break:{group:'inline',inline:true,selectable:false,toDOM:()=>['br',{'data-soft':'1'}],parseDOM:[{tag:'br[data-soft]',priority:60}]},
  ordered_list:{...orderedList,content:'list_item+',group:'block',attrs:{order:def(1),tight:def(true)}},
  bullet_list:{...bulletList,content:'list_item+',group:'block',attrs:{bullet:def('-'),tight:def(true)}},
  list_item:{...listItem,content:'paragraph block*',attrs:{checked:def(null)},
    parseDOM:[{tag:'li',getAttrs:el=>({checked:el.hasAttribute('data-task')?el.dataset.task==='true':null})}],
    toDOM:({attrs})=>attrs.checked==null ? ['li',0] :
      ['li',{'data-task':String(attrs.checked)},
        ['input',{type:'checkbox',checked:attrs.checked?'checked':null,contenteditable:'false','aria-label':'完成任务'}],
        ['div',0]]},
  table:{group:'block',content:'row+',isolating:true,parseDOM:[{tag:'table'}],toDOM:()=>['table',['tbody',0]]},
  row:{content:'cell+',parseDOM:[{tag:'tr'}],toDOM:()=>['tr',0]},
  cell:{content:'inline*',isolating:true,attrs:{head:def(false),align:def(null)},
    parseDOM:[{tag:'td'},{tag:'th',attrs:{head:true}}],
    toDOM:({attrs})=>[attrs.head?'th':'td',attrs.align?{align:attrs.align}:{},0]},
  columns:{group:'block',content:'column{2,3}',isolating:true,
    parseDOM:[{tag:'div[data-archive-columns]'}],
    toDOM:node=>['div',{'data-archive-columns':String(node.childCount)},0]},
  column:{content:'block+',isolating:true,parseDOM:[{tag:'div[data-column]'}],toDOM:()=>['div',{'data-column':''},0]},
  original:opaque(false), fragment:opaque(true)
};
for (const spec of Object.values(specs))
  if (spec.group === 'block') spec.attrs = {...spec.attrs,origin:def(null)};
const schema = new Schema({
  nodes:specs,
  marks:{
    link:{...marks.link,parseDOM:[{tag:'a[href]',getAttrs:el=>{
      const href=el.getAttribute('href');
      return safeLink(href)?{href,title:el.title||null}:false;
    }}],toDOM:({attrs:a})=>['a',{href:safeLink(a.href)?a.href:null,title:a.title || a.href},0]},
    // Keep spans outside emphasis. Otherwise Markdown needs extra spaces
    // around the opening/closing asterisks in the middle of a Chinese word.
    highlight:styleMark(palette.highlight),color:styleMark(palette.color),size:styleMark(palette.size),
    strong:marks.strong,em:marks.em,
    strike:{parseDOM:[{tag:'s'},{tag:'del'},{tag:'strike'}],toDOM:()=>['s',0]},
    code:marks.code
  }
});
const N = schema.nodes, M = schema.marks;
const paragraph = text=>N.paragraph.create(null,text?schema.text(text):null);
const children = nodes=>nodes.length ? nodes : [paragraph()];
const toText = (() => {
  const decoder=document.createElement('textarea');
  return str=>str.includes('&') ? str.replace(/&(?:#\d+|#x[\da-f]+|[a-z][a-z0-9]+);/gi,
    entity=>{decoder.innerHTML=entity;return decoder.value;}) : str;
})();
const rawLabel = t=> t.type==='def' ? '引用定义' : /^<!--/.test(t.raw.trim()) ? '文档注释' : '保留的文档片段';

function parse(text, record) {
  const local = new Map((record.images || []).map(f=>[f.split('/').pop(),f]));
  const source = [];
  function inlines(tokens, base=[]) {
    const result=[], stack=[];
    let formats=base;
    const add = mark=>{formats=mark.addToSet(formats);};
    for (const t of tokens || []) {
      const type = ({strong:'strong',em:'em',del:'strike',link:'link'})[t.type];
      if (type) {
        const mark=M[type].create(type==='link'?{href:t.href,title:t.title}:null);
        result.push(...inlines(t.tokens,mark.addToSet(formats)));
      } else if (t.type==='image') {
        let name=t.href;
        try {name=decodeURIComponent(name);} catch {}
        const file=record.assets?.[t.href] || record.assets?.[name] || local.get(name.split('/').pop());
        result.push(N.image.create({raw:t.raw,alt:t.text,local:typeof file==='string'?file:''},null,formats));
      } else if (t.type==='codespan') {
        if (t.text) result.push(schema.text(t.text,M.code.create().addToSet(formats)));
      } else if (t.type==='br' || t.type==='html' && /^<br\s*\/?>$/i.test(t.raw)) {
        result.push(N.hard_break.create(null,null,formats));
      } else if (t.type==='html') {
        const css=t.raw.match(/^<span style="([^"]+)">$/)?.[1];
        if (okStyle.test(css)) {
          const [prop,value]=css.split(':');
          const name=Object.keys(palette).find(key=>palette[key]===prop);
          stack.push(formats); add(M[name].create({value:value.toLowerCase()}));
        } else if (t.raw==='</span>' && stack.length) formats=stack.pop();
        else result.push(N.fragment.create({raw:t.raw,label:rawLabel(t)},null,formats));
      } else if (t.type==='text' || t.type==='escape') {
        if (t.tokens) {result.push(...inlines(t.tokens,formats));continue;}
        const lines=(t.type==='escape'?t.text:toText(t.text)).split('\n');
        lines.forEach((line,i)=>{
          if (i) result.push(N.soft_break.create(null,null,formats));
          if (line) result.push(schema.text(line,formats));
        });
      } else if (t.type!=='checkbox') {
        result.push(N.fragment.create({raw:t.raw,label:rawLabel(t)},null,formats));
      }
    }
    return result;
  }

  function block(t) {
    switch(t.type) {
      case 'text': case 'paragraph': return N.paragraph.create(null,inlines(t.tokens || [{type:'text',text:t.text}]));
      case 'heading': return N.heading.create({level:t.depth},inlines(t.tokens));
      case 'hr': return N.horizontal_rule.create();
      case 'blockquote': return N.blockquote.create(null,children(blocks(t.tokens)));
      case 'code': return N.code_block.create({params:t.lang||''},t.text?schema.text(t.text):null);
      case 'list': {
        const items=t.items.map(item=>{
          const parts=blocks(item.tokens);
          if (parts[0]?.type!==N.paragraph) parts.unshift(paragraph());
          return N.list_item.create({checked:item.task?!!item.checked:null},parts);
        });
        return (t.ordered?N.ordered_list:N.bullet_list).create({order:t.start||1,tight:!t.loose,bullet:t.raw.trim()[0]},items);
      }
      case 'table': return N.table.create(null,[t.header,...t.rows].map((row,i)=>
        N.row.create(null,row.map((cell,j)=>N.cell.create({head:i===0,align:t.align[j]},inlines(cell.tokens))))));
      default: return N.original.create({raw:t.raw.replace(/\n+$/,''),label:rawLabel(t)});
    }
  }
  function columns(tokens,i) {
    const count=Number(tokens[i].raw.trim().match(/^<div data-archive-columns="([23])">$/)?.[1]);
    if (!count) return;
    const parts=[];
    let j=i+1;
    for (let n=0;n<count;n++) {
      if (tokens[j++]?.raw.trim()!=='<div>') return;
      const start=j;
      let depth=1;
      while (j<tokens.length) {
        const t=tokens[j++];
        if (t.type!=='html') continue;
        if (/^<div(?: data-archive-columns="[23]")?>$/.test(t.raw.trim())) depth++;
        if (t.raw.trim()==='</div>' && --depth===0) break;
      }
      if (depth) return;
      parts.push(N.column.create(null,children(blocks(tokens.slice(start,j-1)))));
    }
    if (tokens[j]?.raw.trim()==='</div>') return {last:j,node:N.columns.create(null,parts)};
  }
  let prefix=text.match(/^(?:---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$))?(?:(?:[ \t]*\n)|(?:<!--[\s\S]*?-->[ \t]*(?:\n|$)))*/)?.[0] || '';
  const body=text.slice(prefix.length);
  let gap='';
  function blocks(tokens,top=false) {
    const result=[];
    for (let i=0;i<tokens.length;i++) {
      const t=tokens[i];
      if (t.type==='checkbox') continue;
      if (t.type==='space') { if (top) gap+=t.raw; continue; }
      const group=t.type==='html'?columns(tokens,i):null;
      let node=group?.node || block(t);
      if (top) {
        const raw=group?tokens.slice(i,group.last+1).map(t=>t.raw).join(''):t.raw;
        const content=raw.replace(/(?:\n[ \t]*)+$/,'');
        node=node.type.create({...node.attrs,origin:source.length},node.content);
        if (!result.length) {prefix+=gap; gap='';}
        source.push({node,raw:content,before:gap});
        gap=raw.slice(content.length);
      }
      result.push(node);
      if (group) i=group.last;
    }
    return result;
  }
  const tokens=marked.lexer(body,{gfm:true});
  const doc=N.doc.create(null,children(blocks(tokens,true)));
  doc.check();
  if (prefix+source.map(b=>b.before+b.raw).join('')+gap!==text)
    throw new Error('原文含特殊排版，无法无损打开，文件未改动');
  // Cache by immutable node identity. Typing in a paragraph never rewrites
  // untouched neighbours, even if the original uses another Markdown style.
  const cache=new WeakMap();
  function stringify(next) {
    if (next.eq(doc)) return text;
    let out=prefix, last=null;
    next.forEach((node,_,i)=>{
      const original=source[node.attrs.origin];
      const keep=original && node.eq(original.node);
      if (i) {
        const adjacent=original && last && source[node.attrs.origin-1]===last;
        const before=adjacent ? original.before : '\n\n';
        // A single newline can join two paragraphs after a block conversion.
        out+=adjacent && (!keep || !last.node.eq(next.child(i-1))) && before.length<2 ? '\n\n' : before;
      }
      if (keep) out+=original.raw;
      else {
        if (!cache.has(node)) cache.set(node,serializeBlock(node));
        out+=cache.get(node);
      }
      last=original;
    });
    return out+gap;
  }
  return {doc,stringify};
}


const serializer = new MarkdownSerializer({
  ...md.nodes,
  bullet_list(state,node) {
    state.renderList(node,'  ',i=>{
      const task=node.child(i).attrs.checked;
      return node.attrs.bullet+' '+(task==null?'':task?'[x] ':'[ ] ');
    });
  },
  ordered_list(state,node) {
    const start=node.attrs.order;
    state.renderList(node,' '.repeat(String(start+node.childCount-1).length+2),i=>{
      const task=node.child(i).attrs.checked;
      return (start+i)+'. '+(task==null?'':task?'[x] ':'[ ] ');
    });
  },
  columns(state,node) {
    state.write('<div data-archive-columns="'+node.childCount+'">\n\n');
    node.forEach(col=>{
      state.write('<div>\n\n');
      state.renderContent(col);
      state.write('</div>\n\n');
    });
    state.write('</div>'); state.closeBlock(node);
  },
  table(state,node) {
    function line(cells) {return '| '+cells.join(' | ')+' |';}
    const rows=map(node,row=>line(map(row,cell=>serializeBlock(N.paragraph.create(null,cell.content))
      .replace(/\n/g,'<br>').replace(/(?<!\\)\|/g,'\\|'))));
    rows.splice(1,0,line(map(node.firstChild,c=>({left:':---',right:'---:',center:':---:'})[c.attrs.align]||'---')));
    state.text(rows.join('\n'),false); state.closeBlock(node);
  },
  original(state,node) {state.text(node.attrs.raw,false);state.closeBlock(node);},
  fragment(state,node) {state.write(node.attrs.raw);},
  image(state,node) {state.write(node.attrs.raw);},
  soft_break(state) {state.write('\n');},
  hard_break(state) {state.write('<br>');},
  text(state,node) {
    if (state.inAutolink) return state.text(node.text,false);
    // Literal angle brackets or entity-shaped text typed in the visual editor
    // must stay text, including when the reader allows selected inline styles.
    state.text(node.text.replace(/&(?=#\w+;|\w+;)/g,'&amp;').replace(/</g,'&lt;'));
  }
},{
  ...md.marks,
  link:{
    open:'[',
    close:(_,mark)=>{
      let href=mark.attrs.href.replace(/[\\()]/g,'\\$&');
      if (/\s/.test(href)) href='<'+href.replaceAll('>','%3E')+'>';
      return ']('+href+(mark.attrs.title?' "'+mark.attrs.title.replace(/["\\]/g,'\\$&')+'"':'')+')';
    }
  },
  strike:{open:'~~',close:'~~',expelEnclosingWhitespace:true},
  ...Object.fromEntries(Object.entries(palette).map(([key,prop])=>[key,{
    open:(_,mark)=>'<span style="'+prop+':'+mark.attrs.value+'">',close:'</span>'
  }]))
},{tightLists:true});
function serializeBlock(node) {return serializer.serialize(N.doc.create(null,node));}

function ancestor($pos, ...types) {
  for (let d=$pos.depth;d>0;d--)
    if (types.includes($pos.node(d).type)) return {node:$pos.node(d),pos:$pos.before(d),depth:d};
}
function listCommand(kind) {
  return (state,dispatch)=>{
    const {selection}=state, {$from}=selection;
    const type=kind==='number'?N.ordered_list:N.bullet_list;
    const found=ancestor($from,N.bullet_list,N.ordered_list);
    const task=kind==='task';
    const item=ancestor($from,N.list_item);
    if (found && found.node.type===type && task===(item?.node.attrs.checked!=null))
      return liftListItem(N.list_item)(state,dispatch);
    const markItems=tr=>{
      const list=ancestor(tr.selection.$from,N.bullet_list,N.ordered_list);
      if (list) list.node.forEach((li,offset)=>{
        if ((li.attrs.checked!=null)!==task)
          tr.setNodeMarkup(list.pos+1+offset,null,{checked:task?false:null});
      });
      dispatch(tr);
    };
    if (found) {markItems(state.tr.setNodeMarkup(found.pos,type));return true;}
    return wrapInList(type)(state,markItems);
  };
}
function tableMove(dir) {
  return (state,dispatch)=>{
    const {selection:{$from}}=state;
    const table=ancestor($from,N.table);
    if (!table) return false;
    const positions=[];
    table.node.descendants((n,p)=>{if(n.type===N.cell)positions.push(p+table.pos+2);});
    const index=positions.indexOf($from.start())+dir;
    if (index<0) return false;
    const tr=state.tr;
    if (index===positions.length) {
      const row=N.row.create(null,map(table.node.firstChild,cell=>N.cell.create({align:cell.attrs.align})));
      const pos=table.pos+table.node.nodeSize-1;
      tr.insert(pos,row);positions.push(pos+2);
    }
    dispatch(tr.setSelection(TextSelection.create(tr.doc,positions[index])).scrollIntoView());
    return true;
  };
}
function insertBlock(kind) {
  return (state,dispatch)=>{
    const {$from,$to}=state.selection;
    const row=(head,labels)=>N.row.create(null,labels.map(label=>N.cell.create({head},schema.text(label))));
    const tr=state.tr;
    let pos=$to.after(1), content, offset;
    if (kind==='columns') {
      // Keep all selected blocks and their inline formatting intact.
      const left=$from.before(1);
      const items=tr.doc.slice(left,pos).content;
      const first=N.column.create(null,items.cutByIndex(0,1));
      const second=N.column.create(null,items.childCount>1?items.cutByIndex(1,items.childCount):paragraph('右栏内容'));
      content=N.columns.create(null,[first,second]);
      offset=first.nodeSize+3;
      tr.replaceWith(left,pos,content); pos=left;
    } else if (kind==='table') {
      content=N.table.create(null,[row(true,['项目','说明']),row(false,['内容','内容'])]); offset=3;
      tr.insert(pos,content);
    } else {
      tr.insert(pos,[N.horizontal_rule.create(),paragraph()]); offset=2;
    }
    const end=pos+offset;
    const cursor=tr.doc.resolve(end);
    tr.setSelection(cursor.parent.inlineContent ?
      TextSelection.create(tr.doc,end,end+(kind==='table'?2:kind==='columns'&&cursor.parent.textContent==='右栏内容'?4:0)) :
      Selection.near(cursor));
    dispatch(tr.scrollIntoView());
    return true;
  };
}

const markNames={bold:'strong',italic:'em',strike:'strike',code:'code'};
function context(state) {
  const {$from}=state.selection;
  const found=ancestor($from,N.bullet_list,N.ordered_list);
  const item=ancestor($from,N.list_item);
  const mark=type=>type.isInSet(state.selection.empty ? state.storedMarks || $from.marks() :
    $from.nodeAfter?.marks || $from.marks());
  const here={heading:$from.parent.attrs.level||0,
    quote:!!ancestor($from,N.blockquote),fence:$from.parent.type===N.code_block,
    link:mark(M.link)?.attrs.href || ''};
  if (found) here[item?.node.attrs.checked!=null?'task':found.node.type===N.ordered_list?'number':'bullet']=true;
  for (const [key,name] of Object.entries(markNames)) here[key]=!!mark(M[name]);
  for (const name of Object.keys(palette)) here[name]=mark(M[name])?.attrs.value || '';
  return here;
}
function setMark(state,dispatch,type,attrs) {
  const {from,to,empty}=state.selection;
  const tr=state.tr, mark=attrs?type.create(attrs):null;
  if (empty) {
    if (type===M.link) {
      const $pos=state.selection.$from;
      const active=type.isInSet($pos.marks());
      if (active) {
        let a=from,b=from;
        $pos.parent.forEach((node,offset)=>{
          if (!active.isInSet(node.marks)) return;
          const start=$pos.start()+offset, end=start+node.nodeSize;
          if (start<=b && end>=a) {a=Math.min(start,a);b=Math.max(end,b);}
        });
        tr.removeMark(a,b,type);
        if (mark) tr.addMark(a,b,mark);
      } else if (mark) tr.replaceSelectionWith(schema.text(attrs.href,[mark]),false);
    } else if (mark) tr.addStoredMark(mark);
    else tr.removeStoredMark(type);
  } else {
    tr.removeMark(from,to,type);
    if (mark) tr.addMark(from,to,mark);
  }
  dispatch(tr);
}


export function createEditor(host, text, record, changed, selectionChanged) {
  let model=parse(text,record), value=text, locked=false, composing=false;
  let pending=false;
  const enter=(state,dispatch)=>{
    const task=ancestor(state.selection.$from,N.list_item)?.node.attrs.checked!=null;
    return splitListItem(N.list_item,task?{checked:false}:undefined)(state,dispatch);
  };
  const keys=keymap({
    Enter:enter,'Shift-Enter':chainCommands(exitCode,(state,dispatch)=>{
      dispatch(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView());return true;
    }),
    Tab:chainCommands(tableMove(1),sinkListItem(N.list_item)),
    'Shift-Tab':chainCommands(tableMove(-1),liftListItem(N.list_item)),
    'Mod-b':toggleMark(M.strong),'Mod-i':toggleMark(M.em),
    'Mod-z':undo,'Shift-Mod-z':redo,'Mod-y':redo
  });
  const state=()=>EditorState.create({doc:model.doc,plugins:[history(),keys,keymap(baseKeymap)]});
  function publish() {
    if (view.isDestroyed || composing || !pending) return;
    pending=false;
    value=model.stringify(view.state.doc);
    changed();
  }
  const view=new EditorView(host,{
    state:state(),editable:()=>!locked,
    attributes:{class:'mde-body',role:'textbox','aria-label':'编辑正文','aria-multiline':'true',spellcheck:'false',autocapitalize:'off'},
    dispatchTransaction(tr) {
      const next=view.state.apply(tr);
      if (tr.docChanged) pending=true;
      view.updateState(next);
      if (pending && !composing) publish();
      else if (!composing) selectionChanged();
    },
    handleDOMEvents:{
      compositionstart(){composing=true;return false;},
      compositionend(){composing=false;queueMicrotask(publish);return false;},
      mousedown(_,e) {
        if (e.target.matches('input[type=checkbox]')) {e.preventDefault();return true;}
        return false;
      },
      click(_,e) {
        if (e.target.closest('a')) {e.preventDefault();return true;}
        const item=e.target.closest('li[data-task]');
        if (!item || !e.target.matches('input[type=checkbox]') || locked) return false;
        const pos=view.posAtDOM(item,0)-1;
        if (view.state.doc.nodeAt(pos)?.type!==N.list_item) return false;
        view.dispatch(view.state.tr.setNodeMarkup(pos,null,{checked:item.dataset.task!=='true'}));
        return true;
      }
    },
    // Paste the clipboard's visible text, never untrusted browser HTML or
    // network image URLs. Internal rich text copies keep the supported marks.
    transformPastedHTML(html) {
      if (!html.includes('data-pm-slice')) return '';
      return MuseLib.purifier.sanitize(html,{
        ALLOW_DATA_ATTR:false,
        ALLOWED_TAGS:'p b strong s em del i a span h1 h2 h3 h4 h5 h6 br hr ol ul li pre code blockquote table tr th td tbody thead div'.split(' '),
        ALLOWED_ATTR:'data-ink data-task data-column data-archive-columns href title start'.split(' ')
      });
    },
    handlePaste(_,e,slice) {
      if (slice.size) return false;
      const content=e.clipboardData?.getData('text/plain');
      if (!content) return true;
      view.pasteText(content);
      return true;
    },
    handleDrop(_,e,slice,moved){return !moved && !!e.dataTransfer?.files?.length;},
    scrollMargin:28
  });
  function dispatch(tr) {view.dispatch(closeHistory(tr));}
  function format(action,arg) {
    if (locked || composing) return;
    const state=view.state;
    let cmd;
    if (markNames[action]) cmd=toggleMark(M[markNames[action]]);
    else if (action==='undo' || action==='redo') cmd=action==='undo'?undo:redo;
    else if (action==='link') {
      if (arg && !safeLink(arg)) return;
      setMark(state,dispatch,M.link,arg?{href:arg}:null);
    } else if (palette[action]) {
      const value=action==='size' && arg?arg+'px':arg;
      if (value && !okStyle.test(palette[action]+':'+value)) return;
      setMark(state,dispatch,M[action],value?{value}:null);
    } else if (action==='heading') cmd=Number(arg)?setBlockType(N.heading,{level:Number(arg)}):setBlockType(N.paragraph);
    else if (action==='fence') cmd=setBlockType(state.selection.$from.parent.type===N.code_block?N.paragraph:N.code_block);
    else if (action==='quote') cmd=ancestor(state.selection.$from,N.blockquote)?lift:wrapIn(N.blockquote);
    else if (['number','bullet','task'].includes(action)) cmd=listCommand(action);
    else if (['table','columns','rule'].includes(action) && state.selection.$from.depth && state.selection.$to.depth) cmd=insertBlock(action);
    if (cmd) cmd(state,dispatch,view);
    view.focus();
  }
  return {
    get value(){return value;},
    get composing(){return composing || view.composing;},
    get count(){return view.state.doc.textContent.length;},
    get context(){return context(view.state);},
    set readOnly(flag) {
      if (!view.isDestroyed && locked!==flag) {locked=flag;view.setProps({editable:()=>!locked});}
    },
    reset(text) {
      model=parse(text,record);value=text;pending=false;
      view.updateState(state());host.scrollTop=0;
    },
    focus:()=>view.focus(), destroy:()=>view.destroy(),format,
    controls(root) {
      root.querySelector('[data-action=undo]').disabled=!undoDepth(view.state);
      root.querySelector('[data-action=redo]').disabled=!redoDepth(view.state);
    }
  };
}
