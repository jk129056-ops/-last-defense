// Both types of leaderboard apply the same rules. The host only accepts scores from its own Battle.
const League=(()=>{
  const cities=['臺北市','新北市','基隆市','桃園市','新竹市','新竹縣','苗栗縣','臺中市','彰化縣','南投縣','雲林縣','嘉義市','嘉義縣','臺南市','高雄市','屏東縣','宜蘭縣','花蓮縣','臺東縣','澎湖縣','金門縣','連江縣'];
  const size=8;
  const empty=()=>({version:1,users:{},recent:[]});
  const err=(msg,status=400)=>{throw Object.assign(new Error(msg),{status});};
  const clean=n=>typeof n==='string'?n.normalize('NFKC').trim():'';
  const fold=n=>clean(n).toLowerCase().replaceAll('台','臺');
  const validRole=r=>Number.isInteger(r)&&r>=0&&r<5;
  function validate(input){
    const id=clean(input?.id),city=input?.city||'',avatar=input?.avatar??null;
    if(!/^[\p{L}\p{M}\p{N}_-]{2,12}$/u.test(id)||!/[\p{L}\p{N}]/u.test(id)||/^(?:CPU|P)\d+$/i.test(id))err('ID 請用 2～12 個中英文字、數字、底線或短橫，避開 P1、CPU1 等代號。');
    if(city!==''&&!cities.includes(city))err('請選擇有效縣市。');
    // User pictures are 48 x 48 opaque RGB pixels. No filenames, EXIF, markup or executable formats.
    if(avatar!==null&&!validRole(avatar)&&!(typeof avatar==='string'&&avatar.length===9216&&/^[A-Za-z0-9+/]+$/.test(avatar)))err('頭像格式無效，請重新選擇。');
    return {id,city,avatar};
  }
  function register(db,key,input){
    if(!/^[a-f0-9]{64}$/.test(key))err('玩家識別資料無效。');
    const profile=validate(input);
    for(const [k,u] of Object.entries(db.users)){
      if(k!==key&&fold(u.profile.id)===fold(profile.id))err('這個 ID 已有人使用，請換一個。',409);
    }
    const user=db.users[key]??={stats:{},role:0};
    user.profile=profile;return profile;
  }
  function update(s,p){
    s.games++;s.total+=p.score;
    if(p.score>s.best||p.score===s.best&&p.stages>s.alsoStages){s.best=p.score;s.alsoStages=p.stages;}
    if(p.stages>s.level||p.stages===s.level&&p.score>s.alsoScore){s.level=p.stages;s.alsoScore=p.score;}
  }
  function award(db,match,mode,entries){
    if(!match||db.recent.includes(match)||!['trial','contest'].includes(mode))return false;
    const seen=new Set();
    for(const {key,city,player:p} of entries){
      if(!key||!Object.hasOwn(db.users,key)||seen.has(key)||!p||p.cpu)continue;
      if(![p.stages,p.score].every(n=>Number.isSafeInteger(n)&&n>=0)||!validRole(p.role))continue;
      const u=db.users[key],place=cities.includes(city)?city:'';
      const bucket=mode+'|'+place;
      const s=u.stats[bucket]??={mode,city:place,total:0,level:0,best:0,games:0,alsoStages:0,alsoScore:0};
      update(s,p);u.role=p.role;seen.add(key);
    }
    if(!seen.size)return false;
    db.recent.push(match);if(db.recent.length>2048)db.recent.shift();
    return true;
  }
  function board(db,opt={},self=''){
    const {kind='best',mode='all',city='',search='',page=1,locate=false}=opt;
    if(!['best','level','total','city'].includes(kind)||!['all','trial','contest'].includes(mode)||city&&!cities.includes(city))err('排行榜選項錯誤。');
    const teams=kind==='city',roster=[],groups=new Map(cities.map(city=>[city,{id:city,city,total:0,games:0,count:0}]));
    for(const [key,u] of Object.entries(db.users)){
      const row={...u.profile,role:u.role,best:0,level:0,total:0,games:0,alsoStages:0,alsoScore:0};
      const contributed=new Set();
      for(const s of Object.values(u.stats)){
        if(mode!=='all'&&s.mode!==mode)continue;
        if(teams){
          if(!s.city)continue;
          const g=groups.get(s.city);g.total+=s.total;g.games+=s.games;
          if(!contributed.has(s.city))g.count++;
          contributed.add(s.city);continue;
        }
        if(city&&s.city!==city)continue;
        row.total+=s.total;row.games+=s.games;
        if(s.best>row.best||s.best===row.best&&s.alsoStages>row.alsoStages){row.best=s.best;row.alsoStages=s.alsoStages;}
        if(s.level>row.level||s.level===row.level&&s.alsoScore>row.alsoScore){row.level=s.level;row.alsoScore=s.alsoScore;}
      }
      if(row.games){row.mine=key===self;if(city)row.city=city;roster.push(row);}
    }
    const rows=teams?[...groups.values()]:roster;
    if(teams)for(const g of rows)g.mine=db.users[self]?.profile.city===g.city;
    const diff=kind==='best'?(a,b)=>b.best-a.best||b.alsoStages-a.alsoStages:kind==='level'?(a,b)=>b.level-a.level||b.alsoScore-a.alsoScore:(a,b)=>b.total-a.total;
    rows.sort((a,b)=>diff(a,b)||a.id.localeCompare(b.id,'zh-TW'));
    let place=0;
    rows.forEach((r,i)=>{if(!i||diff(r,rows[i-1]))place=i+1;r.place=r.games?place:0;});
    const mine=rows.find(p=>p.mine),q=fold(search).slice(0,30);
    const shown=q&&!locate?rows.filter(p=>fold(p.id).includes(q)):rows;
    const pages=Math.max(1,Math.ceil(shown.length/size));
    const current=locate&&mine?Math.floor(rows.indexOf(mine)/size)+1:Math.min(pages,Math.max(Number.isSafeInteger(page)?page:1,1));
    const brief=p=>p&&({id:p.id,place:p.place,total:p.total,best:p.best,level:p.level});
    return {rows:shown.slice((current-1)*size,current*size),pages,current,total:rows.filter(p=>p.games).length,found:shown.length,me:brief(mine),leader:brief(rows[0]?.games?rows[0]:null)};
  }
  return {validate,empty,register,award,board,cities,validRole};
})();

module.exports=League;
