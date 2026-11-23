import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RotateCcw } from 'lucide-react';
import type { BaselineSummary, LunarPhaseName, PhaseMetricsSummary } from '../shared/types.ts';
import {
  afterDrawFrame,
  createLabelSprite,
  createRadialContactShadowTexture,
  createStudioEnvironment,
  createStudioRenderer,
  detectSoftwareGl,
} from '../three/webglUtils.ts';

type TelemetryViewPreset = 'compare' | 'front' | 'top';

interface LunarMetrics3DProps {
  byPhase: PhaseMetricsSummary[];
  baseline: BaselineSummary;
}

interface PhaseStageDef {
  phase: LunarPhaseName;
  short: string;
  label: string;
  tagLabel: string;
  activeBanner: string;
  angleDeg: number;
  x: number;
  z: number;
  accentHex: number;
  accentCss: string;
  glowBgCss: string;
}

const PHASE_STAGES: PhaseStageDef[] = [
  {
    phase: 'New Moon',
    short: 'NM',
    label: 'New Moon',
    tagLabel: 'NEW MOON · 0°',
    activeBanner: 'NEW MOON · 0° ACTIVE',
    angleDeg: 0,
    x: -2.25,
    z: 0.25,
    accentHex: 0x8b9cf4,
    accentCss: '#8B9CF4',
    glowBgCss: 'rgba(139, 156, 244, 0.16)',
  },
  {
    phase: 'First Quarter',
    short: 'FQ',
    label: '1st Qtr',
    tagLabel: '1ST QTR · 90°',
    activeBanner: '1ST QUARTER · 90° ACTIVE',
    angleDeg: 90,
    x: -0.75,
    z: -0.05,
    accentHex: 0x4fc3f7,
    accentCss: '#4FC3F7',
    glowBgCss: 'rgba(79, 195, 247, 0.16)',
  },
  {
    phase: 'Full Moon',
    short: 'FM',
    label: 'Full Moon',
    tagLabel: 'FULL MOON · 180°',
    activeBanner: 'FULL MOON · 180° ACTIVE',
    angleDeg: 180,
    x: 0.75,
    z: -0.05,
    accentHex: 0xe5b95c,
    accentCss: '#E5B95C',
    glowBgCss: 'rgba(229, 185, 92, 0.16)',
  },
  {
    phase: 'Last Quarter',
    short: 'LQ',
    label: 'Last Qtr',
    tagLabel: 'LAST QTR · 270°',
    activeBanner: 'LAST QUARTER · 270° ACTIVE',
    angleDeg: 270,
    x: 2.25,
    z: 0.25,
    accentHex: 0xe88c5d,
    accentCss: '#E88C5D',
    glowBgCss: 'rgba(232, 140, 93, 0.16)',
  },
];

const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();

function getMetricsCameraPose(preset: TelemetryViewPreset): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  switch (preset) {
    case 'top':
      return { pos: [0, 7.4, 1.35], target: [0, 0.55, 0.1] };
    case 'front':
      return { pos: [0, 1.95, 6.45], target: [0, 1.15, 0.1] };
    case 'compare':
    default:
      return { pos: [0.85, 3.15, 6.05], target: [0, 1.12, 0.1] };
  }
}

function createPhaseMoonTexture(phase: LunarPhaseName, accentCss: string): THREE.CanvasTexture {
  const width = 128;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base unlit regolith shadow
  ctx.fillStyle = '#202938';
  ctx.fillRect(0, 0, width, height);

  if (phase === 'New Moon') {
    // Dark disc with subtle indigo eclipse rim along meridian
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, 'rgba(139, 156, 244, 0.55)');
    grad.addColorStop(0.18, 'rgba(32, 41, 56, 0)');
    grad.addColorStop(0.82, 'rgba(32, 41, 56, 0)');
    grad.addColorStop(1, 'rgba(139, 156, 244, 0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (phase === 'Full Moon') {
    ctx.fillStyle = '#efe2c4';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(145, 132, 108, 0.28)';
    ctx.beginPath();
    ctx.arc(46, 26, 11, 0, Math.PI * 2);
    ctx.arc(82, 36, 9, 0, Math.PI * 2);
    ctx.arc(64, 44, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (phase === 'First Quarter') {
    // Right half illuminated for camera facing +Z
    ctx.fillStyle = '#d7ecfa';
    ctx.fillRect(width * 0.25, 0, width * 0.5, height);
    ctx.fillStyle = accentCss;
    ctx.fillRect(width * 0.25, 0, 3, height);
  } else {
    // Last Quarter: opposite half illuminated
    ctx.fillStyle = '#f5dec9';
    ctx.fillRect(0, 0, width * 0.25, height);
    ctx.fillRect(width * 0.75, 0, width * 0.25, height);
    ctx.fillStyle = accentCss;
    ctx.fillRect(width * 0.75 - 3, 0, 3, height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export const LunarMetrics3D: React.FC<LunarMetrics3DProps> = ({ byPhase, baseline }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [preset, setPreset] = useState<TelemetryViewPreset>('compare');
  const [activePhase, setActivePhase] = useState<LunarPhaseName>('Full Moon');
  const [contextLost, setContextLost] = useState<boolean>(false);

  const metricsRef = useRef<{ byPhase: PhaseMetricsSummary[]; baseline: BaselineSummary }>({
    byPhase,
    baseline,
  });
  const activePhaseRef = useRef<LunarPhaseName>(activePhase);
  const hoveredPhaseRef = useRef<LunarPhaseName | null>(null);
  const camTransRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...getMetricsCameraPose('compare').pos),
    target: new THREE.Vector3(...getMetricsCameraPose('compare').target),
  });

  useEffect(() => {
    metricsRef.current = { byPhase, baseline };
  }, [byPhase, baseline]);

  useEffect(() => {
    activePhaseRef.current = activePhase;
  }, [activePhase]);

  const applyCamera = (next: TelemetryViewPreset) => {
    setPreset(next);
    const pose = getMetricsCameraPose(next);
    camTransRef.current.pos.set(...pose.pos);
    camTransRef.current.target.set(...pose.target);
    camTransRef.current.active = true;
  };

  const focusPhase = (phase: LunarPhaseName) => {
    setActivePhase(phase);
    const stage = PHASE_STAGES.find((s) => s.phase === phase);
    if (stage) {
      camTransRef.current.pos.set(stage.x * 0.68, 2.85, 5.45);
      camTransRef.current.target.set(stage.x * 0.55, 1.15, stage.z);
      camTransRef.current.active = true;
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = createStudioRenderer(container, isSoftwareGl);
    } catch {
      setContextLost(true);
      return;
    }

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x10151d);
    scene.fog = new THREE.FogExp2(0x10151d, 0.022);

    const envTexture = createStudioEnvironment(renderer);
    scene.environment = envTexture;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    const initPose = getMetricsCameraPose('compare');
    camera.position.set(...initPose.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initPose.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 3.5;
    controls.maxDistance = 10.5;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.update();

    const onControlStart = () => {
      camTransRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x7ca2cc, 0x0d1219, 0.58);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
    keyLight.position.set(3.5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x3b6ca8, 0.75);
    rimLight.position.set(-5, 3, -5);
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

    const contactTex = regTex(createRadialContactShadowTexture());

    // Grounded Contact Shadow
    const shadowGeo = regGeo(new THREE.PlaneGeometry(9.2, 5.6));
    const shadowMat = regMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    scene.add(shadowPlane);

    // Wide Architectural Observatory Platform
    const stageDeckGeo = regGeo(new THREE.BoxGeometry(6.4, 0.18, 2.55));
    const stageDeckMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x161f2b,
        metalness: 0.4,
        roughness: 0.7,
      })
    );
    const stageDeck = new THREE.Mesh(stageDeckGeo, stageDeckMat);
    stageDeck.position.set(0, 0.09, 0.1);
    stageDeck.receiveShadow = true;
    scene.add(stageDeck);

    // Subtle metallic border trim along platform base
    const trimGeo = regGeo(new THREE.BoxGeometry(6.44, 0.03, 2.59));
    const trimMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x4c5d75,
        metalness: 0.85,
        roughness: 0.28,
        clearcoat: 0.3,
      })
    );
    const trimMesh = new THREE.Mesh(trimGeo, trimMat);
    trimMesh.position.set(0, 0.025, 0.1);
    scene.add(trimMesh);

    // Horizontal Baseline Sweep Reference Rail spanning across all 4 pedestals
    const baselineGroup = new THREE.Group();
    baselineGroup.position.set(0, 1.2, -0.26);
    scene.add(baselineGroup);

    const baseRailGeo = regGeo(new THREE.CylinderGeometry(0.016, 0.016, 5.7, 12));
    const baseRailMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xd9dde4,
        transparent: true,
        opacity: 0.72,
      })
    );
    const baseRail = new THREE.Mesh(baseRailGeo, baseRailMat);
    baseRail.rotation.z = Math.PI / 2;
    baselineGroup.add(baseRail);

    const baselineTag = createLabelSprite('BASELINE SWEEP %', {
      textColor: '#D9DDE4',
      borderColor: '#4B6380',
      fontSize: 18,
      scaleHeight: 0.19,
    });
    textures.push(baselineTag.texture);
    materials.push(baselineTag.material);
    baselineTag.sprite.position.set(0, 0.18, 0);
    baselineGroup.add(baselineTag.sprite);

    // Shared geometries scaled per pedestal
    const colGeo = regGeo(new THREE.CylinderGeometry(0.14, 0.16, 1, 24));
    colGeo.translate(0, 0.5, 0);

    const spireGeo = regGeo(new THREE.CylinderGeometry(0.12, 0.14, 1, 24));
    spireGeo.translate(0, 0.5, 0);

    const socketGeo = regGeo(new THREE.CylinderGeometry(0.58, 0.64, 0.1, 32));
    const trackRingGeo = regGeo(new THREE.TorusGeometry(0.62, 0.016, 10, 48));
    const haloGeo = regGeo(new THREE.TorusGeometry(0.66, 0.028, 12, 48));
    const collarGeo = regGeo(new THREE.TorusGeometry(0.55, 0.018, 10, 48));
    const miniMoonGeo = regGeo(new THREE.SphereGeometry(0.145, 24, 18));
    const hitGeo = regGeo(new THREE.BoxGeometry(1.38, 2.8, 1.6));

    interface PedestalNodes {
      stage: PhaseStageDef;
      phase: LunarPhaseName;
      group: THREE.Group;
      socketMat: THREE.MeshStandardMaterial;
      trackRingMat: THREE.MeshBasicMaterial;
      haloMesh: THREE.Mesh;
      collarMesh: THREE.Mesh;
      idleLabelSprite: THREE.Sprite;
      activeLabelSprite: THREE.Sprite;
      calloutSprite: THREE.Sprite;
      bullMesh: THREE.Mesh;
      bearMesh: THREE.Mesh;
      sweepMesh: THREE.Mesh;
      bullMat: THREE.MeshStandardMaterial;
      bearMat: THREE.MeshStandardMaterial;
      sweepMat: THREE.MeshStandardMaterial;
      currBullH: number;
      currBearH: number;
      currSweepH: number;
    }

    const hitTargets: THREE.Object3D[] = [];
    const hitMat = regMat(new THREE.MeshBasicMaterial({ visible: false }));

    const pedestals: PedestalNodes[] = PHASE_STAGES.map((stage) => {
      const group = new THREE.Group();
      group.position.set(stage.x, 0.18, stage.z);
      scene.add(group);

      const socketMat = regMat(
        new THREE.MeshStandardMaterial({
          color: 0x1e2b3d,
          emissive: stage.accentHex,
          emissiveIntensity: stage.phase === activePhaseRef.current ? 0.3 : 0.02,
          metalness: 0.68,
          roughness: 0.34,
        })
      );
      const socketMesh = new THREE.Mesh(socketGeo, socketMat);
      socketMesh.position.y = 0.05;
      socketMesh.receiveShadow = true;
      socketMesh.castShadow = true;
      group.add(socketMesh);

      // Permanent color-keyed base track ring for each moon phase
      const trackRingMat = regMat(
        new THREE.MeshBasicMaterial({
          color: stage.accentHex,
          transparent: true,
          opacity: 0.34,
        })
      );
      const trackRingMesh = new THREE.Mesh(trackRingGeo, trackRingMat);
      trackRingMesh.rotation.x = Math.PI / 2;
      trackRingMesh.position.y = 0.098;
      group.add(trackRingMesh);

      // Active Outer Selection Halo Ring in this phase's distinct color
      const haloMat = regMat(
        new THREE.MeshBasicMaterial({
          color: stage.accentHex,
        })
      );
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.rotation.x = Math.PI / 2;
      haloMesh.position.y = 0.12;
      haloMesh.visible = stage.phase === activePhaseRef.current;
      group.add(haloMesh);

      // Inner illuminated collar on top rim of socket when selected
      const collarMat = regMat(
        new THREE.MeshBasicMaterial({
          color: stage.accentHex,
        })
      );
      const collarMesh = new THREE.Mesh(collarGeo, collarMat);
      collarMesh.rotation.x = Math.PI / 2;
      collarMesh.position.y = 0.108;
      collarMesh.visible = stage.phase === activePhaseRef.current;
      group.add(collarMesh);

      // Per-pedestal bar materials
      const bullMat = regMat(
        new THREE.MeshStandardMaterial({
          color: 0x36b58a,
          metalness: 0.35,
          roughness: 0.36,
        })
      );
      const bearMat = regMat(
        new THREE.MeshStandardMaterial({
          color: 0xd66d72,
          metalness: 0.35,
          roughness: 0.36,
        })
      );
      const sweepMat = regMat(
        new THREE.MeshStandardMaterial({
          color: 0xc6a66a,
          metalness: 0.65,
          roughness: 0.28,
        })
      );

      // 3 crisp aligned bars per pedestal: Bullish (left), Bearish (center), Sweep Freq (back-aligned with baseline rail)
      const bullMesh = new THREE.Mesh(colGeo, bullMat);
      bullMesh.position.set(-0.24, 0.1, 0.16);
      bullMesh.castShadow = true;
      group.add(bullMesh);

      const bearMesh = new THREE.Mesh(colGeo, bearMat);
      bearMesh.position.set(0.16, 0.1, 0.16);
      bearMesh.castShadow = true;
      group.add(bearMesh);

      const sweepMesh = new THREE.Mesh(spireGeo, sweepMat);
      sweepMesh.position.set(-0.04, 0.1, -0.26 - stage.z);
      sweepMesh.castShadow = true;
      group.add(sweepMesh);

      // Phase-accurate miniature textured moon at front-right apron of pedestal
      const moonTex = regTex(createPhaseMoonTexture(stage.phase, stage.accentCss));
      const miniMoonMat = regMat(
        new THREE.MeshStandardMaterial({
          map: moonTex,
          roughness: 0.68,
          metalness: 0.08,
          emissive: stage.accentHex,
          emissiveIntensity: stage.phase === 'New Moon' ? 0.12 : 0.16,
        })
      );
      const miniMoon = new THREE.Mesh(miniMoonGeo, miniMoonMat);
      miniMoon.position.set(0.42, 0.245, 0.42);
      group.add(miniMoon);

      // Idle front nameplate (subdued) vs Active front nameplate (phase-colored highlight)
      const idleLabelHandle = createLabelSprite(stage.tagLabel, {
        textColor: '#A9B6C9',
        borderColor: '#344760',
        bgColor: 'rgba(16, 21, 29, 0.9)',
        fontSize: 20,
        scaleHeight: 0.21,
      });
      textures.push(idleLabelHandle.texture);
      materials.push(idleLabelHandle.material);
      idleLabelHandle.sprite.position.set(0, 0.15, 0.88);
      group.add(idleLabelHandle.sprite);

      const activeLabelHandle = createLabelSprite(stage.tagLabel, {
        textColor: stage.accentCss,
        borderColor: stage.accentCss,
        bgColor: 'rgba(13, 19, 28, 0.96)',
        fontSize: 22,
        scaleHeight: 0.24,
      });
      textures.push(activeLabelHandle.texture);
      materials.push(activeLabelHandle.material);
      activeLabelHandle.sprite.position.set(0, 0.16, 0.9);
      activeLabelHandle.sprite.visible = stage.phase === activePhaseRef.current;
      group.add(activeLabelHandle.sprite);

      // Elevated active callout banner above the selected pedestal's columns
      const calloutHandle = createLabelSprite(stage.activeBanner, {
        textColor: stage.accentCss,
        borderColor: stage.accentCss,
        bgColor: 'rgba(13, 19, 28, 0.95)',
        fontSize: 22,
        scaleHeight: 0.23,
      });
      textures.push(calloutHandle.texture);
      materials.push(calloutHandle.material);
      calloutHandle.sprite.position.set(0, 2.48, 0.05);
      calloutHandle.sprite.visible = stage.phase === activePhaseRef.current;
      group.add(calloutHandle.sprite);

      // Click/hover proxy covering the whole pedestal bay
      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.position.set(0, 1.35, 0);
      hitProxy.layers.enable(1);
      hitProxy.userData.phase = stage.phase;
      hitTargets.push(hitProxy);
      group.add(hitProxy);

      return {
        stage,
        phase: stage.phase,
        group,
        socketMat,
        trackRingMat,
        haloMesh,
        collarMesh,
        idleLabelSprite: idleLabelHandle.sprite,
        activeLabelSprite: activeLabelHandle.sprite,
        calloutSprite: calloutHandle.sprite,
        bullMesh,
        bearMesh,
        sweepMesh,
        bullMat,
        bearMat,
        sweepMat,
        currBullH: 0.4,
        currBearH: 0.4,
        currSweepH: 0.4,
      };
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastMoveCheck = 0;

    const pickPhaseAt = (clientX: number, clientY: number): LunarPhaseName | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        return (hits[0].object.userData.phase as LunarPhaseName | undefined) ?? null;
      }
      return null;
    };

    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveCheck < 45) return;
      lastMoveCheck = now;
      const hitPhase = pickPhaseAt(e.clientX, e.clientY);
      hoveredPhaseRef.current = hitPhase;
      renderer.domElement.style.cursor = hitPhase ? 'pointer' : 'grab';
    };

    const onLeave = () => {
      hoveredPhaseRef.current = null;
      renderer.domElement.style.cursor = 'grab';
    };

    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const hitPhase = pickPhaseAt(e.clientX, e.clientY);
      if (hitPhase) focusPhase(hitPhase);
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerleave', onLeave);
    renderer.domElement.addEventListener('pointerup', onUp);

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
    let currBaseRingY = 1.2;

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      const { byPhase: phasesData, baseline: baseData } = metricsRef.current;
      const baseSweepY = 0.28 + ((baseData.sweepFreqPct ?? 50) / 100) * 2.0;
      currBaseRingY = THREE.MathUtils.damp(currBaseRingY, baseSweepY, 5.5, delta);
      baselineGroup.position.y = currBaseRingY;

      for (const p of pedestals) {
        const row = phasesData.find((r) => r.phase === p.phase);
        const targetBullH = Math.max(0.12, ((row?.bullishPct ?? 25) / 100) * 2.15);
        const targetBearH = Math.max(0.12, ((row?.bearishPct ?? 25) / 100) * 2.15);
        const targetSweepH = Math.max(0.12, ((row?.sweepFreqPct ?? 25) / 100) * 2.0);

        p.currBullH = THREE.MathUtils.damp(p.currBullH, targetBullH, 6, delta);
        p.currBearH = THREE.MathUtils.damp(p.currBearH, targetBearH, 6, delta);
        p.currSweepH = THREE.MathUtils.damp(p.currSweepH, targetSweepH, 6, delta);

        p.bullMesh.scale.y = p.currBullH;
        p.bearMesh.scale.y = p.currBearH;
        p.sweepMesh.scale.y = p.currSweepH;

        const isActive = p.phase === activePhaseRef.current;
        const isHovered = p.phase === hoveredPhaseRef.current;

        p.haloMesh.visible = isActive;
        p.collarMesh.visible = isActive;
        p.idleLabelSprite.visible = !isActive;
        p.activeLabelSprite.visible = isActive;
        p.calloutSprite.visible = isActive;

        if (isActive) {
          const haloPulse = 1.03 + Math.sin(elapsed * 2.8) * 0.02;
          p.haloMesh.scale.set(haloPulse, haloPulse, 1);
          p.haloMesh.position.y = 0.125 + Math.sin(elapsed * 2.8) * 0.015;
          p.calloutSprite.position.y =
            Math.max(p.currBullH, p.currBearH, p.currSweepH) + 0.36 + Math.sin(elapsed * 2.2) * 0.025;
        }

        p.trackRingMat.opacity = isActive ? 0.95 : isHovered ? 0.72 : 0.34;
        p.socketMat.emissiveIntensity = isActive ? 0.34 : isHovered ? 0.12 : 0.02;

        const emissiveBoost = isActive ? 0.28 : isHovered ? 0.1 : 0.02;
        p.bullMat.emissive.setHex(0x36b58a);
        p.bullMat.emissiveIntensity = emissiveBoost;
        p.bearMat.emissive.setHex(0xd66d72);
        p.bearMat.emissiveIntensity = emissiveBoost;
        p.sweepMat.emissive.setHex(0xc6a66a);
        p.sweepMat.emissiveIntensity = isActive ? 0.32 : isHovered ? 0.12 : 0.04;
      }

      if (camTransRef.current.active) {
        _goalPos.copy(camTransRef.current.pos);
        _goalTarget.copy(camTransRef.current.target);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _goalPos.x, 6, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _goalPos.y, 6, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _goalPos.z, 6, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _goalTarget.x, 6, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _goalTarget.y, 6, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _goalTarget.z, 6, delta);
        if (camera.position.distanceTo(_goalPos) < 0.03) {
          camTransRef.current.active = false;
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
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerleave', onLeave);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const selectedMetrics = byPhase.find((p) => p.phase === activePhase) ?? byPhase[0];
  const activeStage = PHASE_STAGES.find((s) => s.phase === activePhase) ?? PHASE_STAGES[2];

  return (
    <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
      {/* Header + Metric & Phase Legend */}
      <div className="px-5 py-4 border-b border-[#253447] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            3D Lunar Phase Comparison Observatory
          </h2>
          <p className="text-xs text-[#8D99AE] mt-0.5">
            Color-keyed phase rings · Click any 3D pedestal or phase button below to focus and highlight its ring
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#8D99AE]">
          <span>
            <span className="text-[#36B58A]">■</span> Bullish %
          </span>
          <span>
            <span className="text-[#D66D72]">■</span> Bearish %
          </span>
          <span>
            <span className="text-[#C6A66A]">■</span> Sweep Freq %
          </span>
          <span>
            <span className="text-[#D9DDE4]">—</span> Baseline Sweep %
          </span>
        </div>
      </div>

      {/* Selected Phase Telemetry Strip (Color-matched to active moon phase) */}
      {selectedMetrics && (
        <div className="bg-[#141D29] border-b border-[#253447] px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
          <div className="flex items-center gap-2 font-sans font-semibold">
            <span
              className="inline-block w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: activeStage.accentCss }}
            />
            <span style={{ color: activeStage.accentCss }}>
              Selected: {selectedMetrics.phase}
            </span>
            <span className="text-[#4A596E]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[#D9DDE4]">{activeStage.angleDeg}°</span>
            <span className="text-[#4A596E]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono text-[#8D99AE]">n={selectedMetrics.observationCount}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#8D99AE]">
            <span>
              Bullish:{' '}
              <span className="text-[#36B58A] font-semibold">
                {selectedMetrics.bullishPct !== null ? `${selectedMetrics.bullishPct.toFixed(1)}%` : '--'}
              </span>
            </span>
            <span>
              Bearish:{' '}
              <span className="text-[#D66D72] font-semibold">
                {selectedMetrics.bearishPct !== null ? `${selectedMetrics.bearishPct.toFixed(1)}%` : '--'}
              </span>
            </span>
            <span>
              Sweep Freq:{' '}
              <span className="text-[#C6A66A] font-semibold">
                {selectedMetrics.sweepFreqPct !== null ? `${selectedMetrics.sweepFreqPct.toFixed(1)}%` : '--'}
              </span>
            </span>
            <span>
              Baseline Sweep:{' '}
              <span className="text-[#D9DDE4]">
                {baseline.sweepFreqPct !== null ? `${baseline.sweepFreqPct.toFixed(1)}%` : '--'}
              </span>
            </span>
            <span>
              Perm. p:{' '}
              <span className="text-[#D9DDE4]">
                {selectedMetrics.permutationPValue !== null
                  ? selectedMetrics.permutationPValue.toFixed(3)
                  : '--'}
              </span>
            </span>
          </div>
        </div>
      )}

      {/* Clean Unobstructed 3D Canvas (with WebGL context fallback) */}
      <div className="relative h-[270px] sm:h-[340px] w-full bg-[#10151D]">
        {contextLost ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
            <div className="text-xs font-medium text-[#D9DDE4]">
              3D WebGL viewport unavailable in this browser session
            </div>
            <div className="text-[11px] text-[#8D99AE]">
              Use the phase buttons below to inspect telemetry for each lunar phase.
            </div>
          </div>
        ) : (
          <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
        )}
      </div>

      {/* Footer Ring Navigation & Camera Presets (Color-coded per moon phase) */}
      <div className="bg-[#141D29] border-t border-[#253447] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
          {(
            [
              ['compare', '3/4 Compare'],
              ['front', 'Front Align'],
              ['top', 'Top Map'],
            ] as Array<[TelemetryViewPreset, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => applyCamera(id)}
              className={`px-2.5 py-1 rounded font-mono whitespace-nowrap shrink-0 transition-colors ${
                preset === id
                  ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                  : 'text-[#8D99AE] hover:text-[#D9DDE4]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex flex-wrap rounded bg-[#10151D] border border-[#253447] p-0.5 gap-0.5">
            {PHASE_STAGES.map((st) => {
              const isSelected = activePhase === st.phase;
              return (
                <button
                  key={st.phase}
                  type="button"
                  onClick={() => focusPhase(st.phase)}
                  aria-pressed={isSelected}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded font-mono whitespace-nowrap shrink-0 border transition-colors ${
                    isSelected
                      ? 'font-semibold'
                      : 'border-transparent text-[#8D99AE] hover:text-[#D9DDE4]'
                  }`}
                  style={
                    isSelected
                      ? {
                          color: st.accentCss,
                          borderColor: st.accentCss,
                          backgroundColor: st.glowBgCss,
                        }
                      : undefined
                  }
                >
                  <span
                    className="inline-block w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: st.accentCss }}
                    aria-hidden="true"
                  />
                  <span>{st.label}</span>
                  <span className="text-[10px] opacity-75">{st.angleDeg}°</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => applyCamera('compare')}
            className="inline-flex items-center gap-1 rounded border border-[#253447] bg-[#10151D] px-2 py-1 font-mono text-[#8D99AE] hover:text-[#D9DDE4] hover:border-[#C6A66A] shrink-0"
            title="Reset camera angle"
            aria-label="Reset camera angle"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>
    </section>
  );
};
