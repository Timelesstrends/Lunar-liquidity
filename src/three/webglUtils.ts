import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function createStudioRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);
  renderer.setSize(width, height, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);
  return renderer;
}

export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  pmremGenerator.dispose();
  return envTex;
}

export function afterDrawFrame(
  renderer: THREE.WebGLRenderer,
  cb: () => void,
  registerTimer: (id: number) => void
): void {
  try {
    const gl = renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          registerTimer(window.setTimeout(poll, 5));
        } else {
          if (sync) gl.deleteSync(sync);
          registerTimer(window.setTimeout(cb, 80));
        }
      };
      registerTimer(window.setTimeout(poll, 5));
      return;
    }
  } catch {
    // Fallback if context is lost or WebGL1 only
  }
  registerTimer(window.setTimeout(cb, 80));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralLunarTextures {
  albedoMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralLunarTextures(maxAnisotropy: number): ProceduralLunarTextures {
  const width = 512;
  const height = 256;
  const rand = mulberry32(0x4c554e41);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base regolith tone
  aCtx.fillStyle = '#aeb4be';
  aCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, width, height);

  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, width, height);

  // Dark lunar maria basins (soft overlapping ellipsoids)
  for (let i = 0; i < 34; i++) {
    const cx = rand() * width;
    const cy = 28 + rand() * (height - 56);
    const rx = 20 + rand() * 58;
    const ry = 14 + rand() * 38;
    const rot = rand() * Math.PI;
    const shade = Math.round(72 + rand() * 44);
    const alpha = 0.22 + rand() * 0.28;

    for (const offsetX of [-width, 0, width]) {
      aCtx.save();
      aCtx.translate(cx + offsetX, cy);
      aCtx.rotate(rot);
      const grad = aCtx.createRadialGradient(0, 0, rx * 0.15, 0, 0, rx);
      grad.addColorStop(0, `rgba(${shade}, ${shade + 4}, ${shade + 12}, ${alpha})`);
      grad.addColorStop(1, 'rgba(90, 96, 108, 0)');
      aCtx.fillStyle = grad;
      aCtx.scale(1, ry / rx);
      aCtx.beginPath();
      aCtx.arc(0, 0, rx, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();

      // Maria sit slightly lower in elevation & smoother in roughness
      bCtx.save();
      bCtx.translate(cx + offsetX, cy);
      bCtx.rotate(rot);
      const bGrad = bCtx.createRadialGradient(0, 0, 0, 0, 0, rx);
      bGrad.addColorStop(0, `rgba(60, 60, 60, ${alpha * 0.65})`);
      bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
      bCtx.fillStyle = bGrad;
      bCtx.scale(1, ry / rx);
      bCtx.beginPath();
      bCtx.arc(0, 0, rx, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    }
  }

  // Fine regolith grain & highland mottling
  for (let i = 0; i < 650; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const rad = 2 + rand() * 9;
    const bright = rand() > 0.5;
    aCtx.fillStyle = bright ? 'rgba(225, 229, 236, 0.09)' : 'rgba(65, 72, 84, 0.08)';
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    bCtx.fillStyle = bright ? 'rgba(185, 185, 185, 0.12)' : 'rgba(90, 90, 90, 0.12)';
    bCtx.beginPath();
    bCtx.arc(x, y, rad, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Impact craters with bright ejecta rims and recessed bowls
  for (let i = 0; i < 120; i++) {
    const cx = rand() * width;
    const cy = 14 + rand() * (height - 28);
    const radius = 2.5 + Math.pow(rand(), 2.2) * 18;
    const isRayCrater = i < 14;

    for (const offsetX of [-width, 0, width]) {
      const px = cx + offsetX;
      if (px + radius * 2 < 0 || px - radius * 2 > width) continue;

      if (isRayCrater) {
        const rayGrad = aCtx.createRadialGradient(px, cy, radius * 0.7, px, cy, radius * 2.5);
        rayGrad.addColorStop(0, 'rgba(232, 236, 242, 0.35)');
        rayGrad.addColorStop(1, 'rgba(232, 236, 242, 0)');
        aCtx.fillStyle = rayGrad;
        aCtx.beginPath();
        aCtx.arc(px, cy, radius * 2.5, 0, Math.PI * 2);
        aCtx.fill();
      }

      // Crater rim highlight + dark floor
      const aGrad = aCtx.createRadialGradient(px, cy, radius * 0.2, px, cy, radius);
      aGrad.addColorStop(0, 'rgba(72, 78, 88, 0.45)');
      aGrad.addColorStop(0.76, 'rgba(145, 152, 162, 0.2)');
      aGrad.addColorStop(0.92, 'rgba(220, 224, 232, 0.42)');
      aGrad.addColorStop(1, 'rgba(174, 180, 190, 0)');
      aCtx.fillStyle = aGrad;
      aCtx.beginPath();
      aCtx.arc(px, cy, radius, 0, Math.PI * 2);
      aCtx.fill();

      // Crater depth & raised rim in bump map
      const bGrad = bCtx.createRadialGradient(px, cy, radius * 0.1, px, cy, radius);
      bGrad.addColorStop(0, 'rgba(35, 35, 35, 0.75)');
      bGrad.addColorStop(0.72, 'rgba(80, 80, 80, 0.5)');
      bGrad.addColorStop(0.9, 'rgba(225, 225, 225, 0.65)');
      bGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
      bCtx.fillStyle = bGrad;
      bCtx.beginPath();
      bCtx.arc(px, cy, radius, 0, Math.PI * 2);
      bCtx.fill();

      // Ejecta rim slightly rougher
      rCtx.strokeStyle = 'rgba(245, 245, 245, 0.35)';
      rCtx.lineWidth = Math.max(1, radius * 0.16);
      rCtx.beginPath();
      rCtx.arc(px, cy, radius * 0.88, 0, Math.PI * 2);
      rCtx.stroke();
    }
  }

  const anisotropy = Math.max(1, maxAnisotropy);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = anisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = anisotropy;

  return {
    albedoMap,
    bumpMap,
    roughnessMap,
    dispose: () => {
      albedoMap.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createRadialContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(4, 7, 12, 0.85)');
  grad.addColorStop(0.55, 'rgba(8, 12, 18, 0.42)');
  grad.addColorStop(1, 'rgba(16, 21, 29, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAstrolabeDialTexture(
  maxAnisotropy: number,
  labels: [string, string, string, string] = ['NEW MOON', 'FIRST QTR', 'FULL MOON', 'LAST QTR']
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#121923';
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric astrolabe rings
  const radii = [470, 410, 330, 240, 150];
  radii.forEach((r, idx) => {
    ctx.strokeStyle = idx === 0 || idx === 2 ? 'rgba(198, 166, 106, 0.42)' : 'rgba(56, 75, 102, 0.48)';
    ctx.lineWidth = idx === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // 72 degree tick marks around outer perimeter
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const isMajor = i % 9 === 0;
    const r0 = isMajor ? 436 : 450;
    const r1 = 468;
    ctx.strokeStyle = isMajor ? 'rgba(198, 166, 106, 0.78)' : 'rgba(141, 153, 174, 0.35)';
    ctx.lineWidth = isMajor ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Cardinal axis lines
  for (let q = 0; q < 4; q++) {
    const angle = (q * Math.PI) / 2;
    ctx.strokeStyle = 'rgba(198, 166, 106, 0.26)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * 150, cy + Math.sin(angle) * 150);
    ctx.lineTo(cx + Math.cos(angle) * 410, cy + Math.sin(angle) * 410);
    ctx.stroke();

    // Quarter text label near perimeter
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * 372, cy + Math.sin(angle) * 372);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillStyle = '#C6A66A';
    ctx.font = '600 22px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[q], 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

export function createProceduralEarthTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Deep ocean navy gradient
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#cad7e6'); // North polar ice
  oceanGrad.addColorStop(0.11, '#1a3f6b');
  oceanGrad.addColorStop(0.5, '#133156');
  oceanGrad.addColorStop(0.89, '#1a3f6b');
  oceanGrad.addColorStop(1, '#cad7e6'); // South polar ice
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // Stylized recognizable continental landmasses
  const landmasses: Array<Array<[number, number]>> = [
    // Americas-inspired western landmass
    [
      [92, 48],
      [148, 52],
      [162, 86],
      [134, 114],
      [158, 146],
      [142, 206],
      [122, 214],
      [112, 162],
      [96, 112],
      [82, 74],
    ],
    // Europe / Africa-inspired central landmass
    [
      [234, 46],
      [284, 44],
      [298, 78],
      [268, 98],
      [294, 128],
      [280, 192],
      [252, 198],
      [240, 148],
      [226, 114],
      [236, 84],
    ],
    // Asia / Australia-inspired eastern landmass
    [
      [304, 44],
      [428, 50],
      [454, 88],
      [422, 122],
      [368, 126],
      [324, 108],
      [304, 80],
    ],
    [
      [392, 152],
      [444, 156],
      [452, 188],
      [406, 192],
    ],
  ];

  ctx.fillStyle = '#335f52';
  ctx.strokeStyle = '#4c806f';
  ctx.lineWidth = 2;
  for (const poly of landmasses) {
    ctx.beginPath();
    poly.forEach(([x, y], idx) => {
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Subtle lat/lon graticule lines for observatory clarity
  ctx.strokeStyle = 'rgba(141, 180, 226, 0.14)';
  ctx.lineWidth = 1;
  for (let y = 32; y < height; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  return tex;
}

export interface SpriteLabelHandle {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  material: THREE.SpriteMaterial;
}

export function createLabelSprite(
  text: string,
  options?: {
    textColor?: string;
    borderColor?: string;
    bgColor?: string;
    fontSize?: number;
    scaleHeight?: number;
  }
): SpriteLabelHandle {
  const fontSize = options?.fontSize ?? 26;
  const textColor = options?.textColor ?? '#D9DDE4';
  const borderColor = options?.borderColor ?? '#344760';
  const bgColor = options?.bgColor ?? 'rgba(16, 21, 29, 0.9)';
  const scaleHeight = options?.scaleHeight ?? 0.28;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const padX = 20;
  const padY = 12;
  const w = Math.max(64, Math.ceil(metrics.width + padX * 2));
  const h = Math.ceil(fontSize + padY * 2);

  canvas.width = w;
  canvas.height = h;

  // Rounded pill-free crisp observatory plate
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 3;
  const r = 8;
  ctx.beginPath();
  ctx.moveTo(r, 1.5);
  ctx.lineTo(w - r, 1.5);
  ctx.quadraticCurveTo(w - 1.5, 1.5, w - 1.5, r);
  ctx.lineTo(w - 1.5, h - r);
  ctx.quadraticCurveTo(w - 1.5, h - 1.5, w - r, h - 1.5);
  ctx.lineTo(r, h - 1.5);
  ctx.quadraticCurveTo(1.5, h - 1.5, 1.5, h - r);
  ctx.lineTo(1.5, r);
  ctx.quadraticCurveTo(1.5, 1.5, r, 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.font = font;
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 10;
  sprite.scale.set((w / h) * scaleHeight, scaleHeight, 1);

  return { sprite, texture, material };
}
