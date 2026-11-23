import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import type { BaselineSummary, LunarPhaseName, PhaseMetricsSummary } from '../shared/types.ts';
import {
  afterDrawFrame,
  createAstrolabeDialTexture,
  createRadialContactShadowTexture,
  createStudioEnvironment,
  createStudioRenderer,
  detectSoftwareGl,
} from '../three/webglUtils.ts';

type TelemetryViewPreset = 'isometric' | 'top' | 'profile';

interface LunarMetrics3DProps {
  byPhase: PhaseMetricsSummary[];
  baseline: BaselineSummary;
}

const PHASE_ORDER: LunarPhaseName[] = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'];
const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3(0, 0.95, 0);

function getMetricsCameraPose(preset: TelemetryViewPreset): [number, number, number] {
  switch (preset) {
    case 'top':
      return [0.01, 7.6, 0.9];
    case 'profile':
      return [0, 1.45, 7.1];
    case 'isometric':
    default:
      return [4.2, 3.85, 5.2];
  }
}

export const LunarMetrics3D: React.FC<LunarMetrics3DProps> = ({ byPhase, baseline }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [preset, setPreset] = useState<TelemetryViewPreset>('isometric');
  const [autoSpin, setAutoSpin] = useState<boolean>(true);
  const [hudOpen, setHudOpen] = useState<boolean>(true);
  const [activePhase, setActivePhase] = useState<LunarPhaseName>('Full Moon');

  const metricsRef = useRef<{ byPhase: PhaseMetricsSummary[]; baseline: BaselineSummary }>({
    byPhase,
    baseline,
  });
  const autoSpinRef = useRef<boolean>(autoSpin);
  const activePhaseRef = useRef<LunarPhaseName>(activePhase);
  const camTransRef = useRef<{ active: boolean; pos: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(...getMetricsCameraPose('isometric')),
  });

  useEffect(() => {
    metricsRef.current = { byPhase, baseline };
  }, [byPhase, baseline]);

  useEffect(() => {
    autoSpinRef.current = autoSpin;
  }, [autoSpin]);

  useEffect(() => {
    activePhaseRef.current = activePhase;
  }, [activePhase]);

  const applyCamera = (next: TelemetryViewPreset) => {
    setPreset(next);
    const [x, y, z] = getMetricsCameraPose(next);
    camTransRef.current.pos.set(x, y, z);
    camTransRef.current.active = true;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = createStudioRenderer(container, isSoftwareGl);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x10151d);
    scene.fog = new THREE.FogExp2(0x10151d, 0.032);

    const envTexture = createStudioEnvironment(renderer);
    scene.environment = envTexture;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    camera.position.set(...getMetricsCameraPose('isometric'));

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 11.5;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.update();

    const onControlStart = () => {
      camTransRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Warm/cool studio rig
    const hemiLight = new THREE.HemisphereLight(0x7ca2cc, 0x0d1219, 0.6);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    keyLight.position.set(5, 8, 6);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x3b6ca8, 0.85);
    rimLight.position.set(-6, 3.5, -5);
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
    const contactTex = regTex(createRadialContactShadowTexture());
    const dialTex = regTex(
      createAstrolabeDialTexture(maxAniso, ['NEW MOON', 'FIRST QTR', 'FULL MOON', 'LAST QTR'])
    );

    // Grounded Contact Shadow
    const shadowGeo = regGeo(new THREE.PlaneGeometry(8.5, 8.5));
    const shadowMat = regMat(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    scene.add(shadowPlane);

    // Rotating Observatory Dial Stage
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const plinthPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(3.1, 0),
      new THREE.Vector2(3.1, 0.1),
      new THREE.Vector2(2.96, 0.18),
      new THREE.Vector2(2.85, 0.24),
      new THREE.Vector2(0, 0.24),
    ];
    const plinthGeo = regGeo(new THREE.LatheGeometry(plinthPts, 64));
    const plinthMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x161f2b,
        metalness: 0.42,
        roughness: 0.68,
      })
    );
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.receiveShadow = true;
    plinthMesh.castShadow = true;
    stageGroup.add(plinthMesh);

    const dialGeo = regGeo(new THREE.CircleGeometry(2.82, 64));
    const dialMat = regMat(
      new THREE.MeshStandardMaterial({
        map: dialTex,
        metalness: 0.28,
        roughness: 0.62,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    const dialPlate = new THREE.Mesh(dialGeo, dialMat);
    dialPlate.rotation.x = -Math.PI / 2;
    dialPlate.position.y = 0.245;
    dialPlate.receiveShadow = true;
    stageGroup.add(dialPlate);

    const goldMat = regMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xc6a66a,
        metalness: 0.92,
        roughness: 0.2,
        anisotropy: 0.75,
        clearcoat: 0.4,
      })
    );
    const bullMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x36b58a,
        metalness: 0.45,
        roughness: 0.34,
      })
    );
    const bearMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xd66d72,
        metalness: 0.45,
        roughness: 0.34,
      })
    );
    const socketMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0x223044,
        metalness: 0.72,
        roughness: 0.38,
      })
    );

    // Outer Brass Trim Ring
    const trimGeo = regGeo(new THREE.TorusGeometry(2.88, 0.032, 16, 96));
    const trimMesh = new THREE.Mesh(trimGeo, goldMat);
    trimMesh.rotation.x = Math.PI / 2;
    trimMesh.position.y = 0.22;
    stageGroup.add(trimMesh);

    // Baseline Reference Floating Ring (height tracks Non-Lunar Baseline Sweep %)
    const baselineRingGeo = regGeo(new THREE.TorusGeometry(1.92, 0.015, 12, 96));
    const baselineRingMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9dde4,
        emissive: 0xc6a66a,
        emissiveIntensity: 0.22,
        metalness: 0.7,
        roughness: 0.28,
        transparent: true,
        opacity: 0.65,
      })
    );
    const baselineRing = new THREE.Mesh(baselineRingGeo, baselineRingMat);
    baselineRing.rotation.x = Math.PI / 2;
    baselineRing.position.y = 1.25;
    stageGroup.add(baselineRing);

    // Center Axis Core Monument
    const hubGeo = regGeo(new THREE.CylinderGeometry(0.32, 0.44, 0.22, 32));
    const hubMesh = new THREE.Mesh(hubGeo, socketMat);
    hubMesh.position.y = 0.34;
    stageGroup.add(hubMesh);

    const orbGeo = regGeo(new THREE.SphereGeometry(0.24, 32, 24));
    const orbMesh = new THREE.Mesh(orbGeo, goldMat);
    orbMesh.position.y = 0.72;
    orbMesh.castShadow = true;
    stageGroup.add(orbMesh);

    // Unit cylinder geometry scaled dynamically on Y from bottom pivot
    const colGeo = regGeo(new THREE.CylinderGeometry(0.15, 0.17, 1, 24));
    colGeo.translate(0, 0.5, 0);

    const spireGeo = regGeo(new THREE.CylinderGeometry(0.11, 0.13, 1, 24));
    spireGeo.translate(0, 0.5, 0);

    const socketGeo = regGeo(new THREE.CylinderGeometry(0.56, 0.62, 0.1, 32));
    const haloGeo = regGeo(new THREE.TorusGeometry(0.46, 0.016, 12, 48));
    const hitGeo = regGeo(new THREE.CylinderGeometry(0.65, 0.65, 2.4, 16));

    interface QuarterNodes {
      phase: LunarPhaseName;
      group: THREE.Group;
      bullMesh: THREE.Mesh;
      bearMesh: THREE.Mesh;
      sweepMesh: THREE.Mesh;
      haloMesh: THREE.Mesh;
      currBullH: number;
      currBearH: number;
      currSweepH: number;
    }

    const hitTargets: THREE.Object3D[] = [];
    const quarterClusters: QuarterNodes[] = PHASE_ORDER.map((phase, idx) => {
      const angle = (idx * Math.PI) / 2;
      const radius = 1.92;
      const group = new THREE.Group();
      group.position.set(Math.sin(angle) * radius, 0.245, -Math.cos(angle) * radius);
      group.rotation.y = -angle;

      const socket = new THREE.Mesh(socketGeo, socketMat);
      socket.position.y = 0.05;
      socket.castShadow = true;
      socket.receiveShadow = true;
      group.add(socket);

      const bullMesh = new THREE.Mesh(colGeo, bullMat);
      bullMesh.position.set(-0.22, 0.1, 0.12);
      bullMesh.castShadow = true;
      group.add(bullMesh);

      const bearMesh = new THREE.Mesh(colGeo, bearMat);
      bearMesh.position.set(0.22, 0.1, 0.12);
      bearMesh.castShadow = true;
      group.add(bearMesh);

      const sweepMesh = new THREE.Mesh(spireGeo, goldMat);
      sweepMesh.position.set(0, 0.1, -0.18);
      sweepMesh.castShadow = true;
      group.add(sweepMesh);

      const haloMesh = new THREE.Mesh(haloGeo, goldMat);
      haloMesh.rotation.x = Math.PI / 2;
      haloMesh.position.y = 0.14;
      group.add(haloMesh);

      // Invisible proxy collider on layer 1 for crisp Raycasting
      const hitMat = regMat(new THREE.MeshBasicMaterial({ visible: false }));
      const hitProxy = new THREE.Mesh(hitGeo, hitMat);
      hitProxy.position.y = 1.2;
      hitProxy.layers.enable(1);
      hitProxy.userData.phase = phase;
      hitTargets.push(hitProxy);
      group.add(hitProxy);

      stageGroup.add(group);

      return {
        phase,
        group,
        bullMesh,
        bearMesh,
        sweepMesh,
        haloMesh,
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
        if (ph) setActivePhase(ph);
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
    let currBaseRingY = 1.25;

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(0.1, clock.getDelta());
      const elapsed = clock.getElapsedTime();

      if (autoSpinRef.current) {
        stageGroup.rotation.y += delta * 0.14;
      }

      orbMesh.position.y = 0.72 + Math.sin(elapsed * 1.8) * 0.045;
      orbMesh.rotation.y = elapsed * 0.5;

      // Damped heights synced to current backtest metrics
      const { byPhase: phasesData, baseline: baseData } = metricsRef.current;
      const baseSweepY = 0.345 + ((baseData.sweepFreqPct ?? 50) / 100) * 1.9;
      currBaseRingY = THREE.MathUtils.damp(currBaseRingY, baseSweepY, 5, delta);
      baselineRing.position.y = currBaseRingY;

      for (const q of quarterClusters) {
        const row = phasesData.find((p) => p.phase === q.phase);
        const targetBullH = Math.max(0.12, ((row?.bullishPct ?? 25) / 100) * 2.1);
        const targetBearH = Math.max(0.12, ((row?.bearishPct ?? 25) / 100) * 2.1);
        const targetSweepH = Math.max(0.12, ((row?.sweepFreqPct ?? 25) / 100) * 1.9);

        q.currBullH = THREE.MathUtils.damp(q.currBullH, targetBullH, 5.5, delta);
        q.currBearH = THREE.MathUtils.damp(q.currBearH, targetBearH, 5.5, delta);
        q.currSweepH = THREE.MathUtils.damp(q.currSweepH, targetSweepH, 5.5, delta);

        q.bullMesh.scale.y = q.currBullH;
        q.bearMesh.scale.y = q.currBearH;
        q.sweepMesh.scale.y = q.currSweepH;

        const isActive = q.phase === activePhaseRef.current;
        const targetHaloScale = isActive ? 1.15 : 0.96;
        q.haloMesh.scale.x = THREE.MathUtils.damp(q.haloMesh.scale.x, targetHaloScale, 7, delta);
        q.haloMesh.scale.y = q.haloMesh.scale.x;
        q.haloMesh.position.y = isActive ? 0.16 + Math.sin(elapsed * 3) * 0.02 : 0.13;
      }

      if (camTransRef.current.active) {
        _goalPos.copy(camTransRef.current.pos);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _goalPos.x, 6, delta);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _goalPos.y, 6, delta);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _goalPos.z, 6, delta);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _goalTarget.x, 6, delta);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _goalTarget.y, 6, delta);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _goalTarget.z, 6, delta);
        if (camera.position.distanceTo(_goalPos) < 0.04) {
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
      <div className="px-6 py-4 border-b border-[#253447] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            3D Lunar Regime Telemetry Observatory
          </h2>
          <p className="text-xs text-[#8D99AE] mt-0.5">
            Drag to orbit · Click any quarter pedestal to inspect Bullish / Bearish spires vs. Sweep Frequency &amp; Baseline ring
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
            <span className="text-[#D9DDE4]">◯</span> Baseline Ring
          </span>
        </div>
      </div>

      <div className="relative h-[340px] sm:h-[380px] w-full bg-[#10151D]">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Selected Quarter Minimal Readout (Top-Left, solid surface) */}
        {selectedMetrics && (
          <div className="pointer-events-none absolute top-3 left-3 rounded bg-[#10151D]/92 border border-[#253447] px-3 py-2 text-[11px] font-mono tabular-nums space-y-1">
            <div className="font-sans font-semibold text-[#C6A66A]">
              {selectedMetrics.phase} (n={selectedMetrics.observationCount})
            </div>
            <div className="flex items-center gap-3 text-[#8D99AE]">
              <span>
                Bull:{' '}
                <span className="text-[#36B58A]">
                  {selectedMetrics.bullishPct !== null ? `${selectedMetrics.bullishPct.toFixed(1)}%` : '--'}
                </span>
              </span>
              <span>
                Bear:{' '}
                <span className="text-[#D66D72]">
                  {selectedMetrics.bearishPct !== null ? `${selectedMetrics.bearishPct.toFixed(1)}%` : '--'}
                </span>
              </span>
              <span>
                Sweep:{' '}
                <span className="text-[#C6A66A]">
                  {selectedMetrics.sweepFreqPct !== null ? `${selectedMetrics.sweepFreqPct.toFixed(1)}%` : '--'}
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

        {/* Collapsible Bottom Control Dock */}
        <div
          className="absolute left-1/2 -translate-x-1/2 flex flex-col items-center"
          style={{ bottom: hudOpen ? '12px' : '8px', maxWidth: 'min(94%, 680px)' }}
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
              <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
                {(
                  [
                    ['isometric', '3/4 Telemetry'],
                    ['top', 'Top Dial'],
                    ['profile', 'Elevation'],
                  ] as Array<[TelemetryViewPreset, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => applyCamera(id)}
                    className={`px-2 py-0.5 rounded font-mono transition-colors ${
                      preset === id
                        ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                        : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded bg-[#10151D] border border-[#253447] p-0.5">
                {PHASE_ORDER.map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => setActivePhase(ph)}
                    className={`px-2 py-0.5 rounded font-mono transition-colors ${
                      activePhase === ph
                        ? 'bg-[#192535] text-[#C6A66A] font-semibold'
                        : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                    }`}
                  >
                    {ph === 'New Moon'
                      ? 'NM'
                      : ph === 'First Quarter'
                        ? 'FQ'
                        : ph === 'Full Moon'
                          ? 'FM'
                          : 'LQ'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setAutoSpin((s) => !s)}
                className="inline-flex items-center gap-1 rounded border border-[#253447] bg-[#10151D] px-2 py-1 font-mono text-[#D9DDE4] hover:border-[#C6A66A]"
                title={autoSpin ? 'Pause turntable rotation' : 'Resume turntable rotation'}
              >
                {autoSpin ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={() => applyCamera('isometric')}
                className="inline-flex items-center gap-1 rounded border border-[#253447] bg-[#10151D] px-2 py-1 font-mono text-[#8D99AE] hover:text-[#D9DDE4] hover:border-[#C6A66A]"
                title="Reset camera angle"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
