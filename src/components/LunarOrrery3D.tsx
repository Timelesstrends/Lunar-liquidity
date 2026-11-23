import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  afterDrawFrame,
  createAstrolabeDialTexture,
  createLabelSprite,
  createProceduralEarthTexture,
  createProceduralLunarTextures,
  createRadialContactShadowTexture,
  createStudioEnvironment,
  createStudioRenderer,
  detectSoftwareGl,
} from '../three/webglUtils.ts';

export type OrreryViewPreset = 'orbit' | 'earth' | 'top';

interface LunarOrrery3DProps {
  phaseAngleDeg: number;
  illuminationPct?: number;
  phaseLabel?: string;
  contextMode?: 'live' | 'selected';
  compact?: boolean;
  onSelectPhaseAngle?: (angleDeg: number, label: string) => void;
}

interface CardinalPhaseDef {
  label: string;
  short: string;
  spriteText: string;
  angleDeg: number;
  color: number;
  hexText: string;
}

const CARDINAL_PHASES: CardinalPhaseDef[] = [
  {
    label: 'New Moon',
    short: '0° New',
    spriteText: '0° NEW',
    angleDeg: 0,
    color: 0x8d99ae,
    hexText: '#B7C1D1',
  },
  {
    label: 'First Quarter',
    short: '90° 1st',
    spriteText: '90° 1ST QTR',
    angleDeg: 90,
    color: 0x36b58a,
    hexText: '#36B58A',
  },
  {
    label: 'Full Moon',
    short: '180° Full',
    spriteText: '180° FULL',
    angleDeg: 180,
    color: 0xc6a66a,
    hexText: '#E7C98B',
  },
  {
    label: 'Last Quarter',
    short: '270° Last',
    spriteText: '270° LAST',
    angleDeg: 270,
    color: 0xd66d72,
    hexText: '#E2868A',
  },
];

const STAGE_BASE_Y = 0.22;
const ORBIT_Y = 0.92;
const ORBIT_RADIUS = 1.92;
const MOON_Y = ORBIT_Y + 0.1; // Slight inclination avoids artificial lunar eclipse at 180°
const SUN_POS = new THREE.Vector3(0, ORBIT_Y + 0.15, -3.55);

const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _moonPos = new THREE.Vector3();
const _moonDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function normalizeAngleDelta(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

function getMoonWorldPosition(angleDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const rad = THREE.MathUtils.degToRad(angleDeg);
  return out.set(-Math.sin(rad) * ORBIT_RADIUS, MOON_Y, -Math.cos(rad) * ORBIT_RADIUS);
}

function describePhaseGeometry(angleDeg: number, illuminationPct: number): string {
  const deg = ((angleDeg % 360) + 360) % 360;
  const pct = `${illuminationPct.toFixed(0)}% lit`;
  if (deg < 15 || deg >= 345) {
    return `New Moon (${deg.toFixed(0)}°, ${pct}): Moon sits between Earth & Sun — shadow faces Earth.`;
  }
  if (deg < 75) {
    return `Waxing Crescent (${deg.toFixed(0)}°, ${pct}): Moving east of Sun — thin right crescent lit.`;
  }
  if (deg < 105) {
    return `First Quarter (${deg.toFixed(0)}°, ${pct}): 90° from Sun — right half of Moon is lit from Earth.`;
  }
  if (deg < 165) {
    return `Waxing Gibbous (${deg.toFixed(0)}°, ${pct}): Approaching opposition — sunlit face widens.`;
  }
  if (deg < 195) {
    return `Full Moon (${deg.toFixed(0)}°, ${pct}): Opposite the Sun — entire Earth-facing side is lit.`;
  }
  if (deg < 255) {
    return `Waning Gibbous (${deg.toFixed(0)}°, ${pct}): Past opposition — shadow enters from the right.`;
  }
  if (deg < 285) {
    return `Last Quarter (${deg.toFixed(0)}°, ${pct}): 270° in cycle — left half of Moon is lit from Earth.`;
  }
  return `Waning Crescent (${deg.toFixed(0)}°, ${pct}): Returning toward Sun — thin left crescent lit.`;
}

function getStaticPose(preset: Exclude<OrreryViewPreset, 'earth'>, compact: boolean): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  if (preset === 'top') {
    return {
      pos: [0.01, compact ? 6.4 : 6.0, 0.85],
      target: [0, 0.72, -0.35],
    };
  }
  return {
    pos: compact ? [2.85, 3.25, 4.35] : [2.75, 3.05, 4.15],
    target: [0, 0.78, -0.32],
  };
}

export const LunarOrrery3D: React.FC<LunarOrrery3DProps> = ({
  phaseAngleDeg,
  illuminationPct,
  phaseLabel,
  contextMode = 'live',
  compact = false,
  onSelectPhaseAngle,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [viewPreset, setViewPreset] = useState<OrreryViewPreset>('orbit');
  const [motionPaused, setMotionPaused] = useState<boolean>(false);
  const [previewPhase, setPreviewPhase] = useState<{ label: string; angleDeg: number } | null>(null);

  const targetPhaseDegRef = useRef<number>(phaseAngleDeg);
  const pausedRef = useRef<boolean>(motionPaused);
  const viewPresetRef = useRef<OrreryViewPreset>(viewPreset);
  const cameraTransitionRef = useRef<{
    active: boolean;
    goalPos: THREE.Vector3;
    goalTarget: THREE.Vector3;
  }>({
    active: false,
    goalPos: new THREE.Vector3(...getStaticPose('orbit', compact).pos),
    goalTarget: new THREE.Vector3(...getStaticPose('orbit', compact).target),
  });
  const onSelectRef = useRef(onSelectPhaseAngle);

  useEffect(() => {
    onSelectRef.current = onSelectPhaseAngle;
  }, [onSelectPhaseAngle]);

  useEffect(() => {
    targetPhaseDegRef.current = previewPhase ? previewPhase.angleDeg : phaseAngleDeg;
  }, [phaseAngleDeg, previewPhase]);

  useEffect(() => {
    pausedRef.current = motionPaused;
  }, [motionPaused]);

  const applyCameraPreset = (preset: OrreryViewPreset) => {
    setViewPreset(preset);
    viewPresetRef.current = preset;
    if (preset === 'earth') {
      const deg = targetPhaseDegRef.current;
      getMoonWorldPosition(deg, _moonPos);
      _moonDir.set(_moonPos.x, 0, _moonPos.z).normalize();
      cameraTransitionRef.current.goalPos.set(
        _moonDir.x * 0.56,
        MOON_Y + 0.04,
        _moonDir.z * 0.56
      );
      cameraTransitionRef.current.goalTarget.copy(_moonPos);
      cameraTransitionRef.current.active = true;
    } else {
      const pose = getStaticPose(preset, compact);
      cameraTransitionRef.current.goalPos.set(...pose.pos);
      cameraTransitionRef.current.goalTarget.set(...pose.target);
      cameraTransitionRef.current.active = true;
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x10151d);
    scene.fog = new THREE.FogExp2(0x10151d, 0.03);

    const envTexture = createStudioEnvironment(renderer);
    scene.environment = envTexture;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    const initPose = getStaticPose('orbit', compact);
    camera.position.set(...initPose.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initPose.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 0.85;
    controls.maxDistance = 9.5;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.update();

    const onControlStart = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Parallel sunlight shining from Sun (-Z) across Earth & Moon (+Z)
    const hemiLight = new THREE.HemisphereLight(0x4b6a8e, 0x090d13, 0.34);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 3.4);
    sunLight.position.set(0, 0.45, -18);
    sunLight.target.position.set(0, ORBIT_Y, 0);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 30;
    sunLight.shadow.camera.left = -4;
    sunLight.shadow.camera.right = 4;
    sunLight.shadow.camera.top = 4;
    sunLight.shadow.camera.bottom = -4;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x3a6494, 0.25);
    rimLight.position.set(-4, 4, 4);
    scene.add(rimLight);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const regMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const regTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const lunarTex = createProceduralLunarTextures(maxAniso);
    const earthTex = regTex(createProceduralEarthTexture(maxAniso));
    const contactTex = regTex(createRadialContactShadowTexture());
    const dialTex = regTex(
      createAstrolabeDialTexture(maxAniso, ['0° NEW', '90° 1ST', '180° FULL', '270° LAST'])
    );

    // Grounded Contact Shadow
    const shadowPlaneGeo = regGeo(new THREE.PlaneGeometry(7.6, 7.6));
    const shadowPlaneMat = regMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    scene.add(shadowPlane);

    // Base Slate Observatory Plinth
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(2.35, 0.0),
      new THREE.Vector2(2.35, 0.08),
      new THREE.Vector2(2.22, 0.14),
      new THREE.Vector2(2.05, STAGE_BASE_Y),
      new THREE.Vector2(0.0, STAGE_BASE_Y),
    ];
    const baseGeo = regGeo(new THREE.LatheGeometry(lathePts, 64));
    const slateMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x151e2a,
        metalness: 0.35,
        roughness: 0.72,
      })
    );
    const pedestal = new THREE.Mesh(baseGeo, slateMat);
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    // Dial Face on Base
    const dialGeo = regGeo(new THREE.CircleGeometry(2.02, 64));
    const dialMat = regMat(
      new THREE.MeshStandardMaterial({
        map: dialTex,
        roughness: 0.65,
        metalness: 0.24,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const dialPlate = new THREE.Mesh(dialGeo, dialMat);
    dialPlate.rotation.x = -Math.PI / 2;
    dialPlate.position.y = STAGE_BASE_Y + 0.004;
    dialPlate.receiveShadow = true;
    scene.add(dialPlate);

    const brushedGoldMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xc6a66a,
        metalness: 0.9,
        roughness: 0.24,
        clearcoat: 0.35,
      })
    );

    const orbitRailMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x2c3f57,
        metalness: 0.78,
        roughness: 0.32,
      })
    );

    // Center Brass Axis Pillar supporting Earth
    const pillarGeo = regGeo(new THREE.CylinderGeometry(0.045, 0.075, ORBIT_Y - STAGE_BASE_Y, 20));
    const pillar = new THREE.Mesh(pillarGeo, brushedGoldMat);
    pillar.position.y = STAGE_BASE_Y + (ORBIT_Y - STAGE_BASE_Y) / 2;
    scene.add(pillar);

    // 1. EARTH AT CENTER
    const earthGroup = new THREE.Group();
    earthGroup.position.set(0, ORBIT_Y, 0);
    scene.add(earthGroup);

    const earthGeo = regGeo(new THREE.SphereGeometry(0.42, 48, 32));
    const earthMat = regMat(
      new THREE.MeshStandardMaterial({
        map: earthTex,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    earthMesh.rotation.z = THREE.MathUtils.degToRad(23.4);
    earthGroup.add(earthMesh);

    const atmoGeo = regGeo(new THREE.SphereGeometry(0.45, 36, 24));
    const atmoMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0x5da4e8,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    earthGroup.add(new THREE.Mesh(atmoGeo, atmoMat));

    const earthLabel = createLabelSprite('EARTH', {
      textColor: '#8FC1F5',
      borderColor: '#365880',
      scaleHeight: 0.25,
    });
    textures.push(earthLabel.texture);
    materials.push(earthLabel.material);
    earthLabel.sprite.position.set(0, ORBIT_Y + 0.62, 0);
    scene.add(earthLabel.sprite);

    // 2. SUN BEACON & SOLAR DIRECTION ARROWS (-Z SIDE)
    const sunGroup = new THREE.Group();
    sunGroup.position.copy(SUN_POS);
    scene.add(sunGroup);

    const sunGeo = regGeo(new THREE.SphereGeometry(0.32, 32, 24));
    const sunMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd275,
      })
    );
    sunGroup.add(new THREE.Mesh(sunGeo, sunMat));

    const sunHaloGeo = regGeo(new THREE.SphereGeometry(0.46, 28, 20));
    const sunHaloMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc6a66a,
        transparent: true,
        opacity: 0.22,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    sunGroup.add(new THREE.Mesh(sunHaloGeo, sunHaloMat));

    // Three subtle golden sunlight ray arrows pointing toward Earth (+Z)
    const shaftGeo = regGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.58, 10));
    const tipGeo = regGeo(new THREE.ConeGeometry(0.045, 0.12, 12));
    const rayMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xf4d58d,
        transparent: true,
        opacity: 0.75,
      })
    );
    for (const xOffset of [-0.36, 0, 0.36]) {
      const ray = new THREE.Group();
      ray.position.set(xOffset, 0, 0.76);
      const shaft = new THREE.Mesh(shaftGeo, rayMat);
      shaft.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(tipGeo, rayMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.32;
      ray.add(shaft, tip);
      sunGroup.add(ray);
    }

    const sunLabel = createLabelSprite('SUNLIGHT', {
      textColor: '#F4D58D',
      borderColor: '#C6A66A',
      scaleHeight: 0.26,
    });
    textures.push(sunLabel.texture);
    materials.push(sunLabel.material);
    sunLabel.sprite.position.set(SUN_POS.x, SUN_POS.y + 0.58, SUN_POS.z);
    scene.add(sunLabel.sprite);

    // 3. FLAT ORBITAL TRACK + CYCLE PROGRESS RING
    const orbitTrackGeo = regGeo(new THREE.TorusGeometry(ORBIT_RADIUS, 0.018, 12, 112));
    const orbitTrack = new THREE.Mesh(orbitTrackGeo, orbitRailMat);
    orbitTrack.rotation.x = Math.PI / 2;
    orbitTrack.position.y = ORBIT_Y;
    scene.add(orbitTrack);

    // 72 instanced gold progress segments along orbit from 0° -> current angle
    const arcSegCount = 72;
    const arcSegGeo = regGeo(new THREE.BoxGeometry(0.05, 0.022, 0.08));
    const arcSegMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc6a66a,
        transparent: true,
        opacity: 0.85,
      })
    );
    const arcInst = new THREE.InstancedMesh(arcSegGeo, arcSegMat, arcSegCount);
    scene.add(arcInst);

    // 4 Cardinal Phase Stations on the Orbit Ring + Clickable Raycast Proxies
    const stationGeo = regGeo(new THREE.CylinderGeometry(0.075, 0.09, 0.05, 20));
    const hitGeo = regGeo(new THREE.SphereGeometry(0.26, 12, 10));
    const hitMat = regMat(new THREE.MeshBasicMaterial({ visible: false }));
    const clickableNodes: THREE.Object3D[] = [];

    CARDINAL_PHASES.forEach((p) => {
      const rad = THREE.MathUtils.degToRad(p.angleDeg);
      const sx = -Math.sin(rad) * ORBIT_RADIUS;
      const sz = -Math.cos(rad) * ORBIT_RADIUS;

      const stationMat = regMat(
        new THREE.MeshStandardMaterial({
          color: p.color,
          emissive: p.color,
          emissiveIntensity: 0.35,
          metalness: 0.5,
          roughness: 0.3,
        })
      );
      const marker = new THREE.Mesh(stationGeo, stationMat);
      marker.position.set(sx, ORBIT_Y, sz);
      scene.add(marker);

      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.position.set(sx, ORBIT_Y + 0.12, sz);
      hitProxy.layers.enable(1);
      hitProxy.userData.phaseDef = p;
      clickableNodes.push(hitProxy);
      scene.add(hitProxy);

      const labelHandle = createLabelSprite(p.spriteText, {
        textColor: p.hexText,
        borderColor: '#2B3B50',
        fontSize: 22,
        scaleHeight: 0.22,
      });
      textures.push(labelHandle.texture);
      materials.push(labelHandle.material);
      // Offset label slightly outward from ring center so it never collides with Moon
      const labelRadius = ORBIT_RADIUS + 0.32;
      labelHandle.sprite.position.set(
        -Math.sin(rad) * labelRadius,
        ORBIT_Y - 0.18,
        -Math.cos(rad) * labelRadius
      );
      scene.add(labelHandle.sprite);
    });

    // 4. ORBITING SCULPTED MOON
    const moonGroup = new THREE.Group();
    scene.add(moonGroup);

    const moonGeo = regGeo(new THREE.SphereGeometry(0.36, 48, 36));
    const moonMat = regMat(
      new THREE.MeshStandardMaterial({
        map: lunarTex.albedoMap,
        bumpMap: lunarTex.bumpMap,
        bumpScale: 0.03,
        roughnessMap: lunarTex.roughnessMap,
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    // Keep moon unaffected by Earth's castShadow so 180° Full Moon is always clearly illuminated
    moonMesh.receiveShadow = false;
    moonGroup.add(moonMesh);

    const moonRingGeo = regGeo(new THREE.TorusGeometry(0.45, 0.012, 10, 48));
    const moonRingMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc6a66a,
        transparent: true,
        opacity: 0.65,
      })
    );
    const moonRing = new THREE.Mesh(moonRingGeo, moonRingMat);
    moonRing.rotation.x = Math.PI / 2;
    moonGroup.add(moonRing);

    const moonLabel = createLabelSprite('MOON', {
      textColor: '#F4D58D',
      borderColor: '#C6A66A',
      scaleHeight: 0.25,
    });
    textures.push(moonLabel.texture);
    materials.push(moonLabel.material);
    scene.add(moonLabel.sprite);

    // 5. EARTH -> MOON SIGHTLINE (visualizes viewing angle from Earth)
    const sightlinePts = new Float32Array([0, ORBIT_Y, 0, 0, MOON_Y, -ORBIT_RADIUS]);
    const sightlineGeo = regGeo(new THREE.BufferGeometry());
    sightlineGeo.setAttribute('position', new THREE.BufferAttribute(sightlinePts, 3));
    const sightlineMat = regMat(
      new THREE.LineBasicMaterial({
        color: 0xc6a66a,
        transparent: true,
        opacity: 0.55,
      })
    );
    const sightline = new THREE.Line(sightlineGeo, sightlineMat);
    scene.add(sightline);

    // Subtle deep-space background stars
    const starGeo = regGeo(new THREE.OctahedronGeometry(0.022, 0));
    const starMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc4d0e0,
        transparent: true,
        opacity: 0.48,
      })
    );
    const starCount = 110;
    const starField = new THREE.InstancedMesh(starGeo, starMat, starCount);
    for (let i = 0; i < starCount; i++) {
      const u = ((i * 73) % 100) / 100;
      const v = ((i * 137) % 100) / 100;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 12 + (i % 6) * 1.4;
      _dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        Math.max(-1, r * Math.cos(phi) + 2),
        r * Math.sin(phi) * Math.sin(theta)
      );
      _dummy.scale.setScalar(0.5 + (i % 3) * 0.35);
      _dummy.updateMatrix();
      starField.setMatrixAt(i, _dummy.matrix);
    }
    starField.instanceMatrix.needsUpdate = true;
    starField.computeBoundingSphere();
    scene.add(starField);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster for clicking the 4 cardinal phase markers
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(clickableNodes, false);
      if (hits.length > 0) {
        const def = hits[0].object.userData.phaseDef as CardinalPhaseDef | undefined;
        if (def) {
          setPreviewPhase({ label: def.label, angleDeg: def.angleDeg });
          onSelectRef.current?.(def.angleDeg, def.label);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let smoothPhaseDeg = targetPhaseDegRef.current;

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      // Smoothly damp displayed astronomical angle toward target
      const deltaDeg = normalizeAngleDelta(smoothPhaseDeg, targetPhaseDegRef.current);
      smoothPhaseDeg = ((smoothPhaseDeg + deltaDeg * (1 - Math.exp(-6 * delta))) % 360 + 360) % 360;

      // Update Moon world position around Earth
      getMoonWorldPosition(smoothPhaseDeg, _moonPos);
      moonGroup.position.copy(_moonPos);
      moonLabel.sprite.position.set(_moonPos.x, _moonPos.y + 0.56, _moonPos.z);

      // Update Earth-to-Moon sightline vertices
      const posAttr = sightlineGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, 0, ORBIT_Y, 0);
      posAttr.setXYZ(1, _moonPos.x, _moonPos.y, _moonPos.z);
      posAttr.needsUpdate = true;

      // Update gold orbital progress segments from 0° -> smoothPhaseDeg
      const activeSegments = Math.max(1, Math.round((smoothPhaseDeg / 360) * arcSegCount));
      for (let i = 0; i < arcSegCount; i++) {
        if (i < activeSegments) {
          const deg = (i / arcSegCount) * 360;
          const rad = THREE.MathUtils.degToRad(deg);
          _dummy.position.set(
            -Math.sin(rad) * ORBIT_RADIUS,
            ORBIT_Y + 0.006,
            -Math.cos(rad) * ORBIT_RADIUS
          );
          _dummy.rotation.set(0, rad, 0);
          _dummy.scale.set(1, 1, 1);
        } else {
          _dummy.position.set(0, -10, 0);
          _dummy.scale.setScalar(0.0001);
        }
        _dummy.updateMatrix();
        arcInst.setMatrixAt(i, _dummy.matrix);
      }
      arcInst.instanceMatrix.needsUpdate = true;

      // Subtle continuous axial Earth spin & locked near-side Moon orientation
      if (!pausedRef.current) {
        earthMesh.rotation.y += delta * 0.18;
        starField.rotation.y += delta * 0.008;
      }
      // Keep Moon tidally locked facing Earth
      moonMesh.rotation.y = THREE.MathUtils.degToRad(smoothPhaseDeg);
      sunHaloMat.opacity = 0.2 + Math.sin(elapsed * 2.1) * 0.04;

      // Smooth camera preset transitions (and live Earth-View tracking if phase scrubs)
      if (viewPresetRef.current === 'earth') {
        _moonDir.set(_moonPos.x, 0, _moonPos.z).normalize();
        const goalCamX = _moonDir.x * 0.56;
        const goalCamY = MOON_Y + 0.04;
        const goalCamZ = _moonDir.z * 0.56;
        if (cameraTransitionRef.current.active) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, goalCamX, 6.5, delta);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, goalCamY, 6.5, delta);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, goalCamZ, 6.5, delta);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _moonPos.x, 6.5, delta);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _moonPos.y, 6.5, delta);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _moonPos.z, 6.5, delta);
          if (Math.hypot(camera.position.x - goalCamX, camera.position.z - goalCamZ) < 0.02) {
            cameraTransitionRef.current.active = false;
          }
        }
      } else if (cameraTransitionRef.current.active) {
        _camGoalPos.copy(cameraTransitionRef.current.goalPos);
        _camGoalTarget.copy(cameraTransitionRef.current.goalTarget);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 6, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 6, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 6, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 6, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 6, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 6, delta);
        if (camera.position.distanceTo(_camGoalPos) < 0.03) {
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDrawFrame(renderer, tick, (id) => {
          frameId = id;
        });
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDrawFrame(renderer, tick, (id) => {
        frameId = id;
      });
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      lunarTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [compact]);

  const activeDeg = previewPhase ? previewPhase.angleDeg : phaseAngleDeg;
  const activeIllum =
    previewPhase !== null
      ? ((1 - Math.cos(THREE.MathUtils.degToRad(previewPhase.angleDeg))) / 2) * 100
      : illuminationPct ?? ((1 - Math.cos(THREE.MathUtils.degToRad(phaseAngleDeg))) / 2) * 100;

  const badgeTitle = previewPhase
    ? `Preview: ${previewPhase.label}`
    : contextMode === 'selected'
      ? `Selected: ${phaseLabel ?? 'Phase'}`
      : `Live Sky: ${phaseLabel ?? 'Lunar Cycle'}`;

  return (
    <div className="rounded-lg border border-[#253447] bg-[#10151D] overflow-hidden">
      {/* 3D Viewport */}
      <div className={`relative w-full ${compact ? 'h-[245px]' : 'h-[310px] sm:h-[340px]'}`}>
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Context Readout Overlay */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded bg-[#10151D]/92 border border-[#253447] px-2.5 py-1 text-[11px] font-mono tabular-nums text-[#D9DDE4]">
            <span className="text-[#C6A66A] font-semibold">{badgeTitle}</span>
            <span className="text-[#4A596E]">·</span>
            <span>{activeDeg.toFixed(0)}°</span>
            <span className="text-[#4A596E]">·</span>
            <span className="text-[#8D99AE]">{activeIllum.toFixed(1)}% lit</span>
          </div>

          <div className="hidden sm:inline-flex items-center gap-1.5 rounded bg-[#10151D]/92 border border-[#253447] px-2 py-1 text-[10px] font-mono text-[#8D99AE]">
            Drag to rotate · Scroll to zoom
          </div>
        </div>
      </div>

      {/* Clear Plain-English Explanation & Controls Bar (Always Readable Below Canvas) */}
      <div className="bg-[#141D29] border-t border-[#253447] px-3 py-2.5 space-y-2">
        <div className="text-[11px] leading-snug text-[#D9DDE4]">
          {describePhaseGeometry(activeDeg, activeIllum)}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          {/* Perspective Switcher */}
          <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
            {(
              [
                ['orbit', 'Orbit View'],
                ['earth', 'Earth View'],
                ['top', 'Top Map'],
              ] as Array<[OrreryViewPreset, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyCameraPreset(id)}
                className={`px-2 py-1 rounded font-mono transition-colors ${
                  viewPreset === id
                    ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                    : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Cardinal Phase Quick Scrubbers */}
          <div className="flex flex-wrap items-center gap-1">
            <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
              {CARDINAL_PHASES.map((p) => {
                const selected = Math.abs(normalizeAngleDelta(activeDeg, p.angleDeg)) < 1;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setPreviewPhase((curr) =>
                        curr?.angleDeg === p.angleDeg
                          ? null
                          : { label: p.label, angleDeg: p.angleDeg }
                      );
                      if (viewPresetRef.current === 'earth') {
                        cameraTransitionRef.current.active = true;
                      }
                    }}
                    className={`px-1.5 py-1 rounded font-mono transition-colors ${
                      selected
                        ? 'bg-[#192535] text-[#C6A66A] font-semibold'
                        : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                    }`}
                  >
                    {p.short}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setMotionPaused((p) => !p)}
              className="inline-flex items-center justify-center rounded border border-[#253447] bg-[#10151D] p-1.5 text-[#D9DDE4] hover:border-[#C6A66A]"
              title={motionPaused ? 'Resume Earth spin' : 'Pause Earth spin'}
              aria-label={motionPaused ? 'Resume Earth spin' : 'Pause Earth spin'}
            >
              {motionPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setPreviewPhase(null);
                applyCameraPreset('orbit');
              }}
              className="inline-flex items-center justify-center rounded border border-[#253447] bg-[#10151D] p-1.5 text-[#8D99AE] hover:text-[#D9DDE4] hover:border-[#C6A66A]"
              title="Reset to current phase & Orbit View"
              aria-label="Reset 3D view"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
