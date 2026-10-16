import {spawn} from 'node:child_process';
const commands={'npm install':['npm',['install']],'npm run build':['npm',['run','build']],'npm test':['npm',['test']],'npm run lint':['npm',['run','lint']],'git status':['git',['status','--short']]};
export const commandNames=Object.keys(commands);
export function run(root,command,signal,onOutput=()=>{}){if(!commands[command])throw Error('Command not allowed');if(signal?.aborted)throw Error('Cancelled');return new Promise(resolve=>{let output='',finished=false,timedOut=false;const [exe,args]=commands[command];
 // Only fixed allowlisted arguments enter cmd.exe, never model/user strings.
 const win=process.platform==='win32';const proc=spawn(win?(process.env.ComSpec||'cmd.exe'):exe,win?['/d','/s','/c',exe+' '+args.join(' ')]:args,{cwd:root,windowsHide:true,shell:false,detached:!win,env:{...process.env,CI:'1',NO_COLOR:'1'}});
 const append=x=>{output=(output+x.toString()).slice(-50000);onOutput(x.toString())};proc.stdout.on('data',append);proc.stderr.on('data',append);
 const stop=()=>{if(!proc.pid)return;if(win){const k=spawn('taskkill',['/pid',String(proc.pid),'/t','/f'],{windowsHide:true});k.on('error',()=>proc.kill())}else{try{process.kill(-proc.pid,'SIGKILL')}catch{proc.kill('SIGKILL')}}};
 const timeout=setTimeout(()=>{timedOut=true;stop()},command==='npm install'?180000:120000);const cancel=()=>stop();signal?.addEventListener('abort',cancel,{once:true});
 const finish=code=>{if(finished)return;finished=true;clearTimeout(timeout);signal?.removeEventListener('abort',cancel);resolve({output,exitCode:code??-1,timedOut,cancelled:!!signal?.aborted})};proc.on('error',e=>{append(e.message);finish(-1)});proc.on('close',finish);
})}
