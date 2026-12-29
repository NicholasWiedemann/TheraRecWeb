/* ==========================================================================
   TheraRec — 3D-Couch (Couch.glb)
   Ersetzt das Hero-/Closing-Bild durch eine interaktive Three.js-Szene.
   Ohne WebGL, bei Ladefehlern oder deaktivierter Bewegung bleibt das Bild
   als Fallback sichtbar bzw. die Szene wird statisch gerendert.
   ========================================================================== */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const MODEL_URL = 'Couch.glb';
const MODEL_YAW_OFFSET = 0; // Grundausrichtung des Modells zur Kamera
const WIDTH = 2.5; // Modellbreite in Szeneneinheiten
const YAW_RANGE = 1.15; // max. Drehung per Drag (rad)
const PITCH_MIN = -0.06;
const PITCH_MAX = 0.3;

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

const instances = [];
let rafId = 0;
let lastFrame = 0;

function startLoop() {
  if (reduceMotion || rafId) return;
  lastFrame = performance.now();
  rafId = requestAnimationFrame(tick);
}

function tick(now) {
  rafId = 0;
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  let active = false;
  for (const inst of instances) {
    if (!inst.visible || !inst.renderer) continue;
    inst.update(dt, now / 1000);
    inst.render();
    active = true;
  }
  if (active) rafId = requestAnimationFrame(tick);
}

function requestStaticRender(inst) {
  if (!inst.renderer) return;
  inst.pose(performance.now() / 1000);
  inst.render();
}

function hasWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (canvas.getContext('webgl2') || canvas.getContext('webgl')));
  } catch (error) {
    return false;
  }
}

function makeBlobTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.translate(128, 64);
  ctx.scale(1, 0.5);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 128);
  gradient.addColorStop(0, 'rgba(18, 4, 5, 0.62)');
  gradient.addColorStop(0.45, 'rgba(18, 4, 5, 0.34)');
  gradient.addColorStop(1, 'rgba(18, 4, 5, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(-128, -128, 256, 256);
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function loadTemplate() {
  return new Promise((resolve, reject) => {
    new GLTFLoader().load(MODEL_URL, gltf => {
      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      if (!size.x || !size.y) {
        reject(new Error('Leeres Modell'));
        return;
      }
      root.traverse(object => {
        if (!object.isMesh) return;
        // Das GLB enthält keine Normalen – ohne sie bleibt das Material schwarz.
        if (!object.geometry.attributes.normal) object.geometry.computeVertexNormals();
        const source = object.material;
        const map = source && source.map ? source.map : null;
        if (map) map.anisotropy = 8;
        // Samtiger Look passend zur Soft-Spot-Palette
        object.material = new THREE.MeshPhysicalMaterial({
          map,
          color: 0xffffff,
          roughness: 0.82,
          metalness: 0,
          sheen: 0.35,
          sheenRoughness: 0.6,
          sheenColor: new THREE.Color(0xff9d8a),
          envMapIntensity: 0.55
        });
        object.castShadow = true;
        object.receiveShadow = true;
      });
      resolve({ root, box, size, center });
    }, undefined, error => reject(error));
  });
}

function createInstance(stageEl) {
  const wrapper = stageEl.parentElement;
  const isClosing = stageEl.dataset.couchMode === 'closing';

  const inst = {
    stageEl,
    wrapper,
    template: null,
    visible: false,
    failed: false,
    renderer: null,
    scene: null,
    camera: null,
    canvas: null,
    tilt: null,
    blob: null,
    baseScale: 1,
    introStart: 0,
    introDone: reduceMotion,
    userYaw: 0,
    targetYaw: 0,
    yawVel: 0,
    userPitch: 0,
    targetPitch: 0,
    parYaw: 0,
    parPitch: 0,
    parTargetYaw: 0,
    parTargetPitch: 0,
    squash: 0,
    squashVel: 0,
    hop: 0,
    hopVel: 0,
    dragging: false,
    pointerId: null,
    lastX: 0,
    lastY: 0,
    dragTravel: 0
  };

  inst.render = function render() {
    if (!inst.renderer || !inst.scene || !inst.camera) return;
    inst.renderer.render(inst.scene, inst.camera);
  };

  inst.pose = function pose(time) {
    const tilt = inst.tilt;
    if (!tilt) return;
    const motion = reduceMotion ? 0 : 1;

    let introYaw = 0;
    let introY = 0;
    let introScale = 1;
    if (!inst.introDone) {
      const progress = clamp((time - inst.introStart) / 1.45, 0, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      introYaw = (1 - ease) * 0.8;
      introY = -(1 - ease) * 0.34;
      introScale = 0.84 + 0.16 * ease;
    }

    const amp = (isClosing ? 0.7 : 1) * motion;
    const sway = Math.sin(time * 0.58) * 0.05 * amp;
    const bob = Math.sin(time * 1.02) * 0.018 * amp;
    const roll = Math.sin(time * 0.4 + 1.2) * 0.01 * amp;
    const squash = motion ? inst.squash : 0;
    const hop = motion ? inst.hop : 0;

    tilt.rotation.y = MODEL_YAW_OFFSET + inst.userYaw + inst.parYaw + sway + introYaw;
    tilt.rotation.x = inst.userPitch + inst.parPitch;
    tilt.rotation.z = roll;
    tilt.position.y = bob + hop + introY + squash * 0.4;

    const scale = inst.baseScale * introScale;
    tilt.scale.set(
      scale * (1 - squash * 0.5),
      scale * (1 + squash),
      scale * (1 - squash * 0.5)
    );

    if (inst.blob) {
      const lift = Math.max(0, hop);
      inst.blob.scale.setScalar(1 - lift * 0.45);
      inst.blob.material.opacity = 0.55 * (1 - lift * 1.1);
    }
  };

  inst.update = function update(dt, time) {
    if (!inst.introDone) {
      if (!inst.introStart) inst.introStart = time;
      if (time - inst.introStart >= 1.45) inst.introDone = true;
    }

    // Drehung: Drag, Nachlauf (Trägheit) und weiches Einrasten
    if (inst.dragging) {
      inst.userYaw = damp(inst.userYaw, inst.targetYaw, 24, dt);
      inst.userPitch = damp(inst.userPitch, inst.targetPitch, 20, dt);
      inst.yawVel *= Math.exp(-dt * 14);
    } else {
      if (Math.abs(inst.yawVel) > 0.002) {
        const next = inst.targetYaw + inst.yawVel * dt;
        inst.targetYaw = clamp(next, -YAW_RANGE, YAW_RANGE);
        if (inst.targetYaw !== next) inst.yawVel = 0;
        inst.yawVel *= Math.exp(-dt * 3.2);
      }
      inst.userYaw = damp(inst.userYaw, inst.targetYaw, 11, dt);
      inst.userPitch = damp(inst.userPitch, inst.targetPitch, 9, dt);
    }

    // Maus-Parallaxe
    inst.parYaw = damp(inst.parYaw, inst.parTargetYaw, 3.2, dt);
    inst.parPitch = damp(inst.parPitch, inst.parTargetPitch, 3.2, dt);

    // Squash-Feder (Klick/Tippen)
    inst.squashVel += (-150 * inst.squash - 11.5 * inst.squashVel) * dt;
    inst.squash += inst.squashVel * dt;
    if (Math.abs(inst.squash) < 0.0004 && Math.abs(inst.squashVel) < 0.002) {
      inst.squash = 0;
      inst.squashVel = 0;
    }

    // Hüpf-Feder
    inst.hopVel += (-72 * inst.hop - 9 * inst.hopVel) * dt;
    inst.hop += inst.hopVel * dt;
    if (Math.abs(inst.hop) < 0.0004 && Math.abs(inst.hopVel) < 0.002) {
      inst.hop = 0;
      inst.hopVel = 0;
    }

    inst.pose(time);
  };

  inst.init = function init(template) {
    if (inst.renderer || inst.failed) return;

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    stageEl.appendChild(canvas);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance'
      });
    } catch (error) {
      canvas.remove();
      inst.failed = true;
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
    pmrem.dispose();

    // Licht: warmes Peach als Key, Burgunder/Rose als Rim – passend zur Palette
    scene.add(new THREE.HemisphereLight(0xffe0cd, 0x4a1216, 0.42));

    const keyLight = new THREE.DirectionalLight(0xffd8c2, 1.5);
    keyLight.position.set(-2.3, 3.4, 3.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -1.8;
    keyLight.shadow.camera.near = 0.6;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.radius = 6;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.target.position.set(0, 0.5, 0);
    scene.add(keyLight, keyLight.target);

    const rimLight = new THREE.DirectionalLight(0xff7d9e, 0.95);
    rimLight.position.set(2.8, 1.7, -2.6);
    scene.add(rimLight);

    const backLight = new THREE.DirectionalLight(0xffb898, 0.5);
    backLight.position.set(-2.6, 1.2, -2.2);
    scene.add(backLight);

    // Modell: Grundpivot liegt mittig auf dem Boden
    const { root, box, size, center } = template;
    const model = root.clone(true);
    model.position.set(-center.x, -box.min.y, -center.z);

    const baseScale = WIDTH / size.x;
    const modelH = size.y * baseScale;
    const modelD = size.z * baseScale;

    const tilt = new THREE.Group();
    tilt.rotation.order = 'YXZ';
    tilt.add(model);
    tilt.scale.setScalar(baseScale);
    tilt.rotation.y = MODEL_YAW_OFFSET;
    scene.add(tilt);

    // Schatten: echter Schattenwurf plus weicher Kontaktschatten
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 7),
      new THREE.ShadowMaterial({ color: 0x160506, opacity: 0.46 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const blobMaterial = new THREE.MeshBasicMaterial({
      map: makeBlobTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
      toneMapped: false
    });
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH * 1.45, modelD * 2.15), blobMaterial);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.004;
    blob.renderOrder = 1;
    scene.add(blob);

    const camera = new THREE.PerspectiveCamera(26, 2.6, 0.1, 40);

    const fitCamera = () => {
      const width = Math.max(1, stageEl.clientWidth);
      const height = Math.max(1, stageEl.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;

      const elevation = isClosing ? 0.19 : 0.21;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
      const visibleH = modelH * Math.cos(elevation) + modelD * Math.sin(elevation);
      const distH = (visibleH * 1.18) / (2 * Math.tan(vFov / 2));
      const distW = (WIDTH * 1.1) / (2 * Math.tan(hFov / 2));
      const dist = Math.max(distH, distW);
      const targetY = modelH * 0.5;
      camera.position.set(0, targetY + Math.sin(elevation) * dist, Math.cos(elevation) * dist);
      camera.lookAt(0, targetY, 0);
      camera.updateProjectionMatrix();
    };

    inst.renderer = renderer;
    inst.scene = scene;
    inst.camera = camera;
    inst.canvas = canvas;
    inst.tilt = tilt;
    inst.blob = blob;
    inst.baseScale = baseScale;

    // Interaktion: Ziehen dreht die Couch, Klick/Tippen lässt sie hüpfen
    canvas.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      inst.dragging = true;
      inst.pointerId = event.pointerId;
      inst.lastX = event.clientX;
      inst.lastY = event.clientY;
      inst.dragTravel = 0;
      inst.yawVel = 0;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* nicht kritisch */
      }
      wrapper.classList.add('is-dragging', 'is-touched');
      if (!reduceMotion) startLoop();
    });

    canvas.addEventListener('pointermove', event => {
      if (!inst.dragging || event.pointerId !== inst.pointerId) return;
      const dx = event.clientX - inst.lastX;
      const dy = event.clientY - inst.lastY;
      inst.lastX = event.clientX;
      inst.lastY = event.clientY;
      inst.dragTravel += Math.abs(dx) + Math.abs(dy);
      if (!dx && !dy) return;

      inst.targetYaw = clamp(inst.targetYaw + dx * 0.0075, -YAW_RANGE, YAW_RANGE);
      inst.targetPitch = clamp(inst.targetPitch + dy * 0.0035, PITCH_MIN, PITCH_MAX);
      inst.yawVel = dx * 0.0075 * 60;

      if (reduceMotion) {
        inst.userYaw = inst.targetYaw;
        inst.userPitch = inst.targetPitch;
        requestStaticRender(inst);
      }
    });

    const endDrag = event => {
      if (!inst.dragging || event.pointerId !== inst.pointerId) return;
      inst.dragging = false;
      inst.pointerId = null;
      wrapper.classList.remove('is-dragging');
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* nicht kritisch */
      }
      if (event.type === 'pointerup' && inst.dragTravel < 8) {
        if (!reduceMotion) {
          inst.squash = -0.14;
          inst.squashVel = 4.4;
          inst.hopVel = 1.0;
          startLoop();
        }
      } else if (!reduceMotion) {
        startLoop();
      }
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', event => {
      if (inst.dragging && event.pointerId === inst.pointerId) {
        inst.dragging = false;
        inst.pointerId = null;
        wrapper.classList.remove('is-dragging');
      }
    });

    // Maus-Parallaxe: die Couch neigt sich leicht zum Zeiger
    window.addEventListener('pointermove', event => {
      if (reduceMotion || event.pointerType !== 'mouse' || !inst.visible) return;
      if (inst.dragging) {
        inst.parTargetYaw = 0;
        inst.parTargetPitch = 0;
        return;
      }
      const rect = wrapper.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = clamp((event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.62), -1, 1);
      const ny = clamp((event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.9), -1, 1);
      const strength = isClosing ? 0.07 : 0.11;
      inst.parTargetYaw = nx * strength;
      inst.parTargetPitch = ny * strength * 0.45;
      startLoop();
    }, { passive: true });

    const resetParallax = () => {
      inst.parTargetYaw = 0;
      inst.parTargetPitch = 0;
    };
    document.documentElement.addEventListener('mouseleave', resetParallax);
    window.addEventListener('blur', resetParallax);

    const resizeObserver = new ResizeObserver(() => {
      if (!inst.renderer) return;
      fitCamera();
      if (reduceMotion) requestStaticRender(inst);
      else if (!inst.visible) {
        inst.pose(performance.now() / 1000);
        inst.render();
      }
    });
    resizeObserver.observe(stageEl);

    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      inst.failed = true;
      inst.visible = false;
      inst.renderer = null;
      resizeObserver.disconnect();
      wrapper.classList.remove('is-3d', 'is-dragging');
      canvas.remove();
    });

    fitCamera();
    inst.introStart = 0;
    inst.introDone = reduceMotion;
    inst.pose(performance.now() / 1000);
    inst.render();
    wrapper.classList.add('is-3d');
  };

  return inst;
}

function ensureInit(inst) {
  if (inst.renderer || inst.failed || !inst.template || !inst.visible) return;
  inst.init(inst.template);
  if (inst.renderer) {
    if (!reduceMotion) startLoop();
    else requestStaticRender(inst);
  }
}

function watchVisibility(inst) {
  if (!('IntersectionObserver' in window)) {
    inst.visible = true;
    ensureInit(inst);
    return;
  }
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      inst.visible = entry.isIntersecting;
      if (inst.visible) {
        ensureInit(inst);
        if (reduceMotion) requestStaticRender(inst);
        else startLoop();
      }
    });
  }, { rootMargin: '140px 0px', threshold: 0.02 });
  observer.observe(inst.wrapper);
}

function main() {
  const stageEls = Array.from(document.querySelectorAll('[data-couch]'));
  if (!stageEls.length || !hasWebGL()) return;

  stageEls.forEach(el => {
    const inst = createInstance(el);
    instances.push(inst);
    watchVisibility(inst);
  });

  loadTemplate().then(template => {
    instances.forEach(inst => {
      inst.template = template;
      ensureInit(inst);
    });
  }).catch(error => {
    console.warn('[TheraRec] 3D-Couch konnte nicht geladen werden, das Bild bleibt sichtbar.', error);
  });
}

main();
