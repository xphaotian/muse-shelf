document.querySelectorAll('.practice').forEach(panel=>{
 const fields=[...panel.querySelectorAll('input')];
 panel.addEventListener('input',()=>{
   const lines=fields.filter(el=>el.value.trim()).map(el=>el.previousElementSibling.textContent+' · '+el.value.trim());
   panel.querySelector('output').textContent=lines.length?lines.join('　/　'):'试填看看，只在本页显示，不会保存。';
 });
});
