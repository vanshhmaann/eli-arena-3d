import * as THREE from 'three';
import { FIGHTERS, GIRLS } from '/shared/constants.js';

export function createNameplateSprite(label, colorHex = '#ffffff', subtitle = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 110;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Pill background
  ctx.fillStyle = 'rgba(10, 12, 24, 0.78)';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(14, 14, canvas.width - 28, canvas.height - 28, 22);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
  ctx.fillText(label, canvas.width / 2, subtitle ? 44 : 56);

  if (subtitle) {
    ctx.fillStyle = colorHex;
    ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(subtitle, canvas.width / 2, 76);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 0.7, 1);
  return sprite;
}

function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.38,
    metalness: opts.metalness ?? 0.35,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1
  });
}

function buildLimb(w, h, d, mat, offsetY = -h / 2) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.y = offsetY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  pivot.add(mesh);
  return { pivot, mesh };
}

export function createFighterRig(fighterId, displayName = '') {
  const cfg = FIGHTERS[fighterId] || FIGHTERS.eliminator;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const primaryMat = makeMat(cfg.primaryColor, {
    roughness: 0.3,
    metalness: 0.55,
    emissive: cfg.glowColor,
    emissiveIntensity: 0.16
  });
  const secondaryMat = makeMat(cfg.secondaryColor, { roughness: 0.45, metalness: 0.45 });
  const skinMat = makeMat(fighterId === 'eliminator' ? '#2c303e' : '#f1c29b', {
    roughness: 0.55,
    metalness: fighterId === 'eliminator' ? 0.6 : 0.05
  });
  const glowMat = makeMat(cfg.glowColor, {
    emissive: cfg.glowColor,
    emissiveIntensity: 0.9,
    roughness: 0.2
  });

  const isHeavy = fighterId === 'eliminator';
  const torsoW = isHeavy ? 0.92 : 0.72;
  const torsoH = isHeavy ? 0.96 : 0.88;
  const torsoD = isHeavy ? 0.52 : 0.42;

  // Torso pivot at hip height (0.95)
  const torso = new THREE.Group();
  torso.position.y = 0.95;
  body.add(torso);

  const chestMesh = new THREE.Mesh(
    new THREE.BoxGeometry(torsoW, torsoH, torsoD),
    secondaryMat
  );
  chestMesh.position.y = torsoH * 0.5;
  chestMesh.castShadow = true;
  torso.add(chestMesh);

  // Signature chest armor / core / sash
  if (fighterId === 'eliminator') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), glowMat);
    core.position.set(0, torsoH * 0.58, torsoD * 0.52);
    torso.add(core);

    [-1, 1].forEach((side) => {
      const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.56), primaryMat);
      pauldron.position.set(side * 0.58, torsoH * 0.86, 0);
      pauldron.rotation.z = side * -0.22;
      pauldron.castShadow = true;
      torso.add(pauldron);
    });
  } else if (fighterId === 'arnav') {
    const sash = new THREE.Mesh(new THREE.BoxGeometry(torsoW + 0.05, 0.22, torsoD + 0.05), primaryMat);
    sash.position.y = 0.16;
    torso.add(sash);

    const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.24, torsoH * 0.72, torsoD + 0.04), primaryMat);
    lapel.position.y = torsoH * 0.52;
    torso.add(lapel);
  } else {
    // Frostyy crystal shoulders & chestplate
    const frostPlate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.52, torsoD + 0.06), primaryMat);
    frostPlate.position.y = torsoH * 0.58;
    torso.add(frostPlate);

    [-1, 1].forEach((side) => {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.52, 5), glowMat);
      shard.position.set(side * 0.48, torsoH * 0.92, 0);
      shard.rotation.z = side * -0.55;
      torso.add(shard);
    });
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, torsoH + 0.24, 0);
  torso.add(head);

  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
  headMesh.castShadow = true;
  head.add(headMesh);

  if (fighterId === 'eliminator') {
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.5, 0.52), secondaryMat);
    head.add(helmet);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.08), glowMat);
    visor.position.set(0, 0.04, 0.25);
    head.add(visor);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.52), primaryMat);
    crest.position.set(0, 0.28, 0);
    head.add(crest);
  } else if (fighterId === 'arnav') {
    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.5), makeMat('#181822'));
    hair.position.y = 0.2;
    head.add(hair);
    const headband = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.5), primaryMat);
    headband.position.y = 0.08;
    head.add(headband);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.06), primaryMat);
    tail.position.set(0.1, -0.02, -0.28);
    tail.rotation.x = 0.45;
    head.add(tail);
  } else {
    const hair = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.45, 6), glowMat);
    hair.position.set(0, 0.3, -0.02);
    head.add(hair);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.06), glowMat);
    visor.position.set(0, 0.03, 0.23);
    head.add(visor);
  }

  // Arms
  const armW = isHeavy ? 0.28 : 0.22;
  const armH = 0.72;
  const leftArm = buildLimb(armW, armH, armW, secondaryMat, -armH / 2);
  leftArm.pivot.position.set(-(torsoW * 0.5 + armW * 0.6), torsoH - 0.1, 0);
  torso.add(leftArm.pivot);

  const rightArm = buildLimb(armW, armH, armW, secondaryMat, -armH / 2);
  rightArm.pivot.position.set(torsoW * 0.5 + armW * 0.6, torsoH - 0.1, 0);
  torso.add(rightArm.pivot);

  // Gauntlets / Weapons
  const gloveSize = isHeavy ? 0.34 : 0.26;
  const leftGlove = new THREE.Mesh(new THREE.BoxGeometry(gloveSize, 0.26, gloveSize), primaryMat);
  leftGlove.position.y = -armH + 0.08;
  leftArm.pivot.add(leftGlove);

  const rightGlove = new THREE.Mesh(new THREE.BoxGeometry(gloveSize, 0.26, gloveSize), primaryMat);
  rightGlove.position.y = -armH + 0.08;
  rightArm.pivot.add(rightGlove);

  if (fighterId === 'frostyy') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 1.05), glowMat);
    blade.position.set(0, -armH + 0.06, 0.55);
    rightArm.pivot.add(blade);
  }

  // Legs
  const legW = isHeavy ? 0.32 : 0.26;
  const legH = 0.88;
  const leftLeg = buildLimb(legW, legH, legW, secondaryMat, -legH / 2);
  leftLeg.pivot.position.set(-torsoW * 0.26, 0.94, 0);
  body.add(leftLeg.pivot);

  const rightLeg = buildLimb(legW, legH, legW, secondaryMat, -legH / 2);
  rightLeg.pivot.position.set(torsoW * 0.26, 0.94, 0);
  body.add(rightLeg.pivot);

  const leftBoot = new THREE.Mesh(new THREE.BoxGeometry(legW + 0.05, 0.22, legW + 0.14), primaryMat);
  leftBoot.position.set(0, -legH + 0.1, 0.05);
  leftLeg.pivot.add(leftBoot);

  const rightBoot = new THREE.Mesh(new THREE.BoxGeometry(legW + 0.05, 0.22, legW + 0.14), primaryMat);
  rightBoot.position.set(0, -legH + 0.1, 0.05);
  rightLeg.pivot.add(rightBoot);

  // Ground Aura Ring
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.92, 32),
    new THREE.MeshBasicMaterial({
      color: cfg.glowColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72
    })
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.04;
  root.add(auraRing);

  // Energy Block Shield Dome
  const shieldDome = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 20, 16),
    new THREE.MeshBasicMaterial({
      color: cfg.glowColor,
      transparent: true,
      opacity: 0.28,
      wireframe: true
    })
  );
  shieldDome.position.y = 1.15;
  shieldDome.visible = false;
  root.add(shieldDome);

  // Nameplate
  const label = createNameplateSprite(
    displayName || cfg.name.toUpperCase(),
    cfg.glowColor,
    cfg.name.toUpperCase()
  );
  label.position.y = 2.85;
  root.add(label);

  root.userData = {
    fighterId,
    cfg,
    body,
    torso,
    head,
    leftArm: leftArm.pivot,
    rightArm: rightArm.pivot,
    leftLeg: leftLeg.pivot,
    rightLeg: rightLeg.pivot,
    auraRing,
    shieldDome,
    label,
    materialsToFlash: [primaryMat, secondaryMat]
  };

  return root;
}

export function createGirlRig(girlId) {
  const cfg = GIRLS[girlId] || GIRLS.moon;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const dressMat = makeMat(cfg.primaryColor, {
    roughness: 0.35,
    metalness: 0.25,
    emissive: cfg.primaryColor,
    emissiveIntensity: 0.22
  });
  const accentMat = makeMat(cfg.accentColor, {
    roughness: 0.28,
    metalness: 0.45,
    emissive: cfg.accentColor,
    emissiveIntensity: 0.35
  });
  const skinMat = makeMat('#f7d0b6', { roughness: 0.6, metalness: 0.04 });

  // Flowing skirt / gown base
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.98, 12), dressMat);
  skirt.position.y = 0.54;
  skirt.castShadow = true;
  body.add(skirt);

  // Upper bodice
  const bodice = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.56, 10), accentMat);
  bodice.position.y = 1.18;
  bodice.castShadow = true;
  body.add(bodice);

  // Head
  const head = new THREE.Group();
  head.position.y = 1.68;
  body.add(head);

  const face = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), skinMat);
  face.castShadow = true;
  head.add(face);

  // Signature hairstyle & accessory per Queen
  if (girlId === 'moon') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), makeMat('#2e1a47'));
    hair.position.set(0, 0.05, -0.04);
    head.add(hair);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 24, Math.PI * 1.35), accentMat);
    halo.position.set(0, 0.28, -0.1);
    halo.rotation.z = Math.PI * 0.2;
    head.add(halo);
  } else if (girlId === 'suzu') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), makeMat('#3b1c32'));
    hair.position.set(0, 0.04, -0.04);
    head.add(hair);
    [-1, 1].forEach((side) => {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), accentMat);
      bun.position.set(side * 0.26, 0.16, 0);
      head.add(bun);
    });
  } else if (girlId === 'biryani') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), makeMat('#1f140e'));
    hair.position.set(0, 0.04, -0.05);
    head.add(hair);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 6), dressMat);
    crown.position.y = 0.3;
    head.add(crown);
  } else {
    // Oreo monochrome stylish hat + hair
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 12), makeMat('#111318'));
    hair.position.set(0, 0.04, -0.04);
    head.add(hair);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 16), dressMat);
    brim.position.y = 0.22;
    head.add(brim);
    const topHat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.22, 14), accentMat);
    topHat.position.y = 0.33;
    head.add(topHat);
  }

  // Cheer arms
  const leftArm = buildLimb(0.14, 0.5, 0.14, skinMat, -0.25);
  leftArm.pivot.position.set(-0.32, 1.38, 0);
  body.add(leftArm.pivot);

  const rightArm = buildLimb(0.14, 0.5, 0.14, skinMat, -0.25);
  rightArm.pivot.position.set(0.32, 1.38, 0);
  body.add(rightArm.pivot);

  const nameplate = createNameplateSprite(`${cfg.badge} ${cfg.name.toUpperCase()}`, cfg.primaryColor, cfg.title);
  nameplate.position.y = 2.55;
  nameplate.scale.set(2.15, 0.66, 1);
  root.add(nameplate);

  root.userData = {
    girlId,
    cfg,
    body,
    leftArm: leftArm.pivot,
    rightArm: rightArm.pivot,
    cheerBoost: 0
  };

  return root;
}
