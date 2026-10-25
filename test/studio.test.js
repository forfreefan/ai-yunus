import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {atomic,securePath,zip} from '../lib/storage.js';
import {status,validateSettings} from '../lib/model.js';
import {identityReply} from '../lib/chat.js';
import {buildConversationMessages,capConversationHistory,contextualSearchQuery,hasRecentWebContext,isSportsTimeFollowup,isWebSearchFollowup} from '../lib/chat-context.js';
import {fetchEspnSportsSchedule,fetchSportsSchedule,isDateQuestion,isSportsPredictionQuery,isSportsScheduleQuery,isSportsStatsQuery,isUnhelpfulSearchReply,needsWebSearch,parseBingSearchResults,parseSearchResults,prepareSearchQuery,summarizeSportsResults,summarizeSportsSchedule,summarizeSportsTimeResults,summarizeWebResults,webSearch} from '../lib/web-search.js';
const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
test('local model context stays small enough for memory-constrained devices',()=>{
 const settings=validateSettings({provider:'ollama',baseUrl:'http://127.0.0.1:11434',model:'qwen2.5:3b'});
 assert.equal(settings.context,8192);
 assert.equal(validateSettings({provider:'ollama',baseUrl:'http://ollama:11434',model:'qwen2.5:3b'},['ollama']).baseUrl,'http://ollama:11434');
 assert.throws(()=>validateSettings({provider:'ollama',baseUrl:'http://ollama:11434',model:'qwen2.5:3b'}),/local HTTP endpoint/);
 assert.equal(validateSettings({provider:'openai',baseUrl:'https://api.cloudflare.com/client/v4/accounts/test/ai/v1',model:'@cf/qwen/qwen3-30b-a3b-fp8'},[],['api.cloudflare.com']).baseUrl,'https://api.cloudflare.com/client/v4/accounts/test/ai/v1');
 assert.throws(()=>validateSettings({provider:'openai',baseUrl:'https://api.cloudflare.com/client/v4/accounts/test/ai/v1',model:'@cf/qwen/qwen3-30b-a3b-fp8'}),/explicitly allowed HTTPS endpoint/);
});
test('Cloudflare model status avoids unsupported model listing requests',async()=>{
 const result=await status({provider:'openai',baseUrl:'https://api.cloudflare.com/client/v4/accounts/test/ai/v1',model:'@cf/qwen/qwen3-30b-a3b-fp8'});
 assert.equal(result.connected,null);
 assert.match(result.error,/عند إرسال أول رسالة/);
});
test('web search parser decodes safe DuckDuckGo links and snippets',()=>{
 const html='<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fsports.example%2Fmatch&amp;rut=abc"><b>مباراة</b> اليوم &amp; النتائج</a><a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fsports.example%2Fmatch">تفاصيل المباراة &amp; موعدها</a><a class="result__a" href="javascript:alert(1)">رابط غير آمن</a>';
 assert.deepEqual(parseSearchResults(html),[{title:'مباراة اليوم & النتائج',url:'https://sports.example/match',snippet:'تفاصيل المباراة & موعدها'}]);
});
test('web search falls back to Bing when DuckDuckGo is unavailable',async()=>{
 const target='a1'+Buffer.from('https://sports.example/today').toString('base64'),html=`<li class="b_algo"><h2><a href="https://www.bing.com/ck/a?u=${encodeURIComponent(target)}&amp;ntb=1"><strong>مباريات</strong> اليوم</a></h2><p>مواعيد ونتائج المباريات اليوم</p></li>`;
 const result=parseBingSearchResults(html);
 assert.deepEqual(result,[{title:'مباريات اليوم',url:'https://sports.example/today',snippet:'مواعيد ونتائج المباريات اليوم'}]);
 const requests=[];
 const results=await webSearch('مباريات اليوم',async url=>{requests.push(url);if(url.startsWith('https://html.duckduckgo.com/'))throw Error('network unavailable');return {ok:true,status:200,text:async()=>html}});
 assert.equal(requests.length,2);
 assert.match(requests[1],/^https:\/\/www\.bing\.com\/search\?/);
 assert.deepEqual(results,result);
});
test('search intent adds local context to live-match queries without searching fixed dates',()=>{
 const result=prepareSearchQuery('وش مباريات اليوم؟',new Date('2026-10-16T00:00:00Z'));
 assert.equal(result,'مباريات اليوم كرة القدم 16 October 2026');
 assert.equal(needsWebSearch('وش مباريات اليوم؟'),true);
 assert.equal(needsWebSearch('ابحث لي عن آخر الأخبار'),true);
 assert.equal(needsWebSearch('وش آخر اخبار التقنية؟'),true);
 assert.equal(needsWebSearch('وش أخبار اليوم؟'),true);
 assert.equal(needsWebSearch('تعرف تطبيق Lammh؟'),true);
 assert.equal(needsWebSearch('قد سمعت عن شركة Acme؟'),true);
 assert.equal(needsWebSearch('وش هو تطبيق Lammh؟'),true);
 assert.equal(needsWebSearch('وش تطبيق Lammh؟'),true);
 assert.equal(needsWebSearch('وش الجديد في إصدارات بايثون؟'),true);
 assert.equal(needsWebSearch('من هو وزير الخارجية الحالي؟'),true);
 assert.equal(needsWebSearch('وش أسعار البيتكوين الآن؟'),true);
 assert.equal(needsWebSearch('اشرح لي مفهوم التضخم'),false);
 assert.equal(prepareSearchQuery('ابحث لي عن آخر الأخبار'),'آخر الأخبار');
 assert.equal(isUnhelpfulSearchReply('عذرًا، لا أعرف آخر الأخبار ولا أستطيع الوصول للمعلومات الحالية.'),true);
 assert.equal(isUnhelpfulSearchReply('أعتذر، لكنني لم أكن أعرف تطبيق "Lammh". هل يمكنك تقديم المزيد من التفاصيل؟'),true);
 assert.equal(isUnhelpfulSearchReply('لم أكن أعلم بآخر إصدار للتطبيق.'),true);
 assert.equal(isUnhelpfulSearchReply('ما عندي تفاصيل عن تطبيق Lammh.'),true);
 assert.equal(isUnhelpfulSearchReply('لست متأكدًا ما هو هذا التطبيق.'),true);
 assert.equal(isUnhelpfulSearchReply('ما عندي معلومة عن التحديثات الأخيرة.'),true);
 assert.equal(isUnhelpfulSearchReply("I don't know the latest update."),true);
 assert.equal(isUnhelpfulSearchReply('لقيت لك أبرز الأخبار اليوم.'),false);
 assert.match(summarizeWebResults([{title:'خبر اليوم',snippet:'أعلنت الجهة عن تحديث جديد.',url:'https://news.example'}]),/أعلنت الجهة عن تحديث جديد/);
 assert.equal(isDateQuestion('وش تاريخ اليوم؟'),true);
 assert.equal(needsWebSearch('وش تاريخ اليوم؟'),false);
 assert.equal(isSportsScheduleQuery('وش مباريات اليوم؟'),true);
 assert.equal(isSportsStatsQuery('أبي إحصائيات اللاعب مبابي'),true);
 assert.equal(isSportsStatsQuery('وش أرقام سالم الدوسري؟'),true);
 assert.equal(isSportsStatsQuery('كم هدف رونالدو؟'),true);
 assert.equal(isSportsStatsQuery('مستوى اللاعب هذا الموسم؟'),true);
 assert.equal(needsWebSearch('أبي إحصائيات مبابي'),true);
 assert.match(prepareSearchQuery('أبي إحصائيات مبابي'),/player statistics/);
 assert.equal(isSportsScheduleQuery('توقعك للمباراة؟'),false);
 assert.equal(isSportsPredictionQuery('توقعك للمباراة؟'),true);
 assert.equal(needsWebSearch('توقعك للمباراة؟'),false);
 assert.equal(needsWebSearch('وش نتيجة المباراة الآن؟'),true);
 const summary=summarizeSportsResults([{title:'مباريات اليوم',snippet:'مباريات الجمعة 16 أكتوبر 2026: أدنوك الظفرة-يونايتد وبني ياس-الوصل، روشن القادسية-أبها. جدول مباريات اليوم: الجولة 10-2026 اليوم 14، موعد اللقاء',url:'https://sports.example'}],'الجمعة 16 أكتوبر 2026');
 assert.match(summary,/الظفرة × يونايتد/);
 assert.match(summary,/بني ياس × الوصل/);
 assert.match(summary,/القادسية × أبها/);
 assert.doesNotMatch(summary,/10 × 2026|اليوم لحظة|صوت الأهلي/);
 assert.match(summarizeSportsTimeResults([{title:'جدول مباريات اليوم',snippet:'القادسية وأبها اليوم'}]),/ما ظهرت أوقات بداية المباريات/);
 assert.match(summarizeSportsTimeResults([{title:'الجدول',snippet:'تبدأ المباراة الساعة 8 مساءً'}]),/ما أقدر أربط كل وقت/);
 assert.doesNotMatch(summary,/مقتطفات|أدنوك|روشن/);
});
test('sports fixtures are filtered to the Riyadh calendar day and demo data is disabled',async()=>{
 const date=new Date('2026-10-23T12:00:00Z'),requested=[];
 const event=(id,startsAt)=>({id,date:startsAt,name:id,competitions:[{competitors:[{homeAway:'home',team:{displayName:id+' home'},score:'0'},{homeAway:'away',team:{displayName:id+' away'},score:'0'}],status:{type:{state:'pre'}}}]});
 const results=await fetchEspnSportsSchedule(date,async url=>{
  const key=new URL(url).searchParams.get('dates');requested.push(key);
  const events=key==='20261022'?[event('late-utc-prev-day','2026-10-22T22:00:00Z'),event('previous-local-day','2026-10-22T20:00:00Z')]:[event('late-riyadh-day','2026-10-23T20:59:00Z'),event('next-riyadh-day','2026-10-23T21:00:00Z')];
  return {ok:true,json:async()=>({events})};
 });
 assert.deepEqual([...new Set(requested)].sort(),['20261022','20261023']);
 assert.equal(requested.length,12);
 assert.deepEqual(results.map(match=>match.strHomeTeam),['late-utc-prev-day home','late-riyadh-day home']);
 const originalKey=process.env.YOUNES_SPORTS_API_KEY;
 delete process.env.YOUNES_SPORTS_API_KEY;
 try{
  const calls=[];
  const unavailable=await fetchSportsSchedule(date,async url=>{calls.push(url);return {ok:true,json:async()=>({events:[]})}});
  assert.deepEqual(unavailable,[]);
  assert.equal(calls.length,12);
  assert.ok(calls.every(url=>url.includes('site.api.espn.com')));
 }finally{
  if(originalKey===undefined)delete process.env.YOUNES_SPORTS_API_KEY;
  else process.env.YOUNES_SPORTS_API_KEY=originalKey;
 }
 const summary=summarizeSportsSchedule(results,date);
 assert.match(summary,/ليست جدولًا شاملًا/);
});
test('identity answers use first person and the preferred name',()=>{
 assert.equal(identityReply('مين أنت؟'),'اسمي يونس، وأنا مساعدك الذكي. أقدر أساعدك بالمعلومات والبحث وبناء التطبيقات.');
 assert.equal(identityReply('وش اسمك؟'),'اسمي يونس، وأنا مساعدك الذكي. أقدر أساعدك بالمعلومات والبحث وبناء التطبيقات.');
 assert.equal(identityReply('ساعدني بكتابة بريد'),null);
});
test('long conversations keep a rolling summary alongside the newest full turns',async()=>{
 const history=Array.from({length:32},(_,i)=>({role:i%2?'assistant':'user',content:`رسالة ${i+1}`}));
 history[0].content='اسم المستخدم ناصر ويطلب مقارنة أسعار مشروعه';
 const chat={history,memory:{summary:'تفضّل الرد بالعربية.',through:0}};let summaryInput;
 const messages=await buildConversationMessages({chat,systemPrompt:'تعليمات النظام',userMessage:'كمّل المقارنة',summarize:async(previous,older)=>{summaryInput={previous,older};return 'المستخدم ناصر يقارن أسعار مشروعه؛ يفضّل العربية.'}});
 assert.equal(summaryInput.previous,'تفضّل الرد بالعربية.');
 assert.equal(summaryInput.older.length,8);
 assert.match(summaryInput.older[0].content,/ناصر/);
 assert.equal(chat.memory.through,8);
 assert.equal(messages.filter(message=>message.role==='user'||message.role==='assistant').length,25);
 assert.match(messages[1].content,/ناصر/);
 assert.equal(messages.at(-2).content,'رسالة 32');
 assert.equal(messages.at(-1).content,'كمّل المقارنة');
});
test('web follow-ups search with the prior question and reuse saved sources',async()=>{
 const history=[{role:'user',content:'وش مباريات اليوم؟'},{role:'assistant',content:'القادسية وأبها',sources:[{title:'جدول المباريات',url:'https://sports.example',snippet:'موعد اللقاء'}]}];
 assert.equal(isWebSearchFollowup('وكم الساعة؟'),true);
 assert.equal(isSportsTimeFollowup('وكم الساعة؟'),true);
 assert.equal(isWebSearchFollowup('اكتب لي قصيدة جديدة'),false);
 assert.equal(hasRecentWebContext(history),true);
 assert.equal(contextualSearchQuery('وكم الساعة؟',history),'وش مباريات اليوم؟ وكم الساعة؟');
 const messages=await buildConversationMessages({chat:{history},systemPrompt:'تعليمات',userMessage:'وكم الساعة؟',summarize:async()=>{throw Error('unexpected compaction')}});
 assert.match(messages[2].content,/sports\.example/);
 assert.match(messages[2].content,/موعد اللقاء/);
 assert.equal(contextualSearchQuery('وش القنوات؟',[...history,{role:'user',content:'وكم الساعة؟'},{role:'assistant',content:'موعدها 9 مساءً.',sources:history[1].sources}]),'وش مباريات اليوم؟ وش القنوات؟');
 assert.ok(contextualSearchQuery('وكم الساعة؟',[{role:'user',content:'أ'.repeat(400)}]).length<=300);
});
test('history cap adjusts the rolling summary boundary',()=>{
 const history=Array.from({length:82},(_,i)=>({role:i%2?'assistant':'user',content:String(i)}));
 const capped=capConversationHistory(history,{summary:'ملخص سابق',through:56});
 assert.equal(capped.history.length,80);
 assert.equal(capped.memory.through,54);
 assert.equal(capped.history[0].content,'2');
});
test('atomic writes leave a complete file after concurrent replacements',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'younes-atomic-'));
 try{
  const file=path.join(temp,'project.json'),values=Array.from({length:20},(_,i)=>JSON.stringify({write:i}));
  await Promise.all(values.map(value=>atomic(file,value)));
  assert.ok(values.includes(await fs.readFile(file,'utf8')));
  assert.deepEqual((await fs.readdir(temp)).sort(),['project.json']);
 }finally{await fs.rm(temp,{recursive:true,force:true})}
});
test('local agent workflow, isolation, cancellation and recovery',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'younes-test-'));let child,mode='write',calls=0;const pending=new Set();
 const mock=http.createServer(async(req,res)=>{assert.equal(req.headers.authorization,'Bearer test-model-api-key');if(req.url==='/v1/models'){res.end(JSON.stringify({data:[{id:'test-model'},{id:'second-model'}]}));return}let b='';for await(const c of req)b+=c;const request=JSON.parse(b);calls++;
 if(mode==='hold'){pending.add(res);res.on('close',()=>pending.delete(res));return}
 const tools=request.messages.filter(m=>m.role==='tool');let m;
 if(mode==='chat'){assert.equal(request.tools,undefined);assert.equal(request.stream,false);assert.match(request.messages[0].content,/العربية السعودية/);assert.match(request.messages[0].content,/لا تخترع حقائق/);assert.match(request.messages[0].content,/الرياض/);m={role:'assistant',content:'أهلًا بك'};res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:m}]}));return}
 if(mode==='memory'){if(request.messages[0].content.startsWith('لخّص ذاكرة')){assert.match(request.messages[1].content,/ناصر/);m={role:'assistant',content:'المستخدم ناصر يفضّل الرد السعودي، ويتابع مشروع مقارنة الأسعار.'}}else{assert.match(request.messages[1].content,/ذاكرة موجزة/);assert.match(request.messages[1].content,/ناصر/);m={role:'assistant',content:'إيه، نكمل المقارنة.'}}res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:m}]}));return}
 if(mode==='bad'){res.writeHead(500);res.end('test failure');return}
 if(mode==='operations'){const steps=[['list_files',{}],['search_files',{query:'original'}],['read_file',{path:'index.html'}],['edit_file',{path:'index.html',old_text:'original',new_text:'edited'}],['delete_file',{path:'a.png'}]];const next=steps[tools.length];m=next?{role:'assistant',content:null,tool_calls:[{id:'op'+tools.length,type:'function',function:{name:next[0],arguments:JSON.stringify(next[1])}}]}:{role:'assistant',content:'operations complete'};if(tools.length===3)assert.equal(tools.at(-1).content,'original');if(tools.length===4)assert.match(tools.at(-1).content,/Saved/)}
 else if(!tools.length)m={role:'assistant',content:'سأكتب الملف',tool_calls:[{id:'c1',type:'function',function:{name:'write_file',arguments:JSON.stringify({path:'index.html',content:'<!doctype html><h1>مرحبا يونس</h1>'})}}]};
 else if(mode==='partial'){res.writeHead(500);res.end('after write failure');return}
 else{assert.equal(tools[0].tool_call_id,'c1');m={role:'assistant',content:'تم حفظ الملف. لم أشغل اختبارات المشروع.'}}
 res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:m}]}));});
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));const mockPort=mock.address().port;
 const probe=http.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));const base='http://127.0.0.1:'+port;
 const sportsMock=path.join(temp,'sports-fetch.cjs');
 await fs.writeFile(sportsMock,`const originalFetch=global.fetch;global.fetch=async(input,options)=>{const url=typeof input==='string'?input:input.url;if(url.includes('site.api.espn.com/apis/site/v2/sports/soccer/'))return new Response(JSON.stringify({events:[]}));if(url.includes('thesportsdb.com/api/v1/json/')){const date=new URL(url).searchParams.get('d');return new Response(JSON.stringify({events:[{strHomeTeam:'الهلال',strAwayTeam:'النصر',strLeague:'الدوري السعودي',dateEvent:date,strTimestamp:date+' 19:00:00',strStatus:'NS',intHomeScore:null,intAwayScore:null}]}))}return originalFetch(input,options)}`);
 const start=async()=>{child=spawn(process.execPath,['--require',sportsMock,'server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),YOUNES_PUBLIC:'0',YOUNES_LAN:'0',YOUNES_SPORTS_API_KEY:'test-sports-key',YOUNES_MODEL_API_KEY:'test-model-api-key',YOUNES_DATA_DIR:path.join(temp,'data'),YOUNES_WORKSPACE_DIR:path.join(temp,'workspace')},stdio:['ignore','pipe','pipe']});let log='';child.stderr.on('data',d=>log+=d);for(let i=0;i<100;i++){try{if((await fetch(base+'/api/projects')).ok)return}catch{}if(child.exitCode!==null)throw Error(log);await new Promise(r=>setTimeout(r,30))}throw Error('Server failed '+log)};
 const stop=async()=>{if(child?.exitCode===null){child.kill('SIGKILL');await once(child,'exit')}};
 const request=async(route,method='GET',data)=>{const r=await fetch(base+route,{method,headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});return {status:r.status,data:await r.json()}};
 const create=async()=>{const r=await request('/api/projects','POST',{name:'اختبار'});assert.equal(r.status,201);return '/api/projects/'+r.data.project.id};
 const waitJob=async p=>{for(let i=0;i<150;i++){const r=await request(p+'/events');if(r.data.job?.status!=='running')return r.data.job;await new Promise(r=>setTimeout(r,30))}throw Error('Job timeout')};
 t.after(async()=>{await stop();for(const r of pending)r.destroy();await new Promise(r=>mock.close(r));await fs.rm(temp,{recursive:true,force:true})});
 await start();await request('/api/settings','PUT',{provider:'openai',baseUrl:'http://127.0.0.1:'+mockPort+'/v1',model:'test-model'});const p=await create();
 await t.test('provider connection and multiple model discovery',async()=>{const r=await request('/api/status');assert.equal(r.data.connected,true);assert.deepEqual(r.data.models,['test-model','second-model']);await request('/api/settings','PUT',{provider:'openai',baseUrl:'http://127.0.0.1:'+mockPort+'/v1',model:'second-model'});assert.equal((await request('/api/status')).data.settings.model,'second-model');await request('/api/settings','PUT',{provider:'openai',baseUrl:'http://127.0.0.1:'+mockPort+'/v1',model:'test-model'})});
 await t.test('ordinary chat sends no tools and persists its conversation',async()=>{mode='chat';const r=await request('/api/chat','POST',{message:'مرحبا'});assert.equal(r.status,200);assert.equal(r.data.reply,'أهلًا بك');assert.ok(r.data.chatId);assert.deepEqual(r.data.history.map(x=>x.role),['user','assistant']);assert.deepEqual((await request('/api/chat')).data.history,r.data.history);const modelCalls=calls,identityChat=(await request('/api/chats','POST',{})).data.chat.id;const identity=await request('/api/chat','POST',{chatId:identityChat,message:'من أنت؟'});assert.equal(identity.data.reply,identityReply('من أنت؟'));assert.equal(calls,modelCalls);await request('/api/chats/'+identityChat,'DELETE',{})});
 await t.test('chat answers today football questions from live schedule data',async()=>{mode='chat';const chat=(await request('/api/chats','POST',{})).data.chat;const modelCalls=calls;const response=await request('/api/chat','POST',{chatId:chat.id,message:'وش مباريات اليوم؟'});assert.equal(response.status,200);assert.match(response.data.reply,/الهلال × النصر/);assert.match(response.data.reply,/TheSportsDB/);assert.equal(calls,modelCalls);await request('/api/chats/'+chat.id,'DELETE',{})});
 await t.test('long chat compresses older turns and sends its persistent summary',async()=>{mode='chat';const id=(await request('/api/chats','POST',{})).data.chat.id;for(let i=0;i<16;i++){const message=i===0?'اسمي ناصر وأتابع مشروع مقارنة الأسعار':`متابعة رقم ${i+1}`;assert.equal((await request('/api/chat','POST',{chatId:id,message})).status,200)}mode='memory';const reply=await request('/api/chat','POST',{chatId:id,message:'كمّل من آخر نقطة'});assert.equal(reply.status,200);assert.equal(reply.data.reply,'إيه، نكمل المقارنة.');const chat=(await request('/api/chats/'+id)).data.chat;assert.match(chat.memory.summary,/ناصر/);assert.equal(chat.memory.through,8);assert.equal(chat.history.length,34);await request('/api/chats/'+id,'DELETE',{})});
 await t.test('multiple independent chats can be created, searched, loaded and deleted',async()=>{const created=await request('/api/chats','POST',{});assert.equal(created.status,201);const id=created.data.chat.id;assert.equal((await request('/api/chats/'+id)).data.chat.history.length,0);const date=await request('/api/chat','POST',{chatId:id,message:'وش تاريخ اليوم؟'});assert.match(date.data.reply,/بتوقيت الرياض/);assert.match(date.data.reply,/2026/);assert.equal(date.data.history.length,2);mode='chat';const reply=await request('/api/chat','POST',{chatId:id,message:'سؤال منفصل'});assert.equal(reply.data.chatId,id);assert.equal(reply.data.history.length,4);assert.equal((await request('/api/chats?q=سؤال%20منفصل')).data.chats[0].id,id);assert.equal((await request('/api/chats')).data.chats.length,2);assert.equal((await request('/api/chats/'+id,'DELETE',{})).status,200);assert.equal((await request('/api/chats')).data.chats.length,1)});
 await t.test('unavailable model returns a clear Arabic connection error',async()=>{await request('/api/settings','PUT',{provider:'openai',baseUrl:'http://127.0.0.1:1/v1',model:'test-model'});const r=await request('/api/chat','POST',{message:'هل أنت هنا؟'});assert.equal(r.status,502);assert.match(r.data.error,/شغّل llama\.cpp أو Ollama/);assert.doesNotMatch(r.data.error,/fetch failed/);assert.equal((await request('/api/chat')).data.history.length,2);await request('/api/settings','PUT',{provider:'openai',baseUrl:'http://127.0.0.1:'+mockPort+'/v1',model:'test-model'})});
 await t.test('agent writes using real HTTP tool-call loop',async()=>{mode='write';const before=calls;assert.equal((await request(p+'/chat','POST',{prompt:'أنشئ صفحة'})).status,202);const j=await waitJob(p);assert.equal(j.status,'completed');assert.deepEqual(j.changes,['index.html']);assert.equal(calls-before,2);assert.match((await request(p+'/file?path=index.html')).data.content,/يونس/)});
 await t.test('preview isolated by sandbox CSP',async()=>{const r=await fetch(base+p+'/preview/index.html');assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/sandbox allow-scripts/);assert.match(await r.text(),/يونس/)});
 await t.test('export produces valid ZIP signatures',async()=>{const b=Buffer.from(await (await fetch(base+p+'/export')).arrayBuffer());assert.equal(b.readUInt32LE(),0x04034b50);assert.equal(b.readUInt32LE(b.length-22),0x06054b50);assert.match(b.toString(),/index.html/)});
 await t.test('checkpoint undo removes new files',async()=>{assert.equal((await request(p+'/undo','POST',{})).data.restored,1);assert.equal((await request(p+'/file?path=index.html')).status,404)});
 await t.test('binary and text import; project file search; repeated write undo',async()=>{const files=[{path:'index.html',base64:Buffer.from('original').toString('base64')},{path:'a.png',base64:Buffer.from([0,1,2,255]).toString('base64')}];assert.equal((await request(p+'/import','POST',{files})).data.imported,2);const found=await request(p+'/search?q=original');assert.equal(found.data.results[0].path,'index.html');assert.equal(found.data.results[0].line,1);await request(p+'/file','PUT',{path:'index.html',content:'changed'});await request(p+'/undo','POST',{});assert.equal((await request(p+'/file?path=index.html')).data.content,'original')});
 await t.test('reject traversal, symlinks, remote models, cross origin and scripts by default',async()=>{assert.equal((await request(p+'/file','PUT',{path:'../escape',content:'x'})).status,400);const id=p.split('/').at(-1);await fs.symlink(temp,path.join(temp,'workspace',id,'outside'));assert.equal((await request(p+'/file?path=outside/test')).status,400);assert.throws(()=>validateSettings({provider:'openai',baseUrl:'https://example.com',model:'x'}));const r=await fetch(base+'/api/projects',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.example'},body:'{}'});assert.equal(r.status,403);assert.equal((await request(p+'/run','POST',{command:'npm test'})).status,400)});
 await t.test('search, exact edit and deletion share a binary-safe checkpoint',async()=>{mode='operations';await request(p+'/chat','POST',{prompt:'edit and delete'});assert.equal((await waitJob(p)).status,'completed');assert.equal((await request(p+'/file?path=index.html')).data.content,'edited');assert.equal((await request(p+'/file?path=a.png')).status,404);await request(p+'/undo','POST',{});assert.equal((await request(p+'/file?path=index.html')).data.content,'original');const id=p.split('/').at(-1);assert.deepEqual(await fs.readFile(path.join(temp,'workspace',id,'a.png')),Buffer.from([0,1,2,255]))});
 await t.test('failure after writes retains restorable checkpoint',async()=>{mode='partial';await request(p+'/chat','POST',{prompt:'change'});const j=await waitJob(p);assert.equal(j.status,'failed');assert.equal(j.changes.length,1);await request(p+'/undo','POST',{});assert.equal((await request(p+'/file?path=index.html')).data.content,'original')});
 await t.test('cancel running model and reject concurrent mutation',async()=>{mode='hold';await request(p+'/chat','POST',{prompt:'hold'});assert.equal((await request(p+'/file','PUT',{path:'x',content:'x'})).status,409);await request(p+'/cancel','POST',{});assert.equal((await waitJob(p)).status,'cancelled');for(const r of pending)r.destroy()});
 await t.test('restart marks unfinished work and retains metadata',async()=>{await request(p+'/chat','POST',{prompt:'interrupt'});await stop();await start();const r=await request(p);assert.equal(r.data.project.job.status,'interrupted');assert.equal(r.data.project.name,'اختبار');for(const r of pending)r.destroy()});
 await t.test('execution opt-in and fixed command allowlist',async()=>{await request(p,'PATCH',{allowExecution:true});const r=await request(p+'/run','POST',{command:'git status'});assert.equal(r.status,200);assert.equal(typeof r.data.output,'string');assert.equal((await request(p+'/run','POST',{command:'echo injected'})).status,400)});
});
test('path rejects Windows aliases and traversal',async()=>{for(const rel of ['../x','a/../b','C:/x','a\\b','NUL','con.txt','file.','a:stream'])await assert.rejects(securePath('/tmp/project',rel))});
test('empty zip has valid end record',()=>assert.equal(zip([]).length,22));
