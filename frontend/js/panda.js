/* ==========================================================================
   ReelXtract Interactive 3D Panda Mascot (Three.js + GLTFLoader + Toon Fallback)
   ========================================================================== */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function createThreeStepGradientMap() {
  const data = new Uint8Array([
    115, 115, 115, 255,
    195, 195, 195, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function createBlobShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(110, 38, 0, 0.42)');
  grad.addColorStop(0.6, 'rgba(110, 38, 0, 0.16)');
  grad.addColorStop(1, 'rgba(110, 38, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class Panda {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ glbUrl?: string, onBubble?: (text: string) => void, onSequenceComplete?: () => void }} [options]
   */
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.glbUrl = options.glbUrl || '/assets/panda.glb';
    this.onBubble = options.onBubble || (() => {});
    this.onSequenceComplete = options.onSequenceComplete || (() => {});

    this.userName = 'Creator';
    this.state = 'idle'; // 'idle' | 'walkIn' | 'waveGreet' | 'walkOut' | 'namaste' | 'sad' | 'thinking'
    this.stateEnteredAt = 0;
    this.coveringEyes = false;
    this.peeking = false;
    this.targetLook = { x: 0, y: 0 };
    this.hopOffset = 0;
    this.hopVel = 0;
    this.nextBlinkAt = 3.2;
    this.blinkProgress = 0;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.mixer = null;
    this.glbActions = {};
    this.activeGlbAction = null;
    this.disposables = [];
    this.rafId = null;
    this.isDisposed = false;
    this.clock = new THREE.Clock();
    this.timers = [];

    this._initScene();
    this._bindEvents();

    this.ready = this._loadModel().then(() => {
      if (!this.isDisposed) {
        this._startLoop();
      }
    });
  }

  _initScene() {
    this.scene = new THREE.Scene();

    const width = Math.max(1, this.canvas.clientWidth || 380);
    const height = Math.max(1, this.canvas.clientHeight || 280);
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    this.camera.position.set(0, 0.34, 6.4);
    this.camera.lookAt(0, 0.06, 0);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // Hemisphere fill + key shadow light + orange rim light from behind
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xff9e5e, 1.05);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
    keyLight.position.set(3.2, 5.2, 4.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(512, 512);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xff7a1a, 1.4);
    rimLight.position.set(-3.0, 2.6, -4.0);
    this.scene.add(rimLight);

    // Soft ground blob shadow
    const shadowTex = createBlobShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1.35, 0.85);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.set(0, -0.66, 0);
    this.scene.add(this.shadowMesh);
    this.disposables.push(shadowTex, shadowGeo, shadowMat);

    this.root = new THREE.Group();
    this.root.scale.setScalar(0.62);
    this.scene.add(this.root);
  }

  _bindEvents() {
    this._onResize = () => {
      if (this.isDisposed) return;
      const w = Math.max(1, this.canvas.clientWidth);
      const h = Math.max(1, this.canvas.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    };

    this._onVisibility = () => {
      if (document.hidden) {
        if (this.rafId !== null) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
      } else if (!this.isDisposed && this.rafId === null) {
        this.clock.getDelta();
        this._startLoop();
      }
    };

    window.addEventListener('resize', this._onResize, { passive: true });
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  async _loadModel() {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync(this.glbUrl);
      if (this.isDisposed) return;
      this.glbScene = gltf.scene;
      this.glbScene.position.set(0, -1.02, 0);
      this.glbScene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.root.add(this.glbScene);

      if (gltf.animations && gltf.animations.length > 0) {
        this.mixer = new THREE.AnimationMixer(this.glbScene);
        gltf.animations.forEach((clip) => {
          const name = clip.name.toLowerCase();
          this.glbActions[name] = this.mixer.clipAction(clip);
        });
      }
      this.usesGlb = true;
    } catch {
      // Fallback: build rigged procedural toon Panda from Three.js primitives
      this.usesGlb = false;
      this._buildProceduralPanda();
    }
  }

  _buildProceduralPanda() {
    const gradMap = createThreeStepGradientMap();
    const whiteMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradMap, transparent: true });
    const blackMat = new THREE.MeshToonMaterial({ color: 0x18181c, gradientMap: gradMap, transparent: true });
    const pinkMat = new THREE.MeshToonMaterial({ color: 0xfb85a8, gradientMap: gradMap, transparent: true });
    const eyeWhiteMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradMap, transparent: true });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0b0b0e, transparent: true });
    const tearMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.85 });
    const highlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true });
    this.fadeMaterials = [whiteMat, blackMat, pinkMat, eyeWhiteMat, pupilMat, tearMat, highlightMat];
    this.disposables.push(gradMap, ...this.fadeMaterials);

    const regGeo = (geo) => {
      this.disposables.push(geo);
      return geo;
    };

    this.bodyGroup = new THREE.Group();
    this.root.add(this.bodyGroup);

    // Chubby torso + chest saddle
    const torsoGeo = regGeo(new THREE.SphereGeometry(0.56, 28, 22));
    this.torsoMesh = new THREE.Mesh(torsoGeo, whiteMat);
    this.torsoMesh.scale.set(1.0, 1.06, 0.88);
    this.torsoMesh.position.set(0, -0.18, 0);
    this.torsoMesh.castShadow = true;
    this.bodyGroup.add(this.torsoMesh);

    const saddleGeo = regGeo(new THREE.SphereGeometry(0.53, 24, 18));
    const saddleMesh = new THREE.Mesh(saddleGeo, blackMat);
    saddleMesh.scale.set(1.04, 0.5, 0.92);
    saddleMesh.position.set(0, 0.14, 0);
    this.bodyGroup.add(saddleMesh);

    // Hips & Legs
    const legGeo = regGeo(new THREE.CapsuleGeometry(0.16, 0.24, 8, 14));
    const footGeo = regGeo(new THREE.SphereGeometry(0.18, 16, 14));
    const padGeo = regGeo(new THREE.SphereGeometry(0.08, 12, 10));

    this.leftHip = new THREE.Group();
    this.leftHip.position.set(-0.26, -0.58, 0.06);
    const leftLeg = new THREE.Mesh(legGeo, blackMat);
    leftLeg.position.set(0, -0.18, 0);
    const leftFoot = new THREE.Mesh(footGeo, blackMat);
    leftFoot.scale.set(1.0, 0.58, 1.28);
    leftFoot.position.set(0, -0.36, 0.08);
    const leftPad = new THREE.Mesh(padGeo, pinkMat);
    leftPad.scale.set(1.0, 0.45, 0.8);
    leftPad.position.set(0, -0.38, 0.24);
    this.leftHip.add(leftLeg, leftFoot, leftPad);
    this.bodyGroup.add(this.leftHip);

    this.rightHip = new THREE.Group();
    this.rightHip.position.set(0.26, -0.58, 0.06);
    const rightLeg = new THREE.Mesh(legGeo, blackMat);
    rightLeg.position.set(0, -0.18, 0);
    const rightFoot = new THREE.Mesh(footGeo, blackMat);
    rightFoot.scale.set(1.0, 0.58, 1.28);
    rightFoot.position.set(0, -0.36, 0.08);
    const rightPad = new THREE.Mesh(padGeo, pinkMat);
    rightPad.scale.set(1.0, 0.45, 0.8);
    rightPad.position.set(0, -0.38, 0.24);
    this.rightHip.add(rightLeg, rightFoot, rightPad);
    this.bodyGroup.add(this.rightHip);

    // Arms (Shoulder + Forearm pivots for wave, walk, namaste, coverEyes, thinking)
    const upperArmGeo = regGeo(new THREE.CapsuleGeometry(0.13, 0.2, 8, 14));
    const forearmGeo = regGeo(new THREE.CapsuleGeometry(0.125, 0.18, 8, 14));
    const pawPadGeo = regGeo(new THREE.SphereGeometry(0.065, 10, 10));

    this.leftShoulder = new THREE.Group();
    this.leftShoulder.position.set(-0.5, 0.18, 0.05);
    const lUpper = new THREE.Mesh(upperArmGeo, blackMat);
    lUpper.position.set(-0.04, -0.15, 0);
    this.leftElbow = new THREE.Group();
    this.leftElbow.position.set(-0.06, -0.28, 0);
    const lFore = new THREE.Mesh(forearmGeo, blackMat);
    lFore.position.set(0, -0.14, 0);
    const lPad = new THREE.Mesh(pawPadGeo, pinkMat);
    lPad.position.set(0, -0.24, 0.1);
    this.leftElbow.add(lFore, lPad);
    this.leftShoulder.add(lUpper, this.leftElbow);
    this.bodyGroup.add(this.leftShoulder);

    this.rightShoulder = new THREE.Group();
    this.rightShoulder.position.set(0.5, 0.18, 0.05);
    const rUpper = new THREE.Mesh(upperArmGeo, blackMat);
    rUpper.position.set(0.04, -0.15, 0);
    this.rightElbow = new THREE.Group();
    this.rightElbow.position.set(0.06, -0.28, 0);
    const rFore = new THREE.Mesh(forearmGeo, blackMat);
    rFore.position.set(0, -0.14, 0);
    const rPad = new THREE.Mesh(pawPadGeo, pinkMat);
    rPad.position.set(0, -0.24, 0.1);
    this.rightElbow.add(rFore, rPad);
    this.rightShoulder.add(rUpper, this.rightElbow);
    this.bodyGroup.add(this.rightShoulder);

    // Big Round Pixar-style Head
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.72, 0.04);
    this.bodyGroup.add(this.headGroup);

    const headGeo = regGeo(new THREE.SphereGeometry(0.62, 32, 26));
    const headMesh = new THREE.Mesh(headGeo, whiteMat);
    headMesh.scale.set(1.08, 0.96, 0.98);
    headMesh.castShadow = true;
    this.headGroup.add(headMesh);

    // Ears
    const earGeo = regGeo(new THREE.SphereGeometry(0.2, 18, 16));
    this.leftEar = new THREE.Mesh(earGeo, blackMat);
    this.leftEar.position.set(-0.48, 0.46, -0.04);
    this.rightEar = new THREE.Mesh(earGeo, blackMat);
    this.rightEar.position.set(0.48, 0.46, -0.04);
    this.headGroup.add(this.leftEar, this.rightEar);

    // Big Black Oval Eye Patches
    const patchGeo = regGeo(new THREE.SphereGeometry(0.18, 20, 16));
    const lPatch = new THREE.Mesh(patchGeo, blackMat);
    lPatch.scale.set(0.92, 1.18, 0.46);
    lPatch.position.set(-0.23, 0.06, 0.51);
    lPatch.rotation.set(0, -0.22, -0.22);
    const rPatch = new THREE.Mesh(patchGeo, blackMat);
    rPatch.scale.set(0.92, 1.18, 0.46);
    rPatch.position.set(0.23, 0.06, 0.51);
    rPatch.rotation.set(0, 0.22, 0.22);
    this.headGroup.add(lPatch, rPatch);

    // Eyes + Blink Pivots + Pupils + Specular Catchlights
    const eyeGeo = regGeo(new THREE.SphereGeometry(0.088, 16, 14));
    const pupilGeo = regGeo(new THREE.SphereGeometry(0.056, 14, 12));
    const hlGeo = regGeo(new THREE.SphereGeometry(0.022, 10, 10));

    this.leftEyeGroup = new THREE.Group();
    this.leftEyeGroup.position.set(-0.21, 0.07, 0.56);
    const lEye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    this.leftPupil = new THREE.Group();
    const lPup = new THREE.Mesh(pupilGeo, pupilMat);
    lPup.position.z = 0.055;
    const lHl = new THREE.Mesh(hlGeo, highlightMat);
    lHl.position.set(0.02, 0.024, 0.098);
    this.leftPupil.add(lPup, lHl);
    this.leftEyeGroup.add(lEye, this.leftPupil);

    this.rightEyeGroup = new THREE.Group();
    this.rightEyeGroup.position.set(0.21, 0.07, 0.56);
    const rEye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    this.rightPupil = new THREE.Group();
    const rPup = new THREE.Mesh(pupilGeo, pupilMat);
    rPup.position.z = 0.055;
    const rHl = new THREE.Mesh(hlGeo, highlightMat);
    rHl.position.set(0.02, 0.024, 0.098);
    this.rightPupil.add(rPup, rHl);
    this.rightEyeGroup.add(rEye, this.rightPupil);
    this.headGroup.add(this.leftEyeGroup, this.rightEyeGroup);

    // Teary drops (shown only in sad state)
    const tearGeo = regGeo(new THREE.SphereGeometry(0.036, 10, 10));
    this.tearsGroup = new THREE.Group();
    const lTear = new THREE.Mesh(tearGeo, tearMat);
    lTear.scale.set(0.9, 1.4, 0.9);
    lTear.position.set(-0.22, -0.05, 0.61);
    const rTear = new THREE.Mesh(tearGeo, tearMat);
    rTear.scale.set(0.9, 1.4, 0.9);
    rTear.position.set(0.22, -0.05, 0.61);
    this.tearsGroup.add(lTear, rTear);
    this.tearsGroup.visible = false;
    this.headGroup.add(this.tearsGroup);

    // Pink Blushing Cheeks
    const cheekGeo = regGeo(new THREE.SphereGeometry(0.09, 14, 12));
    const lCheek = new THREE.Mesh(cheekGeo, pinkMat);
    lCheek.scale.set(1.2, 0.7, 0.4);
    lCheek.position.set(-0.39, -0.14, 0.46);
    const rCheek = new THREE.Mesh(cheekGeo, pinkMat);
    rCheek.scale.set(1.2, 0.7, 0.4);
    rCheek.position.set(0.39, -0.14, 0.46);
    this.headGroup.add(lCheek, rCheek);

    // Nose & Mouth Expressions
    const noseGeo = regGeo(new THREE.SphereGeometry(0.068, 14, 12));
    const nose = new THREE.Mesh(noseGeo, blackMat);
    nose.scale.set(1.25, 0.78, 0.7);
    nose.position.set(0, -0.08, 0.64);
    this.headGroup.add(nose);

    const smileGeo = regGeo(new THREE.TorusGeometry(0.075, 0.018, 8, 16, Math.PI));
    this.smileMouth = new THREE.Mesh(smileGeo, blackMat);
    this.smileMouth.position.set(0, -0.17, 0.62);
    this.smileMouth.rotation.set(0.15, 0, Math.PI);

    const openSmileGeo = regGeo(new THREE.SphereGeometry(0.07, 14, 12));
    this.openMouth = new THREE.Mesh(openSmileGeo, pinkMat);
    this.openMouth.scale.set(1.15, 0.95, 0.55);
    this.openMouth.position.set(0, -0.21, 0.61);
    this.openMouth.visible = false;

    this.sadMouth = new THREE.Mesh(smileGeo, blackMat);
    this.sadMouth.position.set(0, -0.23, 0.62);
    this.sadMouth.rotation.set(0.15, 0, 0);
    this.sadMouth.visible = false;

    this.headGroup.add(this.smileMouth, this.openMouth, this.sadMouth);
  }

  _clearTimers() {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers = [];
  }

  _after(ms, fn) {
    const id = setTimeout(() => {
      if (!this.isDisposed) fn();
    }, ms);
    this.timers.push(id);
  }

  _setExpression(expr) {
    if (!this.headGroup) return;
    this.smileMouth.visible = expr === 'smile';
    this.openMouth.visible = expr === 'open';
    this.sadMouth.visible = expr === 'sad';
    this.tearsGroup.visible = expr === 'sad';
  }

  _playGlbClip(name) {
    if (!this.usesGlb || !this.mixer) return;
    const action = this.glbActions[name] || this.glbActions['idle'];
    if (!action || action === this.activeGlbAction) return;
    action.reset().fadeIn(0.3).play();
    if (this.activeGlbAction) {
      this.activeGlbAction.fadeOut(0.3);
    }
    this.activeGlbAction = action;
  }

  setUserName(name) {
    this.userName = (name || 'Creator').trim() || 'Creator';
  }

  play(stateName) {
    this._clearTimers();
    this.state = stateName;
    this.stateEnteredAt = this.clock.getElapsedTime();
    if (stateName === 'idle') {
      this.onBubble('');
      this._setExpression('smile');
      this._playGlbClip('idle');
    }
  }

  lookAt(x, y) {
    this.targetLook.x = clamp(x, -1, 1);
    this.targetLook.y = clamp(y, -1, 1);
  }

  coverEyes(flag) {
    this.coveringEyes = Boolean(flag);
    if (!flag) this.peeking = false;
  }

  peek(flag) {
    this.peeking = Boolean(flag);
  }

  happyHop() {
    if (this.reducedMotion) return;
    this.hopVel = 2.2;
  }

  welcomeWave() {
    if (this.state !== 'idle') return;
    this._clearTimers();
    this.root.position.x = 0;
    this.state = 'waveGreet';
    this.stateEnteredAt = this.clock.getElapsedTime();
    this._setExpression('open');
    this._playGlbClip('wave');
    this.onBubble('Hey! Ready to decode reels? 👋');
    this._after(1900, () => {
      this.play('idle');
    });
  }

  idleNudge(hasInput = false) {
    if (this.state !== 'idle' || this.coveringEyes) return;
    this._clearTimers();
    this.state = 'thinking';
    this.stateEnteredAt = this.clock.getElapsedTime();
    this._setExpression('smile');
    this.onBubble(hasInput ? 'Almost there! Tap Connect ✨' : 'Waiting for your reel login...');
    this._after(2400, () => {
      if (this.state === 'thinking') {
        this.play('idle');
      }
    });
  }

  greetNewLogin() {
    this._clearTimers();
    this.coveringEyes = false;
    this.peeking = false;
    this._setExpression('smile');

    if (this.reducedMotion) {
      this.state = 'waveGreet';
      this.stateEnteredAt = this.clock.getElapsedTime();
      this._setExpression('open');
      this.onBubble(`Hi, ${this.userName}! 👋`);
      this._after(1800, () => {
        this.onBubble('');
        this.onSequenceComplete();
      });
      return;
    }

    // Step a: Start off-screen RIGHT and walk in (~1.8s)
    this.root.position.x = 3.5;
    this.state = 'walkIn';
    this.stateEnteredAt = this.clock.getElapsedTime();
    this._playGlbClip('walk');

    // Step b: Stop, face camera, wave Hi + bubble (~1.8s)
    this._after(1800, () => {
      this.state = 'waveGreet';
      this.stateEnteredAt = this.clock.getElapsedTime();
      this._setExpression('open');
      this._playGlbClip('wave');
      this.onBubble(`Hi, ${this.userName}! 👋`);

      // Step c: Fade bubble, turn and walk away off-screen LEFT (~1.8s)
      this._after(1800, () => {
        this.onBubble('');
        this._setExpression('smile');
        this.state = 'walkOut';
        this.stateEnteredAt = this.clock.getElapsedTime();
        this._playGlbClip('walk');

        // Step d: Sequence complete -> redirect
        this._after(1800, () => {
          this.onSequenceComplete();
        });
      });
    });
  }

  namasteWelcome() {
    this._clearTimers();
    this.coveringEyes = false;
    this.peeking = false;
    this.root.position.x = 0;
    this.state = 'namaste';
    this.stateEnteredAt = this.clock.getElapsedTime();
    this._setExpression('smile');
    this._playGlbClip('namaste');
    this.onBubble(`Namaste 🙏 Welcome back, ${this.userName}!`);

    this._after(2400, () => {
      this.play('idle');
    });
  }

  sad() {
    this._clearTimers();
    this.coveringEyes = false;
    this.peeking = false;
    this.root.position.x = 0;
    this.state = 'sad';
    this.stateEnteredAt = this.clock.getElapsedTime();
    this._setExpression('sad');
    this._playGlbClip('sad');
    this.onBubble('');

    this._after(1500, () => {
      this.play('idle');
    });
  }

  thinking(flag) {
    if (flag) {
      this._clearTimers();
      this.coveringEyes = false;
      this.peeking = false;
      this.state = 'thinking';
      this.stateEnteredAt = this.clock.getElapsedTime();
      this._setExpression('smile');
      this.onBubble('...');
    } else if (this.state === 'thinking') {
      this.play('idle');
    }
  }

  _startLoop() {
    const tick = () => {
      if (this.isDisposed) return;
      this.rafId = requestAnimationFrame(tick);

      const dt = Math.min(0.05, this.clock.getDelta());
      const t = this.clock.getElapsedTime();
      const elapsed = t - this.stateEnteredAt;

      if (this.mixer) {
        this.mixer.update(dt);
      }

      if (!this.usesGlb && this.bodyGroup) {
        this._updateProceduralRig(t, elapsed, dt);
      }

      // Sync blob shadow under feet
      this.shadowMesh.position.x = this.root.position.x;
      const shadowScale = clamp(1 - this.hopOffset * 0.5, 0.7, 1.1);
      this.shadowMesh.scale.setScalar(shadowScale);

      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _updateProceduralRig(t, elapsed, dt) {
    // Hop physics
    if (this.hopOffset > 0 || this.hopVel !== 0) {
      this.hopOffset += this.hopVel * dt;
      this.hopVel -= 9.5 * dt;
      if (this.hopOffset <= 0) {
        this.hopOffset = 0;
        this.hopVel = 0;
      }
    }

    // Blink every 3-5s
    if (t >= this.nextBlinkAt) {
      this.blinkProgress = 1.0;
      this.nextBlinkAt = t + 3.0 + Math.random() * 2.0;
    }
    if (this.blinkProgress > 0) {
      this.blinkProgress = Math.max(0, this.blinkProgress - dt * 7.5);
    }
    const blinkScale = this.state === 'sad' ? 0.72 : 1 - Math.sin(this.blinkProgress * Math.PI) * 0.92;
    this.leftEyeGroup.scale.y = blinkScale;
    this.rightEyeGroup.scale.y = blinkScale;

    // Default neutral pose targets
    let rootX = 0;
    let rootRotY = 0;
    let bodyBob = this.reducedMotion ? 0 : Math.sin(t * 2.1) * 0.015;
    let bodyRoll = 0;
    let torsoBow = 0;
    let headRotX = -this.targetLook.y * 0.14;
    let headRotY = this.targetLook.x * 0.28;
    let headRotZ = 0;
    let earDroop = 0;

    let lHipX = 0;
    let rHipX = 0;
    let lShX = 0;
    let lShZ = -0.18;
    let lElbX = 0;
    let rShX = 0;
    let rShZ = 0.18;
    let rElbX = 0;
    let rElbZ = 0;

    if (this.state === 'idle' && !this.reducedMotion) {
      // Gentle breathing + occasional tiny idle wave
      const chestBreath = 1 + Math.sin(t * 2.2) * 0.018;
      this.torsoMesh.scale.set(chestBreath, 1.06, 0.88 * chestBreath);
      if (Math.sin(t * 0.5) > 0.85) {
        rShZ = 2.0 + Math.sin(t * 8.0) * 0.25;
      }
    } else if (this.state === 'walkIn') {
      const k = clamp(elapsed / 1.8, 0, 1);
      const ease = 1 - Math.pow(1 - k, 3);
      rootX = lerp(3.5, 0, ease);
      rootRotY = -Math.PI * 0.45; // facing left toward center
      const stride = Math.sin(t * 10.5) * 0.61; // +-35 deg
      lHipX = stride;
      rHipX = -stride;
      lShX = -stride * 0.9;
      rShX = stride * 0.9;
      bodyBob = Math.abs(Math.sin(t * 10.5)) * 0.04;
      bodyRoll = Math.sin(t * 10.5) * 0.07; // +-4 deg waddle
    } else if (this.state === 'waveGreet') {
      rootX = 0;
      rootRotY = 0;
      headRotZ = 0.12;
      headRotY = 0;
      rShZ = 2.55; // ~146 deg shoulder raised
      rShX = -0.2;
      rElbZ = Math.sin(t * 37.7) * 0.43; // +-25 deg at ~6Hz
    } else if (this.state === 'walkOut') {
      const k = clamp(elapsed / 1.8, 0, 1);
      const ease = k * k;
      rootX = lerp(0, -3.5, ease);
      rootRotY = -Math.PI * 0.55;
      const stride = Math.sin(t * 10.5) * 0.61;
      lHipX = stride;
      rHipX = -stride;
      lShX = -stride * 0.9;
      rShX = stride * 0.9;
      bodyBob = Math.abs(Math.sin(t * 10.5)) * 0.04;
      bodyRoll = Math.sin(t * 10.5) * 0.07;
    } else if (this.state === 'namaste') {
      // Join paws at chest center and bow ~15 deg over 600ms, hold 1s, return upright
      lShX = -0.95;
      lShZ = 0.42;
      lElbX = -0.75;
      rShX = -0.95;
      rShZ = -0.42;
      rElbX = -0.75;
      const bowCurve = elapsed < 0.6
        ? elapsed / 0.6
        : elapsed < 1.6
        ? 1
        : clamp(1 - (elapsed - 1.6) / 0.6, 0, 1);
      torsoBow = bowCurve * 0.26; // ~15 deg forward bow
      headRotX = bowCurve * 0.14;
      headRotY = 0;
    } else if (this.state === 'sad') {
      // Head shake twice, drooping ears
      headRotY = elapsed < 1.0 ? Math.sin(elapsed * Math.PI * 4) * 0.28 : 0;
      headRotX = 0.18;
      earDroop = -0.22;
      lShZ = -0.08;
      rShZ = 0.08;
    } else if (this.state === 'thinking') {
      headRotX = -0.18;
      headRotY = -0.28;
      headRotZ = 0.08;
      rShX = -1.25;
      rShZ = -0.22;
      rElbX = -0.85;
    }

    // Form-reactive eye covering & peeking override in idle/form mode
    if (this.coveringEyes && (this.state === 'idle' || this.state === 'thinking')) {
      lShX = -1.75;
      lShZ = this.peeking ? 0.18 : 0.42;
      lElbX = -0.95;
      rShX = -1.75;
      rShZ = this.peeking ? -0.52 : -0.42;
      rElbX = -0.95;
    }

    // Smooth ~300ms cross-fade interpolation
    const k = clamp(dt * 10.5, 0.05, 0.35);
    this.root.position.x = lerp(this.root.position.x, rootX, k);
    this.root.position.y = bodyBob + this.hopOffset;
    this.root.rotation.y = lerp(this.root.rotation.y, rootRotY, k);

    this.bodyGroup.rotation.z = lerp(this.bodyGroup.rotation.z, bodyRoll, k);
    this.bodyGroup.rotation.x = lerp(this.bodyGroup.rotation.x, torsoBow, k);

    this.headGroup.rotation.x = lerp(this.headGroup.rotation.x, headRotX, k);
    this.headGroup.rotation.y = lerp(this.headGroup.rotation.y, headRotY, k);
    this.headGroup.rotation.z = lerp(this.headGroup.rotation.z, headRotZ, k);

    this.leftEar.position.y = lerp(this.leftEar.position.y, 0.46 + earDroop, k);
    this.rightEar.position.y = lerp(this.rightEar.position.y, 0.46 + earDroop, k);

    this.leftPupil.position.x = lerp(this.leftPupil.position.x, this.targetLook.x * 0.025, k);
    this.leftPupil.position.y = lerp(this.leftPupil.position.y, this.targetLook.y * 0.02, k);
    this.rightPupil.position.x = lerp(this.rightPupil.position.x, this.targetLook.x * 0.025, k);
    this.rightPupil.position.y = lerp(this.rightPupil.position.y, this.targetLook.y * 0.02, k);

    this.leftHip.rotation.x = lerp(this.leftHip.rotation.x, lHipX, k);
    this.rightHip.rotation.x = lerp(this.rightHip.rotation.x, rHipX, k);

    this.leftShoulder.rotation.x = lerp(this.leftShoulder.rotation.x, lShX, k);
    this.leftShoulder.rotation.z = lerp(this.leftShoulder.rotation.z, lShZ, k);
    this.leftElbow.rotation.x = lerp(this.leftElbow.rotation.x, lElbX, k);

    this.rightShoulder.rotation.x = lerp(this.rightShoulder.rotation.x, rShX, k);
    this.rightShoulder.rotation.z = lerp(this.rightShoulder.rotation.z, rShZ, k);
    this.rightElbow.rotation.x = lerp(this.rightElbow.rotation.x, rElbX, k);
    this.rightElbow.rotation.z = lerp(this.rightElbow.rotation.z, rElbZ, k);
  }

  dispose() {
    this.isDisposed = true;
    this._clearTimers();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this._onResize);
    document.removeEventListener('visibilitychange', this._onVisibility);
    this.disposables.forEach((item) => {
      if (item && typeof item.dispose === 'function') item.dispose();
    });
    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
