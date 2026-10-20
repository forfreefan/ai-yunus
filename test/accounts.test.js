import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {createAccount,findAccount,validatePassword,validateUsername,verifyAccount} from '../lib/accounts.js';

const ROOT=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
test('account names, password hashing and verification',async()=>{
 const account=await createAccount(' ناصر ','كلمة مرور طويلة وآمنة 123');
 assert.equal(account.username,'ناصر');
 assert.ok(!JSON.stringify(account).includes('كلمة مرور طويلة وآمنة 123'));
 assert.equal(findAccount([account],'ناصر')?.id,account.id);
 assert.equal(findAccount([account],'ناصر ' )?.id,account.id);
 assert.equal(await verifyAccount(account,'كلمة مرور طويلة وآمنة 123'),true);
 assert.equal(await verifyAccount(account,'كلمة ثانية'),false);
 assert.equal(await verifyAccount(null,'كلمة ثانية'),false);
 assert.throws(()=>validateUsername('ab'));
 assert.throws(()=>validateUsername('اسم مستخدم'));
 assert.throws(()=>validatePassword('short'));
});

test('LAN accounts keep legacy data private and isolate chats and projects',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'younes-auth-')),data=path.join(temp,'data'),workspace=path.join(temp,'workspace');let child;
 await fs.mkdir(data,{recursive:true});await fs.mkdir(path.join(workspace,'legacy-project'),{recursive:true});
 const oldChat={id:'11111111-1111-4111-8111-111111111111',title:'محادثة قديمة خاصة',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),history:[{role:'user',content:'محادثة تخص صاحب الجهاز'},{role:'assistant',content:'رد قديم'}]};
 await fs.writeFile(path.join(data,'chats.json'),JSON.stringify([oldChat]));
 await fs.writeFile(path.join(data,'legacy-project.json'),JSON.stringify({id:'legacy-project',name:'مشروع قديم',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),history:[],checkpoints:[],allowExecution:false}));
 const probe=http.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const base=`http://127.0.0.1:${port}`;
 const start=async(lan=true)=>{
  const env={...process.env,PORT:String(port),YOUNES_LAN:lan?'1':'0',YOUNES_DATA_DIR:data,YOUNES_WORKSPACE_DIR:workspace};
  if(lan)env.YOUNES_LAN_HOST='127.0.0.1';else delete env.YOUNES_LAN_HOST;
  child=spawn(process.execPath,['server.js'],{cwd:ROOT,env,stdio:['ignore','pipe','pipe']});
  let output='';child.stderr.on('data',chunk=>output+=chunk);
  for(let i=0;i<120;i++){try{const response=await fetch(base+'/api/auth/status');if(response.ok)return}catch{}if(child.exitCode!==null)throw Error(output);await new Promise(resolve=>setTimeout(resolve,40))}
  throw Error('LAN server failed to start: '+output);
 };
 const stop=async()=>{if(child?.exitCode===null){child.kill('SIGKILL');await once(child,'exit')}};
 const request=async(route,method='GET',data,cookie)=>{
  const response=await fetch(base+route,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:data?JSON.stringify(data):undefined});
  let parsed={};try{parsed=await response.json()}catch{}
  const setCookie=response.headers.get('set-cookie')||'';
  return {status:response.status,data:parsed,cookie:setCookie.split(';')[0]||cookie||'',setCookie};
 };
 t.after(async()=>{await stop();await fs.rm(temp,{recursive:true,force:true})});
 await start();
 assert.equal((await request('/api/chats')).status,401);
 assert.equal((await request('/api/status')).status,401);
 assert.equal((await request('/api/chat','POST',{message:'يجب أن تتطلب المصادقة'})).status,401);
 assert.equal((await request('/')).status,200);
 const first=await request('/api/auth/register','POST',{username:'ناصر',password:'كلمة مرور آمنة وطويلة 123'});
 assert.equal(first.status,201);assert.match(first.cookie,/^younes_session=/);
 assert.match(first.setCookie,/HttpOnly/i);assert.match(first.setCookie,/SameSite=Strict/i);
 assert.equal((await request('/api/chats','GET',undefined,first.cookie)).data.chats[0].title,'محادثة قديمة خاصة');
 const migrated=await request('/api/chats/'+oldChat.id,'GET',undefined,first.cookie);
 assert.equal(migrated.status,200);
 assert.deepEqual((await request('/api/projects','GET',undefined,first.cookie)).data.projects.map(project=>project.id),['legacy-project']);
 const oldProject=JSON.parse(await fs.readFile(path.join(data,'legacy-project.json'),'utf8'));
 assert.equal(oldProject.userId,migrated.data.chat.userId);

 const createdChat=await request('/api/chats','POST',{},first.cookie),chatId=createdChat.data.chat.id;
 const createdProject=await request('/api/projects','POST',{name:'مشروعي الخاص'},first.cookie),projectId=createdProject.data.project.id;
 assert.equal(createdProject.status,201);
 assert.equal(createdProject.data.project.userId,migrated.data.chat.userId);
 const second=await request('/api/auth/register','POST',{username:'سارة',password:'كلمة مرور ثانية آمنة 456'});
 assert.equal(second.status,201);
 assert.deepEqual((await request('/api/chats','GET',undefined,second.cookie)).data.chats,[]);
 assert.deepEqual((await request('/api/projects','GET',undefined,second.cookie)).data.projects,[]);
 assert.equal((await request('/api/chats/'+chatId,'GET',undefined,second.cookie)).status,404);
 assert.equal((await request('/api/chats/'+chatId,'DELETE',{},second.cookie)).status,404);
 assert.equal((await request('/api/projects/'+projectId,'GET',undefined,second.cookie)).status,404);
 assert.equal((await request('/api/projects/'+projectId+'/files','GET',undefined,second.cookie)).status,404);
 assert.equal((await request('/api/projects/'+projectId+'/preview/index.html','GET',undefined,second.cookie)).status,404);
 const wrongPassword=await request('/api/auth/login','POST',{username:'سارة',password:'كلمة مرور خاطئة 999'});
 assert.equal(wrongPassword.status,401);
 assert.equal((await request('/api/auth/logout','POST',{},second.cookie)).status,200);
 const login=await request('/api/auth/login','POST',{username:'سارة',password:'كلمة مرور ثانية آمنة 456'});
 assert.equal(login.status,200);
 assert.deepEqual((await request('/api/projects','GET',undefined,login.cookie)).data.projects,[]);
 await stop();await start(false);
 const localStatus=(await request('/api/auth/status')).data;
 assert.equal(localStatus.lanMode,false);assert.equal(localStatus.authRequired,true);
 assert.equal((await request('/api/chats')).status,401);
 const ownerLogin=await request('/api/auth/login','POST',{username:'ناصر',password:'كلمة مرور آمنة وطويلة 123'});
 assert.equal((await request('/api/chats','GET',undefined,ownerLogin.cookie)).data.chats.length,2);
 assert.deepEqual((await request('/api/projects','GET',undefined,ownerLogin.cookie)).data.projects.map(project=>project.id).sort(),['legacy-project',projectId].sort());
});

test('public hosting requires accounts, locks the server model and uses secure sessions',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'younes-public-')),data=path.join(temp,'data'),workspace=path.join(temp,'workspace');let child;
 const probe=http.createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
 const base=`http://127.0.0.1:${port}`,hostname='younes.example.test';
 child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,PORT:String(port),YOUNES_PUBLIC:'1',YOUNES_ALLOWED_HOSTS:hostname,YOUNES_MODEL_PROVIDER:'ollama',YOUNES_MODEL_URL:'http://ollama:11434',YOUNES_MODEL_ALLOWED_HOSTS:'ollama',YOUNES_MODEL:'qwen2.5:3b',YOUNES_DATA_DIR:data,YOUNES_WORKSPACE_DIR:workspace},stdio:['ignore','pipe','pipe']});
 let output='';child.stderr.on('data',chunk=>output+=chunk);
 const stop=async()=>{if(child?.exitCode===null){child.kill('SIGKILL');await once(child,'exit')}};
 t.after(async()=>{await stop();await fs.rm(temp,{recursive:true,force:true})});
 const headers={'Host':hostname};
 let ready=false;for(let i=0;i<120;i++){try{const response=await fetch(base+'/api/auth/status',{headers});if(response.ok){ready=true;break}}catch{}if(child.exitCode!==null)throw Error(output);await new Promise(resolve=>setTimeout(resolve,40))}assert.equal(ready,true,output);
 const request=async(route,method='GET',data,cookie,origin=null,host=hostname,fetchSite=null)=>{
  const payload=data?JSON.stringify(data):undefined,result=await new Promise((resolve,reject)=>{const req=http.request(new URL(route,base),{method,headers:{Host:host,...(origin?{Origin:origin}:{}),...(fetchSite?{'Sec-Fetch-Site':fetchSite}:{}),...(payload?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})}},response=>{let text='';response.setEncoding('utf8');response.on('data',chunk=>text+=chunk);response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,text}));});req.on('error',reject);req.end(payload)});
  let parsed={};try{parsed=JSON.parse(result.text)}catch{}
  return {status:result.status,data:parsed,setCookie:result.headers['set-cookie']?.[0]||''};
 };
 assert.equal((await request('/api/auth/status','GET',undefined,undefined,undefined,'not-younes.example.test')).status,403);
 assert.equal((await request('/','GET',undefined,undefined,undefined,hostname,'cross-site')).status,200);
 assert.equal((await request('/api/auth/status','GET',undefined,undefined,'https://evil.example.test')).status,200);
 assert.equal((await request('/api/auth/status','GET',undefined,undefined,`http://${hostname}`)).status,200);
 assert.equal((await request('/api/auth/register','POST',{username:'Blocked',password:'not-a-real-password'},undefined,'https://evil.example.test',hostname,'cross-site')).status,403);
 assert.equal((await request('/api/chats')).status,401);
 assert.equal((await request('/api/auth/status')).data.publicMode,true);
 const status=await request('/api/status');
 assert.equal(status.status,401);
 const first=await request('/api/auth/register','POST',{username:'ناصر',password:'كلمة مرور آمنة وطويلة 123'},undefined,`https://${hostname}`);
 assert.equal(first.status,201);
 assert.match(first.setCookie,/;\s*Secure(?:;|$)/i);
 const cookie=first.setCookie.split(';')[0];
 const authenticatedStatus=await request('/api/status','GET',undefined,cookie);
 assert.equal(authenticatedStatus.data.settingsLocked,true);
 assert.equal(authenticatedStatus.data.settings.baseUrl,'http://ollama:11434');
 const update=await request('/api/settings','PUT',{provider:'openai',baseUrl:'http://127.0.0.1:8080/v1',model:'local-model'},cookie);
 assert.equal(update.status,403);
 assert.equal((await request('/api/chats','GET',undefined,cookie)).status,200);
});
