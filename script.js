(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const $score = $('#score'), $coins = $('#coins'), $lives = $('#lives'), $time = $('#time');
  const $overlay = $('#overlay'), $title = $('#overlayTitle'), $text = $('#overlayText'), $start = $('#startBtn');
  const keys = Object.create(null);

  const GRAVITY = 0.62;
  const FRICTION = 0.82;
  let state = 'menu', levelIndex = 0, score = 0, coins = 0, lives = 3;
  let seconds = 120, lastTime = 0, timerAccumulator = 0, cameraX = 0, soundOn = true;
  let player, platforms, pickups, enemies, flag, particles = [], levelWidth = 2800;

  const levels = [
    { name: 'GREEN HILLS', width: 2800, platforms: [
      [0,480,650,60],[740,480,520,60],[1360,480,500,60],[1970,480,830,60],
      [270,380,130,22],[500,320,120,22],[850,390,150,22],[1080,330,120,22],
      [1480,380,140,22],[1710,310,130,22],[2100,390,150,22],[2380,325,130,22]
    ], coins:[[310,340],[355,340],[540,280],[890,350],[930,350],[1120,290],[1520,340],[1750,270],[2140,350],[2420,285]], enemies:[500,960,1580,2200] },
    { name: 'DUSK VALLEY', width: 3100, platforms: [
      [0,480,480,60],[560,480,420,60],[1060,480,440,60],[1580,480,430,60],[2100,480,1000,60],
      [170,370,120,22],[390,310,110,22],[700,390,120,22],[900,320,110,22],
      [1190,370,130,22],[1450,300,120,22],[1710,380,120,22],[1930,315,110,22],[2290,380,140,22],[2560,320,130,22]
    ], coins:[[205,330],[425,270],[740,350],[940,280],[1230,330],[1490,260],[1750,340],[1970,275],[2340,340],[2610,280]], enemies:[340,820,1280,1800,2440] },
    { name: 'SKY CASTLE', width: 3400, platforms: [
      [0,480,420,60],[500,480,400,60],[980,480,400,60],[1460,480,420,60],[1960,480,420,60],[2520,480,880,60],
      [180,370,120,22],[400,300,110,22],[650,380,120,22],[860,300,110,22],
      [1120,370,120,22],[1350,290,120,22],[1600,370,130,22],[1840,290,120,22],
      [2150,380,130,22],[2390,300,110,22],[2700,370,130,22],[2960,290,130,22]
    ], coins:[[215,330],[435,260],[690,340],[900,260],[1160,330],[1390,250],[1640,330],[1880,250],[2190,340],[2430,260],[2740,330],[3000,250]], enemies:[300,760,1200,1690,2250,2820] }
  ];

  function loadLevel(index) {
    const data = levels[index];
    levelWidth = data.width;
    platforms = data.platforms.map(([x,y,w,h]) => ({x,y,w,h}));
    pickups = data.coins.map(([x,y]) => ({x,y,r:10,taken:false}));
    enemies = data.enemies.map((x,i) => ({x,y:446,w:34,h:30,vx:i%2 ? -1.15 : 1.15,alive:true,min:x-95,max:x+95}));
    flag = {x:levelWidth-125,y:345,w:24,h:135};
    player = {x:55,y:390,w:30,h:42,vx:0,vy:0,onGround:false,invuln:0};
    cameraX = 0; particles = []; seconds = 120; timerAccumulator = 0;
    updateHud();
  }

  function updateHud() {
    $score.text(String(score).padStart(6,'0'));
    $coins.text(String(coins).padStart(2,'0'));
    $lives.text(lives);
    $time.text(seconds);
  }

  function showOverlay(title, message, buttonText) {
    $title.text(title); $text.text(message); $start.text(buttonText);
    $overlay.removeClass('hidden');
  }
  function hideOverlay() { $overlay.addClass('hidden'); }

  function startGame() {
    if (state === 'menu' || state === 'over' || state === 'won') {
      score = 0; coins = 0; lives = 3; levelIndex = 0;
    }
    loadLevel(levelIndex); state = 'playing'; hideOverlay(); lastTime = performance.now();
  }

  function jump() {
    if (state === 'playing' && player.onGround) {
      player.vy = -13.2; player.onGround = false; beep(420,0.07);
    }
  }

  function beep(freq, duration) {
    if (!soundOn) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const audio = beep.audio || (beep.audio = new AudioCtx());
      const osc = audio.createOscillator(), gain = audio.createGain();
      osc.frequency.value = freq; osc.type = 'square';
      gain.gain.setValueAtTime(0.035, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
      osc.connect(gain); gain.connect(audio.destination);
      osc.start(); osc.stop(audio.currentTime + duration);
    } catch (_) {}
  }

  function rects(a,b) {
    return a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
  }

  function update(dt) {
    if (state !== 'playing') return;
    timerAccumulator += dt;
    if (timerAccumulator >= 1000) {
      seconds--; timerAccumulator -= 1000; updateHud();
      if (seconds <= 0) { loseLife('TIME UP!'); return; }
    }

    const left = keys.ArrowLeft || keys.KeyA, right = keys.ArrowRight || keys.KeyD;
    if (left) player.vx -= 0.65;
    if (right) player.vx += 0.65;
    player.vx *= FRICTION;
    player.vx = Math.max(-5.2, Math.min(5.2, player.vx));
    player.x += player.vx;
    player.x = Math.max(0, Math.min(levelWidth-player.w, player.x));

    player.vy += GRAVITY;
    player.vy = Math.min(player.vy, 14);
    const oldY = player.y;
    player.y += player.vy;
    player.onGround = false;

    for (const p of platforms) {
      if (player.x < p.x+p.w && player.x+player.w > p.x &&
          oldY+player.h <= p.y+8 && player.y+player.h >= p.y && player.vy >= 0) {
        player.y = p.y-player.h; player.vy = 0; player.onGround = true;
      }
    }

    for (const c of pickups) {
      if (!c.taken && Math.hypot(player.x+player.w/2-c.x, player.y+player.h/2-c.y) < 27) {
        c.taken = true; coins++; score += 100; updateHud(); beep(780,0.08);
        for(let i=0;i<6;i++) particles.push({x:c.x,y:c.y,vx:(Math.random()-.5)*3,vy:-Math.random()*3,life:30,color:'#ffe05a'});
      }
    }

    for (const e of enemies) {
      if (!e.alive) continue;
      e.x += e.vx;
      if (e.x < e.min || e.x > e.max) e.vx *= -1;
      if (rects(player,e)) {
        if (player.vy > 1 && oldY+player.h <= e.y+12) {
          e.alive = false; player.vy = -8; score += 250; updateHud(); beep(220,0.1);
          particles.push({x:e.x+15,y:e.y,vx:0,vy:-1,life:24,color:'#ff9b61'});
        } else if (player.invuln <= 0) { loseLife('OUCH! TRY AGAIN'); return; }
      }
    }

    if (player.y > H+80) { loseLife('WATCH YOUR STEP!'); return; }
    if (player.invuln > 0) player.invuln -= dt;
    cameraX = Math.max(0, Math.min(levelWidth-W, player.x-W*0.38));

    if (rects(player,flag)) {
      score += 500 + seconds*5; updateHud(); beep(900,0.2);
      if (levelIndex < levels.length-1) {
        levelIndex++; loadLevel(levelIndex); showOverlay('LEVEL COMPLETE!', 'Great work! Get ready for '+levels[levelIndex].name+'.', 'NEXT LEVEL');
        state = 'between';
      } else {
        state = 'won'; showOverlay('YOU WIN!', 'You conquered every level! Final score: '+score, 'PLAY AGAIN');
      }
    }

    particles = particles.filter(p=>p.life>0);
    for (const p of particles) { p.x+=p.vx; p.y+=p.vy; p.vy+=0.12; p.life--; }
  }

  function loseLife(message) {
    lives--; updateHud(); beep(120,0.25);
    if (lives <= 0) {
      state = 'over'; showOverlay('GAME OVER', message+' Your score: '+score, 'TRY AGAIN');
    } else {
      const keepScore = score;
      loadLevel(levelIndex); score = keepScore; updateHud(); player.invuln = 1800;
    }
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0,0,0,H);
    sky.addColorStop(0,'#65c8f4'); sky.addColorStop(1,'#d2f4d2');
    ctx.fillStyle=sky; ctx.fillRect(0,0,W,H);
    // distant hills
    for(let i=0;i<8;i++) {
      const x=((i*420-cameraX*.22)%3600+3600)%3600-100;
      ctx.fillStyle=i%2?'#79c77b':'#91d68a';
      ctx.beginPath(); ctx.arc(x,470,150,Math.PI,0); ctx.fill();
    }
    // clouds
    for(let i=0;i<7;i++) {
      const x=((i*260-cameraX*.12)%1900+1900)%1900-80, y=75+(i%3)*55;
      ctx.fillStyle='#ffffffd9';
      ctx.fillRect(x,y,78,24); ctx.fillRect(x+15,y-15,34,35); ctx.fillRect(x+43,y-8,30,32);
    }
  }

  function draw() {
    drawBackground();
    ctx.save(); ctx.translate(-cameraX,0);
    // ground/platforms
    for(const p of platforms) {
      ctx.fillStyle='#9b5b36'; ctx.fillRect(p.x,p.y,p.w,p.h);
      ctx.fillStyle='#42b94f'; ctx.fillRect(p.x,p.y,p.w,12);
      ctx.fillStyle='#2b873e'; ctx.fillRect(p.x,p.y+12,p.w,5);
      for(let x=p.x+12;x<p.x+p.w-8;x+=32) {
        ctx.fillStyle='#c47b49'; ctx.fillRect(x,p.y+25,16,5);
      }
    }
    // decorative bricks above selected areas
    for(let x=220;x<levelWidth-180;x+=390) {
      ctx.fillStyle='#d9793e'; ctx.fillRect(x,245,42,34);
      ctx.strokeStyle='#8d442c'; ctx.lineWidth=3; ctx.strokeRect(x,245,42,34);
      ctx.beginPath(); ctx.moveTo(x,262); ctx.lineTo(x+42,262); ctx.stroke();
    }
    // coins
    for(const c of pickups) if(!c.taken) {
      ctx.fillStyle='#ffcf36'; ctx.beginPath(); ctx.ellipse(c.x,c.y,8,12,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#fff29a'; ctx.lineWidth=2; ctx.stroke();
      ctx.fillStyle='#d98b18'; ctx.fillRect(c.x-1,c.y-6,2,12);
    }
    // enemies
    for(const e of enemies) if(e.alive) {
      ctx.fillStyle='#9b4c32'; ctx.fillRect(e.x,e.y+8,e.w,e.h-8);
      ctx.fillStyle='#d77a4c'; ctx.fillRect(e.x+4,e.y,e.w-8,18);
      ctx.fillStyle='#fff'; ctx.fillRect(e.x+7,e.y+10,7,8); ctx.fillRect(e.x+21,e.y+10,7,8);
      ctx.fillStyle='#25233a'; ctx.fillRect(e.x+10,e.y+13,3,5); ctx.fillRect(e.x+23,e.y+13,3,5);
      ctx.fillStyle='#5d2b29'; ctx.fillRect(e.x+4,e.y+27,10,4); ctx.fillRect(e.x+21,e.y+27,10,4);
    }
    // flag
    ctx.fillStyle='#f5f2db'; ctx.fillRect(flag.x,flag.y,7,flag.h);
    ctx.fillStyle='#ed4e52'; ctx.beginPath(); ctx.moveTo(flag.x+7,flag.y+5); ctx.lineTo(flag.x+68,flag.y+24); ctx.lineTo(flag.x+7,flag.y+43); ctx.fill();
    ctx.fillStyle='#f5c84b'; ctx.fillRect(flag.x-10,flag.y+flag.h,28,12);
    // player
    if (!(player.invuln>0 && Math.floor(performance.now()/100)%2===0)) {
      const x=player.x,y=player.y;
      ctx.fillStyle='#633d2d'; ctx.fillRect(x+5,y,20,7);
      ctx.fillStyle='#e94b4b'; ctx.fillRect(x+3,y+6,24,10);
      ctx.fillStyle='#ffd2a1'; ctx.fillRect(x+7,y+13,17,12);
      ctx.fillStyle='#263c75'; ctx.fillRect(x+4,y+24,22,13);
      ctx.fillStyle='#4c2b28'; ctx.fillRect(x+1,y+36,12,6); ctx.fillRect(x+18,y+36,12,6);
      ctx.fillStyle='#24233a'; ctx.fillRect(x+19,y+15,3,4);
    }
    for(const p of particles) { ctx.globalAlpha=Math.max(0,p.life/30); ctx.fillStyle=p.color; ctx.fillRect(p.x,p.y,5,5); }
    ctx.globalAlpha=1;
    ctx.restore();

    // level label
    ctx.fillStyle='#14243c'; ctx.font="bold 13px Inter, sans-serif";
    ctx.fillText(levels[levelIndex].name,18,26);
  }

  function loop(now) {
    const dt=Math.min(40,now-lastTime || 16); lastTime=now;
    update(dt); draw(); requestAnimationFrame(loop);
  }

  $(document).on('keydown', e => {
    if(['ArrowLeft','ArrowRight','ArrowUp','Space'].includes(e.code)) e.preventDefault();
    keys[e.code]=true;
    if(['Space','ArrowUp','KeyW'].includes(e.code) && !e.repeat) jump();
    if(e.code==='Escape' && state==='playing') togglePause();
  });
  $(document).on('keyup', e => { keys[e.code]=false; });

  function bindTouch(id, code) {
    const el=document.getElementById(id);
    const down=e=>{e.preventDefault();keys[code]=true;if(code==='Space')jump();};
    const up=e=>{e.preventDefault();keys[code]=false;};
    el.addEventListener('pointerdown',down); el.addEventListener('pointerup',up);
    el.addEventListener('pointerleave',up); el.addEventListener('pointercancel',up);
  }
  bindTouch('leftBtn','ArrowLeft'); bindTouch('rightBtn','ArrowRight'); bindTouch('jumpBtn','Space');

  function togglePause() {
    if(state==='playing') { state='paused'; showOverlay('PAUSED','Take a breather. Your adventure is waiting.','RESUME'); }
    else if(state==='paused') { state='playing'; hideOverlay(); lastTime=performance.now(); }
  }

  $start.on('click', () => {
    if(state==='paused') { state='playing'; hideOverlay(); lastTime=performance.now(); }
    else if(state==='between') { state='playing'; hideOverlay(); lastTime=performance.now(); }
    else startGame();
  });
  $('#pauseBtn').on('click',togglePause);
  $('#soundBtn').on('click',function(){soundOn=!soundOn;$(this).text(soundOn?'♫ ON':'♫ OFF');});
  $(window).on('blur',()=>{if(state==='playing')togglePause();});

  loadLevel(0);
  requestAnimationFrame(loop);
})();
