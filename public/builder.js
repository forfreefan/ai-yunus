const byId=id=>document.getElementById(id);
let project=null,projectBusy=false,selectedFile=null,jobTimer=null,lastJobEvent=-1;
const projectUrl=(action='',id=project?.id)=>`/api/projects/${encodeURIComponent(id)}${action?'/'+action:''}`;
async function projectApi(url,options){
 let response;try{response=await fetch(url,options)}catch(error){if(error.name==='TypeError')throw Error('تعذر الاتصال بخادم يونس');throw error}
 let data;try{data=await response.json()}catch{throw Error('استجابة الخادم غير مفهومة')}
 if(!response.ok)throw Error(data.error||`فشل الطلب (HTTP ${response.status})`);return data;
}
const projectPost=(url,data={},method='POST')=>projectApi(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
function builderNotice(message){byId('toast').textContent=message;byId('toast').hidden=false;clearTimeout(window.builderToastTimer);window.builderToastTimer=setTimeout(()=>byId('toast').hidden=true,9000)}
function setBuilderMode(open){
 byId('chatView').hidden=open;byId('builderView').hidden=!open;byId('openBuilder').classList.toggle('active',open);byId('newChat').classList.toggle('nav-muted',open);
 if(open)loadProjects().catch(error=>builderNotice(error.message));
}
document.addEventListener('younes:open-builder',()=>setBuilderMode(true));
byId('newChat').addEventListener('click',()=>setBuilderMode(false));
function setProjectBusy(value){
 projectBusy=value;byId('buildSend').disabled=value||!project;byId('buildPrompt').disabled=value;byId('newProject').disabled=value;byId('stopBuild').hidden=!value;
 byId('runCommand').disabled=value||!project||!byId('allowExecution').checked;byId('saveFile').disabled=value||!selectedFile||byId('code').value===byId('code').dataset.original;
}
async function loadProjects(){
 const {projects}=await projectApi('/api/projects');const nav=byId('projectList');nav.replaceChildren();
 for(const item of projects){const button=document.createElement('button');button.type='button';button.className='project-item'+(project?.id===item.id?' selected':'');button.textContent=item.name;button.title=item.name;button.onclick=()=>selectProject(item.id).catch(error=>builderNotice(error.message));nav.append(button)}
 if(!projects.length){const empty=document.createElement('p');empty.className='sidebar-empty';empty.textContent='ما عندك مشاريع للحين.';nav.append(empty)}
 return projects;
}
function addBuildMessage(role,text){
 byId('builderMessages').querySelector('.builder-welcome')?.remove();
 const article=document.createElement('article');article.className='build-message '+role;article.textContent=text;byId('builderMessages').append(article);byId('builderMessages').scrollTop=byId('builderMessages').scrollHeight;return article;
}
async function selectProject(id){
 if(projectBusy)return;const {project:next}=await projectApi('/api/projects/'+encodeURIComponent(id));project=next;selectedFile=null;
 byId('projectName').textContent=project.name;byId('allowExecution').checked=project.allowExecution;byId('renameProject').disabled=false;
 byId('runCommand').disabled=!project.allowExecution;
 byId('builderMessages').replaceChildren();for(const message of project.history||[])addBuildMessage(message.role,message.content);
 if(!project.history?.length){const intro=document.createElement('div');intro.className='builder-welcome';intro.innerHTML='<span class="hero-logo">▦</span><h1>خلّ فكرتك تصير تطبيق</h1><p>صف التطبيق، وبيكتب يونس الملفات ويعرض المعاينة قدامك.</p>';byId('builderMessages').append(intro)}
 await Promise.all([loadProjects(),loadFiles()]);await refreshPreview();byId('buildSend').disabled=false;
 if(project.job?.status==='running'){const answer=addBuildMessage('assistant','أعيد متابعة المهمة…');startWatching(project.job.id,answer)}
 else if(project.job?.status==='interrupted')addBuildMessage('assistant',project.job.error||'انقطعت المهمة؛ أرسل متابعة لإكمالها.');
}
async function createProject(name){
 const {project:created}=await projectPost('/api/projects',{name});await selectProject(created.id);return created;
}
async function loadFiles(){
 if(!project)return;const {files}=await projectApi(projectUrl('files'));const nav=byId('files');nav.replaceChildren();
 for(const file of files){const button=document.createElement('button');button.type='button';button.className='file-item'+(file.path===selectedFile?' selected':'');button.textContent=(file.type==='directory'?'▸ ':'')+file.path;button.title=file.path;button.disabled=file.type!=='file';button.onclick=()=>openFile(file.path).catch(error=>builderNotice(error.message));nav.append(button)}
 if(!files.length){const empty=document.createElement('p');empty.className='sidebar-empty';empty.textContent='ملفات المشروع تظهر بعد بدء البناء.';nav.append(empty)}
}
async function openFile(name){
 const {content}=await projectApi(projectUrl('file')+'?path='+encodeURIComponent(name));selectedFile=name;byId('filename').textContent=name;byId('code').value=content;byId('code').dataset.original=content;byId('saveFile').disabled=true;activateBuilderTab('code');await loadFiles();
}
async function refreshPreview(){
 if(!project)return;const {files}=await projectApi(projectUrl('files'));const exists=files.some(file=>file.path==='index.html'&&file.type==='file');
 byId('preview').hidden=!exists;byId('previewEmpty').hidden=exists;byId('preview').src=exists?projectUrl('preview/index.html')+'?v='+Date.now():'about:blank';
}
function activateBuilderTab(name){
 for(const button of document.querySelectorAll('[data-builder-tab]'))button.classList.toggle('active',button.dataset.builderTab===name);
 for(const pane of ['preview','code','run'])byId(pane+'Pane').hidden=pane!==name;
}
for(const button of document.querySelectorAll('[data-builder-tab]'))button.onclick=()=>activateBuilderTab(button.dataset.builderTab);
for(const button of document.querySelectorAll('[data-build-example]'))button.onclick=()=>{byId('buildPrompt').value=button.dataset.buildExample;byId('buildPrompt').focus()};
byId('newProject').onclick=async()=>{const name=prompt('وش اسم المشروع؟','تطبيق جديد');if(name?.trim())try{await createProject(name.trim())}catch(error){builderNotice(error.message)}};
byId('buildForm').onsubmit=async event=>{
 event.preventDefault();if(projectBusy)return;const promptText=byId('buildPrompt').value.trim();if(!promptText)return;
 try{
  if(!project)await createProject(promptText.slice(0,55));
  if(!project.allowExecution&&byId('allowExecution').checked){await projectPost(projectUrl(''),{allowExecution:true},'PATCH');project.allowExecution=true}
  const {jobId}=await projectPost(projectUrl('chat'),{prompt:promptText});byId('buildPrompt').value='';const user=addBuildMessage('user',promptText),answer=addBuildMessage('assistant','يجهّز المشروع…');byId('builderStatus').textContent='المهمة تعمل؛ تعديلات الملفات تظهر مباشرة.';lastJobEvent=-1;startWatching(jobId,answer);void user;
 }catch(error){setProjectBusy(false);builderNotice(error.message)}
};
function startWatching(jobId,answer){
 setProjectBusy(true);clearTimeout(jobTimer);
 const poll=async()=>{try{
  const {job}=await projectApi(projectUrl('events?after='+lastJobEvent));if(!job||job.id!==jobId){setProjectBusy(false);return}
  for(const event of job.events){lastJobEvent=event.id;const data=event.data;if(event.type==='note')answer.textContent=data.message;else if(event.type==='progress')byId('builderStatus').textContent=data.message;else if(event.type==='file'){await loadFiles();await refreshPreview()}else if(event.type==='check')byId('runOutput').textContent=data.command+'\n'+data.output+'\nExit: '+data.exitCode;else if(event.type==='finish'){answer.textContent=data.answer||data.error||data.status;byId('builderStatus').textContent=data.status==='completed'?'اكتمل البناء':'حالة المهمة: '+data.status;setProjectBusy(false);await selectProject(project.id)}}
  if(job.status==='running')jobTimer=setTimeout(poll,700);else{if(projectBusy){answer.textContent=job.answer||job.error||job.status;setProjectBusy(false)}}
 }catch(error){byId('builderStatus').textContent='انقطع الاتصال؛ إعادة المحاولة…';jobTimer=setTimeout(poll,1500)}};
 poll();
}
byId('stopBuild').onclick=()=>project&&projectPost(projectUrl('cancel')).catch(error=>builderNotice(error.message));
byId('refreshFiles').onclick=()=>Promise.all([loadFiles(),refreshPreview()]).catch(error=>builderNotice(error.message));
byId('refreshPreview').onclick=()=>refreshPreview().catch(error=>builderNotice(error.message));
byId('openPreview').onclick=()=>{if(project)window.open(projectUrl('preview/index.html'),'_blank','noopener')};
byId('saveFile').onclick=async()=>{
 if(!project||!selectedFile)return; try{await projectPost(projectUrl('file'),{path:selectedFile,content:byId('code').value},'PUT');byId('code').dataset.original=byId('code').value;byId('saveFile').disabled=true;await refreshPreview();builderNotice('انحفظ الملف');}catch(error){builderNotice(error.message)}
};
byId('code').addEventListener('input',()=>{byId('saveFile').disabled=projectBusy||!selectedFile||byId('code').value===byId('code').dataset.original});
byId('renameProject').onclick=async()=>{
 if(!project)return;const name=prompt('اسم المشروع الجديد:',project.name);if(!name?.trim())return;
 try{await projectPost(projectUrl(''),{name:name.trim()},'PATCH');project.name=name.trim();byId('projectName').textContent=project.name;await loadProjects()}catch(error){builderNotice(error.message)}
};
byId('allowExecution').onchange=async()=>{
 if(!project)return;const previous=project.allowExecution;
 try{await projectPost(projectUrl(''),{allowExecution:byId('allowExecution').checked},'PATCH');project.allowExecution=byId('allowExecution').checked;byId('runCommand').disabled=projectBusy||!project.allowExecution}
 catch(error){byId('allowExecution').checked=previous;builderNotice(error.message)}
};
byId('runCommand').onclick=async()=>{
 if(!project)return;byId('runOutput').textContent='جاري التشغيل…';activateBuilderTab('run');
 try{const result=await projectPost(projectUrl('run'),{command:byId('command').value});byId('runOutput').textContent=result.output+'\nExit: '+result.exitCode;await loadFiles()}
 catch(error){byId('runOutput').textContent=error.message}
};
byId('projectSearchForm').onsubmit=async event=>{
 event.preventDefault();if(!project)return;const query=byId('projectSearch').value.trim();const output=byId('searchResults');output.replaceChildren();if(!query)return;
 try{const {results}=await projectApi(projectUrl('search')+'?q='+encodeURIComponent(query));if(!results.length){output.textContent='ما لقيت نتائج.';return}
  for(const result of results){const button=document.createElement('button');button.type='button';button.className='search-result';const path=document.createElement('strong'),line=document.createElement('span');path.textContent=result.path+':'+result.line;line.textContent=result.text;button.append(path,line);button.onclick=()=>openFile(result.path).then(()=>{const textarea=byId('code'),needle=result.text.trim();const index=textarea.value.indexOf(needle);if(index>=0){textarea.focus();textarea.setSelectionRange(index,index+needle.length)}}).catch(error=>builderNotice(error.message));output.append(button)}
 }catch(error){builderNotice(error.message)}
};
byId('exportProject').onclick=()=>{if(project){const link=document.createElement('a');link.href=projectUrl('export');link.download='project.zip';link.click()}};
byId('undo').onclick=async()=>{if(!project||!confirm('تراجع عن آخر تعديل أو بناء؟'))return;try{await projectPost(projectUrl('undo'));await Promise.all([loadFiles(),refreshPreview()]);builderNotice('تم التراجع عن آخر تعديل')}catch(error){builderNotice(error.message)}};
