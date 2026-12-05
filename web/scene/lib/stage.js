// Stage: renderer on a given canvas, late-afternoon light rig (warm low key, cool hemisphere fill, rim),
// sky dome, ground plane, and a post chain of depth of field (gather blur on the scene depth), output
// transform and grade. Adapted from the look study's third round for any canvas size.
import * as THREE from '../../vendor/three/build/three.module.js';
import { RoomEnvironment } from '../../vendor/three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from '../../vendor/three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from '../../vendor/three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from '../../vendor/three/addons/postprocessing/OutputPass.js';

export function makeRenderer(canvas, q) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  r.setPixelRatio(q.pixelRatio);
  r.shadowMap.enabled = q.shadows; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
  return r;
}

function skyDome(horizon, zenith) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { h: { value: horizon }, z: { value: zenith } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 h; uniform vec3 z; varying vec3 vD; void main(){ gl_FragColor = vec4(mix(h, z, smoothstep(0.0, 0.45, vD.y)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  const s = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), m); s.renderOrder = -1; s.frustumCulled = false; return s;
}

// Late afternoon: key from a low sun (about 25 degrees) at three-quarters front of the crowd, so faces get a
// lit side and a shaded side; cool sky fill; cool rim from behind.
export function makeScene(renderer, o) {
  const scene = new THREE.Scene();
  const horizon = new THREE.Color('#e4d3bd'), zenith = new THREE.Color('#8ea7c8');
  scene.background = horizon.clone();
  scene.add(skyDome(horizon, zenith));
  scene.fog = new THREE.Fog(horizon, 60, 220);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.32;
  pm.dispose();
  const hemi = new THREE.HemisphereLight('#a9c1e8', '#6d5a46', 0.8); scene.add(hemi);
  const key = new THREE.DirectionalLight('#ffc48a', 4.2);
  const ext = o.extent;
  key.target.position.set(...o.target); scene.add(key.target);
  key.position.set(...o.keyDir).normalize().multiplyScalar(ext * 2.2).add(key.target.position);
  key.castShadow = !!o.shadows;
  key.shadow.mapSize.set(o.shadowMap, o.shadowMap);
  Object.assign(key.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 0.5, far: ext * 6 });
  key.shadow.radius = 3; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight('#b8cdf0', 0.45); fill.position.set(-2, 3, -10); scene.add(fill);
  const rim = new THREE.DirectionalLight('#d6e4ff', 1.4); rim.position.set(-7, 5, 9); scene.add(rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ color: '#7f7b72', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);
  if (o.indoor) { // underground hall: no sun or sky; even cool-neutral light from the ceiling, soft shadows
    scene.background.set('#c4c7c9'); scene.fog.color.set('#c4c7c9'); scene.fog.near = 30; scene.fog.far = 140;
    hemi.color.set('#eef2f6'); hemi.groundColor.set('#b4b2ac'); hemi.intensity = 1.05;
    key.color.set('#f4f7fb'); key.intensity = 1.3; fill.color.set('#eef2f6'); fill.intensity = 0.55; rim.color.set('#eef2f6'); rim.intensity = 0.45;
    scene.environmentIntensity = 0.45;
  }
  if (o.mood) o.mood({ scene, hemi, key, fill, rim }); // a place's own light balance
  return { scene, key, rim, fill, hemi, ground };
}

const DofShader = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2(1600, 900) },
    near: { value: 0.1 }, far: { value: 400 }, focus: { value: 6 }, range: { value: 0.5 }, farK: { value: 10 }, nearK: { value: 4 }, maxR: { value: 12 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `#include <packing>
  uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform vec2 res; uniform float near, far, focus, range, farK, nearK, maxR; varying vec2 vUv;
  float vz(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
  float coc(float z){ float d = z - focus; float c = d > 0.0 ? farK * max(0.0, d - range) / z : nearK * max(0.0, -d - range * 0.6) / z; return clamp(c * res.y / 100.0, 0.0, maxR); }
  void main(){
    float c0 = coc(vz(vUv)); vec4 base = texture2D(tDiffuse, vUv);
    if (c0 < 0.5) { gl_FragColor = base; return; }
    vec3 acc = base.rgb; float wsum = 1.0;
    for (int i = 1; i < 32; i++) {
      float r = sqrt(float(i) / 32.0) * c0; float a = float(i) * 2.39996;
      vec2 o = vec2(cos(a), sin(a)) * r / res; vec2 uv = vUv + o;
      float cs = coc(vz(uv));
      float w = clamp(cs - r + 1.0, 0.0, 1.0);
      acc += texture2D(tDiffuse, uv).rgb * w; wsum += w;
    }
    gl_FragColor = vec4(acc / wsum, base.a);
  }`,
};

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, lift: { value: new THREE.Vector3(0.0, 0.008, 0.03) }, gain: { value: new THREE.Vector3(1.04, 1.0, 0.95) }, sat: { value: 1.05 }, contrast: { value: 1.05 }, vig: { value: 0.28 }, grain: { value: 0.01 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 lift; uniform vec3 gain; uniform float sat; uniform float contrast; uniform float vig; uniform float grain; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){ vec3 x=texture2D(tDiffuse,vUv).rgb; float l=dot(x,vec3(0.2126,0.7152,0.0722));
  x=mix(vec3(l),x,sat); x=(x-0.5)*contrast+0.5;
  x = x * mix(vec3(1.0), gain, smoothstep(0.35, 0.9, l)) + lift * (1.0 - clamp(l * 1.6, 0.0, 1.0));
  vec2 d=vUv-0.5; x*=1.0-vig*dot(d,d)*1.7; x += (h(gl_FragCoord.xy) - 0.5) * grain;
  gl_FragColor=vec4(clamp(x,0.0,1.0),1.0); }`,
};

// Post chain. The scene renders once into an MSAA half-float target that keeps its depth texture, so depth
// of field costs one full-screen pass. With `dof` off the chain is output transform and grade only.
export function makePost(renderer, scene, camera, o) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: o.samples });
  rt.depthTexture = new THREE.DepthTexture(size.x, size.y); rt.depthTexture.type = THREE.UnsignedIntType;
  const comp = new EffectComposer(renderer, rt);
  const rp = new RenderPass(scene, camera); comp.addPass(rp);
  let sceneRT = null;
  const rpRender = rp.render.bind(rp);
  rp.render = (r, wb, rb, dt, mask) => { sceneRT = rb; rpRender(r, wb, rb, dt, mask); };
  let dof = null;
  if (o.dof) {
    dof = new ShaderPass(DofShader);
    const u = dof.uniforms; u.near.value = camera.near; u.far.value = camera.far;
    const baseRender = dof.render.bind(dof);
    dof.render = (r, wb, rb, dt, mask) => { u.tDepth.value = sceneRT.depthTexture; baseRender(r, wb, rb, dt, mask); };
    comp.addPass(dof);
  }
  comp.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader); comp.addPass(grade);
  const post = {
    comp, dof, grade,
    render: () => comp.render(),
    setSize(w, h) { comp.setSize(w, h); const s = renderer.getDrawingBufferSize(new THREE.Vector2()); if (dof) dof.uniforms.res.value.set(s.x, s.y); },
    setFocus(f, extra = {}) { if (!dof) return; dof.uniforms.focus.value = f; for (const [k, v] of Object.entries(extra)) dof.uniforms[k].value = v; },
    dispose() { comp.dispose(); rt.dispose(); rt.depthTexture.dispose(); },
  };
  post.setSize(size.x / renderer.getPixelRatio(), size.y / renderer.getPixelRatio());
  return post;
}
