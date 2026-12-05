import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Tree } from '@dgreenheck/ez-tree';
const W=innerWidth,H=innerHeight;
const r=new THREE.WebGLRenderer({antialias:true}); r.setSize(W,H); r.shadowMap.enabled=true; r.shadowMap.type=THREE.PCFSoftShadowMap; r.toneMapping=THREE.ACESFilmicToneMapping; r.toneMappingExposure=0.9; document.body.appendChild(r.domElement);
const s=new THREE.Scene(); const cam=new THREE.PerspectiveCamera(55,W/H,0.1,800);
const sky=new Sky(); sky.scale.setScalar(4000); s.add(sky); const sunDir=new THREE.Vector3().setFromSphericalCoords(1,THREE.MathUtils.degToRad(55),THREE.MathUtils.degToRad(30));
Object.assign(sky.material.uniforms,{}); sky.material.uniforms.sunPosition.value.copy(sunDir); sky.material.uniforms.turbidity.value=6; sky.material.uniforms.rayleigh.value=1.6;
s.fog=new THREE.FogExp2(0xb8c9d6,0.012);
s.add(new THREE.HemisphereLight(0xcfe3ff,0x3d4a2a,0.9)); const sun=new THREE.DirectionalLight(0xfff0d0,3); sun.position.copy(sunDir).multiplyScalar(60); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40,far:200}); s.add(sun);
const tl=new THREE.TextureLoader(); const tex=(n,k,srgb)=>{const t=tl.load(`/tex/${n}/${n}_1K-JPG_${k}.jpg`); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(40,40); if(srgb)t.colorSpace=THREE.SRGBColorSpace; return t;};
const hgt=(x,z)=>Math.sin(x*0.05)*2.2+Math.cos(z*0.04)*2.6+Math.sin((x+z)*0.11)*0.6;
const g=new THREE.PlaneGeometry(240,240,200,200); g.rotateX(-Math.PI/2); const p=g.attributes.position; for(let i=0;i<p.count;i++)p.setY(i,hgt(p.getX(i),p.getZ(i))); g.computeVertexNormals();
const ground=new THREE.Mesh(g,new THREE.MeshStandardMaterial({map:tex('Grass004','Color',1),normalMap:tex('Grass004','NormalGL'),roughnessMap:tex('Grass004','Roughness'),color:0xc9d1a8})); ground.receiveShadow=true; s.add(ground);
const path=new THREE.Mesh(new THREE.CircleGeometry(9,48).rotateX(-Math.PI/2),new THREE.MeshStandardMaterial({map:tex('Ground037','Color',1),normalMap:tex('Ground037','NormalGL'),polygonOffset:true,polygonOffsetFactor:-2})); path.position.set(0,hgt(0,0)+0.05,0); path.receiveShadow=true; /* no disc */
const rnd=(()=>{let a=7;return()=>((a=Math.imul(a^a>>>15,1|a)+0x6d2b79f5)>>>0)/4294967296})();
const presets=['Pine Medium','Pine Large','Pine Small'];
const base=presets.map((pr,i)=>{const t=new Tree(); t.loadPreset(pr); t.options.seed=100+i; t.generate(); t.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true}}); return t;});
for(let i=0;i<70;i++){const x=(rnd()-0.5)*200,z=-20-rnd()*120; if(Math.hypot(x,z+6)<14)continue; const t=base[i%3].clone(); const sc=0.22+rnd()*0.14; t.scale.setScalar(sc); t.position.set(x,hgt(x,z)-0.2,z); t.rotation.y=rnd()*6; s.add(t);}
for(let i=0;i<25;i++){const x=(rnd()-0.5)*120,z=-8-rnd()*40; if(Math.abs(x)<10)continue; const t=base[i%3].clone(); t.scale.setScalar(0.2+rnd()*0.12); t.position.set(x,hgt(x,z)-0.2,z); s.add(t);}
const L=new GLTFLoader(); const load=u=>L.loadAsync(u);
const [fern,grass,boulder,trunk,ch,an]=await Promise.all(['/ph/fern_02/fern_02_1k.gltf','/ph/grass_medium_01/grass_medium_01_1k.gltf','/ph/boulder_01/boulder_01_1k.gltf','/ph/dead_tree_trunk_02/dead_tree_trunk_02_1k.gltf','/char/Male_Ranger.gltf','/char/UAL1_Standard.glb'].map(load));
const scatter=(src,n,area,sc)=>{for(let i=0;i<n;i++){const o=src.scene.clone(); const x=(rnd()-0.5)*area,z=6-rnd()*area*0.8; if(Math.hypot(x,z)<7)continue; o.position.set(x,hgt(x,z),z); o.rotation.y=rnd()*6; o.scale.setScalar(sc*(0.7+rnd()*0.6)); o.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true}}); s.add(o);}};
scatter(grass,500,70,1.1); scatter(fern,120,70,1); scatter(boulder,6,80,1.4); scatter(trunk,3,60,1);
const m=ch.scene; m.traverse(o=>{if(o.isMesh)o.castShadow=true}); m.position.set(0,hgt(0,0),0); m.rotation.y=Math.PI*0.85; s.add(m);
const mix=new THREE.AnimationMixer(m); mix.clipAction(an.animations.find(a=>a.name==='Jog_Fwd_Loop')).play(); mix.update(0.3);
cam.position.set(1.6,hgt(0,4)+2.0,4.2); cam.lookAt(0,hgt(0,0)+1.3,-8);
const clk=new THREE.Clock(); window.done=true; (function f(){mix.update(clk.getDelta()); r.render(s,cam); requestAnimationFrame(f)})();
