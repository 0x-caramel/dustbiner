/* Dustbiner - WebGL universe: nebula, gravitationally lensed stars and the black hole. */
(function () {
  'use strict';

  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';
  const FS = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uPhase;
uniform float uHeat;
uniform float uIntensity;
uniform float uHorizon;
uniform float uGulp;
uniform float uScale;

float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float noise(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash12(i),hash12(i+vec2(1.0,0.0)),u.x),mix(hash12(i+vec2(0.0,1.0)),hash12(i+vec2(1.0,1.0)),u.x),u.y);}
float fbm(vec2 p){float v=0.0;float a=0.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*noise(p);p=m*p;a*=0.5;}return v;}
mat2 rot(float a){float c=cos(a);float s=sin(a);return mat2(c,s,-s,c);}

vec3 stars(vec2 px){
  vec3 col=vec3(0.0);
  for(int L=0;L<3;L++){
    float fl=float(L);
    float cell=(64.0+fl*58.0)*uScale;
    vec2 g=px/cell+fl*13.7;
    vec2 id=floor(g);
    vec2 f=fract(g)-0.5;
    float h=hash12(id+fl*31.1);
    if(h>0.84-fl*0.05){
      vec2 o=vec2(hash12(id+7.3),hash12(id+1.9))-0.5;
      float d=length(f-o*0.75)*cell/uScale;
      float big=pow(hash12(id+4.4),7.0);
      float sz=0.55+big*1.5;
      float tw=0.6+0.4*sin(uTime*(0.7+h*2.4)+h*50.0);
      float s=exp(-d*d/(sz*sz))*tw*(0.3+0.85*hash12(id+2.8));
      vec3 tint=mix(vec3(0.72,0.8,1.0),vec3(1.0,0.84,0.66),hash12(id+9.1));
      col+=tint*s;
      vec2 fd=(f-o*0.75)*cell/uScale;
      col+=tint*big*0.5*tw*(exp(-abs(fd.y)*1.5-abs(fd.x)*0.22)+exp(-abs(fd.x)*1.5-abs(fd.y)*0.22));
    }
  }
  return col;
}

void main(){
  vec2 frag=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 d=frag-uCenter;
  float R=max(uRadius,1.0);
  float dist=length(d);
  float r=dist/R;
  vec2 dir=d/max(dist,0.001);
  float h=uHorizon;

  float lens=uIntensity*0.5/(r*r*2.0+0.3)*smoothstep(h*0.8,h*1.6,r);
  vec2 bg=frag-dir*R*lens;

  vec2 q=bg/uRes.y;
  float t=uTime*0.011;
  float n1=fbm(q*1.8+vec2(t,-t*0.7));
  float n2=fbm(q*3.0+vec2(-t*0.6,t)+n1*1.7);
  vec3 col=vec3(0.008,0.009,0.024);
  col+=vec3(0.12,0.05,0.32)*smoothstep(0.42,0.98,n2)*0.55;
  col+=vec3(0.02,0.10,0.21)*smoothstep(0.5,1.0,n1)*0.65;
  col+=vec3(0.32,0.06,0.11)*smoothstep(0.56,1.0,n1*n2*1.8)*0.32;
  col+=stars(bg);

  if(r<3.0){
    vec2 p=d/R;
    float lr=log(max(r,0.04));
    vec2 s1=rot(uPhase+lr*2.6)*p;
    vec2 s2=rot(uPhase*1.65+lr*3.9+1.7)*p;
    float a1=fbm(s1*3.0+3.0);
    float a2=fbm(s2*7.0-2.0);
    float dens=a1*0.62+a2*0.5;
    float inner=smoothstep(h*0.98,h+0.06,r);
    float fall=exp(-(r-h)*3.0);
    float outer=1.0-smoothstep(0.6,1.12,r);
    float prof=inner*outer*(0.22+1.75*fall);
    float disk=prof*smoothstep(0.26,0.92,dens);
    float k=clamp((r-h)/(1.0-h),0.0,1.0);
    vec3 dc=mix(vec3(1.0,0.95,0.84),vec3(1.0,0.6,0.22),smoothstep(0.0,0.22,k));
    dc=mix(dc,vec3(1.0,0.21,0.4),smoothstep(0.22,0.6,k));
    dc=mix(dc,vec3(0.5,0.15,0.9),smoothstep(0.6,1.0,k));
    float dop=0.7+0.55*(0.5+0.5*dot(dir,vec2(-0.82,-0.57)));
    col+=dc*disk*(0.85+uHeat*1.15)*dop*uIntensity;
    col+=vec3(1.0,0.36,0.26)*0.12*exp(-max(r-h,0.0)*1.9)*uIntensity*(0.45+uHeat*0.65);
    float ring=exp(-pow((r-h-0.01)/(0.013+0.012*uGulp),2.0));
    col+=vec3(1.0,0.9,0.76)*ring*(1.25+uGulp*2.6)*uIntensity;
    float sr=h+(1.0-uGulp)*1.7;
    col+=vec3(1.0,0.55,0.32)*exp(-pow((r-sr)/0.06,2.0))*uGulp*0.9*uIntensity;
    float hole=1.0-smoothstep(h-0.016,h+0.004,r);
    col=mix(col,vec3(0.0),hole*uIntensity);
  }

  vec2 uv=frag/uRes;
  vec2 vv=(uv-0.5)*vec2(uRes.x/uRes.y,1.0);
  col*=mix(0.48,1.0,smoothstep(1.2,0.3,length(vv)));
  col=1.0-exp(-col*1.32);
  col+=(hash12(frag+fract(uTime*7.0)*91.0)-0.5)/180.0;
  gl_FragColor=vec4(col,1.0);
}`;

  const U = {
    canvas: null, gl: null, ctx2d: null, loc: {}, scale: 0.72, w: 0, h: 0, dpr: 1,
    hole: { x: 0, y: 0, r: 200, vx: 0, vy: 0, vr: 0 },
    target: { x: 0, y: 0, r: 200 },
    p: { spin: 0.55, heat: 0.55, intensity: 1, horizon: 0.34 },
    pt: { spin: 0.55, heat: 0.55, intensity: 1, horizon: 0.34 },
    phase: 0, gulp: 0, time: 0, ready: false
  };

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  U.init = function (canvas) {
    U.canvas = canvas;
    let gl = null;
    try { gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (gl) {
      try {
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
        gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'p');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        for (const n of ['uRes', 'uTime', 'uCenter', 'uRadius', 'uPhase', 'uHeat', 'uIntensity', 'uHorizon', 'uGulp', 'uScale']) U.loc[n] = gl.getUniformLocation(prog, n);
        U.gl = gl;
      } catch (e) {
        console.warn('WebGL not available, using the 2D fallback:', e);
        U.gl = null;
      }
    }
    if (!U.gl) U.ctx2d = canvas.getContext('2d');
    U.resize();
    window.addEventListener('resize', U.resize);
    U.ready = true;
  };

  U.resize = function () {
    U.dpr = window.devicePixelRatio || 1;
    U.scale = U.dpr > 1.5 ? 0.55 : 0.75;
    U.w = window.innerWidth; U.h = window.innerHeight;
    const k = U.gl ? U.dpr * U.scale : 0.5;
    U.canvas.width = Math.max(1, Math.round(U.w * k));
    U.canvas.height = Math.max(1, Math.round(U.h * k));
  };

  // black hole target in CSS pixels; snap = jump there without animating
  U.setHole = function (x, y, r, snap) {
    U.target.x = x; U.target.y = y; U.target.r = r;
    if (snap) { U.hole.x = x; U.hole.y = y; U.hole.r = r; U.hole.vx = U.hole.vy = U.hole.vr = 0; }
  };
  U.setMode = function (m) { Object.assign(U.pt, m); };
  U.pulse = function (amount) { U.gulp = Math.min(1, U.gulp + (amount == null ? 0.6 : amount)); };
  U.getHole = function () { return { x: U.hole.x, y: U.hole.y, r: U.hole.r, horizon: U.hole.r * U.p.horizon }; };

  function spring(key, vkey, target, dt, k, c) {
    const H = U.hole;
    const a = k * (target - H[key]) - c * H[vkey];
    H[vkey] += a * dt;
    H[key] += H[vkey] * dt;
  }

  U.frame = function (dt) {
    if (!U.ready) return;
    dt = Math.min(dt, 0.25);
    U.time += dt;
    const k = 34, c = 2 * Math.sqrt(k) * 0.86;
    // sub-steps: the motion stays true to real time even at low frame rates
    for (let rem = dt; rem > 1e-6; rem -= 1 / 120) {
      const h = Math.min(rem, 1 / 120);
      spring('x', 'vx', U.target.x, h, k, c);
      spring('y', 'vy', U.target.y, h, k, c);
      spring('r', 'vr', U.target.r, h, k, c);
    }
    const s = 1 - Math.exp(-dt * 2.2);
    for (const key in U.pt) U.p[key] += (U.pt[key] - U.p[key]) * s;
    U.phase += U.p.spin * dt;
    U.gulp *= Math.exp(-dt * 2.4);

    if (U.gl) {
      const gl = U.gl, L = U.loc, sc = U.canvas.width / U.w;
      gl.viewport(0, 0, U.canvas.width, U.canvas.height);
      gl.uniform2f(L.uRes, U.canvas.width, U.canvas.height);
      gl.uniform1f(L.uTime, U.time);
      gl.uniform2f(L.uCenter, U.hole.x * sc, U.hole.y * sc);
      gl.uniform1f(L.uRadius, Math.max(1, U.hole.r) * sc);
      gl.uniform1f(L.uPhase, U.phase);
      gl.uniform1f(L.uHeat, U.p.heat);
      gl.uniform1f(L.uIntensity, U.p.intensity);
      gl.uniform1f(L.uHorizon, U.p.horizon);
      gl.uniform1f(L.uGulp, U.gulp);
      gl.uniform1f(L.uScale, sc);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else if (U.ctx2d) {
      const ctx = U.ctx2d, sc = U.canvas.width / U.w;
      ctx.fillStyle = '#04050c';
      ctx.fillRect(0, 0, U.canvas.width, U.canvas.height);
      const x = U.hole.x * sc, y = U.hole.y * sc, r = U.hole.r * sc;
      const g = ctx.createRadialGradient(x, y, r * U.p.horizon, x, y, r * 1.2);
      g.addColorStop(0, '#000'); g.addColorStop(0.03, '#fff1d6'); g.addColorStop(0.2, '#ff9a4a'); g.addColorStop(0.5, 'rgba(255,61,110,.55)'); g.addColorStop(1, 'rgba(120,40,200,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.arc(x, y, r * U.p.horizon, 0, Math.PI * 2); ctx.fill();
    }
  };

  window.Universe = U;
})();
