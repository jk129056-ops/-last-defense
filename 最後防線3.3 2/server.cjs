'use strict';

// 《最後防線》聯賽主機。遊戲規則由主機統一計算，裝置只送出操作。
const http = require('node:http');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { networkInterfaces } = require('node:os');
const { randomBytes, randomInt } = require('node:crypto');
const { Battle } = require('./engine.cjs');

const { createGzip, gzipSync, constants } = require('node:zlib');
const PUBLIC = process.env.PUBLIC_MODE === '1';
const STEP = 1000 / 60, FRAME = 1000 / (PUBLIC ? 20 : 24);
const GRACE = 12000, HEARTBEAT = 3000, STALE = 350;
const MAX_BODY = 14000;
const {openLeague}=require('./store.cjs');
const neutral = () => ({ x: 0, y: 0, aim: null, burst: false, ult: false, defend: false });
const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const running = r => r.game?.state === 'play' && !r.paused;
const botCount = r => Math.min(r.bots, 4 - r.members.length);
const roles = r => r.members.map(p => p.role);
const data = event => 'data: ' + JSON.stringify(event) + '\n\n';
function lanAddresses() {
  const preferred = name => /^(en|eth|wl|wi-fi|ethernet)/i.test(name) ? 0 : 1;
  const addresses = Object.entries(networkInterfaces())
    .sort(([a], [b]) => preferred(a) - preferred(b))
    .flatMap(([, list]) => list || [])
    .filter(a => !a.internal && (a.family === 'IPv4' || a.family === 4))
    .map(a => a.address)
    .filter(ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip));
  return [...new Set(addresses)];
}
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function createHost(index, now = () => performance.now(), league=openLeague()) {
  const rooms = new Map(), sessions = new Map(), streams = new Map(), misses = new Map();
  const zipped = PUBLIC ? gzipSync(index,{level:6}) : null;
  // Limit expensive disk rewrites and repeated lobby creation across a shared reverse proxy.
  const budgets = new Map();
  function throttle(key, limit, period) {
    if (!PUBLIC) return;
    const t=now();
    let quota=budgets.get(key);
    if(!quota||quota.until<=t){
      if(budgets.size>=4096){
        for(const [k,q] of budgets)if(q.until<=t)budgets.delete(k);
        if(budgets.size>=4096)fail(429,'目前參賽人數較多，請稍後再試。');
      }
      budgets.set(key,quota={count:0,until:t+period});
    }
    if(++quota.count>limit)fail(429,'操作太頻繁，請稍後再試。');
  }
  function checkJoin(body,ip){
    const time=now();
    for(const [key,v] of misses)if(v.until<=time)misses.delete(key);
    const record=misses.get(ip)||{count:0,until:time+30000};
    if(record.count>=12)fail(429,'房號連續錯誤，請等 30 秒再試。');
    const code=typeof body.code==='string'?body.code.normalize('NFKC').replace(/[\s-]/g,''):'';
    if(!rooms.has(code)){
      record.count++;
      if(misses.size<4096)misses.set(ip,record);
      fail(404,'找不到房間，請確認 6 碼房號與主機網址。');
    }
    body.code=code;
  }
  function create({ mode, map, bots }) {
    if (!['team', 'race', 'contest','trial'].includes(mode) || (mode==='trial'&&bots!==0) || !integer(map, 12) || map === 9 || !integer(bots, 2))
      fail(400, '請確認模式、地圖和電腦人數。');
    if (rooms.size >= 32) fail(429, '目前房間已滿，請稍後再試。');
    let code;
    do {
      code = String(randomInt(100000,1000000));
    } while (rooms.has(code));
    const room = { code, mode, map, bots, members: [], game: null, sounds: [] };
    rooms.set(code, room);
    return room;
  }
  function joinRoom(body, isHost) {
    if (!integer(body.role, 4)) fail(400, '請選擇有效的角色。');
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const seat=league.lookup(body.identity);
    if(isHost&&body.mode==='trial'&&!seat.key)fail(400,'參加聯賽前請建立 ID。');
    if(seat.key&&Array.from(sessions.values()).some(m=>m.key===seat.key))fail(409,'這個 ID 已在另一場遊戲中。');
    const r = isHost ? create(body) : rooms.get(code);
    if (!r) fail(404, '找不到房間，請確認房號和主機網址。');
    if (r.game) fail(409, '比賽已開始，請等房主返回大廳。');
    if (r.members.length >= 4) fail(409, '房間已滿，最多可容納 4 位玩家。');
    const token = randomBytes(24).toString('hex');
    const streamKey = PUBLIC ? randomBytes(24).toString('hex') : token;
    const p = {
      ...seat,streamKey,identity:body.identity,room: r, token, role: body.role, stream: null, offlineAt: now(),
      controls: neutral(), seq: -1, inputAt: -Infinity
    };
    r.members.push(p);
    sessions.set(token, p);
    streams.set(streamKey,p);
    if(r.mode==='trial')start(r);else broadcast(r);
    return { token, streamKey, code: r.code };
  }

  // Only public state goes into event messages. A player's session token is private.
  function state(r, sounds = []) {
    if (!r.game) return {
      type: 'lobby', code: r.code, mode: r.mode, map: r.map,
      roles: roles(r), profiles:r.members.map(m=>m.profile||null), bots: botCount(r)
    };
    return {
      type: 'game', match: r.match, paused: r.paused,
      game: r.game.snapshot(), sounds, credit:r.credit
    };
  }
  function send(p, event) {
    const out = p.stream;
    if (!out || out.destroyed || out.writableEnded) return;
    if (out.writableNeedDrain) {
      p.pending = true;
      return;
    }
    const you = p.room.members.indexOf(p);
    const first=event.type==='game'&&p.sentMatch!==event.match;
    if(first)p.sentMatch=event.match;
    const cards=first?{profiles:p.room.members.map(m=>m.profile||null)}:{};
    if (!out.write(data({ ...event,...cards,you,host:you===0 }))) p.blockedAt = now();
  }
  function broadcast(r) {
    if(r.game?.ranked&&r.game.state==='over'&&!r.credit){
      try{
        const counted=league.settle(r.match,r.mode,r.members.map((p,i)=>({key:p.key,city:p.profile?.city,player:r.game.players[i]})));
        r.credit=counted?'ok':'guest';
      }catch{r.credit='error';console.error('聯賽積分儲存失敗，請檢查資料夾權限及可用空間。');}
    }
    const t = now();
    const event = state(r, r.sounds.splice(0));
    for (const p of r.members) send(p, event);
    r.heartbeat = t + HEARTBEAT;
    r.frame = t + FRAME;
  }
  function connect(token, res, compressed) {
    const out=compressed?createGzip({level:1,memLevel:5,flush:constants.Z_SYNC_FLUSH}):res;
    res.writeHead(200, {
      ...(compressed?{'Content-Encoding':'gzip',Vary:'Accept-Encoding'}:{}),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive'
    });
    if(compressed){
      out.on('error',()=>res.destroy());
      res.on('close',()=>out.destroy());
      out.pipe(res);
    }
    const p = streams.get(token);
    if (!p) return out.end(data({ type: 'closed', reason: '連線已失效，請重新加入房間。' }));
    res.socket.setNoDelay(true);
    res.socket.setKeepAlive(true, 1000);
    res.setTimeout(0);
    const old = p.stream;
    p.sentMatch=null;
    p.stream = out;
    if(compressed)out.on('close',()=>{if(!res.writableEnded)res.destroy();});
    p.blockedAt = null;
    p.pending = false;
    old?.end(data({ type: 'closed', reason: '已在另一個視窗連線。' }));
    res.on('close', () => {
      if (p.stream !== out) return;
      p.stream = null;
      p.offlineAt = now();
      p.controls = neutral();
    });
    // Never enqueue old frames for a slow connection. Resync when the queue clears.
    out.on('drain', () => {
      if (p.stream !== out) return;
      p.blockedAt = null;
      if (p.pending) {
        p.pending = false;
        send(p, state(p.room));
      }
    });
    out.write('retry: 1000\n\n');
    send(p, state(p.room));
  }
  function reset(r) {
    r.game = null;
    r.paused = false;
    r.sounds.length = 0;
    for (const p of r.members) p.controls = neutral();
    broadcast(r);
  }
  function leave(p, timedOut = false) {
    const r = p.room;
    const host = r.members[0] === p;
    const reason = host ? (timedOut ? '房主連線中斷，房間已關閉。' : '房主已關閉房間。')
                        : (timedOut ? '連線逾時，請重新加入房間。' : '已離開房間。');
    for (const other of host ? r.members : [p]) {
      sessions.delete(other.token);
      streams.delete(other.streamKey);
      const out = other.stream;
      other.stream = null;
      if (out && !out.destroyed) out.end(data({ type: 'closed', reason }));
    }
    if (host) rooms.delete(r.code);
    else {
      r.members.splice(r.members.indexOf(p), 1);
      reset(r);
    }
  }
  function start(r) {
    if (r.game && r.game.state !== 'over') fail(409, '比賽已開始。');
    if (r.mode!=='trial'&&r.members.length < 2) fail(409, '需要至少 2 位真人玩家才能開始。');
    r.credit='';
    r.match = randomBytes(12).toString('hex');
    r.sounds.length = 0;
    r.game = new Battle({
      mode: r.mode, map: r.map, humans: r.members.length,
      bots: botCount(r), roles: roles(r), online: true
    }, name => r.sounds.push(name));
    r.paused = false;
    r.next = now() + STEP;
    for (const p of r.members) {
      p.controls = neutral();
      p.seq = -1;
    }
    broadcast(r);
  }
  function input(p, { x, y, aim = null, burst = false, ult = false, defend=false, seq }) {
    if (!Number.isSafeInteger(seq) || seq < 0 || !Number.isFinite(x) || !Number.isFinite(y) ||
        Math.abs(x) > 1 || Math.abs(y) > 1 || typeof burst !== 'boolean' || typeof ult !== 'boolean' || typeof defend !== 'boolean' ||
        (aim !== null && (!Number.isFinite(aim?.x) || !Number.isFinite(aim?.y))))
      fail(400, '無效的操作資料。');
    if (seq <= p.seq || !running(p.room)) return;
    p.seq = seq;
    p.inputAt = now();
    const bound = n => Math.max(-4096, Math.min(4096, n));
    p.controls = {
      x, y, aim: aim && { x: bound(aim.x), y: bound(aim.y) },
      burst: burst || p.controls.burst, ult: ult || p.controls.ult, defend: defend || p.controls.defend
    };
  }
  function act(body) {
    const p = sessions.get(body.token);
    if (!p) fail(401, '連線已失效，請重新加入房間。');
    const r = p.room, a = body.action;
    if (['start', 'back', 'upgrade', 'route', 'finish'].includes(a) && p !== r.members[0])
      fail(403, '此操作僅限房主。');
    if (a === 'leave') return leave(p);
    if (a === 'input') {
      if (body.match == null || body.match === r.match) input(p, body);
      return;
    }
    if (a === 'role') {
      if (r.game) fail(409, '請返回大廳再更換角色。');
      if (!integer(body.role, 4)) fail(400, '請選擇有效的角色。');
      p.role = body.role;
      broadcast(r);
      return;
    }
    if (a === 'back') return r.mode==='trial'?leave(p):reset(r);
    if (a === 'start') return start(r);
    if (a === 'pause' || a === 'resume') {
      if (r.game?.state !== 'play') fail(409, '目前無法暫停或繼續遊戲。');
      if (r.paused === (a === 'pause')) return;
      r.paused = a === 'pause';
    } else if (['route','upgrade','finish'].includes(a)) {
      if (r.game?.state!=='upgrade'||body.stage!==r.game.wave||body.match!==r.match)
        fail(409,'這一關已經結束。');
      if(a==='finish'){
        if(!r.game.final&&!r.game.trial)fail(409,'請先擊敗最終魔王。');
        r.game.finish();broadcast(r);return;
      }
      if(!r.game.routes.includes(body.map))fail(409,'請選擇尚未闖過的地圖。');
      if(a==='route'){
        r.game.route(body.map);broadcast(r);return;
      }
      if (r.game?.state !== 'upgrade' || !Number.isInteger(body.choice) ||
          !r.game.choices.includes(body.choice)) fail(409, '請選擇畫面上的升級項目。');
      r.game.improve(body.choice,body.map);
    } else fail(400, '無效的房間操作。');
    for (const member of r.members) member.controls = neutral();
    r.next = now() + STEP;
    broadcast(r);
  }

  function tick() {
    const t = now();
    for (const r of rooms.values()) {
      for (let i = r.members.length - 1; i >= 0; i--) {
        const p = r.members[i];
        if (p.stream && p.blockedAt != null && t - p.blockedAt >= GRACE) {
          p.stream.destroy();
          leave(p, true);
        } else if (!p.stream && t - p.offlineAt >= GRACE) leave(p, true);
      }
      if (!rooms.has(r.code)) continue;
      if (!running(r)) {
        if (t >= r.heartbeat) {
          if (r.game) {
            for (const p of r.members)
              if (p.stream && !p.stream.writableNeedDrain) p.stream.write(': ping\n\n');
            r.heartbeat = t + HEARTBEAT;
          } else broadcast(r);
        }
        continue;
      }
      // Fixed 60 Hz simulation independent of refresh rate or device speed.
      r.next = Math.max(r.next, t - 100);
      while (t >= r.next && running(r)) {
        const controls = r.members.map(p => {
          if (t - p.inputAt > STALE) p.controls = neutral();
          const current = { ...p.controls };
          p.controls.burst = p.controls.ult = p.controls.defend = false;
          return current;
        });
        r.game.step(1 / 60, controls);
        const fast = r.game.race && !r.game.players.some(p => !p.cpu && p.hp > 0);
        r.next += fast ? STEP / 6 : STEP;
      }
      if (t >= r.frame || !running(r)) {
        const nextFrame = Math.max(r.frame + FRAME, t);
        broadcast(r);
        r.frame = nextFrame;
      }
    }
  }

  async function readBody(req) {
    if (Number(req.headers['content-length']) > MAX_BODY) fail(413, '送出的資料過長。');
    let size = 0, chunks = [];
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > MAX_BODY) {
        req.resume();
        fail(413, '送出的資料過長。');
      }
      chunks.push(chunk);
    }
    let value;
    try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, '請傳送有效的 JSON 資料。');
    return value;
  }

  async function handle(req, res) {
    function json(status, value) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    }
    try {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('X-Frame-Options', 'DENY');
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;
      if(req.method==='GET'&&path==='/healthz')return json(200,{ok:true});
      const gzip=PUBLIC&&/(^|,)\s*gzip\s*(,|$)/i.test(req.headers['accept-encoding']||'');
      if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
        const compressed=zipped&&gzip;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8',Vary:'Accept-Encoding',
          ...(compressed?{'Content-Encoding':'gzip'}:{}) });
        res.end(compressed?zipped:index);
        return;
      }
      const { origin, host } = req.headers;
      const external=PUBLIC&&process.env.RENDER_EXTERNAL_HOSTNAME;
      const viaProxy=external&&origin==='https://'+external;
      if (!host || (origin && !viaProxy && origin !== 'http://' + host && origin !== 'https://' + host) ||
          req.headers['sec-fetch-site'] === 'cross-site') fail(403, '請使用同一個主機網址。');
      const localHost=!PUBLIC&&/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
            /^(::1|(::ffff:)?127\.0\.0\.1)$/.test(req.socket.remoteAddress);
      if(req.method==='GET'&&path==='/api/invitation'){
        const ip=localHost?lanAddresses()[0]:null;
        return json(200,{lanUrl:ip?'http://'+ip+':'+req.socket.localPort:'',localHost});
      }
      if (req.method === 'GET' && path === '/api/events') return connect(url.searchParams.get('token'), res, gzip);
      if (req.method !== 'POST' || !['/api/create','/api/join','/api/act','/api/profile','/api/board'].includes(path))
        fail(404, '找不到這個頁面。');
      if((path==='/api/profile'||path==='/api/board')&&!/^application\/json\b/i.test(req.headers['content-type']||''))fail(400,'請使用遊戲內選單。');
      const body = await readBody(req);
      // Only use the final proxy hop for rate limiting on the managed host.
      const client=external?String(req.headers['x-forwarded-for']||'').split(',').pop().trim().slice(0,65)||req.socket.remoteAddress:req.socket.remoteAddress;
      if(path==='/api/profile'){
        throttle('edit:'+client,40,60000);throttle('profiles',20,1000);
      }
      if(path==='/api/create')throttle('room:'+client,32,60000);
      if(path==='/api/board')throttle('boards',120,1000);
      if(path==='/api/board')return json(200,league.board(body));
      if(path==='/api/profile'){
        if(Array.from(sessions.values()).some(p=>p.key&&p.identity===body.identity))fail(409,'離開房間後才能修改玩家資料。');
        return json(200,{profile:league.register(body.identity,body.profile)});
      }
      if (path === '/api/act') {
        act(body);
        json(200, {});
      } else {
        const creating = path === '/api/create';
        if(!creating)checkJoin(body,client);
        const reply = joinRoom(body, creating);
        if (creating && localHost) {
          const ip = lanAddresses()[0];
          if (ip) reply.lanUrl = 'http://' + ip + ':' + req.socket.localPort;
        }
        json(200, reply);
      }
    } catch (err) {
      if (res.headersSent) return res.destroy();
      if (!err.status) console.error('處理連線時發生錯誤。');
      json(err.status || 500, { error: err.status ? err.message : '主機暫時無法處理連線。' });
    }
  }
  return { handle, tick };
}

function launch() {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  if (!integer(port, 65535)) {
    console.error('請將 PORT 設為 0 到 65535 的整數。');
    process.exitCode = 1;
    return;
  }
  const filename=process.env.LEAGUE_FILE||join(__dirname,'聯賽資料','league.json');
  if(PUBLIC){
    if(!process.env.LEAGUE_FILE)throw Error('請指定聯賽資料的永久儲存路徑 LEAGUE_FILE。');
    const fs=require('node:fs'),dir=require('node:path').dirname(filename);
    fs.accessSync(dir,fs.constants.W_OK);
  }
  const app = createHost(readFileSync(join(__dirname, 'index.html')),undefined,openLeague(filename));
  console.log('聯賽紀錄存放於 '+filename);
  const server = http.createServer({ requestTimeout: 12000, headersTimeout: 10000 }, app.handle);
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE'
      ? '連接埠 ' + port + ' 使用中，請關閉先前的主機，或指定其他 PORT。'
      : '無法啟動遊戲主機，請檢查 HOST 與 PORT。');
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    const timer = setInterval(app.tick, 8);
    timer.unref();
    const local = server.address();
    const any = local.address === '0.0.0.0' || local.address === '::';
    const url = ip => 'http://' + (ip.includes(':') ? '[' + ip + ']' : ip) + ':' + local.port + '/';
    console.log('\n《最後防線》遊戲主機已啟動。');
    if(PUBLIC){
      console.log('雲端聯賽主機已就緒。請使用代管平台提供的 HTTPS 網址。');
      return;
    }
    console.log('本機開啟 ' + url(any || local.address === '127.0.0.1' ? 'localhost' : local.address));
    if (process.argv.includes('--open') && process.platform === 'darwin') {
      const { execFile } = require('node:child_process');
      execFile('/usr/bin/open', [url('localhost')+(process.argv.includes('--rooms')?'#rooms':'')], err => {
        if (err) console.log('請在瀏覽器開啟上方的本機網址。');
      });
    }
    if (any) {
      for (const ip of lanAddresses()) console.log('區域網路 ' + url(ip));
    }
    console.log('多人累積積分請點「縣市戰」→「邀請參賽」，朋友掃碼後即可各自挑戰個人競賽。');
    console.log('房主建立房間後，請同一網路的朋友用瀏覽器開啟主機的區域網路網址，輸入 6 碼房號加入，或直接掃描房間 QR Code。');
    console.log('請只在信任的網路使用。遊戲期間保留此視窗，按 Ctrl+C 關閉主機。\n');
  });
}

if (require.main === module) launch();
module.exports = { createHost };
