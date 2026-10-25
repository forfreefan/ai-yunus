const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ','#39':"'"};
function decodeHtml(value){return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(_,entity)=>{if(entity[0]==='#'){const hex=entity[1].toLowerCase()==='x',code=parseInt(entity.slice(hex?2:1),hex?16:10);return Number.isFinite(code)?String.fromCodePoint(code):''}return entities[entity.toLowerCase()]??'&'+entity+';'})}
function textContent(value){return decodeHtml(value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim()}
function getResults(html,selector,limit){return [...html.matchAll(new RegExp(`<a\\b(?=[^>]*\\bclass=["'][^"']*\\b${selector}\\b[^"']*["'])[^>]*>([\\s\\S]*?)<\\/a>`,'gi'))].slice(0,limit)}
function targetUrl(anchor){
 const href=anchor.match(/\bhref=(["'])(.*?)\1/i)?.[2];if(!href)return '';
 try{const parsed=new URL(decodeHtml(href),'https://duckduckgo.com');const target=parsed.searchParams.get('uddg')||parsed.href;return /^https?:\/\//i.test(target)?target:''}catch{return ''}
}
export function parseSearchResults(html,limit=6){
 const links=getResults(html,'result__a',limit),snippets=getResults(html,'result__snippet',limit);
 return links.map((match,index)=>({title:textContent(match[1]),url:targetUrl(match[0]),snippet:textContent(snippets[index]?.[1]||'')})).filter(item=>item.title&&item.url);
}
export function parseBingSearchResults(html,limit=6){
 const blocks=[...html.matchAll(/<li\b(?=[^>]*\bclass=["'][^"']*\bb_algo\b[^"']*["'])[^>]*>([\s\S]*?)<\/li>/gi)].slice(0,limit);
 return blocks.map(([,block])=>{
  const anchor=block.match(/<h2\b[\s\S]*?<a\b[^>]*href=(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h2>/i),snippet=block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
  if(!anchor)return null;
  try{let url=new URL(decodeHtml(anchor[2]));if(url.hostname==='www.bing.com'||url.hostname.endsWith('.bing.com')){const encoded=url.searchParams.get('u')||'';if(!encoded.startsWith('a1'))return null;url=new URL(Buffer.from(encoded.slice(2),'base64').toString('utf8'))}if(!['http:','https:'].includes(url.protocol))return null;return {title:textContent(anchor[3]),url:url.href,snippet:textContent(snippet?.[1]||'')}}catch{return null}
 }).filter(item=>item?.title&&item.url);
}
function filterRelevantResults(results,query){
 const terms=[...query.toLowerCase().matchAll(/[\p{L}\p{N}]{3,}/gu)].map(match=>match[0]);
 if(!terms.length)return results;
 return results.map(result=>{
  const haystack=`${result.title} ${result.snippet}`.toLowerCase();
  const score=terms.reduce((total,term)=>total+(haystack.includes(term)?1:0),0);
  return {...result,score};
 }).filter(result=>result.score>0).sort((a,b)=>b.score-a.score).map(({score,...result})=>result);
}
export function prepareSearchQuery(query,now=new Date()){
 let cleaned=query.trim().replace(/^(?:(?:وش|ايش|إيش|وشو|ممكن|أبي|ابي|أبغى|ابغى|عطني|اعطني|لو سمحت)\s+)+/u,'').replace(/^(?:ابحث|دور|دوري)\s+(?:(?:لي|لنا)\s+)?(?:عن\s+)?/u,'').replace(/[؟?!،,.]+/g,' ').replace(/\s+/g,' ').trim();
 if(/مبار(?:اة|يات)/u.test(cleaned)){const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Riyadh',day:'numeric',month:'long',year:'numeric'}).format(now);cleaned+=` كرة القدم ${date}`}
 if(isSportsStatsQuery(cleaned)){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Riyadh',year:'numeric',month:'numeric'}).formatToParts(now);
  const year=Number(parts.find(part=>part.type==='year')?.value||new Date(now).getUTCFullYear());
  const month=Number(parts.find(part=>part.type==='month')?.value||1);
  const season=month>=7?`${year}/${String(year+1).slice(-2)}`:`${year-1}/${String(year).slice(-2)}`;
  if(!/(?:\b\d{4}[/-]\d{2,4}\b|\b\d{4}\b|\bseason\b|\bcurrent\b)/i.test(cleaned))cleaned+=` player statistics ${season} goals appearances assists minutes ratings`;
 }
 return cleaned;
}
export function isDateQuestion(query){return /(?:تاريخ اليوم|وش اليوم|ايش اليوم|كم التاريخ|what(?:'s| is) the date today|what date is it)/iu.test(query)}
export function isSportsPredictionQuery(query){return /(?:توقع(?:ك|ات|ي)?|تتوقع|برأيك|وش\s+رايك|وش\s+رأيك|ما\s+رأيك|رأيك).{0,40}مبار(?:اة|يات)|مبار(?:اة|يات).{0,40}(?:توقع(?:ك|ات|ي)?|تتوقع|برأيك|رأيك)/iu.test(query)}
export function isSportsStatsQuery(query){
 const text=String(query||'');
 return [
  /(?:\b(?:stats?|statistics|performance)\b)\s+[\p{L}\p{N}][\p{L}\p{N}._-]*/iu,
  /(?:\u0625\u062d\u0635\u0627\u0626\u064a\u0627\u062a|\u0627\u062d\u0635\u0627\u0626\u064a\u0627\u062a|\u0623\u0631\u0642\u0627\u0645|\u0627\u0631\u0642\u0627\u0645|\u0625\u0646\u062c\u0627\u0632\u0627\u062a|\u0627\u0646\u062c\u0627\u0632\u0627\u062a|\u0623\u062f\u0627\u0621|\u0627\u062f\u0627\u0621)\s+(?:(?:\u0627\u0644\u0644\u0627\u0639\u0628|\u0644\u0627\u0639\u0628|\u0639\u0646)\s+)?[\p{L}\p{N}][\p{L}\p{N}._-]*/iu,
  /(?:\u0643\u0645|\u0648\u0634|\u0645\u0627)\s+(?:\u0639\u062f\u062f\s+)?(?:\u0647\u062f\u0641|\u0623\u0647\u062f\u0627\u0641|\u0627\u0647\u062f\u0627\u0641|\u0645\u0633\u0627\u0647\u0645\u0629|\u0645\u0633\u0627\u0647\u0645\u0627\u062a|\u0627\u0633\u064a\u0633\u062a|\u062a\u0645\u0631\u064a\u0631\u0627\u062a|\u0645\u0634\u0627\u0631\u0643\u0627\u062a|\u062f\u0642\u0627\u0626\u0642|\u062a\u0642\u064a\u064a\u0645|\u0628\u0637\u0627\u0642\u0627\u062a).{0,80}[\p{L}]/iu,
  /(?:\u0645\u0633\u062a\u0648\u0649|\u0623\u062f\u0627\u0621|\u0627\u062f\u0627\u0621)\s+.{0,50}[\p{L}]/iu
 ].some(pattern=>pattern.test(text));
}
export function needsWebSearch(query){
 if(isSportsStatsQuery(query))return true;
 if(isSportsPredictionQuery(query)&&!/(?:نتيجة|النتائج|النتيجة|الآن|مباشر|كم\s+انتهت)/iu.test(query))return false;
 return /مبار(?:اة|يات)|نتائج|ترتيب الدوري|(?:تعرف(?:ين)?|قد\s+سمعت|سمعت)\s+(?:(?:على|عن)\s+)?(?:تطبيق|برنامج|موقع|شركة|خدمة|لعبة|منصة)|(?:وش|ما|ايش|إيش)\s+(?:هو\s+)?(?:تطبيق|برنامج|موقع|شركة|خدمة|لعبة|منصة)|(?:تطبيق|برنامج|موقع|شركة|خدمة|لعبة|منصة)\s+[\p{L}\p{N}][\p{L}\p{N}._-]*.{0,28}(?:وش|ما|هل)\s+(?:هو|هي|هذا|هذي)?|(?:آخر|اخر|أحدث|احدث|جديد(?:ة)?|مستجدات).{0,18}(?:الأخبار|الاخبار|أخبار|اخبار|خبر|تطورات)|(?:الأخبار|الاخبار|أخبار|اخبار|خبر).{0,18}(?:اليوم|الآن|الحالية|الجديدة|العاجلة)|(?:وش|ما)\s+(?:الجديد|آخر التطورات|اخر التطورات|آخر الأخبار|اخر الاخبار|صار|صاير)|الطقس|حالة الجو|(?:كم\s+)?(?:سعر|أسعار)\s+(?:الذهب|النفط|الدولار|الفضة|الأسهم|البيتكوين)|مباشر|آخر المستجدات|أحدث الأخبار|(?:ابحث|دور|دوري)\s+(?:(?:لي|لنا)\s+)?(?:عن\s+)?|من\s+(?:هو|هي)\s+(?:الرئيس|رئيس|الوزير|وزير).{0,35}|(?:today.?s?|latest|recent|current|currently)\s+(?:match|game|news|weather|price|score|version|release)|(?:news|weather|price|score)\s+(?:today|now|current|latest)|(?:latest|recent)\s+news/iu.test(query)
}
export function shouldSearchWeb(query){return needsWebSearch(query)||/(?:أخبار|الاخبار).{0,40}(?:التقنية|الذكاء\s+الاصطناعي)|(?:مصدر|مرجع|تحقق)/iu.test(query)}
export function isUnhelpfulSearchReply(reply){
 return /(?:أعتذر|اعتذر|عذرًا|عذرا|للأسف)?[\s\S]{0,100}(?:لا أعرف|لا اعرف|لم أكن أعرف|لم اكن اعرف|لم أكن أعلم|لم اكن اعلم|ما أعرف|ما اعرف|ما عندي (?:معلومات|معلومة|معرفة|تفاصيل)|لا أملك (?:معلومات|معلومة|معرفة|إجابة|اجابة)|لا توجد لدي (?:معلومات|معلومة|تفاصيل)|لا أعلم|لا اعلم|لا أستطيع(?:\s+(?:البحث|تقديم|الوصول))?|لا استطيع(?:\s+(?:البحث|تقديم|الوصول))?|لا يمكنني(?:\s+(?:البحث|تقديم|الوصول))?|ليس لدي وصول|ما عندي وصول|ما سبق لي أن سمعت|غير مألوف|لست على دراية|غير متأكد|لست متأكد|لم أجد معلومات|لم اجد معلومات|i\s+(?:do not|don't)\s+know|i\s+(?:cannot|can't)\s+(?:search|access|answer)|i(?:'m| am) not familiar|i have not heard of)/iu.test(reply);
}
export function summarizeWebResults(results){
 const items=results.slice(0,5).map(result=>{
  const detail=(result.snippet||'').trim();
  return `- ${result.title}${detail?`: ${detail}`:''}`;
 });
 return `لقيت هذي النتائج من البحث:\n\n${items.join('\n\n')}\n\nتقدر تفتح روابط المصادر تحت للتفاصيل.`;
}
export function isSportsScheduleQuery(query){return /(?:مباريات\s+(?:اليوم|غدًا|غدا|بكرة|الآن)|(?:جدول|مواعيد)\s+(?:المباريات|مباراة)|نتائج\s+(?:المباريات|مباراة)|(?:مباريات|مباراة)\s+(?:اليوم|غدًا|غدا|بكرة|الآن)|كم\s+النتيجة|النتيجة\s+الآن|today.?s? (?:match|game)|current score)/iu.test(query)}
function sportsDateKey(date){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
 return `${values.year}${values.month}${values.day}`;
}
function sportsLocalDateKey(date){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const values=Object.fromEntries(parts.map(part=>[part.type,part.value]));
 return `${values.year}-${values.month}-${values.day}`;
}
function previousSportsDateKey(dateKey){
 const previous=new Date(Date.UTC(Number(dateKey.slice(0,4)),Number(dateKey.slice(4,6))-1,Number(dateKey.slice(6,8))-1));
 return `${previous.getUTCFullYear()}${String(previous.getUTCMonth()+1).padStart(2,'0')}${String(previous.getUTCDate()).padStart(2,'0')}`;
}
export async function fetchEspnSportsSchedule(date=new Date(),fetcher=fetch){
 const dateKey=sportsDateKey(date);
 const headers={Accept:'application/json'};
 const dateKeys=[previousSportsDateKey(dateKey),dateKey];
 const leagues=['ksa.1','eng.1','esp.1','ger.1','ita.1','fra.1'];
 const requests=leagues.flatMap(league=>dateKeys.map(async key=>{
  const url=`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard?dates=${key}`;
  const response=await fetcher(url,{headers,signal:AbortSignal.timeout(7000),redirect:'follow'});
  if(!response.ok)throw Error('ESPN API returned HTTP '+response.status);
  const payload=await response.json();
  return Array.isArray(payload?.events)?payload.events:[];
 }));
 const responses=await Promise.allSettled(requests);
 const successfulResponses=responses.filter(result=>result.status==='fulfilled');
 if(!successfulResponses.length)throw responses[0].reason;
 return [...new Map(successfulResponses.flatMap(result=>result.value).filter(event=>{
  const timestamp=Date.parse(event.date||'');
  return Number.isFinite(timestamp)&&sportsDateKey(new Date(timestamp))===dateKey;
 }).map(event=>[event.id||`${event.date}:${event.name}`,event])).values()].map(event=>{
  const competition=event.competitions?.[0];
  const competitors=Array.isArray(competition?.competitors)?competition.competitors:[];
  const home=competitors.find(item=>item.homeAway==='home')||competitors[0];
  const away=competitors.find(item=>item.homeAway==='away')||competitors[1];
  return {
   strHomeTeam:home?.team?.displayName||home?.team?.name||'',
   strAwayTeam:away?.team?.displayName||away?.team?.name||'',
   strLeague:competition?.altGameNote||event.league?.name||event.season?.slug||event.name||'Soccer',
   strTimestamp:event.date||competition?.date||'',
   strStatus:competition?.status?.type?.state||'',
   intHomeScore:home?.score??null,
   intAwayScore:away?.score??null,
   source:'ESPN'
  };
 }).filter(event=>event.strHomeTeam&&event.strAwayTeam);
}
export async function fetchSportsSchedule(date=new Date(),fetcher=fetch){
 const dateText=sportsLocalDateKey(date);
 try{
  const espnEvents=await fetchEspnSportsSchedule(date,fetcher);
  if(espnEvents.length)return espnEvents;
 }catch(error){
  console.warn('ESPN sports schedule unavailable:',error.message);
 }
 const apiKey=process.env.YOUNES_SPORTS_API_KEY;
 if(!apiKey)return [];
 const url='https://www.thesportsdb.com/api/v1/json/'+encodeURIComponent(apiKey)+'/eventsday.php?d='+dateText+'&s=Soccer';
 const response=await fetcher(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(7000),redirect:'follow'});
 if(!response.ok)throw Error('Sports API returned HTTP '+response.status);
 const payload=await response.json();
 return Array.isArray(payload?.events)?payload.events.filter(event=>event&&event.strHomeTeam&&event.strAwayTeam&&event.dateEvent===dateText).slice(0,20).map(event=>({...event,source:'TheSportsDB'})):[];
}
function formatSportsTime(timestamp,fallback=''){
 if(!timestamp)return fallback;
 const raw=String(timestamp).trim().replace(' ','T');
 const parsed=new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)?raw:raw+'Z');
 if(Number.isNaN(parsed.getTime()))return fallback;
 return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',hour:'numeric',minute:'2-digit'}).format(parsed);
}
export function summarizeSportsSchedule(events,date=new Date()){
 const dateText=new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',dateStyle:'full'}).format(date);
 const source=[...new Set(events.map(event=>event.source).filter(Boolean))].join(' + ')||'Sports data';
 const lines=[...events].sort((a,b)=>Date.parse(a.strTimestamp||'')-Date.parse(b.strTimestamp||'')).slice(0,20).map(event=>{
  const home=String(event.strHomeTeam),away=String(event.strAwayTeam);
  const time=formatSportsTime(event.strTimestamp,String(event.strTime||''));
  const league=String(event.strLeague||'').trim();
  const hasScore=event.strStatus!=='pre'&&event.intHomeScore!==null&&event.intHomeScore!==undefined&&event.intAwayScore!==null&&event.intAwayScore!==undefined;
  const score=hasScore?' '+event.intHomeScore+'-'+event.intAwayScore:'';
  const liveLabel=event.strStatus==='in'?' | \u0645\u0628\u0627\u0634\u0631':'';
  return '- '+home+' × '+away+' | '+time+liveLabel+score+(league?' | '+league:'');
 });
 if(!lines.length)return '\u0644\u0645 \u062a\u0638\u0647\u0631 \u0645\u0628\u0627\u0631\u064a\u0627\u062a \u0645\u062a\u0627\u062d\u0629 \u0641\u064a \u0627\u0644\u0645\u0635\u062f\u0631 \u0644\u0647\u0630\u0627 \u0627\u0644\u064a\u0648\u0645.';
 return '\u0645\u0628\u0627\u0631\u064a\u0627\u062a \u0645\u0633\u062c\u0644\u0629 \u0644\u064a\u0648\u0645 ('+dateText+') \u0641\u064a \u0628\u064a\u0627\u0646\u0627\u062a '+source+':'+String.fromCharCode(10)+lines.join(String.fromCharCode(10))+String.fromCharCode(10)+String.fromCharCode(10)+'\u0627\u0644\u0645\u0648\u0627\u0639\u064a\u062f \u0628\u062a\u0648\u0642\u064a\u062a \u0627\u0644\u0631\u064a\u0627\u0636. \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0645\u062d\u062f\u0648\u062f\u0629 \u0628\u062a\u063a\u0637\u064a\u0629 \u0627\u0644\u0645\u0635\u062f\u0631\u060c \u0648\u0644\u064a\u0633\u062a \u062c\u062f\u0648\u0644\u064b\u0627 \u0634\u0627\u0645\u0644\u064b\u0627 \u0644\u0643\u0644 \u0627\u0644\u062f\u0648\u0631\u064a\u0627\u062a.';
}
export function summarizeSportsResults(results,date){
 const fixtures=new Set();
 for(const result of results){
  let snippet=result.snippet||'';
  const colon=snippet.indexOf(':');if(colon>=0)snippet=snippet.slice(colon+1);
  snippet=snippet.replace(/\s+و(?=[\p{L}])/gu,'، ');
  for(const match of snippet.matchAll(/([\p{L}\p{N}]+(?:\s+[\p{L}\p{N}]+){0,2})\s*[-–—]\s*([\p{L}\p{N}]+(?:\s+[\p{L}\p{N}]+){0,2})(?=$|[\s،؛,.])/gu)){
   const home=match[1].replace(/^(?:أدنوك|روشن)\s+/u,'').trim(),away=match[2].trim();
   const generic=/مباريات|مباراة|جدول|اليوم|لحظة|بلحظة|توقيت|النتائج|الناقل|القنوات|الجمعة|السبت|أكتوبر|موقع|صوت|تابع|لحظي|تحديث|مباشر/u;
   if(home&&away&&!/[0-9٠-٩]/u.test(home+away)&&!generic.test(home)&&!generic.test(away))fixtures.add(`${home} × ${away}`);
  }
 }
 const matches=[...fixtures].slice(0,6);
 return `هذي أبرز مباريات اليوم ${date}:\n\n${matches.length?matches.map(match=>`- ${match}`).join('\n'):'ما ظهرت أسماء مواجهات واضحة في نتائج البحث المتاحة.'}\n\nالمصادر ما تعرض أوقاتًا مؤكدة لكل المباريات؛ تلقى روابطها تحت عشان تتأكد من المواعيد والقنوات.`;
}
export function summarizeSportsTimeResults(results){
 const timed=results.filter(result=>/(?:\d{1,2}(?::\d{2})?\s*(?:صباحًا|مساءً|ص|م|am|pm)|(?:الساعة\s*)?(?:الثامنة|التاسعة|العاشرة|الحادية عشرة|الثانية عشرة))/iu.test(result.snippet||''));
 if(!timed.length)return 'ما ظهرت أوقات بداية المباريات بوضوح في مقتطفات البحث الحالية؛ اللي ظهر أسماء بعض المواجهات فقط. افتح روابط المصادر تحت للتأكد من جدول محدث.';
 return `لقيت أوقاتًا مذكورة في مقتطفات هالمصادر، لكن ما أقدر أربط كل وقت بمباراة من المقتطف وحده:\n\n${timed.slice(0,4).map(result=>`- ${result.title}: ${result.snippet}`).join('\n\n')}`;
}
export async function webSearch(query,fetcher=fetch){
 if(typeof query!=='string'||!query.trim()||query.length>300)throw Error('اكتب عبارة بحث لا تتجاوز 300 حرف');
 const searchQuery=prepareSearchQuery(query),encoded=encodeURIComponent(searchQuery),providers=[
  {name:'DuckDuckGo',url:'https://html.duckduckgo.com/html/?q='+encoded,headers:{'User-Agent':'Mozilla/5.0 YounesLocalChat/1.0','Accept':'text/html'},parse:parseSearchResults},
  {name:'Bing',url:'https://www.bing.com/search?q='+encoded,headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36','Accept':'text/html'},parse:parseBingSearchResults}
 ];
 for(const provider of providers){
  try{
   const response=await fetcher(provider.url,{headers:provider.headers,signal:AbortSignal.timeout(7000),redirect:'follow'});
   if(!response.ok){console.warn(`Web search provider ${provider.name} returned HTTP ${response.status}`);continue}
   const results=filterRelevantResults(provider.parse(await response.text()),searchQuery);
   if(results.length)return results;
   console.warn(`Web search provider ${provider.name} returned no results`);
  }catch(error){console.warn(`Web search provider ${provider.name} failed:`,error.cause?.code||error.name||'unknown error')}
 }
 throw Error('تعذر البحث عبر محركات البحث المتاحة الآن. أعد المحاولة بعد قليل.');
}
