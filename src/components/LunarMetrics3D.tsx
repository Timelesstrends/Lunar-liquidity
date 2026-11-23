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
  angleDeg: number;
  x: number;
  z: number;
}

const PHASE_STAGES: PhaseStageDef[] = [
  { phase: 'New Moon', short: 'NM', label: 'NEW MOON', angleDeg: 0, x: -2.25, z: 0.25 },
  { phase: 'First Quarter', short: 'FQ', label: '1ST QTR', angleDeg: 90, x: -0.75, z: -0.05 },
  { phase: 'Full Moon', short: 'FM', label: 'FULL MOON', angleDeg: 180, x: 0.75, z: -0.05 },
  { phase: 'Last Quarter', short: 'LQ', label: 'LAST QTR', angleDeg: 270, x: 2.25, z: 0.25 },
];

const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();

function getMetricsCameraPose(preset: TelemetryViewPreset): {
  pos: [number, number, number];
  target: [number, number, number];
} {
  switch (preset) {
    case 'top':
      return { pos: [0, 7.2, 1.3], target: [0, 0.5, 0.1] };
    case 'front':
      return { pos: [0, 1.85, 6.2], target: [0, 1.05, 0.1] };
    case 'compare':
    default:
      return { pos: [0.9, 3.05, 5.75], target: [0, 1.0, 0.1] };
  }
}

export const LunarMetrics3D: React.FC<LunarMetrics3DProps> = ({ byPhase, baseline }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [preset, setPreset] = useState<TelemetryViewPreset>('compare');
  const [activePhase, setActivePhase] = useState<LunarPhaseName>('Full Moon');

  const metricsRef = useRef<{ byPhase: PhaseMetricsSummary[]; baseline: BaselineSummary }>({
    byPhase,
    baseline,
  });
  const activePhaseRef = useRef<LunarPhaseName>(activePhase);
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
      camTransRef.current.pos.set(stage.x * 0.65, 2.75, 5.15);
      camTransRef.current.target.set(stage.x * 0.45, 1.0, stage.z);
      camTransRef.current.active = true;
    }
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x10151d);
    scene.fog = new THREE.FogExp2(0x10151d, 0.025);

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

    // Studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0x7ca2cc, 0x0d1219, 0.55);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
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
    const shadowGeo = regGeo(new THREE.PlaneGeometry(9.0, 5.4));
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

    // Wide Architectural Observatory Platform (4 side-by-side bays, zero occlusion)
    const stageDeckGeo = regGeo(new THREE.BoxGeometry(6.3, 0.18, 2.5));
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

    // Subtle brass border trim along platform top
    const trimGeo = regGeo(new THREE.BoxGeometry(6.34, 0.03, 2.54));
    const goldMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xc6a66a,
        metalness: 0.88,
        roughness: 0.24,
        clearcoat: 0.35,
      })
    );
    const trimMesh = new THREE.Mesh(trimGeo, goldMat);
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
        opacity: 0.75,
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

    const socketMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e2b3d,
        metalness: 0.65,
        roughness: 0.42,
      })
    );
    const activeSocketMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x2a3c54,
        emissive: 0xc6a66a,
        emissiveIntensity: 0.22,
        metalness: 0.72,
        roughness: 0.28,
      })
    );

    // Unit cylinder scaled dynamically on Y from bottom pivot
    const colGeo = regGeo(new THREE.CylinderGeometry(0.14, 0.16, 1, 24));
    colGeo.translate(0, 0.5, 0);

    const spireGeo = regGeo(new THREE.CylinderGeometry(0.12, 0.14, 1, 24));
    spireGeo.translate(0, 0.5, 0);

    const socketGeo = regGeo(new THREE.CylinderGeometry(0.58, 0.64, 0.1, 32));
    const haloGeo = regGeo(new THREE.TorusGeometry(0.61, 0.025, 12, 48));
    const miniMoonGeo = regGeo(new THREE.SphereGeometry(0.14, 24, 18));
    const hitGeo = regGeo(new THREE.BoxGeometry(1.35, 2.7, 1.5));

    interface PedestalNodes {
      phase: LunarPhaseName;
      group: THREE.Group;
      socketMesh: THREE.Mesh;
      haloMesh: THREE.Mesh;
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

      const socketMesh = new THREE.Mesh(socketGeo, socketMat);
      socketMesh.position.y = 0.05;
      socketMesh.receiveShadow = true;
      socketMesh.castShadow = true;
      group.add(socketMesh);

      // Selection Halo Ring (ONLY visible on the currently selected phase!)
      const haloMat = regMat(
        new THREE.MeshBasicMaterial({
          color: 0xe7c98b,
        })
      );
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.rotation.x = Math.PI / 2;
      haloMesh.position.y = 0.11;
      haloMesh.visible = stage.phase === activePhaseRef.current;
      group.add(haloMesh);

      // Per-pedestal materials so selected phase glows brightly while others stay subtle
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

      // Miniature phase indicator moon sitting cleanly at front-right apron of pedestal
      const phaseTint =
        stage.phase === 'Full Moon'
          ? 0xf0e4c8
          : stage.phase === 'New Moon'
            ? 0x263142
            : 0x9aa9be;
      const miniMoonMat = regMat(
        new THREE.MeshStandardMaterial({
          color: phaseTint,
          roughness: 0.7,
          metalness: 0.1,
        })
      );
      const miniMoon = new THREE.Mesh(miniMoonGeo, miniMoonMat);
      miniMoon.position.set(0.42, 0.24, 0.42);
      group.add(miniMoon);

      // Upright front label clearly beneath pedestal edge (zero overlap with bars or HTML HUD)
      const labelHandle = createLabelSprite(stage.label, {
        textColor: '#D9DDE4',
        borderColor: '#344760',
        fontSize: 22,
        scaleHeight: 0.22,
      });
      textures.push(labelHandle.texture);
      materials.push(labelHandle.material);
      labelHandle.sprite.position.set(0, 0.15, 0.88);
      group.add(labelHandle.sprite);

      // Click proxy covering the whole pedestal bay
      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.position.set(0, 1.35, 0);
      hitProxy.layers.enable(1);
      hitProxy.userData.phase = stage.phase;
      hitTargets.push(hitProxy);
      group.add(hitProxy);

      return {
        phase: stage.phase,
        group,
        socketMesh,
        haloMesh,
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

    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitTargets, false);
      if (hits.length > 0) {
        const ph = hits[0].object.userData.phase as LunarPhaseName | undefined;
        if (ph) focusPhase(ph);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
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
        p.haloMesh.visible = isActive;
        p.haloMesh.position.y = isActive ? 0.12 + Math.sin(elapsed * 3) * 0.015 : 0.11;
        p.socketMesh.material = isActive ? activeSocketMat : socketMat;

        const emissiveBoost = isActive ? 0.26 : 0.02;
        p.bullMat.emissive.setHex(0x36b58a);
        p.bullMat.emissiveIntensity = emissiveBoost;
        p.bearMat.emissive.setHex(0xd66d72);
        p.bearMat.emissiveIntensity = emissiveBoost;
        p.sweepMat.emissive.setHex(0xc6a66a);
        p.sweepMat.emissiveIntensity = isActive ? 0.32 : 0.04;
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
      renderer.domElement.removeEventListener('pointerdown', onDown);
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

  return (
    <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
      {/* Header + Color Legend */}
      <div className="px-5 py-4 border-b border-[#253447] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            3D Lunar Phase Comparison Observatory
          </h2>
          <p className="text-xs text-[#8D99AE] mt-0.5">
            Side-by-side phase columns · Tap any pedestal or phase button below to highlight it against the Baseline Sweep rail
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

      {/* Selected Phase Telemetry Strip (Outside Canvas — Never Overlaps 3D Labels) */}
      {selectedMetrics && (
        <div className="bg-[#141D29] border-b border-[#253447] px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
          <div className="font-sans font-semibold text-[#C6A66A]">
            Selected: {selectedMetrics.phase} (n={selectedMetrics.observationCount})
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

      {/* Clean Unobstructed 3D Canvas */}
      <div className="relative h-[270px] sm:h-[330px] w-full bg-[#10151D]">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      </div>

      {/* Clean Footer Controls (Outside Canvas — Zero Mobile Occlusion) */}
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
              className={`px-2.5 py-1 rounded font-mono transition-colors ${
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
          <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
            {PHASE_STAGES.map((st) => (
              <button
                key={st.phase}
                type="button"
                onClick={() => focusPhase(st.phase)}
                className={`px-2 py-1 rounded font-mono transition-colors ${
                  activePhase === st.phase
                    ? 'bg-[#192535] text-[#C6A66A] font-semibold'
                    : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => applyCamera('compare')}
            className="inline-flex items-center gap-1 rounded border border-[#253447] bg-[#10151D] px-2 py-1 font-mono text-[#8D99AE] hover:text-[#D9DDE4] hover:border-[#C6A66A]"
            title="Reset camera angle"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>
    </section>
  );
};
