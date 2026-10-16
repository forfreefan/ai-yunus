const $=id=>document.getElementById(id);
let busy=false,settings=null,toastTimer,currentChatId=null,chats=[],chatStorageKey='younes-chat-id';
async function api(url,options){
 let response;
 try{response=await fetch(url,options)}catch(e){if(e.name==='TypeError')throw Error('تعذر الوصول إلى خادم يونس. حدّث الصفحة، وإذا استمر الخطأ أعد تشغيل التطبيق.');throw e}
 let data;try{data=await response.json()}catch{throw Error('ردّ خادم يونس ببيانات غير مفهومة')}
 if(!response.ok)throw Error(data.error||`فشل الطلب (HTTP ${response.status})`);
 return data;
}
const post=(url,data,method='POST')=>api(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
function showError(error){$('toast').textContent=error.message||String(error);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,9000)}
function appendInline(parent,text){
 const pattern=/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;let last=0;
 for(const match of text.matchAll(pattern)){
  parent.append(document.createTextNode(text.slice(last,match.index)));const token=match[0];let node;
  if(token.startsWith('**')){node=document.createElement('strong');node.textContent=token.slice(2,-2)}
  else if(token.startsWith('`')){node=document.createElement('code');node.textContent=token.slice(1,-1)}
  else if(token.startsWith('*')){node=document.createElement('em');node.textContent=token.slice(1,-1)}
  else{const link=token.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);node=document.createElement('a');node.textContent=link[1];node.href=link[2];node.target='_blank';node.rel='noopener noreferrer'}
  parent.append(node);last=match.index+token.length;
 }
 parent.append(document.createTextNode(text.slice(last)));
}
function renderReply(parent,text){
 parent.replaceChildren();const lines=text.split('\n');let paragraph=[],list=null,listType='',codeLines=null;
 const flushParagraph=()=>{if(!paragraph.length)return;const p=document.createElement('p');paragraph.forEach((line,index)=>{if(index)p.append(document.createElement('br'));appendInline(p,line)});parent.append(p);paragraph=[]};
 for(const line of lines){
  if(codeLines){if(/^```/.test(line)){const pre=document.createElement('pre'),code=document.createElement('code');code.textContent=codeLines.join('\n');pre.append(code);parent.append(pre);codeLines=null}else codeLines.push(line);continue}
  if(/^```/.test(line)){flushParagraph();list=null;codeLines=[];continue}
  if(!line.trim()){flushParagraph();list=null;continue}
  const heading=line.match(/^(#{1,3})\s+(.+)$/);
  if(heading){flushParagraph();list=null;const h=document.createElement('h'+heading[1].length);appendInline(h,heading[2]);parent.append(h);continue}
  const item=line.match(/^\s*([-*]|\d+[.)])\s+(.+)$/);
  if(item){flushParagraph();const type=/^\d/.test(item[1])?'ol':'ul';if(!list||listType!==type){list=document.createElement(type);listType=type;parent.append(list)}const li=document.createElement('li');appendInline(li,item[2]);list.append(li);continue}
  list=null;paragraph.push(line);
 }
 flushParagraph();
 if(codeLines){const pre=document.createElement('pre'),code=document.createElement('code');code.textContent=codeLines.join('\n');pre.append(code);parent.append(pre)}
}
function addMessage(role,content){
 $('welcome').hidden=true;
 const article=document.createElement('article');article.className='message '+role;
 const body=document.createElement('div');body.className='message-body';
 if(role==='assistant')renderReply(body,content);else body.textContent=content;
 article.append(body);
 if(role==='assistant'){const copy=document.createElement('button');copy.type='button';copy.className='copy-reply';copy.textContent='نسخ';copy.onclick=async()=>{try{await navigator.clipboard.writeText(body.innerText);copy.textContent='تم النسخ';setTimeout(()=>{copy.textContent='نسخ'},1200)}catch(error){showError(new Error('تعذر نسخ الرد؛ تحقق من صلاحية الحافظة في المتصفح'))}};article.append(copy)}
 $('messages').append(article);$('messages').scrollTop=$('messages').scrollHeight;return body;
}
function setBusy(value){busy=value;$('send').disabled=value;$('prompt').disabled=value;$('newChat').disabled=value}
async function refreshStatus(){
 const result=await api('/api/status');settings=result.settings;
 $('settingsButton').hidden=Boolean(result.settingsLocked);
 const badge=$('status');badge.textContent=result.connected===null?'يُفحص عند الإرسال':result.connected?'النموذج متصل':'النموذج غير متصل';badge.className='status '+(result.connected===null?'':result.connected?'ok':'bad');badge.title=result.connected===null?result.error:result.connected?'النموذج المحلي متصل':result.error||'النموذج غير متصل';
 return result;
}
async function refreshChats(){
 const query=$('chatSearch').value.trim();const result=await api('/api/chats'+(query?'?q='+encodeURIComponent(query):''));chats=result.chats;renderChatList();return chats;
}
function renderChatList(){
 const list=$('chatList'),needle=$('chatSearch').value.trim();list.replaceChildren();
 for(const chat of chats){
  const row=document.createElement('div');row.className='chat-row'+(chat.id===currentChatId?' selected':'');
  const select=document.createElement('button');select.type='button';select.className='chat-select';select.textContent=chat.title||'محادثة جديدة';select.title=chat.title;select.onclick=()=>selectChat(chat.id).catch(showError);
  const remove=document.createElement('button');remove.type='button';remove.className='delete-chat';remove.textContent='⋯';remove.title='حذف المحادثة';remove.setAttribute('aria-label','حذف '+chat.title);remove.onclick=()=>deleteChat(chat.id).catch(showError);
  row.append(select,remove);list.append(row);
 }
 if(!chats.length){const empty=document.createElement('p');empty.className='sidebar-empty';empty.textContent=needle?'ما لقيت محادثة فيها هالكلمة.':'ابدأ محادثة جديدة.';list.append(empty)}
}
async function selectChat(id){
 if(busy)return;const result=await api('/api/chats/'+encodeURIComponent(id));currentChatId=result.chat.id;
 localStorage.setItem(chatStorageKey,currentChatId);
 $('messages').querySelectorAll('.message').forEach(node=>node.remove());$('welcome').hidden=result.chat.history.length>0;
 for(const item of result.chat.history){const body=addMessage(item.role,item.content);if(item.role==='assistant')showSources(body.closest('.message'),item.sources)}
 await refreshChats();$('prompt').focus();
}
async function createChat(){
 if(busy)return;const result=await post('/api/chats',{});await refreshChats();await selectChat(result.chat.id);
}
async function deleteChat(id){
 const chat=chats.find(item=>item.id===id);if(!chat||!confirm(`حذف المحادثة «${chat.title}»؟`))return;
 await api('/api/chats/'+encodeURIComponent(id),{method:'DELETE',headers:{'Content-Type':'application/json'}});await refreshChats();
 if(currentChatId===id){if(chats.length)await selectChat(chats[0].id);else await createChat()}
}
async function loadChat(){
 await refreshChats();
 if(!chats.length){await createChat();return}
 const saved=localStorage.getItem(chatStorageKey),selected=chats.find(chat=>chat.id===saved)||chats[0];
 await selectChat(selected.id);
}
function showSources(article,results){
 if(!results?.length)return;const section=document.createElement('div');section.className='web-sources';const label=document.createElement('strong');label.textContent='مصادر البحث';section.append(label);
 const hosts=new Set();
 for(const result of results){if(hosts.size>=3)break;let host;try{host=new URL(result.url).hostname.replace(/^www\./,'')}catch{continue}if(hosts.has(host))continue;hosts.add(host);const link=document.createElement('a');link.href=result.url;link.target='_blank';link.rel='noopener noreferrer';link.textContent=host;link.title=result.title;section.append(link)}
 article.append(section);
}
async function sendMessage(message){
 if(busy||!message.trim())return;
 if(!currentChatId){showError(new Error('أنشئ محادثة أولًا'));return}
 setBusy(true);const userMessage=addMessage('user',message),reply=addMessage('assistant','جاري التفكير…'),replyArticle=reply.closest('.message');
 try{
  const result=await post('/api/chat',{message,chatId:currentChatId});
  renderReply(reply,result.reply);showSources(replyArticle,result.webResults);$('prompt').value='';resizeComposer();$('prompt').focus();await refreshChats();
 }catch(error){userMessage.remove();reply.remove();$('welcome').hidden=$('messages').querySelectorAll('.message').length>0;showError(error)}
 finally{setBusy(false)}
}
$('form').onsubmit=event=>{event.preventDefault();sendMessage($('prompt').value)};
$('prompt').onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();$('form').requestSubmit()}};
$('prompt').oninput=()=>resizeComposer();
function resizeComposer(){$('prompt').style.height='auto';$('prompt').style.height=Math.min($('prompt').scrollHeight,180)+'px'}
for(const button of document.querySelectorAll('[data-example]'))button.onclick=()=>{$('prompt').value=button.dataset.example;resizeComposer();$('prompt').focus()};
$('newChat').onclick=()=>createChat().catch(showError);
$('chatSearch').oninput=()=>{clearTimeout(window.chatSearchTimer);window.chatSearchTimer=setTimeout(()=>refreshChats().catch(showError),180)};
$('settingsButton').onclick=async()=>{
 try{
  if(!settings)await refreshStatus();
  $('provider').value=settings.provider;$('baseUrl').value=settings.baseUrl;$('modelName').value=settings.model;$('settingsResult').textContent='';
  $('settingsDialog').showModal();
 }catch(error){showError(error)}
};
$('provider').onchange=()=>{$('baseUrl').value=$('provider').value==='openai'?'http://127.0.0.1:8080/v1':'http://127.0.0.1:11434'};
$('closeSettings').onclick=()=>$('settingsDialog').close();
$('settingsForm').onsubmit=async event=>{
 event.preventDefault();const button=$('settingsForm').querySelector('[type="submit"]');button.disabled=true;$('settingsResult').textContent='جارٍ فحص الاتصال…';
 try{
  await post('/api/settings',{provider:$('provider').value,baseUrl:$('baseUrl').value.trim(),model:$('modelName').value.trim()},'PUT');
  const result=await refreshStatus();$('modelName').value=settings.model;$('settingsResult').textContent=result.connected?'تم الاتصال بالنموذج بنجاح.':result.error;
 }catch(error){$('settingsResult').textContent=error.message}
 finally{button.disabled=false}
};
let authMode='login',authInfo=null;
function renderAuthForm(){
 const registering=authMode==='register';
 $('authTitle').textContent=registering?'إنشاء حساب جديد':'تسجيل الدخول';
 $('authDescription').textContent=registering?'حسابك يحفظ محادثاتك ومشاريعك بعيدًا عن بقية المستخدمين.':'ادخل إلى محادثاتك ومشاريعك الخاصة.';
 $('authSecurity').textContent=authInfo?.publicMode?'هذا الموقع متاح عبر الإنترنت. استخدم كلمة مرور قوية وفريدة، ولا تشاركها مع الآخرين.':authInfo?.lanMode?'الدخول متاح على شبكة محلية موثوقة فقط؛ لا تستخدم شبكة Wi-Fi عامة.':'استخدم كلمة مرور قوية وفريدة لحماية حسابك.';
 $('authSubmit').textContent=registering?'إنشاء الحساب':'دخول';
 $('authToggle').textContent=registering?'عندك حساب؟ سجّل الدخول':'ما عندك حساب؟ أنشئ حسابًا';
 $('authToggle').hidden=!authInfo?.hasAccounts;
 $('authPassword').autocomplete=registering?'new-password':'current-password';
 $('authMessage').textContent=registering?'كلمة المرور 10 أحرف على الأقل.':'';
}
function revealAuth(){document.body.classList.remove('auth-loading');document.body.classList.add('signed-out');$('authScreen').hidden=false}
async function enterApplication(username){
 document.body.classList.remove('auth-loading','signed-out');$('authScreen').hidden=true;
 $('logout').hidden=!authInfo?.authRequired;
 chatStorageKey=authInfo?.authRequired?'younes-chat-id:'+username:'younes-chat-id';
 const results=await Promise.allSettled([refreshStatus(),loadChat()]);
 for(const result of results)if(result.status==='rejected')showError(result.reason);
}
$('authToggle').onclick=()=>{authMode=authMode==='register'?'login':'register';$('authPassword').value='';renderAuthForm()};
$('authForm').onsubmit=async event=>{
 event.preventDefault();const button=$('authSubmit');button.disabled=true;$('authMessage').textContent='جارٍ التحقق…';
 try{
  const result=await post('/api/auth/'+(authMode==='register'?'register':'login'),{username:$('authUsername').value,password:$('authPassword').value});
  authInfo={...authInfo,hasAccounts:true,authenticated:true,username:result.username};await enterApplication(result.username);
 }catch(error){$('authMessage').textContent=error.message}
 finally{button.disabled=false}
};
$('logout').onclick=async()=>{
 try{await post('/api/auth/logout',{});window.location.reload()}
 catch(error){showError(error)}
};
(async()=>{
 try{
  authInfo=await api('/api/auth/status');
  if(!authInfo.authRequired){document.body.classList.remove('auth-loading');$('authScreen').hidden=true;await enterApplication(null);return}
  if(authInfo.authenticated){await enterApplication(authInfo.username);return}
  authMode=authInfo.hasAccounts?'login':'register';renderAuthForm();revealAuth();
 }catch(error){authMode='login';authInfo={hasAccounts:true};renderAuthForm();revealAuth();$('authMessage').textContent=error.message}
})();
