'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const League=require('./league.cjs');
function privateKey(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Object.assign(new Error('玩家憑證無效，請回到玩家設定。'),{status:401});
  return createHash('sha256').update(token).digest('hex');
}
function openLeague(filename){
  let data=League.empty();
  if(filename&&fs.existsSync(filename)){
    data=JSON.parse(fs.readFileSync(filename,'utf8'));
    if(data?.version!==1||!data.users||!Array.isArray(data.recent))throw Error('聯賽資料格式有誤，請檢查備份。');
  }
  function commit(edit){
    const next={...data,users:{...data.users},recent:data.recent.slice()};
    const result=edit(next);
    if(result===false)return false;
    if(filename){
      fs.mkdirSync(path.dirname(filename),{recursive:true,mode:0o700});
      const tmp=filename+'.'+process.pid+'.new';
      fs.writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flush:true});
      fs.renameSync(tmp,filename);
    }
    data=next;return result;
  }
  return {
    lookup(token){
      if(!token)return {};
      const key=privateKey(token),profile=data.users[key]?.profile;
      if(!profile)throw Object.assign(new Error('這台主機找不到資料，請到玩家設定重新儲存。'),{status:409});
      return {key,profile};
    },
    register(token,profile){
      const key=privateKey(token);
      return commit(db=>{
        if(db.users[key])db.users[key]={...db.users[key]};
        return League.register(db,key,profile);
      });
    },
    settle(match,mode,entries){
      return commit(db=>{
        for(const {key} of entries)if(key&&db.users[key])db.users[key]=structuredClone(db.users[key]);
        return League.award(db,match,mode,entries);
      });
    },
    board(opt){return League.board(data,opt,opt.identity?privateKey(opt.identity):'');}
  };
}
module.exports={openLeague};
