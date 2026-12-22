import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';

const STATUS_COLORS = { charging: 0x42dca4, connected: 0x50b9d5, idle: 0x6b829a, fault: 0xff7285, offline: 0x596779, available: 0x6b829a };

export function createCityScene(container, onSelectStation = () => {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a1728);
  scene.fog = new THREE.Fog(0x0a1728, 38, 85);
  const camera = new THREE.OrthographicCamera(-23, 23, 17, -17, 0.1, 150);
  camera.position.set(30, 35, 30);
  camera.lookAt(0, 0, 0);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xb8e7ff, 0x1c2940, 2.0));
  const sun = new THREE.DirectionalLight(0xe4f5ff, 2.5);
  sun.position.set(-18, 30, 16); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(58, 50), new THREE.MeshStandardMaterial({ color: 0x132b39, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.14; ground.receiveShadow = true; scene.add(ground);

  const mat = (color, roughness = 0.8, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const roadMat = mat(0x263544, 0.96), roadMarkMat = mat(0x8193a0), parkMat = mat(0x193c42), buildingMats = [0x24465c,0x2b5265,0x233a59,0x34566a,0x263c50].map(c=>mat(c));
  // Isometric road grid.
  for (const x of [-14, -6, 2, 10, 18]) {
    const road = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.08, 47), roadMat); road.position.set(x, -0.03, 0); road.receiveShadow = true; scene.add(road);
    for (let z=-21; z<23; z+=4) { const dash = new THREE.Mesh(new THREE.BoxGeometry(0.08,0.02,1.7),roadMarkMat); dash.position.set(x,0.025,z); scene.add(dash); }
  }
  for (const z of [-16,-2,12]) { const road = new THREE.Mesh(new THREE.BoxGeometry(55,0.08,2.7),roadMat); road.position.set(0,-0.02,z); road.receiveShadow=true; scene.add(road); }
  // Buildings around the blocks.
  const buildingSpots = [[-20,-18,4,6,7],[-20,-8,4,5,5],[-20,5,4,7,8],[-20,17,4,5,6],[19,-18,5,5,7],[19,-7,5,7,9],[19,6,5,6,5],[19,18,5,5,8],[-11,20,5,5,4],[1,20,5,5,7],[12,20,4,5,5],[-11,-23,5,4,6],[1,-23,5,4,4],[12,-23,4,4,7]];
  buildingSpots.forEach(([x,z,w,d,h],i)=>{ const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),buildingMats[i%buildingMats.length]); b.position.set(x,h/2,z); b.castShadow=true;b.receiveShadow=true;scene.add(b); const roof=new THREE.Mesh(new THREE.BoxGeometry(w*.92,.12,d*.92),mat(0x4a7180));roof.position.set(x,h+.06,z);scene.add(roof); });
  // Parks / trees.
  function tree(x,z,s=1){const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.12*s,.18*s,.9*s,6),mat(0x75563f));trunk.position.set(x,.42*s,z);scene.add(trunk);const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(.62*s,1),mat(0x2b8b72));crown.position.set(x,1.15*s,z);crown.castShadow=true;scene.add(crown);}
  [[-15,-12],[-15,1],[-15,14],[15,-12],[15,1],[15,14],[-10,16],[10,16],[-10,-19],[10,-19]].forEach(([x,z],i)=>tree(x,z,.8+(i%3)*.13));

  const stationObjects = new Map(), connectorObjects = new Map(), vehicleObjects = new Map();
  const stationPositions = [[-12,-8],[-4,-8],[4,-8],[12,-8],[-7,7],[7,7]];
  const stationRoot = new THREE.Group(); scene.add(stationRoot);
  for(let i=0;i<6;i++){
    const [x,z]=stationPositions[i];
    const pad=new THREE.Mesh(new THREE.BoxGeometry(5.4,.12,5.2),parkMat);pad.position.set(x,0.02,z);pad.receiveShadow=true;stationRoot.add(pad);
    const stationBody=new THREE.Mesh(new THREE.BoxGeometry(1.55,1.05,1.2),mat(0x1d5365,.55,.15));stationBody.position.set(x,0.65,z-1.45);stationBody.castShadow=true;stationBody.userData.stationId=`ST${String(i+1).padStart(3,'0')}`;stationRoot.add(stationBody);
    const roof=new THREE.Mesh(new THREE.BoxGeometry(1.8,.13,1.4),mat(0x4dd6de,.42,.2));roof.position.set(x,1.25,z-1.45);stationRoot.add(roof);
    const lamp=new THREE.Mesh(new THREE.SphereGeometry(.12,10,8),new THREE.MeshBasicMaterial({color:0x4ce0c2}));lamp.position.set(x,1.45,z-1.45);stationRoot.add(lamp);
    stationObjects.set(`ST${String(i+1).padStart(3,'0')}`,{body:stationBody,lamp,pad,position:[x,z]});
    for(let j=0;j<2;j++){
      const cx=x+(j===0?-1.4:1.4), cz=z+1.35;
      const base=new THREE.Mesh(new THREE.BoxGeometry(.72,.13,.72),mat(0x25394b));base.position.set(cx,.14,cz);stationRoot.add(base);
      const post=new THREE.Mesh(new THREE.BoxGeometry(.35,1.05,.3),mat(0x5e8192));post.position.set(cx,.72,cz);post.castShadow=true;stationRoot.add(post);
      const screen=new THREE.Mesh(new THREE.BoxGeometry(.2,.22,.035),mat(0x60e3dc,.3,.1));screen.position.set(cx,.88,cz+.17);stationRoot.add(screen);
      const connectorId=`CN${String(i*2+j+1).padStart(3,'0')}`;
      connectorObjects.set(connectorId,{post,screen,position:[cx,cz],stationId:`ST${String(i+1).padStart(3,'0')}`});
    }
  }
  // Five compact stylized cars.
  const carColors=[0x45c5d6,0x9e91ed,0xe7a85b,0x63c89b,0xd8899b];
  for(let i=0;i<5;i++){
    const group=new THREE.Group();
    const body=new THREE.Mesh(new THREE.BoxGeometry(1.25,.42,.72),mat(carColors[i],.42,.2));body.position.y=.48;body.castShadow=true;group.add(body);
    const cabin=new THREE.Mesh(new THREE.BoxGeometry(.68,.35,.62),mat(0x9cc9d2,.25,.1));cabin.position.set(-.05,.83,0);cabin.castShadow=true;group.add(cabin);
    for(const wx of [-.4,.4])for(const wz of [-.39,.39]){const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.09,10),mat(0x101923));wheel.rotation.x=Math.PI/2;wheel.position.set(wx,.25,wz);group.add(wheel);}
    scene.add(group); vehicleObjects.set(`EV${String(i+1).padStart(3,'0')}`,group);
  }
  const grid=new THREE.GridHelper(56,28,0x285066,0x1a3748);grid.position.y=-.13;scene.add(grid);
  const raycaster=new THREE.Raycaster(), pointer=new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown',(event)=>{
    const rect=renderer.domElement.getBoundingClientRect();pointer.x=((event.clientX-rect.left)/rect.width)*2-1;pointer.y=-((event.clientY-rect.top)/rect.height)*2+1;
    raycaster.setFromCamera(pointer,camera);const hits=raycaster.intersectObjects([...stationRoot.children],false);
    const hit=hits.find(h=>h.object.userData.stationId);if(hit)onSelectStation(hit.object.userData.stationId);
  });
  let frame=0, resizeObserver;
  function resize(){const w=container.clientWidth||700,h=container.clientHeight||420;const aspect=w/h;const frustum=20;camera.left=-frustum*aspect/2;camera.right=frustum*aspect/2;camera.top=frustum/2;camera.bottom=-frustum/2;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
  resizeObserver=new ResizeObserver(resize);resizeObserver.observe(container);resize();
  function animate(){frame=requestAnimationFrame(animate);renderer.render(scene,camera);}animate();

  function update(data={}){
    const stations=data.stations||{}, connectors=data.connectors||{}, vehicles=data.vehicles||{};
    for(const [id,obj] of stationObjects){const s=stations[id]||{};const active=Number(s.allocatedPowerKW||0)>0;obj.lamp.material.color.setHex(active?0x48e5ad:0x71899b);obj.body.material.color.setHex(active?0x236b63:0x1d5365);obj.pad.material.color.setHex(active?0x1c4a49:0x193c42);}
    for(const [id,obj] of connectorObjects){const c=connectors[id]||{};const color=STATUS_COLORS[c.status]??STATUS_COLORS.idle;obj.post.material.color.setHex(color);obj.screen.material.color.setHex(c.status==='charging'?0x65f0b1:0x60e3dc);}
    let idx=0;
    for(const [id,group] of vehicleObjects){const v=vehicles[id]||{};const connector=connectors[v.connectorId]||null;let x,z;
      if(connector){const p=connectorObjects.get(v.connectorId);[x,z]=p?p.position:[0,0];x+=.62;z+=.45;}
      else{const spot=[[-15,-5],[-7,-5],[1,-5],[9,-5],[-1,10]][idx];[x,z]=spot;}
      group.position.set(x,.05,z);group.rotation.y=(idx%2===0?Math.PI/2:0);group.visible=true;idx++;
    }
  }
  function dispose(){cancelAnimationFrame(frame);resizeObserver?.disconnect();renderer.dispose();container.removeChild(renderer.domElement);}
  return {update,dispose};
}
