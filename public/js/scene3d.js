import * as THREE from 'three';
import { ARENA_RADIUS, FIGHTERS, GIRL_ORDER, GIRLS } from '/shared/constants.js';
import { createFighterRig, createGirlRig } from './models.js';

export class ArenaScene3D {
  constructor(container, onFloatingText) {
    this.container = container;
    this.onFloatingText = onFloatingText || (() => {});

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#070814');
    this.scene.fog = new THREE.FogExp2('#070814', 0.014);

    this.camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      200
    );
    this.camera.position.set(0, 10.5, 19.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.fighterMeshes = new Map();
    this.girlMeshes = new Map();
    this.podiumMeshes = new Map();
    this.orbMeshes = new Map();
    this.particles = [];
    this.shockwaves = [];
    this.showcaseGroup = new THREE.Group();
    this.arenaFightGroup = new THREE.Group();
    this.orbGroup = new THREE.Group();
    this.vfxGroup = new THREE.Group();

    this.scene.add(this.showcaseGroup);
    this.scene.add(this.arenaFightGroup);
    this.scene.add(this.orbGroup);
    this.scene.add(this.vfxGroup);

    this.mode = 'showcase'; // 'showcase' | 'match'
    this.latestSnapshot = null;
    this.smoothedFighters = new Map();
    this.shakeIntensity = 0;
    this.elapsed = 0;
    this.lastTime = performance.now();
    this.cameraTarget = new THREE.Vector3(0, 1.5, 0);
    this.cameraPos = new THREE.Vector3(0, 10.5, 19.5);
    this.celebrationTimer = 0;

    this.buildLights();
    this.buildEnvironment();
    this.buildGirlsPodiums();
    this.buildShowcaseCharacters();

    window.addEventListener('resize', this.handleResize);
    this.animate();
  }

  handleResize = () => {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  buildLights() {
    const hemi = new THREE.HemisphereLight(0xb8c8ff, 0x1a102b, 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.75);
    keyLight.position.set(10, 22, 14);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 60;
    const d = 17;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    this.scene.add(keyLight);

    const rimCyan = new THREE.PointLight(0x00e5ff, 22, 34);
    rimCyan.position.set(-14, 7, -10);
    this.scene.add(rimCyan);

    const rimPink = new THREE.PointLight(0xff4d8d, 22, 34);
    rimPink.position.set(14, 7, -10);
    this.scene.add(rimPink);
  }

  buildEnvironment() {
    // Main octagonal fighting deck
    const deckGeo = new THREE.CylinderGeometry(ARENA_RADIUS + 0.65, ARENA_RADIUS + 1.2, 1.4, 8);
    const deckMat = new THREE.MeshStandardMaterial({
      color: '#131629',
      roughness: 0.42,
      metalness: 0.65
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.y = -0.7;
    deck.receiveShadow = true;
    this.scene.add(deck);

    // Glowing arena trim ring
    const trimRing = new THREE.Mesh(
      new THREE.TorusGeometry(ARENA_RADIUS + 0.52, 0.12, 12, 64),
      new THREE.MeshBasicMaterial({ color: '#ff4d8d' })
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.position.y = 0.02;
    this.scene.add(trimRing);

    // Inner tactical rings
    [4.2, 8.2].forEach((r, i) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.08, r + 0.08, 48),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? '#ffd166' : '#00e5ff',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.42
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      this.scene.add(ring);
    });

    // Center heart-crown emblem
    const centerDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.9, 32),
      new THREE.MeshBasicMaterial({
        color: '#251749',
        transparent: true,
        opacity: 0.75
      })
    );
    centerDisc.rotation.x = -Math.PI / 2;
    centerDisc.position.y = 0.012;
    this.scene.add(centerDisc);

    // Energy boundary pillars around arena perimeter
    const pillarCount = 12;
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2;
      const px = Math.cos(angle) * (ARENA_RADIUS + 0.6);
      const pz = Math.sin(angle) * (ARENA_RADIUS + 0.6);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 1.35, 8),
        new THREE.MeshStandardMaterial({
          color: '#232844',
          emissive: i % 2 === 0 ? '#00e5ff' : '#ff4d8d',
          emissiveIntensity: 0.45,
          metalness: 0.7,
          roughness: 0.25
        })
      );
      post.position.set(px, 0.65, pz);
      this.scene.add(post);
    }

    // Starfield particles
    const starCount = 360;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = 45 + Math.random() * 45;
      positions[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = Math.abs(rad * Math.cos(phi)) + 2;
      positions[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: '#d8e4ff', size: 0.26, transparent: true, opacity: 0.85 })
    );
    this.scene.add(stars);

    // Distant cyber skyline monoliths
    for (let i = 0; i < 18; i++) {
      const angle = (i / 18) * Math.PI * 2;
      const dist = 28 + (i % 3) * 6;
      const h = 10 + (i % 5) * 4.5;
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, h, 2.6),
        new THREE.MeshStandardMaterial({
          color: '#0e1124',
          emissive: i % 2 === 0 ? '#2b1952' : '#0a2f4d',
          emissiveIntensity: 0.6,
          roughness: 0.6
        })
      );
      tower.position.set(Math.cos(angle) * dist, h * 0.5 - 12, Math.sin(angle) * dist);
      this.scene.add(tower);
    }
  }

  buildGirlsPodiums() {
    GIRL_ORDER.forEach((girlId) => {
      const cfg = GIRLS[girlId];
      const angle = cfg.podiumAngle;
      const dist = ARENA_RADIUS + 3.4;
      const px = Math.cos(angle) * dist;
      const pz = Math.sin(angle) * dist;

      // Elevated VIP Podium
      const podiumGroup = new THREE.Group();
      podiumGroup.position.set(px, 0, pz);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 1.7, 2.4, 16),
        new THREE.MeshStandardMaterial({
          color: '#1b1d36',
          metalness: 0.65,
          roughness: 0.3
        })
      );
      base.position.y = 1.2;
      base.receiveShadow = true;
      podiumGroup.add(base);

      const haloRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.45, 0.08, 10, 32),
        new THREE.MeshBasicMaterial({ color: cfg.primaryColor })
      );
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.y = 2.42;
      podiumGroup.add(haloRing);

      // Vertical spotlight beam
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.45, 9.5, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: cfg.primaryColor,
          transparent: true,
          opacity: 0.09,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      beam.position.y = 7.1;
      podiumGroup.add(beam);

      this.scene.add(podiumGroup);
      this.podiumMeshes.set(girlId, {
        group: podiumGroup,
        haloRing,
        beam,
        basePos: new THREE.Vector3(px, 2.4, pz)
      });

      const girlRig = createGirlRig(girlId);
      girlRig.position.set(px, 2.4, pz);
      girlRig.lookAt(0, 2.4, 0);
      this.scene.add(girlRig);
      this.girlMeshes.set(girlId, girlRig);
    });
  }

  buildShowcaseCharacters() {
    const positions = [
      { id: 'eliminator', x: -3.2, z: 1.0, yaw: 0.35 },
      { id: 'arnav', x: 0, z: 2.2, yaw: 0 },
      { id: 'frostyy', x: 3.2, z: 1.0, yaw: -0.35 }
    ];
    positions.forEach((p) => {
      const rig = createFighterRig(p.id, FIGHTERS[p.id].name.toUpperCase());
      rig.position.set(p.x, 0, p.z);
      rig.rotation.y = p.yaw;
      this.showcaseGroup.add(rig);
    });
  }

  enterShowcase() {
    this.mode = 'showcase';
    this.latestSnapshot = null;
    this.showcaseGroup.visible = true;
    this.arenaFightGroup.clear();
    this.orbGroup.clear();
    this.fighterMeshes.clear();
    this.smoothedFighters.clear();
    this.orbMeshes.clear();
    this.resetGirlsToPodiums();
  }

  resetGirlsToPodiums() {
    GIRL_ORDER.forEach((girlId) => {
      const girl = this.girlMeshes.get(girlId);
      const pod = this.podiumMeshes.get(girlId);
      if (girl && pod) {
        girl.position.copy(pod.basePos);
        girl.scale.set(1, 1, 1);
      }
    });
  }

  startMatch(snapshot) {
    this.mode = 'match';
    this.showcaseGroup.visible = false;
    this.arenaFightGroup.clear();
    this.orbGroup.clear();
    this.fighterMeshes.clear();
    this.smoothedFighters.clear();
    this.orbMeshes.clear();
    this.celebrationTimer = 0;
    this.resetGirlsToPodiums();
    this.syncSnapshot(snapshot);
  }

  syncSnapshot(snapshot) {
    if (!snapshot) return;
    this.latestSnapshot = snapshot;

    // Ensure fighter rigs exist
    snapshot.fighters.forEach((f) => {
      if (!this.fighterMeshes.has(f.slot)) {
        const rig = createFighterRig(f.fighterId, f.playerName);
        rig.position.set(f.x, f.y, f.z);
        rig.rotation.y = f.yaw;
        this.arenaFightGroup.add(rig);
        this.fighterMeshes.set(f.slot, rig);
        this.smoothedFighters.set(f.slot, {
          x: f.x,
          y: f.y,
          z: f.z,
          yaw: f.yaw,
          animTime: 0
        });
      }
    });

    // Sync orbs
    const activeOrbIds = new Set(snapshot.orbs.map((o) => o.id));
    for (const [id, mesh] of this.orbMeshes.entries()) {
      if (!activeOrbIds.has(id)) {
        this.orbGroup.remove(mesh);
        this.orbMeshes.delete(id);
      }
    }
    snapshot.orbs.forEach((o) => {
      if (!this.orbMeshes.has(o.id)) {
        const girl = GIRLS[o.girlId] || GIRLS.moon;
        const orbGroup = new THREE.Group();
        const core = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 1),
          new THREE.MeshStandardMaterial({
            color: girl.primaryColor,
            emissive: girl.primaryColor,
            emissiveIntensity: 1.1,
            roughness: 0.15
          })
        );
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.62, 0.05, 8, 24),
          new THREE.MeshBasicMaterial({ color: girl.accentColor })
        );
        ring.rotation.x = Math.PI / 2;
        orbGroup.add(core, ring);
        orbGroup.position.set(o.x, o.y, o.z);
        this.orbGroup.add(orbGroup);
        this.orbMeshes.set(o.id, orbGroup);
      }
    });
  }

  triggerEvents(events) {
    if (!events || events.length === 0) return;

    events.forEach((ev) => {
      if (ev.type === 'hit') {
        const color = ev.blocked ? '#80e5ff' : ev.kind === 'special' ? '#ffd166' : '#ff4d6d';
        this.spawnBurst(ev.x, ev.y, ev.z, color, ev.kind === 'special' ? 24 : 12);
        this.shakeIntensity = Math.max(
          this.shakeIntensity,
          ev.kind === 'special' ? 0.55 : ev.kind === 'heavy' ? 0.3 : 0.12
        );
        this.triggerGirlsCheer(ev.kind === 'heavy' || ev.kind === 'special' ? 1.2 : 0.5);

        const label = ev.blocked
          ? `BLOCK -${ev.damage}`
          : ev.combo >= 2
            ? `-${ev.damage} (${ev.combo}x!)`
            : `-${ev.damage}`;
        this.emitProjectedText(ev.x, ev.y + 0.5, ev.z, label, color);
      } else if (ev.type === 'special') {
        const cfg = FIGHTERS[ev.fighterId] || FIGHTERS.eliminator;
        this.spawnShockwave(ev.x, 0.12, ev.z, cfg.glowColor, cfg.specialRadius);
        this.spawnBurst(ev.x, ev.y + 1.0, ev.z, cfg.glowColor, 28);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.45);
        this.emitProjectedText(ev.x, ev.y + 2.1, ev.z, cfg.specialName.toUpperCase() + '!', cfg.glowColor);
      } else if (ev.type === 'ko') {
        this.spawnShockwave(ev.x, 0.2, ev.z, '#ff2e4c', 4.5);
        this.spawnBurst(ev.x, ev.y, ev.z, '#ffbe0b', 34);
        this.shakeIntensity = 0.7;
        this.triggerGirlsCheer(2.0);
        this.emitProjectedText(ev.x, ev.y + 1.4, ev.z, 'K.O.!', '#ff4d6d');
      } else if (ev.type === 'orbPickup') {
        const girl = GIRLS[ev.girlId] || GIRLS.moon;
        this.spawnBurst(ev.x, 1.0, ev.z, girl.primaryColor, 18);
        this.emitProjectedText(ev.x, 2.1, ev.z, `${girl.badge} +16 HP / +32 SP`, girl.primaryColor);
      } else if (ev.type === 'matchEnd') {
        this.celebrationTimer = 0;
        this.triggerGirlsCheer(4.0);
        this.spawnConfettiBurst();
      }
    });
  }

  triggerGirlsCheer(boost) {
    for (const girl of this.girlMeshes.values()) {
      girl.userData.cheerBoost = Math.max(girl.userData.cheerBoost, boost);
    }
  }

  emitProjectedText(wx, wy, wz, text, color) {
    const vec = new THREE.Vector3(wx, wy, wz);
    vec.project(this.camera);
    if (vec.z > 1) return;
    const x = (vec.x * 0.5 + 0.5) * this.container.clientWidth;
    const y = (-vec.y * 0.5 + 0.5) * this.container.clientHeight;
    this.onFloatingText({ x, y, text, color });
  }

  spawnShockwave(x, y, z, color, maxRadius = 4.5) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.7, 32),
      new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    this.vfxGroup.add(mesh);
    this.shockwaves.push({ mesh, age: 0, duration: 0.48, maxRadius });
  }

  spawnBurst(x, y, z, color, count = 14) {
    const geo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      this.vfxGroup.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 7.5;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 2.0 + Math.random() * 6.5,
        vz: Math.sin(angle) * spd,
        age: 0,
        duration: 0.45 + Math.random() * 0.35,
        gravity: 16
      });
    }
  }

  spawnConfettiBurst() {
    const colors = ['#c77dff', '#ff6b9d', '#f4a261', '#ffffff', '#ffd166', '#00e5ff'];
    const geo = new THREE.PlaneGeometry(0.22, 0.14);
    for (let i = 0; i < 85; i++) {
      const color = colors[i % colors.length];
      const mat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((Math.random() - 0.5) * 6, 4.5 + Math.random() * 3.5, (Math.random() - 0.5) * 6);
      this.vfxGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 4,
        vy: -1.0 + Math.random() * 3,
        vz: (Math.random() - 0.5) * 4,
        age: 0,
        duration: 2.6 + Math.random() * 1.4,
        gravity: 3.2,
        spin: true
      });
    }
  }

  animateFighterPose(rig, stateData, dt) {
    const u = rig.userData;
    const t = stateData.animTime;
    const st = stateData.state;

    // Reset base transforms smoothly
    u.torso.rotation.set(0, 0, 0);
    u.leftArm.rotation.set(0, 0, 0);
    u.rightArm.rotation.set(0, 0, 0);
    u.leftLeg.rotation.set(0, 0, 0);
    u.rightLeg.rotation.set(0, 0, 0);
    u.body.rotation.set(0, 0, 0);
    u.body.position.y = 0;
    u.shieldDome.visible = st === 'block';

    if (st === 'idle') {
      const bob = Math.sin(t * 3.2) * 0.04;
      u.body.position.y = bob;
      u.leftArm.rotation.x = -0.65;
      u.rightArm.rotation.x = -0.85;
      u.leftArm.rotation.z = 0.2;
      u.rightArm.rotation.z = -0.2;
    } else if (st === 'move') {
      const swing = Math.sin(t * 14) * 0.85;
      u.torso.rotation.x = 0.2;
      u.leftLeg.rotation.x = swing;
      u.rightLeg.rotation.x = -swing;
      u.leftArm.rotation.x = -swing * 0.85;
      u.rightArm.rotation.x = swing * 0.85;
    } else if (st === 'jump') {
      u.leftLeg.rotation.x = -0.45;
      u.rightLeg.rotation.x = 0.35;
      u.leftArm.rotation.x = -2.1;
      u.rightArm.rotation.x = -2.1;
    } else if (st === 'light') {
      const punchLeft = stateData.comboStep % 2 === 1;
      u.torso.rotation.y = punchLeft ? -0.45 : 0.45;
      u.torso.rotation.x = 0.18;
      if (punchLeft) {
        u.leftArm.rotation.x = -1.75;
        u.rightArm.rotation.x = -0.5;
      } else {
        u.rightArm.rotation.x = -1.75;
        u.leftArm.rotation.x = -0.5;
      }
    } else if (st === 'heavy') {
      u.torso.rotation.y = 0.65;
      u.torso.rotation.x = 0.28;
      u.rightArm.rotation.x = -1.95;
      u.rightArm.rotation.z = -0.4;
      u.leftArm.rotation.x = 0.4;
    } else if (st === 'special') {
      u.torso.rotation.x = 0.24;
      u.leftArm.rotation.x = -2.4;
      u.rightArm.rotation.x = -2.4;
      u.leftArm.rotation.z = 0.55;
      u.rightArm.rotation.z = -0.55;
      u.auraRing.scale.setScalar(1.6 + Math.sin(t * 25) * 0.25);
    } else if (st === 'block') {
      u.leftArm.rotation.x = -1.25;
      u.rightArm.rotation.x = -1.25;
      u.leftArm.rotation.z = -0.55;
      u.rightArm.rotation.z = 0.55;
    } else if (st === 'dash') {
      u.torso.rotation.x = 0.55;
      u.leftArm.rotation.x = 0.7;
      u.rightArm.rotation.x = 0.7;
    } else if (st === 'hitstun') {
      u.torso.rotation.x = -0.42;
      u.leftArm.rotation.x = -0.3;
      u.rightArm.rotation.x = -0.3;
    } else if (st === 'ko') {
      u.body.rotation.x = -Math.PI / 2;
      u.body.position.y = 0.32;
    } else if (st === 'victory') {
      u.body.position.y = Math.abs(Math.sin(t * 4.5)) * 0.12;
      u.rightArm.rotation.x = -2.75;
      u.leftArm.rotation.z = 0.4;
    }

    if (st !== 'special') {
      u.auraRing.scale.setScalar(1.0);
    }

    // Hit flash & chill tint
    const flash = stateData.hitFlash;
    const chilled = stateData.chillTimer > 0;
    u.materialsToFlash.forEach((m) => {
      if (flash) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.9;
      } else if (chilled) {
        m.emissive.setHex(0x00e5ff);
        m.emissiveIntensity = 0.55;
      } else {
        m.emissive.set(u.cfg.glowColor);
        m.emissiveIntensity = 0.16;
      }
    });

    u.auraRing.rotation.z += dt * 1.4;
  }

  animate = () => {
    requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    // Animate Girls on VIP podiums (or celebrating on stage!)
    const spotlightId = this.latestSnapshot?.spotlightGirl || null;
    const isMatchOver = this.mode === 'match' && this.latestSnapshot?.phase === 'matchOver';

    GIRL_ORDER.forEach((girlId, idx) => {
      const girl = this.girlMeshes.get(girlId);
      const pod = this.podiumMeshes.get(girlId);
      if (!girl || !pod) return;

      const isSpot = spotlightId === girlId || this.latestSnapshot?.targetGirl === 'all';
      pod.haloRing.rotation.z += dt * (isSpot ? 2.4 : 0.7);
      pod.beam.material.opacity = isSpot ? 0.18 + Math.sin(this.elapsed * 4) * 0.04 : 0.05;

      const u = girl.userData;
      u.cheerBoost = Math.max(0, u.cheerBoost - dt);
      const bounceFreq = u.cheerBoost > 0 ? 9.5 : 2.6;
      const bounceAmp = u.cheerBoost > 0 ? 0.16 : 0.04;
      u.body.position.y = Math.abs(Math.sin(this.elapsed * bounceFreq + idx)) * bounceAmp;
      u.leftArm.rotation.x = -1.6 + Math.sin(this.elapsed * bounceFreq + idx) * (u.cheerBoost > 0 ? 0.8 : 0.25);
      u.rightArm.rotation.x = -1.6 - Math.sin(this.elapsed * bounceFreq + idx) * (u.cheerBoost > 0 ? 0.8 : 0.25);

      if (isMatchOver) {
        const winner = this.latestSnapshot.fighters[this.latestSnapshot.matchWinnerSlot];
        const target = this.latestSnapshot.targetGirl;
        const shouldJoinStage = target === 'all' || target === girlId;
        if (winner && shouldJoinStage) {
          const groupIndices = target === 'all' ? [0, 1, 2, 3] : [GIRL_ORDER.indexOf(target)];
          const posIdx = target === 'all' ? idx : 0;
          const total = groupIndices.length;
          const angle = winner.yaw + (posIdx - (total - 1) / 2) * 0.65;
          const destX = winner.x + Math.sin(angle + Math.PI * 0.5) * 1.9 + Math.sin(winner.yaw) * 0.4;
          const destZ = winner.z + Math.cos(angle + Math.PI * 0.5) * 1.9 + Math.cos(winner.yaw) * 0.4;
          girl.position.lerp(new THREE.Vector3(destX, 0, destZ), Math.min(1, dt * 3.5));
          girl.lookAt(winner.x, 0.8, winner.z);
        }
      } else {
        girl.position.lerp(pod.basePos, Math.min(1, dt * 6));
        girl.lookAt(0, 2.4, 0);
      }
    });

    // Spin orbs
    for (const orbMesh of this.orbMeshes.values()) {
      orbMesh.rotation.y += dt * 2.5;
      orbMesh.position.y = 0.85 + Math.sin(this.elapsed * 4) * 0.16;
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const p = sw.age / sw.duration;
      if (p >= 1) {
        this.vfxGroup.remove(sw.mesh);
        this.shockwaves.splice(i, 1);
      } else {
        const s = 1 + p * sw.maxRadius;
        sw.mesh.scale.set(s, s, 1);
        sw.mesh.material.opacity = 0.9 * (1 - p);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.duration) {
        this.vfxGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      } else {
        pt.vy -= pt.gravity * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        if (pt.spin) {
          pt.mesh.rotation.x += dt * 7;
          pt.mesh.rotation.y += dt * 5;
        }
        pt.mesh.material.opacity = 1 - pt.age / pt.duration;
      }
    }

    // Showcase vs Match Camera + Fighter Animations
    if (this.mode === 'showcase') {
      const angle = this.elapsed * 0.24;
      this.camera.position.set(Math.sin(angle) * 18.5, 8.8, Math.cos(angle) * 18.5);
      this.camera.lookAt(0, 1.8, -1.5);
      this.showcaseGroup.children.forEach((rig, idx) => {
        this.animateFighterPose(
          rig,
          { animTime: this.elapsed + idx * 0.8, state: 'idle', comboStep: 0, hitFlash: false, chillTimer: 0 },
          dt
        );
      });
    } else if (this.latestSnapshot) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let count = 0;

      this.latestSnapshot.fighters.forEach((f) => {
        const rig = this.fighterMeshes.get(f.slot);
        const sm = this.smoothedFighters.get(f.slot);
        if (!rig || !sm) return;

        const lerpRate = Math.min(1, dt * 18);
        sm.x += (f.x - sm.x) * lerpRate;
        sm.y += (f.y - sm.y) * lerpRate;
        sm.z += (f.z - sm.z) * lerpRate;

        // Shortest angle interpolation
        let diff = f.yaw - sm.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        sm.yaw += diff * lerpRate;
        sm.animTime += dt;

        rig.position.set(sm.x, sm.y, sm.z);
        rig.rotation.y = sm.yaw;
        this.animateFighterPose(rig, {
          animTime: sm.animTime,
          state: f.state,
          comboStep: f.comboStep,
          hitFlash: f.hitFlash,
          chillTimer: f.chillTimer
        }, dt);

        if (f.alive || isMatchOver) {
          minX = Math.min(minX, sm.x);
          maxX = Math.max(maxX, sm.x);
          minZ = Math.min(minZ, sm.z);
          maxZ = Math.max(maxZ, sm.z);
          count++;
        }
      });

      if (isMatchOver && this.latestSnapshot.matchWinnerSlot !== null) {
        this.celebrationTimer += dt;
        const w = this.smoothedFighters.get(this.latestSnapshot.matchWinnerSlot);
        if (w) {
          const orbit = this.celebrationTimer * 0.45;
          const desiredPos = new THREE.Vector3(
            w.x + Math.sin(orbit) * 7.5,
            3.8,
            w.z + Math.cos(orbit) * 7.5
          );
          this.cameraPos.lerp(desiredPos, Math.min(1, dt * 3));
          this.cameraTarget.lerp(new THREE.Vector3(w.x, 1.3, w.z), Math.min(1, dt * 4));
          if (Math.random() < 0.04) this.spawnConfettiBurst();
        }
      } else if (count > 0) {
        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const spread = Math.max(maxX - minX, maxZ - minZ, 5);
        const dist = 10.5 + spread * 0.72;
        const desiredPos = new THREE.Vector3(cx * 0.55, 7.2 + spread * 0.25, cz * 0.45 + dist);
        const desiredTarget = new THREE.Vector3(cx, 1.3, cz - 0.8);
        this.cameraPos.lerp(desiredPos, Math.min(1, dt * 5.5));
        this.cameraTarget.lerp(desiredTarget, Math.min(1, dt * 6));
      }

      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.8);
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.set(this.cameraPos.x + sx, this.cameraPos.y + sy, this.cameraPos.z);
      this.camera.lookAt(this.cameraTarget);
    }

    this.renderer.render(this.scene, this.camera);
  };
}
