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
 return cleaned;
}
export function isDateQuestion(query){return /(?:تاريخ اليوم|وش اليوم|ايش اليوم|كم التاريخ|what(?:'s| is) the date today|what date is it)/iu.test(query)}
export function needsWebSearch(query){return /مبار(?:اة|يات)|نتائج|ترتيب الدوري|(?:تعرف(?:ين)?|قد\s+سمعت|سمعت)\s+(?:(?:على|عن)\s+)?(?:تطبيق|برنامج|موقع|شركة|خدمة|لعبة|منصة)|(?:وش|ما|ايش|إيش)\s+(?:هو\s+)?(?:تطبيق|برنامج|موقع|شركة|خدمة|لعبة|منصة)|(?:تطبيق|برنامج|موقع|شركة|خدمة|لعبة|منصة)\s+[\p{L}\p{N}][\p{L}\p{N}._-]*.{0,28}(?:وش|ما|هل)\s+(?:هو|هي|هذا|هذي)?|(?:آخر|اخر|أحدث|احدث|جديد(?:ة)?|مستجدات).{0,18}(?:الأخبار|الاخبار|أخبار|اخبار|خبر|تطورات)|(?:الأخبار|الاخبار|أخبار|اخبار|خبر).{0,18}(?:اليوم|الآن|الحالية|الجديدة|العاجلة)|(?:وش|ما)\s+(?:الجديد|آخر التطورات|اخر التطورات|آخر الأخبار|اخر الاخبار|صار|صاير)|الطقس|حالة الجو|(?:كم\s+)?(?:سعر|أسعار)\s+(?:الذهب|النفط|الدولار|الفضة|الأسهم|البيتكوين)|مباشر|آخر المستجدات|أحدث الأخبار|(?:ابحث|دور|دوري)\s+(?:(?:لي|لنا)\s+)?(?:عن\s+)?|من\s+(?:هو|هي)\s+(?:الرئيس|رئيس|الوزير|وزير).{0,35}|(?:today.?s?|latest|recent|current|currently)\s+(?:match|game|news|weather|price|score|version|release)|(?:news|weather|price|score)\s+(?:today|now|current|latest)|(?:latest|recent)\s+news/iu.test(query)}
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
export function isSportsScheduleQuery(query){return /مبار(?:اة|يات)|نتائج المباريات|مواعيد المباريات|today.?s? (?:match|game)|current score/i.test(query)}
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
