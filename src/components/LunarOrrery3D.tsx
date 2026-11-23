import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import {
  afterDrawFrame,
  createAstrolabeDialTexture,
  createProceduralLunarTextures,
  createRadialContactShadowTexture,
  createStudioEnvironment,
  createStudioRenderer,
  detectSoftwareGl,
} from '../three/webglUtils.ts';

export type OrreryViewPreset = 'astrolabe' | 'face' | 'ecliptic';

interface LunarOrrery3DProps {
  phaseAngleDeg: number;
  illuminationPct?: number;
  compact?: boolean;
  onSelectPhaseAngle?: (angleDeg: number, label: string) => void;
}

interface CardinalPhaseDef {
  label: string;
  short: string;
  angleDeg: number;
  color: number;
}

const CARDINAL_PHASES: CardinalPhaseDef[] = [
  { label: 'New Moon', short: 'NM', angleDeg: 0, color: 0x6d7b91 },
  { label: 'First Quarter', short: 'FQ', angleDeg: 90, color: 0x36b58a },
  { label: 'Full Moon', short: 'FM', angleDeg: 180, color: 0xc6a66a },
  { label: 'Last Quarter', short: 'LQ', angleDeg: 270, color: 0xd66d72 },
];

const MOON_CENTER_Y = 2.05;
const ORBIT_RING_RADIUS = 1.92;

// Module-level reusable math helpers (zero GC in animation loop)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3(0, MOON_CENTER_Y - 0.15, 0);
const _sunPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function getPresetPose(preset: OrreryViewPreset, compact: boolean): [number, number, number] {
  const scale = compact ? 1.12 : 1.0;
  switch (preset) {
    case 'face':
      return [0, MOON_CENTER_Y + 0.15, 4.9 * scale];
    case 'ecliptic':
      return [0.2, 6.4 * scale, 2.2 * scale];
    case 'astrolabe':
    default:
      return [2.5 * scale, 3.25 * scale, 4.75 * scale];
  }
}

function normalizeAngleDelta(fromDeg: number, toDeg: number): number {
  let diff = ((toDeg - fromDeg + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return diff;
}

export const LunarOrrery3D: React.FC<LunarOrrery3DProps> = ({
  phaseAngleDeg,
  compact = false,
  onSelectPhaseAngle,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [viewPreset, setViewPreset] = useState<OrreryViewPreset>('astrolabe');
  const [motionPaused, setMotionPaused] = useState<boolean>(false);
  const [hudOpen, setHudOpen] = useState<boolean>(!compact);
  const [previewPhase, setPreviewPhase] = useState<{ label: string; angleDeg: number } | null>(null);

  // Refs synced into the WebGL render loop without tearing down the canvas
  const targetPhaseDegRef = useRef<number>(phaseAngleDeg);
  const pausedRef = useRef<boolean>(motionPaused);
  const cameraTransitionRef = useRef<{
    active: boolean;
    goalPos: THREE.Vector3;
    goalTarget: THREE.Vector3;
  }>({
    active: false,
    goalPos: new THREE.Vector3(...getPresetPose('astrolabe', compact)),
    goalTarget: new THREE.Vector3(0, MOON_CENTER_Y - 0.15, 0),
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
    const [x, y, z] = getPresetPose(preset, compact);
    cameraTransitionRef.current.goalPos.set(x, y, z);
    cameraTransitionRef.current.goalTarget.set(0, MOON_CENTER_Y - 0.15, 0);
    cameraTransitionRef.current.active = true;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x10151d);
    scene.fog = new THREE.FogExp2(0x10151d, 0.036);

    const envTexture = createStudioEnvironment(renderer);
    scene.environment = envTexture;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    const [initX, initY, initZ] = getPresetPose('astrolabe', compact);
    camera.position.set(initX, initY, initZ);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, MOON_CENTER_Y - 0.15, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 9.5;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.update();

    const onControlStart = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Three-point studio lighting + dynamic solar key light
    const hemiLight = new THREE.HemisphereLight(0x638cb8, 0x0c1118, 0.52);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 3.1);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 30;
    sunLight.shadow.camera.left = -4;
    sunLight.shadow.camera.right = 4;
    sunLight.shadow.camera.top = 4;
    sunLight.shadow.camera.bottom = -4;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    sunLight.target.position.set(0, MOON_CENTER_Y, 0);
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x4a78a8, 0.72);
    rimLight.position.set(-5, 4.5, -4);
    scene.add(rimLight);

    // Track disposable resources cleanly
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
    const contactTex = regTex(createRadialContactShadowTexture());
    const dialTex = regTex(createAstrolabeDialTexture(maxAniso));

    // Grounded Contact Shadow Plane
    const shadowPlaneGeo = regGeo(new THREE.PlaneGeometry(6.8, 6.8));
    const shadowPlaneMat = regMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    scene.add(shadowPlane);

    // Master Astrolabe Assembly (grounded bottom-center at y=0)
    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    // Part 1: Stepped Machined Slate & Brass Pedestal Base (LatheGeometry)
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(2.35, 0.0),
      new THREE.Vector2(2.35, 0.08),
      new THREE.Vector2(2.22, 0.14),
      new THREE.Vector2(2.12, 0.14),
      new THREE.Vector2(1.95, 0.22),
      new THREE.Vector2(0.65, 0.22),
      new THREE.Vector2(0.32, 0.34),
      new THREE.Vector2(0.16, 0.56),
      new THREE.Vector2(0.0, 0.56),
    ];
    const baseGeo = regGeo(new THREE.LatheGeometry(lathePts, 64));
    const slateMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x161f2b,
        metalness: 0.38,
        roughness: 0.72,
      })
    );
    const pedestalMesh = new THREE.Mesh(baseGeo, slateMat);
    pedestalMesh.receiveShadow = true;
    pedestalMesh.castShadow = true;
    assemblyGroup.add(pedestalMesh);

    // Part 2: Engraved Dial Plate on top of base plinth (polygonOffset to prevent Z-fighting)
    const dialGeo = regGeo(new THREE.CircleGeometry(1.93, 64));
    const dialMat = regMat(
      new THREE.MeshStandardMaterial({
        map: dialTex,
        roughness: 0.62,
        metalness: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const dialPlate = new THREE.Mesh(dialGeo, dialMat);
    dialPlate.rotation.x = -Math.PI / 2;
    dialPlate.position.y = 0.225;
    dialPlate.receiveShadow = true;
    assemblyGroup.add(dialPlate);

    // Shared Brushed Gold & Blued-Steel PBR Materials
    const brushedGoldMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xc6a66a,
        metalness: 0.92,
        roughness: 0.22,
        anisotropy: 0.75,
        clearcoat: 0.35,
        clearcoatRoughness: 0.2,
      })
    );

    const bluedSteelMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x2b3c54,
        metalness: 0.82,
        roughness: 0.32,
      })
    );

    // Part 3: Twin Curved Cradle Arms supporting the Gimbal
    for (const side of [-1, 1]) {
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.22, 0.42, 0),
        new THREE.Vector3(side * 1.15, 0.75, 0),
        new THREE.Vector3(side * 1.72, 1.38, 0),
        new THREE.Vector3(side * 1.62, MOON_CENTER_Y, 0),
      ]);
      const armGeo = regGeo(new THREE.TubeGeometry(armCurve, 32, 0.036, 12, false));
      const armMesh = new THREE.Mesh(armGeo, bluedSteelMat);
      armMesh.castShadow = true;
      assemblyGroup.add(armMesh);

      const collarGeo = regGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.08, 16));
      const collarMesh = new THREE.Mesh(collarGeo, brushedGoldMat);
      collarMesh.rotation.z = Math.PI / 2;
      collarMesh.position.set(side * 1.6, MOON_CENTER_Y, 0);
      assemblyGroup.add(collarMesh);
    }

    // Center Moon & Gimbal Hub
    const orreryCenter = new THREE.Group();
    orreryCenter.position.set(0, MOON_CENTER_Y, 0);
    assemblyGroup.add(orreryCenter);

    // Part 4: Sculpted Procedural Moon Sphere
    const moonGeo = regGeo(new THREE.SphereGeometry(1.06, 64, 48));
    const moonMat = regMat(
      new THREE.MeshStandardMaterial({
        map: lunarTex.albedoMap,
        bumpMap: lunarTex.bumpMap,
        bumpScale: 0.045,
        roughnessMap: lunarTex.roughnessMap,
        roughness: 0.92,
        metalness: 0.04,
      })
    );
    const moonMesh = new THREE.Mesh(moonGeo, moonMat);
    moonMesh.castShadow = true;
    moonMesh.receiveShadow = true;
    orreryCenter.add(moonMesh);

    // Part 5: Subtle Atmospheric / Limb Glow Shell
    const limbGeo = regGeo(new THREE.SphereGeometry(1.095, 48, 32));
    const limbMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xc6a66a,
        transparent: true,
        opacity: 0.075,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    const limbMesh = new THREE.Mesh(limbGeo, limbMat);
    orreryCenter.add(limbMesh);

    // Part 6: Inner Brushed-Gold Meridian Ring
    const innerRingGeo = regGeo(new THREE.TorusGeometry(1.52, 0.024, 16, 96));
    const innerRingMesh = new THREE.Mesh(innerRingGeo, brushedGoldMat);
    innerRingMesh.rotation.y = 0.35;
    innerRingMesh.castShadow = true;
    orreryCenter.add(innerRingMesh);

    // Part 7: Tilted Ecliptic Gimbal Ring + Machined Degree Ticks (InstancedMesh)
    const eclipticGroup = new THREE.Group();
    eclipticGroup.rotation.z = THREE.MathUtils.degToRad(14);
    eclipticGroup.rotation.x = THREE.MathUtils.degToRad(18);
    orreryCenter.add(eclipticGroup);

    const outerRingGeo = regGeo(new THREE.TorusGeometry(ORBIT_RING_RADIUS, 0.022, 16, 112));
    const outerRingMesh = new THREE.Mesh(outerRingGeo, bluedSteelMat);
    outerRingMesh.rotation.x = Math.PI / 2;
    eclipticGroup.add(outerRingMesh);

    const tickGeo = regGeo(new THREE.BoxGeometry(0.014, 0.045, 0.065));
    const tickCount = 72;
    const tickInst = new THREE.InstancedMesh(tickGeo, brushedGoldMat, tickCount);
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2;
      const isMajor = i % 18 === 0;
      _dummy.position.set(
        Math.sin(a) * ORBIT_RING_RADIUS,
        0,
        -Math.cos(a) * ORBIT_RING_RADIUS
      );
      _dummy.rotation.set(0, -a, 0);
      _dummy.scale.set(isMajor ? 1.5 : 1, isMajor ? 1.45 : 0.9, isMajor ? 1.4 : 1);
      _dummy.updateMatrix();
      tickInst.setMatrixAt(i, _dummy.matrix);
    }
    tickInst.instanceMatrix.needsUpdate = true;
    tickInst.computeBoundingSphere();
    eclipticGroup.add(tickInst);

    // 4 Interactive Cardinal Quarter Phase Nodes (clickable on Layer 1)
    const nodeGeo = regGeo(new THREE.SphereGeometry(0.072, 20, 16));
    const bezelGeo = regGeo(new THREE.TorusGeometry(0.098, 0.014, 12, 32));
    const clickableNodes: THREE.Object3D[] = [];

    CARDINAL_PHASES.forEach((p) => {
      const rad = THREE.MathUtils.degToRad(p.angleDeg);
      const nodeGroup = new THREE.Group();
      nodeGroup.position.set(
        Math.sin(rad) * ORBIT_RING_RADIUS,
        0,
        -Math.cos(rad) * ORBIT_RING_RADIUS
      );

      const nodeMat = regMat(
        new THREE.MeshStandardMaterial({
          color: p.color,
          emissive: p.color,
          emissiveIntensity: 0.35,
          metalness: 0.45,
          roughness: 0.3,
        })
      );
      const sphere = new THREE.Mesh(nodeGeo, nodeMat);
      sphere.layers.enable(1);
      sphere.userData.phaseDef = p;
      clickableNodes.push(sphere);
      nodeGroup.add(sphere);

      const bezel = new THREE.Mesh(bezelGeo, brushedGoldMat);
      bezel.rotation.x = Math.PI / 2;
      nodeGroup.add(bezel);

      eclipticGroup.add(nodeGroup);
    });

    // Live Phase Elongation Cursor Beacon (orbits smoothly to active phaseAngleDeg)
    const beaconGroup = new THREE.Group();
    const beaconCoreGeo = regGeo(new THREE.OctahedronGeometry(0.095, 1));
    const beaconCoreMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4d58d,
        emissive: 0xc6a66a,
        emissiveIntensity: 0.75,
        metalness: 0.65,
        roughness: 0.2,
      })
    );
    const beaconCore = new THREE.Mesh(beaconCoreGeo, beaconCoreMat);
    const beaconRingGeo = regGeo(new THREE.TorusGeometry(0.145, 0.013, 12, 36));
    const beaconRing = new THREE.Mesh(beaconRingGeo, brushedGoldMat);
    beaconGroup.add(beaconCore);
    beaconGroup.add(beaconRing);
    eclipticGroup.add(beaconGroup);

    // Part 8: Subtle Deep-Space Instanced Starfield
    const starGeo = regGeo(new THREE.OctahedronGeometry(0.025, 0));
    const starMat = regMat(
      new THREE.MeshBasicMaterial({
        color: 0xd9dde4,
        transparent: true,
        opacity: 0.55,
      })
    );
    const starCount = 140;
    const starField = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const starTint = new THREE.Color();
    for (let i = 0; i < starCount; i++) {
      const u = ((i * 73) % 100) / 100;
      const v = ((i * 137) % 100) / 100;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 11 + (i % 7) * 1.4;
      _dummy.position.set(
        r * Math.sin(phi) * Math.cos(theta),
        Math.max(-1.5, r * Math.cos(phi) + 2.5),
        r * Math.sin(phi) * Math.sin(theta)
      );
      _dummy.rotation.set(i * 0.4, i * 0.7, 0);
      const s = 0.5 + (i % 4) * 0.32;
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      starField.setMatrixAt(i, _dummy.matrix);
      starTint.setHex(i % 5 === 0 ? 0xc6a66a : 0x9fb2cc);
      starField.setColorAt(i, starTint);
    }
    starField.instanceMatrix.needsUpdate = true;
    if (starField.instanceColor) starField.instanceColor.needsUpdate = true;
    starField.computeBoundingSphere();
    scene.add(starField);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster for clicking the 4 cardinal phase nodes
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (moved > 6) return;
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

    // ResizeObserver for crisp layout transitions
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

    // Animation loop with exponential damping & software-WebGL pacing
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let smoothPhaseDeg = targetPhaseDegRef.current;

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      // Smoothly damp displayed astronomical elongation toward target
      const deltaDeg = normalizeAngleDelta(smoothPhaseDeg, targetPhaseDegRef.current);
      smoothPhaseDeg = smoothPhaseDeg + deltaDeg * (1 - Math.exp(-5.5 * delta));
      const phaseRad = THREE.MathUtils.degToRad(smoothPhaseDeg);

      // Orbit the Sun direction around Moon based on elongation angle
      _sunPos.set(Math.sin(phaseRad), 0.14, -Math.cos(phaseRad)).normalize().multiplyScalar(14);
      sunLight.position.copy(_sunPos);

      // Position live phase beacon along the tilted ecliptic ring
      beaconGroup.position.set(
        Math.sin(phaseRad) * ORBIT_RING_RADIUS,
        Math.sin(elapsed * 2.2) * 0.04,
        -Math.cos(phaseRad) * ORBIT_RING_RADIUS
      );
      beaconCore.rotation.y = elapsed * 1.4;
      beaconRing.rotation.x = Math.PI / 2 + Math.sin(elapsed * 1.1) * 0.25;

      // Subtle continuous orbital precession & Moon axial rotation
      if (!pausedRef.current) {
        moonMesh.rotation.y += delta * 0.11;
        innerRingMesh.rotation.x = Math.sin(elapsed * 0.28) * 0.24;
        innerRingMesh.rotation.y += delta * 0.16;
        starField.rotation.y += delta * 0.012;
      }

      // Smooth damped camera preset transitions
      const camTrans = cameraTransitionRef.current;
      if (camTrans.active) {
        _camGoalPos.copy(camTrans.goalPos);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 6, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 6, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 6, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camTrans.goalTarget.x, 6, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camTrans.goalTarget.y, 6, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camTrans.goalTarget.z, 6, delta);
        if (camera.position.distanceTo(_camGoalPos) < 0.03) {
          camTrans.active = false;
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

  const activeDisplayDeg = previewPhase ? previewPhase.angleDeg : phaseAngleDeg;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-lg border border-[#253447] bg-[#10151D] ${
        compact ? 'h-[260px]' : 'h-[320px] sm:h-[360px]'
      }`}
    >
      {/* Isolated WebGL canvas container (zero sibling HUD overlays inside) */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Ephemeris Angle Badge (No backdrop-filter) */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 rounded bg-[#10151D]/90 border border-[#253447] px-2.5 py-1 text-[11px] font-mono tabular-nums text-[#D9DDE4]">
        <span className="text-[#C6A66A]">3D ORRERY</span>
        <span className="text-[#4A596E]">·</span>
        <span>{previewPhase ? previewPhase.label : 'Live Ephemeris'}</span>
        <span className="text-[#8D99AE]">({activeDisplayDeg.toFixed(0)}°)</span>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion, Solid Surface) */}
      <div
        className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center transition-all duration-300"
        style={{
          bottom: hudOpen ? '12px' : '8px',
          maxWidth: 'min(94%, 640px)',
        }}
      >
        <button
          type="button"
          onClick={() => setHudOpen((o) => !o)}
          className="inline-flex items-center gap-1 rounded-t-md border border-b-0 border-[#253447] bg-[#141D29] px-2.5 py-0.5 text-[10px] font-mono text-[#8D99AE] hover:text-[#D9DDE4]"
        >
          {hudOpen ? (
            <>
              <ChevronDown className="w-3 h-3" /> Hide Controls
            </>
          ) : (
            <>
              <ChevronUp className="w-3 h-3" /> 3D Controls
            </>
          )}
        </button>

        {hudOpen && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-md border border-[#253447] bg-[#141D29]/95 px-2.5 py-1.5 text-[11px]">
            {/* Camera Presets */}
            <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
              {(
                [
                  ['astrolabe', '3/4 Orbit'],
                  ['face', 'Phase Face'],
                  ['ecliptic', 'Ecliptic'],
                ] as Array<[OrreryViewPreset, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyCameraPreset(id)}
                  className={`px-2 py-0.5 rounded font-mono transition-colors ${
                    viewPreset === id
                      ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                      : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Cardinal Phase Preview Quick Triggers */}
            {!compact && (
              <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
                {CARDINAL_PHASES.map((p) => {
                  const selected = previewPhase?.angleDeg === p.angleDeg;
                  return (
                    <button
                      key={p.short}
                      type="button"
                      onClick={() =>
                        setPreviewPhase((curr) =>
                          curr?.angleDeg === p.angleDeg
                            ? null
                            : { label: p.label, angleDeg: p.angleDeg }
                        )
                      }
                      className={`px-1.5 py-0.5 rounded font-mono transition-colors ${
                        selected
                          ? 'bg-[#192535] text-[#C6A66A] font-semibold'
                          : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                      }`}
                      title={`Preview ${p.label} solar geometry`}
                    >
                      {p.short}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setMotionPaused((p) => !p)}
              className="inline-flex items-center gap-1 rounded border border-[#253447] bg-[#10151D] px-2 py-1 font-mono text-[#D9DDE4] hover:border-[#C6A66A]"
              title={motionPaused ? 'Resume orbital precession' : 'Pause orbital precession'}
            >
              {motionPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setPreviewPhase(null);
                applyCameraPreset('astrolabe');
              }}
              className="inline-flex items-center gap-1 rounded border border-[#253447] bg-[#10151D] px-2 py-1 font-mono text-[#8D99AE] hover:text-[#D9DDE4] hover:border-[#C6A66A]"
              title="Reset to live ephemeris & default angle"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
