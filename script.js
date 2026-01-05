import * as THREE from 'three';

let scene, camera, renderer, raycaster, mouse;
let gifts = [];
const container = document.getElementById('scene');

// --- AJUSTES DE FÍSICA ---
const FRUSTUM_SIZE = 13; 
const BOUNDS = { x: 10, z: 10 }; 
const GRAVITY = 0.02;     
const BOUNCE = 0.2;       
const FRICTION = 0.85;    
const FLOOR_Y = -2.0;     
const COLLISION_ITERATIONS = 8; 

// --- AUDIO ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    if (type === 'hit') {
        osc.type = 'square'; osc.frequency.setValueAtTime(150, audioCtx.currentTime); osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.1); gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime); gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1); osc.start(); osc.stop(audioCtx.currentTime + 0.1);
    } else {
        osc.type = 'triangle'; osc.frequency.setValueAtTime(500, audioCtx.currentTime); osc.frequency.linearRampToValueAtTime(1500, audioCtx.currentTime + 0.3); gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime); gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 1.5); osc.start(); osc.stop(audioCtx.currentTime + 1.5);
    }
}

// --- TEXTURAS ---
function createGiftMaterials(colorHex) {
    const size = 64; 
    function paintBase(ctx) {
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < 400; i++) {
            const x = Math.floor(Math.random() * size);
            const y = Math.floor(Math.random() * size);
            const gray = Math.floor(Math.random() * 40) + 200; 
            ctx.fillStyle = `rgba(${gray},${gray},${gray}, 1)`; 
            ctx.fillRect(x, y, 1, 1);
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, size, size);
    }

    const canvasTop = document.createElement('canvas'); canvasTop.width = size; canvasTop.height = size;
    const ctxTop = canvasTop.getContext('2d');
    paintBase(ctxTop);
    const ribbonW = 16;
    ctxTop.fillStyle = '#e74c3c'; 
    ctxTop.fillRect((size/2)-(ribbonW/2), 0, ribbonW, size); 
    ctxTop.fillRect(0, (size/2)-(ribbonW/2), size, ribbonW);

    const canvasSide = document.createElement('canvas'); canvasSide.width = size; canvasSide.height = size;
    const ctxSide = canvasSide.getContext('2d');
    paintBase(ctxSide);
    ctxSide.fillStyle = '#e74c3c';
    ctxSide.fillRect((size/2)-(ribbonW/2), 0, ribbonW, size);

    const texTop = new THREE.CanvasTexture(canvasTop); texTop.magFilter = THREE.NearestFilter;
    const texSide = new THREE.CanvasTexture(canvasSide); texSide.magFilter = THREE.NearestFilter;

    const matOpts = { color: colorHex, roughness: 0.6, metalness: 0.1 };
    const mTop = new THREE.MeshStandardMaterial({ ...matOpts, map: texTop });
    const mSide = new THREE.MeshStandardMaterial({ ...matOpts, map: texSide });

    return [mSide, mSide, mTop, mTop, mSide, mSide];
}

function init3D() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xFFFFFF);

    const aspect = container.clientWidth / container.clientHeight;
    camera = new THREE.OrthographicCamera(
        FRUSTUM_SIZE * aspect / -2, FRUSTUM_SIZE * aspect / 2,
        FRUSTUM_SIZE / 2, FRUSTUM_SIZE / -2,
        0.1, 1000
    );
    camera.position.set(20, 20, 20);
    camera.lookAt(0, 0, 0);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10, 20, 5); 
    dirLight.castShadow = true; 
    dirLight.shadow.mapSize.width = 2048; dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.left = -15; dirLight.shadow.camera.right = 15;
    dirLight.shadow.camera.top = 15; dirLight.shadow.camera.bottom = -15;
    scene.add(dirLight);

    const textureLoader = new THREE.TextureLoader();
    const floorTexture = textureLoader.load('assets/floor1.png');
    floorTexture.wrapS = THREE.RepeatWrapping;
    floorTexture.wrapT = THREE.RepeatWrapping;
    floorTexture.repeat.set(4, 4); 

    const planeGeometry = new THREE.PlaneGeometry(40, 40);
    const planeMaterial = new THREE.MeshStandardMaterial({ map: floorTexture, side: THREE.FrontSide });

    const floor = new THREE.Mesh(planeGeometry, planeMaterial);
    floor.rotation.x = -Math.PI / 2; 
    floor.position.y = FLOOR_Y; 
    floor.receiveShadow = true; 
    scene.add(floor);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.shadowMap.enabled = true; 
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();
    renderer.domElement.addEventListener('pointerdown', onDocumentMouseDown);
    window.addEventListener('resize', onWindowResize);
}

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const key = params.get('key');
    if (!key) { container.innerHTML = '<div style="margin-top:100px;text-align:center;color:red;">INSERT COIN<br>(Falta la llave)</div>'; return; }

    init3D();

    fetch(`secrets/${key}.json`)
        .then(res => res.ok ? res.json() : Promise.reject())
        .then(data => createGifts3D(data))
        .catch(() => container.innerHTML = '<div style="margin-top:100px;text-align:center;color:red;">GAME OVER</div>');
});

function createGifts3D(regalosData) {
    regalosData.forEach((regalo) => {
        const group = new THREE.Group();

        const sx = 2.3 + Math.random() * 0.4;
        const sy = 2.0 + Math.random() * 0.4;
        const sz = 2.3 + Math.random() * 0.4;

        const materials = createGiftMaterials(regalo.color || '#e67e22');

        const bodyGeo = new THREE.BoxGeometry(sx, sy, sz);
        const body = new THREE.Mesh(bodyGeo, materials);
        body.castShadow = true; body.receiveShadow = true;
        
        const lidHeight = 0.25;
        const lidGeo = new THREE.BoxGeometry(sx + 0.1, lidHeight, sz + 0.1);
        const lid = new THREE.Mesh(lidGeo, materials);
        lid.castShadow = true; lid.receiveShadow = true;
        lid.position.y = (sy / 2) + (lidHeight / 2);

        group.add(body);
        group.add(lid);

        group.position.x = (Math.random() - 0.5) * BOUNDS.x;
        group.position.z = (Math.random() - 0.5) * BOUNDS.z;
        group.position.y = 12 + Math.random() * 8; 
        
        group.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);

        scene.add(group);

        const radius = Math.sqrt(sx*sx + sz*sz) / 2;

        gifts.push({
            mesh: group,
            data: regalo,
            clicksNeeded: 7,
            isOpening: false,
            velocity: new THREE.Vector3(0, 0, 0),
            rotSpeed: { x: (Math.random()-0.5)*0.1, z: (Math.random()-0.5)*0.1 },
            shakeIntensity: 0,
            baseScale: new THREE.Vector3(1,1,1),
            dimensions: { x: sx, y: sy, z: sz },
            radius: radius 
        });
    });
    animate();
}

const box3 = new THREE.Box3(); 

function solveCollisions() {
    for(let k=0; k<COLLISION_ITERATIONS; k++) {
        for (let i = 0; i < gifts.length; i++) {
            for (let j = i + 1; j < gifts.length; j++) {
                const g1 = gifts[i];
                const g2 = gifts[j];
                
                if(g1.isOpening || g2.isOpening) continue;

                const dx = g2.mesh.position.x - g1.mesh.position.x;
                const dz = g2.mesh.position.z - g1.mesh.position.z;
                const distSq = dx*dx + dz*dz;
                const dist = Math.sqrt(distSq);

                const minDist = (g1.radius + g2.radius) * 0.85;
                const dy = Math.abs(g2.mesh.position.y - g1.mesh.position.y);
                
                if (dist < minDist && dist > 0.001 && dy < 1.5) {
                    const overlap = minDist - dist;
                    const percent = (overlap / dist) * 0.5;
                    const moveX = dx * percent;
                    const moveZ = dz * percent;

                    g1.mesh.position.x -= moveX;
                    g1.mesh.position.z -= moveZ;
                    g2.mesh.position.x += moveX;
                    g2.mesh.position.z += moveZ;

                    const nx = dx / dist; const nz = dz / dist;
                    const rvx = g2.velocity.x - g1.velocity.x;
                    const rvz = g2.velocity.z - g1.velocity.z;
                    const velAlongNormal = rvx * nx + rvz * nz;

                    if (velAlongNormal > 0) continue;

                    const jVal = -(1 + 0.2) * velAlongNormal; 
                    const impulseX = jVal * nx; const impulseZ = jVal * nz;

                    g1.velocity.x -= impulseX * 0.5; g1.velocity.z -= impulseZ * 0.5;
                    g2.velocity.x += impulseX * 0.5; g2.velocity.z += impulseZ * 0.5;

                    const tangentX = -nz; const tangentZ = nx;
                    const velAlongTangent = rvx * tangentX + rvz * tangentZ;
                    const mu = 0.1; 
                    const frictionImpulseX = -velAlongTangent * tangentX * mu;
                    const frictionImpulseZ = -velAlongTangent * tangentZ * mu;
                    
                    g1.velocity.x -= frictionImpulseX * 0.5; g1.velocity.z -= frictionImpulseZ * 0.5;
                    g2.velocity.x += frictionImpulseX * 0.5; g2.velocity.z += frictionImpulseZ * 0.5;
                }
            }
        }
    }
}

function animate() {
    requestAnimationFrame(animate);

    // Gravedad
    gifts.forEach(gift => { if (!gift.isOpening) gift.velocity.y -= GRAVITY; });
    
    // Movimiento básico
    gifts.forEach(gift => {
        if (gift.isOpening) return;
        gift.mesh.position.add(gift.velocity);
        gift.mesh.rotation.x += gift.rotSpeed.x;
        gift.mesh.rotation.z += gift.rotSpeed.z;
    });

    solveCollisions();

    gifts.forEach(gift => {
        if (gift.isOpening) return;

        // Recalcular caja para detectar el punto más bajo actual
        box3.setFromObject(gift.mesh);
        const bottomY = box3.min.y;

        // DETECCIÓN DE SUELO
        if (bottomY < FLOOR_Y) {
            const penetration = FLOOR_Y - bottomY;
            gift.mesh.position.y += penetration;

            // Rebote vertical
            if (Math.abs(gift.velocity.y) > 0.05) {
                gift.velocity.y = -gift.velocity.y * BOUNCE;
            } else {
                gift.velocity.y = 0;
            }

            // Fricción general
            gift.velocity.x *= FRICTION; 
            gift.velocity.z *= FRICTION;
            gift.rotSpeed.x *= 0.8; 
            gift.rotSpeed.z *= 0.8;

            // --- NUEVO: ESTABILIZACIÓN (Hacer que caiga plano) ---
            // 1. Calculamos el ángulo "plano" más cercano (múltiplos de 90 grados o PI/2)
            const snapAngle = Math.PI / 2;
            const targetRotX = Math.round(gift.mesh.rotation.x / snapAngle) * snapAngle;
            const targetRotZ = Math.round(gift.mesh.rotation.z / snapAngle) * snapAngle;

            // 2. Aplicamos una fuerza de corrección suave (Lerp)
            // Cuanto más lento se mueva el objeto, más fuerte es la corrección para que se asiente.
            const stabilizationFactor = 0.15; 
            
            gift.mesh.rotation.x += (targetRotX - gift.mesh.rotation.x) * stabilizationFactor;
            gift.mesh.rotation.z += (targetRotZ - gift.mesh.rotation.z) * stabilizationFactor;
            // -----------------------------------------------------
            
            // Detener completamente si los valores son muy bajos para ahorrar recursos
            if(Math.abs(gift.velocity.x) < 0.001) gift.velocity.x = 0;
            if(Math.abs(gift.velocity.z) < 0.001) gift.velocity.z = 0;
            if(Math.abs(gift.rotSpeed.x) < 0.001) gift.rotSpeed.x = 0;
            if(Math.abs(gift.rotSpeed.z) < 0.001) gift.rotSpeed.z = 0;
        }

        // Límites del escenario (Paredes invisibles)
        const r = gift.radius * 0.8; 
        if (gift.mesh.position.x + r > BOUNDS.x) {
            gift.mesh.position.x = BOUNDS.x - r; gift.velocity.x *= -0.5;
        } else if (gift.mesh.position.x - r < -BOUNDS.x) {
            gift.mesh.position.x = -BOUNDS.x + r; gift.velocity.x *= -0.5;
        }
        if (gift.mesh.position.z + r > BOUNDS.z) {
            gift.mesh.position.z = BOUNDS.z - r; gift.velocity.z *= -0.5;
        } else if (gift.mesh.position.z - r < -BOUNDS.z) {
            gift.mesh.position.z = -BOUNDS.z + r; gift.velocity.z *= -0.5;
        }

        // Efecto temblor al golpear
        if (gift.shakeIntensity > 0) {
            const s = gift.shakeIntensity;
            gift.mesh.position.x += (Math.random() - 0.5) * s;
            gift.mesh.position.z += (Math.random() - 0.5) * s;
            gift.shakeIntensity *= 0.8;
            if (gift.shakeIntensity < 0.01) {
                gift.shakeIntensity = 0;
                gift.mesh.scale.copy(gift.baseScale);
            }
        }
    });

    renderer.render(scene, camera);
}

function onDocumentMouseDown(event) {
    event.preventDefault();
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(gifts.map(g => g.mesh), true);

    if (intersects.length > 0) {
        let hitMesh = intersects[0].object;
        while(hitMesh.parent && hitMesh.parent.type === 'Group') {
            hitMesh = hitMesh.parent;
        }
        const gift = gifts.find(g => g.mesh === hitMesh);
        if (gift && !gift.isOpening) hitGift(gift);
    }
}

function hitGift(gift) {
    gift.clicksNeeded--;
    if (gift.clicksNeeded > 0) {
        playSound('hit');
        
        gift.velocity.y = 0.25; 
        gift.velocity.x += (Math.random() - 0.5) * 0.15;
        gift.velocity.z += (Math.random() - 0.5) * 0.15;
        
        gift.rotSpeed.x += (Math.random() - 0.5) * 0.2;
        gift.rotSpeed.z += (Math.random() - 0.5) * 0.2;

        gift.shakeIntensity = 0.3;
        
        // --- CORRECCIÓN AQUÍ ---
        // Guardamos el color original desde los DATOS del JSON, no desde el material
        // porque el material puede estar cambiando.
        const originalColor = gift.data.color || '#e67e22';

        gift.mesh.traverse((child) => {
            if (child.isMesh) {
                // Cambiar a blanco
                if(Array.isArray(child.material)){
                    child.material.forEach(m => m.color.set(0xffffff));
                } else {
                    child.material.color.set(0xffffff);
                }
            }
        });

        // Restaurar al color original tras 100ms
        setTimeout(() => {
            gift.mesh.traverse((child) => {
                if (child.isMesh) {
                    if(Array.isArray(child.material)){
                        child.material.forEach(m => m.color.set(originalColor));
                    } else {
                        child.material.color.set(originalColor);
                    }
                }
            });
        }, 100);

        gift.mesh.scale.set(1.1, 0.9, 1.1);

    } else {
        gift.isOpening = true;
        playSound('open');
        gift.velocity.set(0, 0, 0);
        
        const openInterval = setInterval(() => {
            gift.mesh.position.y += 0.15;
            gift.mesh.rotation.y += 0.4;
            gift.mesh.scale.multiplyScalar(1.02);
            if(gift.mesh.position.y > 10) {
                clearInterval(openInterval);
                abrirModal(gift.data);
                scene.remove(gift.mesh);
            }
        }, 16);
    }
}

function onWindowResize() {
    const aspect = container.clientWidth / container.clientHeight;
    camera.left = FRUSTUM_SIZE * aspect / -2;
    camera.right = FRUSTUM_SIZE * aspect / 2;
    camera.top = FRUSTUM_SIZE / 2;
    camera.bottom = FRUSTUM_SIZE / -2;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}

window.abrirModal = function(regalo) {
    const flash = document.getElementById('flash-overlay');
    const modal = document.getElementById('gift-modal');
    document.getElementById('modal-img').src = regalo.imagen;
    document.getElementById('modal-title').innerText = regalo.titulo || "REGALO";
    flash.style.opacity = '1';
    setTimeout(() => { modal.classList.remove('hidden'); flash.style.opacity = '0'; }, 500);
}
window.cerrarModal = function() {
    document.getElementById('gift-modal').classList.add('hidden');
    document.getElementById('modal-img').src = "";
}