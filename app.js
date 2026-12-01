(() => {
  'use strict';
  const canvas=document.querySelector('#poster'),ctx=canvas.getContext('2d');
  const hint=document.querySelector('#hint'),counter=document.querySelector('#counter');
  const normalHint='빈 곳을 눌러 떨어뜨리고, 글자를 눌러 터뜨려 보세요.';
  if(!window.planck||!window.POSTER_FONTS){hint.textContent='파일을 불러오지 못했어요. 페이지를 새로고침해 주세요.';return;}
  const {World,Vec2,Box,Polygon,Circle}=planck;
  const W=21,H=29.7,STEP=1/120;
  const circleColors = [
    { hex: '#08F2FF', hue: 183.158 },
    { hex: '#780AFF', hue: 266.939 },
    { hex: '#0FFF0D', hue: 119.504 },
    { hex: '#FF6126', hue: 16.313 },
    { hex: '#22A7FF', hue: 203.891 },
    { hex: '#242BFF', hue: 238.082 },
    { hex: '#FFDE24', hue: 50.959 },
    { hex: '#E5FF25', hue: 67.156 },
    { hex: '#FF34E4', hue: 307.980 },
    { hex: '#FF272C', hue: 358.611 },
    { hex: '#FF348C', hue: 333.990 },
    { hex: '#34FFBF', hue: 161.084 },
    { hex: '#BBFF34', hue: 80.099 },
    { hex: '#000000', hue: null },
  ];
  let lastColorHue = null;

  function chooseCircleColor() {
    // Exclude nearby hues, even when black appeared between colored circles.
    const candidates = circleColors.filter(color => {
      if (color.hue === null || lastColorHue === null) return true;
      const difference = Math.abs(color.hue - lastColorHue);
      return Math.min(difference, 360 - difference) >= 60;
    });
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen.hue !== null) lastColorHue = chosen.hue;
    return chosen.hex;
  }
  const world=new World(Vec2(0,23));
  const ground=world.createBody();
  ground.createFixture(Box(W/2+3,1,Vec2(W/2,H+1)),{friction:.62,restitution:.16});
  ground.createFixture(Box(1,H+10,Vec2(-1,H/2)),{friction:.35,restitution:.2});
  ground.createFixture(Box(1,H+10,Vec2(W+1,H/2)),{friction:.35,restitution:.2});
  let items=[],bag=[],serial=0,accumulator=0,last=0,scale=1,pending=[],hintTimer;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const paths=new Map();
  function pathOf(g){if(!paths.has(g))paths.set(g,new Path2D(g.path));return paths.get(g);}
  function nextFont(){if(!bag.length){bag=POSTER_FONTS.map((_,i)=>i);for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}}return POSTER_FONTS[bag.pop()];}
  function notify(message){hint.textContent=message;clearTimeout(hintTimer);hintTimer=setTimeout(()=>hint.textContent=normalHint,2600);}
  function add(x){
    if(items.length+pending.length>=100){notify('가득 찼어요. 다시 시작해서 새로운 구성을 만들어 보세요.');return;}
    const font=nextFont(),alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const char=alphabet[Math.floor(Math.random()*alphabet.length)],g=font.glyphs[char];
    const size=2.5+Math.random()*1.05,radius=g.radius*size+.22;
    pending.push({font:font.name,char,g,size,radius,x:Math.max(radius+.08,Math.min(W-radius-.08,x))});
  }
  function spawn(){
    if(!pending.length)return;
    const p=pending[0],y=-p.radius-.15;
    // Leave room for the preceding drop. Repeated clicks never spawn overlapping bodies.
    if(items.some(o=>{const c=o.body.getPosition();return Math.hypot(c.x-p.x,c.y-y)<o.radius+p.radius+.18;}))return;
    if(items.some(o=>{const c=o.body.getPosition();return !o.body.isAwake()&&c.y-o.radius<.5&&Math.abs(c.x-p.x)<o.radius+p.radius;})){
      pending.shift();notify('이쪽은 높이 쌓였어요. 다른 위치를 눌러 보세요.');return;
    }
    pending.shift();
    const body=world.createDynamicBody({position:Vec2(p.x,y),angle:(Math.random()-.5)*.6,linearDamping:.12,angularDamping:.18,bullet:true});
    for(const poly of p.g.polys)body.createFixture(Polygon(poly.map(v=>Vec2(v[0]*p.size,v[1]*p.size))),{density:1,friction:.5,restitution:.24});
    body.setLinearVelocity(Vec2(0,1));body.setAngularVelocity((Math.random()-.5)*.6);
    items.push({...p,body,id:++serial,circle:false,popStart:0,replaced:false});
    counter.textContent=`${items.length}개의 글자`;
  }
  function pop(o){
    if(o.popStart||o.circle)return;
    o.circleColor = chooseCircleColor();
    o.popStart=performance.now();o.body.setAwake(true);
  }
  function replace(o){
    const b=o.body,mass=b.getMass();
    for(let f=b.getFixtureList();f;){const next=f.getNext();b.destroyFixture(f);f=next;}
    b.createFixture(Circle(o.radius),{density:mass/(Math.PI*o.radius*o.radius),friction:.32,restitution:.28});
    // Keeping mass stable prevents the visual transformation from causing a violent explosion.
    b.setLinearDamping(.16);b.setAngularDamping(.26);
    const p=b.getPosition();b.setPosition(Vec2(Math.max(o.radius+.02,Math.min(W-o.radius-.02,p.x)),Math.min(H-o.radius-.02,p.y)));
    o.circle=true;o.replaced=true;
    for(const other of items){
      if(other===o)continue;
      const p=other.body.getWorldCenter(),c=b.getWorldCenter(),dx=p.x-c.x,dy=p.y-c.y,d=Math.hypot(dx,dy);
      if(d>0.01&&d<o.radius+other.radius+.9){
        const strength=.52*(1-Math.max(0,d-o.radius-other.radius)/.9)*other.body.getMass();
        other.body.applyLinearImpulse(Vec2(dx/d*strength,dy/d*strength-.12*other.body.getMass()),p,true);
      }
    }
  }
  function hitAt(p){
    for(let i=items.length-1;i>=0;i--){
      const o=items[i],local=o.body.getLocalPoint(p);
      ctx.save();ctx.setTransform(1,0,0,1,0,0);
      const hit=o.circle?Math.hypot(local.x,local.y)<=o.radius:ctx.isPointInPath(pathOf(o.g),local.x/o.size,local.y/o.size,'nonzero');
      ctx.restore();if(hit)return o;
    }
    // Small touch tolerance follows the actual fixtures, without filling the glyph counters.
    const tolerance=Math.min(.14,5/scale);
    for(let i=items.length-1;i>=0;i--){const o=items[i];for(let f=o.body.getFixtureList();f;f=f.getNext())for(const [dx,dy] of [[tolerance,0],[-tolerance,0],[0,tolerance],[0,-tolerance]])if(f.testPoint(Vec2(p.x+dx,p.y+dy)))return o;}
    return null;
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;e.preventDefault();canvas.focus({preventScroll:true});
    const box=canvas.getBoundingClientRect(),p=Vec2((e.clientX-box.left)/box.width*W,(e.clientY-box.top)/box.height*H);
    const hit=hitAt(p);if(hit)pop(hit);else add(p.x);
  });
  canvas.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();add(W*(.2+Math.random()*.6));}if(e.code==='Enter'){e.preventDefault();const o=items.findLast(o=>!o.circle&&!o.popStart);if(o)pop(o);}});
  document.querySelector('#reset').addEventListener('click',()=>{
    lastColorHue = null;
    for(const o of items)world.destroyBody(o.body);items=[];pending=[];bag=[];counter.textContent='0개의 글자';hint.textContent=normalHint;clearTimeout(hintTimer);
  });
  function resize(){
    const rect=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2.5);
    canvas.width=Math.round(rect.width*dpr);canvas.height=Math.round(rect.height*dpr);scale=rect.width/W;
  }
  new ResizeObserver(resize).observe(canvas);resize();
  function draw(now){
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
    const s=canvas.width/W;ctx.scale(s,s);
    for(const o of items){
      const p=o.body.getPosition(),elapsed=o.popStart?now-o.popStart:0;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(o.body.getAngle());
      let glyphScale=1,circleScale=1;
      if(o.popStart&&!reduced){
        if(elapsed<60)glyphScale=1-.1*Math.sin(elapsed/60*Math.PI/2);
        else if(elapsed<330){const t=(elapsed-60)/270;circleScale=1+.12*Math.sin(t*Math.PI*2)*Math.exp(-2.5*t);glyphScale=circleScale;}
      }
      if(o.circle){ctx.fillStyle=o.circleColor;ctx.beginPath();ctx.arc(0,0,o.radius*circleScale,0,Math.PI*2);ctx.fill();}
      ctx.scale(o.size*glyphScale,o.size*glyphScale);ctx.fillStyle=o.circle?'#fff':'#000';ctx.fill(pathOf(o.g));ctx.restore();
    }
  }
  function frame(now){
    if(!last)last=now;accumulator+=Math.min((now-last)/1000,.05);last=now;
    for(const o of items)if(o.popStart&&!o.replaced&&now-o.popStart>=(reduced?0:60))replace(o);
    while(accumulator>=STEP){spawn();world.step(STEP,8,4);accumulator-=STEP;}
    draw(now);requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange',()=>{last=0;accumulator=0;});
  requestAnimationFrame(frame);
})();
