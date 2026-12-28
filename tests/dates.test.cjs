'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root=path.join(__dirname,'..','IwaraDate');
const {iwaraRecord, indexHistory} = require(path.join(root,'history.js'));
const id='Xx1234Xx1234xx';
const endTime='2026-12-18T12:00:00.000Z';
const download = {id:29,url:'https://cdn.iwara.tv/item',state:'complete',filename:'C:\\Downloads\\标题['+id+'].mp4',endTime};

test('匹配文件末尾的 ID，忽略标题内括号、画质和重名后缀',()=>{
  for(const suffix of ['',' [Source]',' [360]',' (1)',' [540p] (11)']){
    const filename='【测试】标题[SomeFakeID]['+id+']'+suffix+'.MP4';
    assert.equal(iwaraRecord({...download,filename}).id,id);
  }
  assert.equal(iwaraRecord({...download,filename:'A[short6].mkv'}).id,'short6');
});
test('拒绝其他站点、非视频、未完成、隐私模式及无完成时间的记录',()=>{
  for(const patch of [{url:'https://iwara.tv.invalid.net/file'},{filename:'A['+id+'].json'},
    {state:'interrupted'},{state:'in_progress'},{incognito:true},{endTime:''},{endTime:'x'}]){
    assert.equal(iwaraRecord({...download,...patch}),null);
  }
});
test('移动和重复下载后保留最近一次完成时间，ID 区分大小写',()=>{
  const later='2026-12-19T18:00:00.000Z';
  const data=indexHistory([{...download,endTime:later,exists:false},download,
    {...download,filename:download.filename.toLowerCase()}]);
  assert.equal(data.count,3); assert.equal(data.latest.size,2);
  assert.equal(data.latest.get(id),Date.parse(later));
});
function cardEnv() {
  let callback, refresh, cards=[], fetches=0, enabled=true;
  const doc={
    hidden:false,documentElement:{},
    createElement(){return {dataset:{},style:{setProperty(){}},setAttribute(k,v){this[k]=v},classList:{toggle(){}},offsetWidth:112,
      remove(){this.parent.label=null}}},
    querySelectorAll(){return cards},addEventListener(){}
  };
  const chrome={runtime:{
    onMessage:{addListener(fn){refresh=fn}},
    async sendMessage(msg){fetches++;return {dates:enabled&&msg.ids.includes(id)?[[id,Date.parse(endTime)]]:[]}}
  }};
  const context={chrome,document:doc,window:{addEventListener(){}},requestAnimationFrame:f=>setImmediate(f),
    MutationObserver:class{constructor(cb){callback=cb}observe(){}},
    ResizeObserver:class{observe(){}unobserve(){}},getComputedStyle:()=>({position:'relative'})};
  function card(ident){
    const c={nodeType:1,clientWidth:245,pathname:'/video/'+ident+'/example',matches:()=>true,
      removeAttribute(){},querySelector(){return this.label},appendChild(n){n.parent=this;this.label=n}};
    cards.push(c);return c;
  }
  const known=card(id), other=card('abcdefgh');
  vm.runInNewContext(fs.readFileSync(path.join(root,'cards.js'),'utf8'),context);
  const frame=()=>new Promise(resolve=>setImmediate(()=>setImmediate(()=>setImmediate(resolve))));
  return {known,other,frame,card,added(c){callback([{type:'childList',addedNodes:[c],removedNodes:[],target:c}])},
    change(c){callback([{type:'attributes',target:c}])},clear(){enabled=false;refresh({type:'refresh'})},fetches:()=>fetches};
}
test('缩略图按日期显示、动态加载、复用和删除记录',async()=>{
  const page=cardEnv();await page.frame();
  const date=new Date(endTime);
  const text='已在'+(date.getMonth()+1)+'月'+date.getDate()+'日下载过';
  assert.equal(page.known.label.textContent,text);
  assert.equal(page.other.label,undefined);
  const copy=page.card(id);page.added(copy);await page.frame();
  assert.equal(copy.label.textContent,text);assert.equal(page.fetches(),1);
  copy.pathname='/video/abcdefgh';page.change(copy);await page.frame();
  assert.equal(copy.label,null);
  page.clear();await page.frame();assert.equal(page.known.label,null);
});
test('下载完成时，在休眠后仍能通知已打开页面，且只返回页面询问的日期',async()=>{
  const events={}; const on=key=>({addListener(fn){events[key]=fn}});
  let rows=[download], calls=0, signals=0;
  const chrome={downloads:{onErased:on('erase'),onChanged:on('change'),async search(query){
    calls++;
    if(query.id) return rows.filter(r=>r.id===query.id);
    assert.equal(query.limit,0);
    return rows.filter(r=>new RegExp(query.urlRegex).test(r.url)&&new RegExp(query.filenameRegex).test(r.filename));
  }},runtime:{id:'test',onMessage:on('message')},tabs:{async query(){return [{id:34}]},async sendMessage(n,msg){
    assert.equal(n,34);assert.equal(msg.type,'refresh');signals++}}};
  const ctx=vm.createContext({chrome,URL,clearTimeout,setTimeout});
  ctx.importScripts=fn=>vm.runInContext(fs.readFileSync(path.join(root,fn),'utf8'),ctx);
  vm.runInContext(fs.readFileSync(path.join(root,'background.js'),'utf8'),ctx);
  const query=msg=>new Promise(send=>events.message(msg,{id:'test'},send));
  assert.equal((await query({type:'dates',ids:['absent']})).dates.length,0);
  assert.equal((await query({type:'dates',ids:[id]})).dates[0][1],Date.parse(endTime));
  assert.equal(calls,1);
  events.change({state:{current:'interrupted'},id:4});assert.equal(calls,1);
  rows.push({...download,id:4,endTime:'2026-12-20T11:09:00Z'});
  events.change({state:{current:'complete'},id:4});
  await new Promise(resolve=>setTimeout(resolve,320));
  assert.equal(signals,1);
  assert.equal((await query({type:'stats'})).count,2);
  rows=[];events.erase(4);assert.equal((await query({type:'stats'})).count,0);
});
