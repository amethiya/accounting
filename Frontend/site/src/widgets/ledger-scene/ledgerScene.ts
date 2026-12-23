import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  TextureLoader,
  WebGLRenderer,
} from 'three';
import type { Material, Texture } from 'three';

/**
 * T-5004 (Q-WEB-04 A): a bahi, the long account book that opens upwards, with the real dashboard on its upper page. Bank
 * statement slips drop in and settle on the ruled lower page as the visitor scrolls. Every colour is read from the brand's
 * CSS variables. It draws only when something changed, so an idle page uses no graphics power.
 */
const PAGE_W = 5.2;
const PAGE_D = 3.55;
const COVER = 0.09;
const BLOCK = 0.26;
const SLIPS = 4;
/** How far right of the middle the book sits, as a share of the canvas width. */
const BOOK_SHIFT = 0.205;

export interface LedgerScene {
  /** 0 = nearly closed, 1 = open with every slip settled. */
  setProgress: (value: number) => void;
  setTheme: () => void;
  resize: () => void;
  dispose: () => void;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => 1 - (1 - clamp(v)) ** 3;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

function cssColour(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
}

function drawn(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) paint(ctx);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The lower page: rows, a double margin line and entries drawn as strokes, since real figures would be unreadable here. */
function ruledPage(): CanvasTexture {
  return drawn(1536, 1048, (ctx) => {
    ctx.fillStyle = cssColour('surface');
    ctx.fillRect(0, 0, 1536, 1048);
    ctx.lineWidth = 2;
    ctx.strokeStyle = cssColour('border');
    for (let y = 96; y < 1048; y += 68) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1536, y);
      ctx.stroke();
    }
    ctx.strokeStyle = cssColour('danger');
    ctx.lineWidth = 4;
    for (const x of [214, 228, 1130]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 1048);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    ctx.lineWidth = 11;
    for (let row = 0; row < 13; row += 1) {
      const y = 96 + row * 68 + 38;
      ctx.strokeStyle = cssColour('border-strong');
      const stroke = (from: number, to: number) => {
        ctx.beginPath();
        ctx.moveTo(from, y);
        ctx.lineTo(to, y);
        ctx.stroke();
      };
      stroke(70, 160);
      stroke(280, 280 + 260 + ((row * 137) % 340));
      ctx.strokeStyle = cssColour(row % 3 === 0 ? 'success' : 'primary');
      stroke(1460 - 110 - ((row * 53) % 90), 1460);
    }
  });
}

/** One bank statement slip. */
function slipFace(index: number): CanvasTexture {
  return drawn(640, 420, (ctx) => {
    ctx.fillStyle = cssColour('surface-elevated');
    ctx.fillRect(0, 0, 640, 420);
    ctx.strokeStyle = cssColour('border-strong');
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, 640, 420);
    ctx.fillStyle = cssColour(`chart-${(index % 4) + 1}`);
    ctx.fillRect(0, 0, 640, 58);
    ctx.lineCap = 'round';
    ctx.lineWidth = 12;
    for (let row = 0; row < 5; row += 1) {
      const y = 116 + row * 62;
      ctx.strokeStyle = cssColour('border-strong');
      ctx.beginPath();
      ctx.moveTo(44, y);
      ctx.lineTo(230 + ((row * 71 + index * 40) % 150), y);
      ctx.moveTo(500 - ((row * 37) % 50), y);
      ctx.lineTo(596, y);
      ctx.stroke();
    }
  });
}

/** Where slip `i` starts (above the picture, clear of the words on the left) and where it lies on the lower page. */
const START = [
  { x: -0.9, y: 6.4, z: 2.2, r: 0.5 },
  { x: 1.3, y: 6.8, z: 2.4, r: -0.45 },
  { x: -0.4, y: 7, z: 3.4, r: -0.35 },
  { x: 1.9, y: 7.2, z: 3.2, r: 0.4 },
];
const REST = [
  { x: -1.55, z: 1.15, r: 0.05 },
  { x: 0.15, z: 1.3, r: -0.07 },
  { x: -0.75, z: 2.45, r: 0.09 },
  { x: 1.45, z: 2.35, r: -0.04 },
];

export function createLedgerScene(canvas: HTMLCanvasElement, options: { screenUrl: () => string; onReady: () => void }): LedgerScene {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  const sky = new HemisphereLight(0xffffff, 0xffffff, 2.1);
  const sun = new DirectionalLight(0xffffff, 1.2);
  sun.position.set(-3.5, 8, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 6;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
  scene.add(sky, sun);

  const cloth = new MeshStandardMaterial({ roughness: 0.82 });
  const paperEdge = new MeshStandardMaterial({ roughness: 0.95 });
  const lowerFace = new MeshStandardMaterial({ roughness: 0.95 });
  // Unlit, so the screen on the page keeps the app's own colours.
  const upperFace = new MeshBasicMaterial();
  const ground = new ShadowMaterial({ opacity: 0.18 });
  const slipMaterials = Array.from({ length: SLIPS }, () => new MeshStandardMaterial({ roughness: 0.9 }));

  const book = new Group();
  const part = (w: number, h: number, d: number, material: Material, parent: Group) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const face = (material: Material, parent: Group) => {
    const mesh = new Mesh(new PlaneGeometry(PAGE_W - 0.02, PAGE_D - 0.02), material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // The lower half lies flat; its back edge (z = 0) is the hinge.
  const lower = new Group();
  part(PAGE_W + 0.24, COVER, PAGE_D + 0.2, cloth, lower).position.set(0, COVER / 2, PAGE_D / 2 + 0.04);
  part(PAGE_W, BLOCK, PAGE_D, paperEdge, lower).position.set(0, COVER + BLOCK / 2, PAGE_D / 2);
  face(lowerFace, lower).position.set(0, COVER + BLOCK + 0.003, PAGE_D / 2);

  // The upper half is built lying open behind the hinge, then turned about it. Its page faces the reader when raised.
  const upper = new Group();
  upper.position.set(0, COVER + BLOCK / 2, 0);
  part(PAGE_W + 0.24, COVER, PAGE_D + 0.2, cloth, upper).position.set(0, -COVER / 2 - 0.08, -PAGE_D / 2 - 0.04);
  part(PAGE_W, 0.08, PAGE_D, paperEdge, upper).position.set(0, -0.04, -PAGE_D / 2);
  face(upperFace, upper).position.set(0, 0.004, -PAGE_D / 2);
  book.add(lower, upper);

  const slips = slipMaterials.map((material) => {
    const mesh = new Mesh(new PlaneGeometry(1.5, 0.98), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    book.add(mesh);
    return mesh;
  });

  const floor = new Mesh(new PlaneGeometry(40, 40), ground);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(book, floor);

  let progress = 0;
  let frame = 0;
  let alive = true;
  const loader = new TextureLoader();

  const swap = (material: MeshStandardMaterial | MeshBasicMaterial, map: Texture) => {
    const fresh = material.map === null;
    material.map?.dispose();
    material.map = map;
    if (fresh) material.needsUpdate = true;
  };

  function pose(): void {
    // The lid goes from resting low (150 degrees over) to standing just past upright.
    const open = ease(progress / 0.75);
    upper.rotation.x = mix(2.45, 1.22, open);
    book.rotation.y = mix(-0.42, -0.1, open);
    slips.forEach((slip, i) => {
      const from = START[i];
      const to = REST[i];
      if (!from || !to) return;
      const k = ease((progress - 0.2 - i * 0.1) / 0.45);
      slip.position.set(mix(from.x, to.x, k), mix(from.y, COVER + BLOCK + 0.012 + i * 0.006, k), mix(from.z, to.z, k));
      slip.rotation.set(-Math.PI / 2 + (1 - k) * 0.9, (1 - k) * from.r, mix(from.r, to.r, k), 'YXZ');
    });
    // The canvas fills the hero, so on a squarer window step back to keep the book clear of the words.
    const back = Math.max(1, 1.75 / camera.aspect);
    camera.position.set(0, mix(6.2, 4.9, open) * back, mix(12.2, 12.4, open) * back);
    camera.lookAt(0, mix(0.9, 1.25, open), 0.6);
  }

  function draw(): void {
    if (frame !== 0 || !alive) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      pose();
      renderer.render(scene, camera);
    });
  }

  function resize(): void {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (w === 0 || h === 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // The words take the left of the hero; the book is centred in what is left.
    camera.setViewOffset(w, h, -w * BOOK_SHIFT, 0, w, h);
    camera.updateProjectionMatrix();
    draw();
  }

  function paint(done?: () => void): void {
    const dark = document.documentElement.dataset.theme === 'dark';
    cloth.color = new Color(cssColour(dark ? 'chart-6' : 'primary'));
    paperEdge.color = new Color(cssColour(dark ? 'border' : 'surface-muted'));
    ground.opacity = dark ? 0.5 : 0.18;
    swap(lowerFace, ruledPage());
    slipMaterials.forEach((material, i) => swap(material, slipFace(i)));
    loader.load(options.screenUrl(), (texture) => {
      if (!alive) return texture.dispose();
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      swap(upperFace, texture);
      draw();
      return done?.();
    });
    draw();
  }

  resize();
  paint(options.onReady);

  return {
    setProgress: (value) => {
      const next = clamp(value);
      if (Math.abs(next - progress) < 0.0005) return;
      progress = next;
      draw();
    },
    setTheme: () => paint(),
    resize,
    dispose: () => {
      alive = false;
      cancelAnimationFrame(frame);
      scene.traverse((node) => {
        if (node instanceof Mesh) node.geometry.dispose();
      });
      for (const material of [cloth, paperEdge, lowerFace, upperFace, ground, ...slipMaterials]) {
        if ('map' in material) material.map?.dispose();
        material.dispose();
      }
      renderer.dispose();
    },
  };
}
