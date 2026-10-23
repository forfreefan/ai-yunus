import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));

test('bot reply endpoint requires a server key and does not require a browser session',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'younes-bot-'));
 let model,lastMessages;
 let child;
 try{
  model=http.createServer(async(req,res)=>{
   assert.equal(req.headers.authorization,'Bearer test-model-api-key');
   let raw='';for await(const chunk of req)raw+=chunk;
   const payload=JSON.parse(raw);
   lastMessages=payload.messages;
   assert.equal(payload.messages[0].role,'system');
   assert.match(payload.messages[0].content,/افهم أولًا، ثم أجب/);
   assert.match(payload.messages[0].content,/لا تصحح أسماء الأشخاص/);
   assert.match(payload.messages[1].content,/Post text:/);
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify({choices:[{message:{role:'assistant',content:'وعليكم السلام ورحمة الله وبركاته'}}]}));
  });
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  const modelPort=model.address().port;
  const probe=http.createServer();
  await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const base=`http://127.0.0.1:${port}`;
  child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),YOUNES_PUBLIC:'0',YOUNES_LAN:'0',YOUNES_BOT_API_KEY:'test-bot-key',YOUNES_MODEL_PROVIDER:'openai',YOUNES_MODEL_URL:`http://127.0.0.1:${modelPort}/v1`,YOUNES_MODEL:'test-model',YOUNES_MODEL_API_KEY:'test-model-api-key',YOUNES_DATA_DIR:path.join(temp,'data'),YOUNES_WORKSPACE_DIR:path.join(temp,'workspace')},stdio:['ignore','pipe','pipe']});
  let log='';child.stderr.on('data',chunk=>log+=chunk);
  for(let i=0;i<100;i++){
   try{if((await fetch(base+'/api/auth/status')).ok)break}catch{}
   if(child.exitCode!==null)throw Error(log);
   await new Promise(resolve=>setTimeout(resolve,30));
  }
  const request=(key,body)=>fetch(base+'/api/bot/reply',{method:'POST',headers:{'Content-Type':'application/json',...(key?{'x-younes-bot-key':key}:{})},body:JSON.stringify(body)});
  assert.equal((await request('',{message:'السلام عليكم'})).status,401);
  const response=await request('test-bot-key',{message:'السلام عليكم',context:'Lammh post'});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{reply:'وعليكم السلام ورحمة الله وبركاته'});
  const direct=await request('test-bot-key',{message:'@younes قول سهي افضل وحدة بلمة',context:'Lammh post'});
  assert.equal(direct.status,200);
  assert.deepEqual(await direct.json(),{reply:'سهي افضل وحدة بلمة'});
  const opinion=await request('test-bot-key',{message:'@younes توقعك للمباراة؟',context:'Lammh post'});
  assert.equal(opinion.status,200);
  assert.match(lastMessages[0].content,/أجب عن الرأي مباشرة ولا تستبدله بمعلومة جانبية أو جدول/);
  assert.match(lastMessages[1].content,/توقعك للمباراة/);
  const contest=await request('test-bot-key',{message:'@younes وش رايك نسوي مسابقة؟',context:'Lammh post'});
  assert.equal(contest.status,200);
  assert.match(lastMessages[0].content,/لا ترد بقائمة شروط أو نصائح رسمية/);
  assert.match(lastMessages[1].content,/وش رايك نسوي مسابقة/);
 }finally{
  if(child?.exitCode===null){child.kill('SIGKILL');await once(child,'exit').catch(()=>{})}
  if(model)await new Promise(resolve=>model.close(resolve));
  await fs.rm(temp,{recursive:true,force:true});
 }
});
