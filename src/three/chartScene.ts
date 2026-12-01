import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraPreset,
  CaptionOffset3D,
  ChartDataset,
  ChartGeometryStyle,
  HoveredBarInfo,
  LabelSelectionMode,
  StageTheme,
  ValueLabelEdit,
} from '../types/chart';
import {
  clampBarSizeScale,
  clampLabelScale,
  computeSeriesMean,
  formatAxisTick,
  formatMetricValue,
  makeValueLabelKey,
  resolveAxisScale,
} from '../utils/chartMetrics';

export interface ChartSceneOptions {
  container: HTMLElement;
  onHoverBar: (info: HoveredBarInfo | null, screenPos?: { x: number; y: number }) => void;
  onSelectBar: (info: HoveredBarInfo | null) => void;
  onCaptionOffsetChange?: (kind: 'horizontal' | 'vertical', offset: CaptionOffset3D) => void;
  onSelectValueLabel?: (key: string, shiftKey: boolean) => void;
  onValueLabelOffsetsChange?: (updates: Record<string, CaptionOffset3D>) => void;
}

export interface ChartRenderConfig {
  datasets: ChartDataset[];
  visibleSeriesIds: Set<string>;
  geometryStyle: ChartGeometryStyle;
  stageTheme: StageTheme;
  showValueLabels: boolean;
  horizontalCaption: string;
  verticalCaption: string;
  sizeScale: number;
  barSizeScale?: number;
  labelSizeScale?: number;
  labelDragEnabled?: boolean;
  labelSelectionMode?: LabelSelectionMode;
  selectedLabelKeys?: string[];
  labelEdits?: Record<string, ValueLabelEdit>;
  textColor?: string;
  yMin?: string;
  yMax?: string;
  yStep?: string;
  captionDragEnabled?: boolean;
  horizontalCaptionOffset?: CaptionOffset3D;
  verticalCaptionOffset?: CaptionOffset3D;
}

interface AnimatedBarEntry {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  capMesh?: THREE.Mesh;
  labelSprite?: THREE.Sprite;
  hitMesh: THREE.Mesh;
  baseY: number;
  targetHeight: number;
  currentHeight: number;
  baseColor: THREE.Color;
  meta: HoveredBarInfo;
}

const _vec3 = new THREE.Vector3();
const _targetCamPos = new THREE.Vector3();
const _targetControlsLook = new THREE.Vector3();
const _dragHitWorld = new THREE.Vector3();
const _dragDelta = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _spriteWorldPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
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

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

function createTextSprite(
  text: string,
  options: {
    fontSize?: number;
    color?: string;
    bgColor?: string;
    borderColor?: string;
    scale?: number;
    maxAnisotropy?: number;
    bold?: boolean;
    oversample?: number;
    selected?: boolean;
  } = {},
): THREE.Sprite {
  const {
    fontSize = 30,
    color = '#0f172a',
    bgColor = 'rgba(255,255,255,0.92)',
    borderColor = 'rgba(15,23,42,0.14)',
    scale = 0.72,
    maxAnisotropy = 4,
    bold = true,
    oversample = 3,
    selected = false,
  } = options;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const hiFont = Math.round(fontSize * oversample);
  const font = `${bold ? '600' : '500'} ${hiFont}px "Plus Jakarta Sans", "DM Sans", sans-serif`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const padX = Math.round(22 * oversample);
  const padY = Math.round(12 * oversample);
  const w = Math.max(Math.round(64 * oversample), Math.ceil(metrics.width + padX * 2));
  const h = Math.ceil(hiFont + padY * 2);

  canvas.width = w;
  canvas.height = h;

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (bgColor !== 'transparent') {
    const r = 12 * oversample;
    ctx.fillStyle = selected ? '#e0f2fe' : bgColor;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h);
    ctx.quadraticCurveTo(0, h, 0, h - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();

    if (selected || borderColor !== 'transparent') {
      ctx.strokeStyle = selected ? '#0284C7' : borderColor;
      ctx.lineWidth = (selected ? 3.5 : 2) * oversample;
      ctx.stroke();
    }
  }

  ctx.fillStyle = selected ? '#0c4a6e' : color;
  ctx.fillText(text, w / 2, h / 2 + oversample);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const aspect = w / h;
  sprite.scale.set(scale * aspect, scale, 1);
  return sprite;
}

function createFloorGridTexture(
  cols: number,
  rows: number,
  theme: StageTheme,
  maxAnisotropy: number,
  highRes = true,
): THREE.CanvasTexture {
  const size = highRes ? 4096 : 2048;
  const resScale = size / 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = theme === 'daylight' ? '#f8fafc' : '#131c2e';
  ctx.fillRect(0, 0, size, size);

  // Fine technical subgrid
  ctx.strokeStyle = theme === 'daylight' ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = resScale;
  const subStep = size / 32;
  for (let i = 0; i <= 32; i++) {
    const p = i * subStep;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Primary category/series lane lines
  ctx.strokeStyle = theme === 'daylight' ? 'rgba(100, 116, 139, 0.28)' : 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 2 * resScale;
  for (let c = 0; c <= cols; c++) {
    const x = (c / Math.max(1, cols)) * size;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = (r / Math.max(1, rows)) * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBackWallTexture(
  ticks: number[],
  step: number,
  unit: string,
  theme: StageTheme,
  maxAnisotropy: number,
  highRes = true,
): THREE.CanvasTexture {
  const w = highRes ? 4096 : 2048;
  const h = highRes ? 2048 : 1024;
  const resScale = w / 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = theme === 'daylight' ? '#ffffff' : '#0f172a';
  ctx.fillRect(0, 0, w, h);

  const count = Math.max(1, ticks.length - 1);
  const lineColor = theme === 'daylight' ? 'rgba(100, 116, 139, 0.24)' : 'rgba(148, 163, 184, 0.22)';
  const labelColor = theme === 'daylight' ? '#475569' : '#94a3b8';

  ctx.font = `600 ${Math.round(22 * resScale)}px "JetBrains Mono", monospace`;
  ctx.textBaseline = 'middle';

  ticks.forEach((tickVal, idx) => {
    const y = h - (idx / count) * (h - 48 * resScale) - 24 * resScale;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = (idx === 0 ? 3 : 1.5) * resScale;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();

    const tickStr = formatAxisTick(tickVal, step);
    const text = unit ? `${tickStr} ${unit}` : tickStr;
    ctx.fillStyle = labelColor;
    ctx.textAlign = 'left';
    ctx.fillText(text, 16 * resScale, y - 14 * resScale);
    ctx.textAlign = 'right';
    ctx.fillText(text, w - 16 * resScale, y - 14 * resScale);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 16, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.35)');
  grad.addColorStop(0.6, 'rgba(15, 23, 42, 0.10)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class WindFarmChart3DScene {
  public readonly isSoftwareGl: boolean;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private envTexture: THREE.Texture;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;

  private chartRoot = new THREE.Group();
  private animatedBars: AnimatedBarEntry[] = [];
  private interactables: THREE.Mesh[] = [];
  private disposableObjects: Array<{ dispose: () => void }> = [];

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private hoveredEntry: AnimatedBarEntry | null = null;
  private selectedKey: string | null = null;

  private captionSprites: THREE.Sprite[] = [];
  private hoveredCaptionSprite: THREE.Sprite | null = null;
  private draggingCaption: {
    sprite: THREE.Sprite;
    kind: 'horizontal' | 'vertical';
    pointerId: number;
  } | null = null;

  private valueLabelSprites: THREE.Sprite[] = [];
  private draggingValueLabel: {
    sprite: THREE.Sprite;
    key: string;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    moved: boolean;
    shiftKey: boolean;
    targetSprites: THREE.Sprite[];
  } | null = null;

  private dragPlane = new THREE.Plane();
  private dragLastWorld = new THREE.Vector3();
  private justDraggedCaption = false;
  private captionDragEnabled = true;
  private labelDragEnabled = true;
  private selectedLabelKeys = new Set<string>();
  private horizontalCaptionOffset: CaptionOffset3D = { x: 0, y: 0, z: 0 };
  private verticalCaptionOffset: CaptionOffset3D = { x: 0, y: 0, z: 0 };

  private onHoverBar: ChartSceneOptions['onHoverBar'];
  private onSelectBar: ChartSceneOptions['onSelectBar'];
  private onCaptionOffsetChange?: ChartSceneOptions['onCaptionOffsetChange'];
  private onSelectValueLabel?: ChartSceneOptions['onSelectValueLabel'];
  private onValueLabelOffsetsChange?: ChartSceneOptions['onValueLabelOffsetsChange'];

  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private isAnimatingHeights = false;
  private isAnimatingCamera = false;
  private lastTickTime = performance.now();
  private lastRaycastTime = 0;
  private disposed = false;

  private currentConfig: ChartRenderConfig | null = null;
  private sceneWidth = 10;
  private sceneDepth = 6;
  private maxHeight = 4.6;

  private resizeObserver: ResizeObserver;

  constructor(options: ChartSceneOptions) {
    this.container = options.container;
    this.onHoverBar = options.onHoverBar;
    this.onSelectBar = options.onSelectBar;
    this.onCaptionOffsetChange = options.onCaptionOffsetChange;
    this.onSelectValueLabel = options.onSelectValueLabel;
    this.onValueLabelOffsetsChange = options.onValueLabelOffsetsChange;

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 2, 3));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(300, this.container.clientWidth || window.innerWidth);
    const height = Math.max(300, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#eef2f7');
    this.scene.fog = new THREE.Fog('#eef2f7', 26, 60);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 180);
    this.camera.position.set(11.4, 9.8, 13.8);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 75;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minPolarAngle = 0.12;
    this.controls.target.set(0, 0.85, 0.7);
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.isAnimatingCamera = false;
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // Studio 3-point lighting with warm/cool contrast
    this.hemiLight = new THREE.HemisphereLight('#e0f2fe', '#94a3b8', 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    this.keyLight.position.set(10, 16, 11);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 42;
    this.keyLight.shadow.camera.left = -12;
    this.keyLight.shadow.camera.right = 12;
    this.keyLight.shadow.camera.top = 10;
    this.keyLight.shadow.camera.bottom = -10;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#bae6fd', 0.9);
    this.rimLight.position.set(-11, 8, -10);
    this.scene.add(this.rimLight);

    this.scene.add(this.chartRoot);

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown, { capture: true });
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('click', this.handleClick);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(300, this.container.clientWidth);
    const height = Math.max(300, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  private updatePointer(e: PointerEvent | MouseEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private setHoveredCaptionSprite(sprite: THREE.Sprite | null) {
    if (this.hoveredCaptionSprite === sprite) return;
    if (this.hoveredCaptionSprite) {
      const baseScale = this.hoveredCaptionSprite.userData.baseScale as THREE.Vector3 | undefined;
      if (baseScale) this.hoveredCaptionSprite.scale.copy(baseScale);
    }
    this.hoveredCaptionSprite = sprite;
    if (sprite) {
      const baseScale = sprite.userData.baseScale as THREE.Vector3 | undefined;
      if (baseScale) sprite.scale.copy(baseScale).multiplyScalar(1.06);
    }
    this.requestRender();
  }

  private handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;

    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 1. Axis captions drag
    if (this.captionDragEnabled && this.captionSprites.length > 0) {
      const hits = this.raycaster.intersectObjects(this.captionSprites, false);
      if (hits.length > 0) {
        const sprite = hits[0].object as THREE.Sprite;
        const kind = sprite.userData.captionKind as 'horizontal' | 'vertical' | undefined;
        if (kind) {
          e.stopPropagation();
          e.preventDefault();

          this.controls.enabled = false;
          this.setHoveredEntry(null);
          this.onHoverBar(null);
          this.setHoveredCaptionSprite(sprite);

          sprite.getWorldPosition(_spriteWorldPos);
          this.camera.getWorldDirection(_camDir);
          this.dragPlane.setFromNormalAndCoplanarPoint(_camDir.negate(), _spriteWorldPos);

          if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragLastWorld)) {
            this.dragLastWorld.copy(_spriteWorldPos);
          }

          this.draggingCaption = { sprite, kind, pointerId: e.pointerId };
          this.justDraggedCaption = false;
          try {
            this.renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic pointer errors
          }
          this.renderer.domElement.style.cursor = 'grabbing';
          return;
        }
      }
    }

    // 2. Value label select & drag (single or multiple)
    if (this.valueLabelSprites.length > 0) {
      const labelHits = this.raycaster.intersectObjects(this.valueLabelSprites, false);
      if (labelHits.length > 0) {
        const sprite = labelHits[0].object as THREE.Sprite;
        const key = sprite.userData.labelKey as string | undefined;
        if (key) {
          e.stopPropagation();
          e.preventDefault();

          this.controls.enabled = false;
          this.setHoveredEntry(null);
          this.onHoverBar(null);
          this.setHoveredCaptionSprite(sprite);

          sprite.getWorldPosition(_spriteWorldPos);
          this.camera.getWorldDirection(_camDir);
          this.dragPlane.setFromNormalAndCoplanarPoint(_camDir.negate(), _spriteWorldPos);
          if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragLastWorld)) {
            this.dragLastWorld.copy(_spriteWorldPos);
          }

          const targetSprites = this.selectedLabelKeys.has(key)
            ? this.valueLabelSprites.filter((s) =>
                this.selectedLabelKeys.has(String(s.userData.labelKey ?? '')),
              )
            : [sprite];

          this.draggingValueLabel = {
            sprite,
            key,
            pointerId: e.pointerId,
            startClientX: e.clientX,
            startClientY: e.clientY,
            moved: false,
            shiftKey: e.shiftKey,
            targetSprites: targetSprites.length > 0 ? targetSprites : [sprite],
          };
          this.justDraggedCaption = false;
          try {
            this.renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic pointer errors
          }
          this.renderer.domElement.style.cursor = this.labelDragEnabled ? 'grabbing' : 'pointer';
        }
      }
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.draggingCaption) {
      this.updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (this.raycaster.ray.intersectPlane(this.dragPlane, _dragHitWorld)) {
        _dragDelta.subVectors(_dragHitWorld, this.dragLastWorld);
        const rootScale = Math.max(0.01, this.chartRoot.scale.x);
        _dragDelta.divideScalar(rootScale);
        this.draggingCaption.sprite.position.add(_dragDelta);
        this.dragLastWorld.copy(_dragHitWorld);
        this.justDraggedCaption = true;

        if (this.isSoftwareGl) {
          this.controls.update();
          this.renderer.render(this.scene, this.camera);
        } else {
          this.requestRender();
        }
      }
      return;
    }

    if (this.draggingValueLabel) {
      const dxPx = e.clientX - this.draggingValueLabel.startClientX;
      const dyPx = e.clientY - this.draggingValueLabel.startClientY;
      if (this.labelDragEnabled && (Math.hypot(dxPx, dyPx) > 3 || this.draggingValueLabel.moved)) {
        this.draggingValueLabel.moved = true;
        this.justDraggedCaption = true;
        this.updatePointer(e);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, _dragHitWorld)) {
          _dragDelta.subVectors(_dragHitWorld, this.dragLastWorld);
          const rootScale = Math.max(0.01, this.chartRoot.scale.x);
          _dragDelta.divideScalar(rootScale);
          for (const s of this.draggingValueLabel.targetSprites) {
            s.position.add(_dragDelta);
            const defPos = s.userData.defaultPos as THREE.Vector3 | undefined;
            if (defPos) {
              s.userData.labelOffsetY = s.position.y - defPos.y;
            }
          }
          this.dragLastWorld.copy(_dragHitWorld);

          if (this.isSoftwareGl) {
            this.controls.update();
            this.renderer.render(this.scene, this.camera);
          } else {
            this.requestRender();
          }
        }
      }
      return;
    }

    const now = performance.now();
    if (now - this.lastRaycastTime < 45) return;
    this.lastRaycastTime = now;

    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (this.captionDragEnabled && this.captionSprites.length > 0) {
      const capHits = this.raycaster.intersectObjects(this.captionSprites, false);
      if (capHits.length > 0) {
        const capSprite = capHits[0].object as THREE.Sprite;
        if (this.hoveredEntry) {
          this.setHoveredEntry(null);
          this.onHoverBar(null);
        }
        this.setHoveredCaptionSprite(capSprite);
        this.renderer.domElement.style.cursor = 'move';
        return;
      }
    }

    if (this.valueLabelSprites.length > 0) {
      const lblHits = this.raycaster.intersectObjects(this.valueLabelSprites, false);
      if (lblHits.length > 0) {
        const lblSprite = lblHits[0].object as THREE.Sprite;
        if (this.hoveredEntry) {
          this.setHoveredEntry(null);
          this.onHoverBar(null);
        }
        this.setHoveredCaptionSprite(lblSprite);
        this.renderer.domElement.style.cursor = this.labelDragEnabled ? 'move' : 'pointer';
        return;
      }
    }

    if (this.hoveredCaptionSprite) {
      this.setHoveredCaptionSprite(null);
    }

    const hits = this.raycaster.intersectObjects(this.interactables, false);

    if (hits.length > 0) {
      const hitMesh = hits[0].object as THREE.Mesh;
      const entry = hitMesh.userData.entry as AnimatedBarEntry | undefined;
      if (entry) {
        if (this.hoveredEntry !== entry) {
          this.setHoveredEntry(entry);
        }
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.onHoverBar(entry.meta, {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
        this.renderer.domElement.style.cursor = 'pointer';
        return;
      }
    }

    if (this.hoveredEntry) {
      this.setHoveredEntry(null);
      this.onHoverBar(null);
    }
    this.renderer.domElement.style.cursor = 'grab';
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.draggingValueLabel) {
      const drag = this.draggingValueLabel;
      this.draggingValueLabel = null;
      try {
        if (this.renderer.domElement.hasPointerCapture(drag.pointerId)) {
          this.renderer.domElement.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // Ignore synthetic pointer errors
      }
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = this.labelDragEnabled ? 'move' : 'pointer';

      if (!drag.moved) {
        this.justDraggedCaption = true;
        this.onSelectValueLabel?.(drag.key, drag.shiftKey);
      } else {
        const updates: Record<string, CaptionOffset3D> = {};
        for (const s of drag.targetSprites) {
          const k = s.userData.labelKey as string | undefined;
          const defPos = s.userData.defaultPos as THREE.Vector3 | undefined;
          if (!k || !defPos) continue;
          updates[k] = {
            x: Number((s.position.x - defPos.x).toFixed(3)),
            y: Number((s.position.y - defPos.y).toFixed(3)),
            z: Number((s.position.z - defPos.z).toFixed(3)),
          };
        }
        if (Object.keys(updates).length > 0) {
          this.onValueLabelOffsetsChange?.(updates);
        }
      }
      return;
    }

    if (!this.draggingCaption) return;
    const { sprite, kind, pointerId } = this.draggingCaption;
    this.draggingCaption = null;

    try {
      if (this.renderer.domElement.hasPointerCapture(pointerId)) {
        this.renderer.domElement.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore synthetic pointer errors
    }

    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = 'move';

    const defPos = sprite.userData.defaultPos as THREE.Vector3 | undefined;
    if (defPos) {
      const offset: CaptionOffset3D = {
        x: Number((sprite.position.x - defPos.x).toFixed(3)),
        y: Number((sprite.position.y - defPos.y).toFixed(3)),
        z: Number((sprite.position.z - defPos.z).toFixed(3)),
      };
      if (kind === 'horizontal') {
        this.horizontalCaptionOffset = offset;
      } else {
        this.verticalCaptionOffset = offset;
      }
      this.onCaptionOffsetChange?.(kind, offset);
    }
  };

  private handlePointerLeave = () => {
    if (this.hoveredCaptionSprite && !this.draggingCaption && !this.draggingValueLabel) {
      this.setHoveredCaptionSprite(null);
    }
    if (this.hoveredEntry) {
      this.setHoveredEntry(null);
      this.onHoverBar(null);
    }
  };

  private handleClick = (e: MouseEvent) => {
    if (this.justDraggedCaption) {
      this.justDraggedCaption = false;
      return;
    }
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactables, false);
    if (hits.length > 0) {
      const entry = (hits[0].object as THREE.Mesh).userData.entry as AnimatedBarEntry | undefined;
      if (entry) {
        const key = `${entry.meta.datasetId}:${entry.meta.category}:${entry.meta.seriesId}`;
        this.selectedKey = this.selectedKey === key ? null : key;
        this.refreshHighlights();
        this.onSelectBar(this.selectedKey ? entry.meta : null);
        this.requestRender();
        return;
      }
    }
    if (this.selectedKey !== null) {
      this.selectedKey = null;
      this.refreshHighlights();
      this.onSelectBar(null);
      this.requestRender();
    }
  };

  private setHoveredEntry(entry: AnimatedBarEntry | null) {
    this.hoveredEntry = entry;
    this.refreshHighlights();
    this.requestRender();
  }

  private refreshHighlights() {
    for (const item of this.animatedBars) {
      const key = `${item.meta.datasetId}:${item.meta.category}:${item.meta.seriesId}`;
      const isHovered = this.hoveredEntry === item;
      const isSelected = this.selectedKey === key;
      const mat = item.bodyMesh.material as THREE.MeshStandardMaterial;
      if (isSelected) {
        mat.emissive.copy(item.baseColor);
        mat.emissiveIntensity = 0.42;
      } else if (isHovered) {
        mat.emissive.copy(item.baseColor);
        mat.emissiveIntensity = 0.26;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }
  }

  private clearChartObjects() {
    while (this.chartRoot.children.length > 0) {
      this.chartRoot.remove(this.chartRoot.children[0]);
    }
    for (const obj of this.disposableObjects) {
      obj.dispose();
    }
    this.disposableObjects = [];
    this.animatedBars = [];
    this.interactables = [];
    this.captionSprites = [];
    this.valueLabelSprites = [];
    this.hoveredCaptionSprite = null;
    this.draggingCaption = null;
    this.draggingValueLabel = null;
    this.controls.enabled = true;
    this.hoveredEntry = null;
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposableObjects.push(res);
    return res;
  }

  public updateChart(config: ChartRenderConfig) {
    const prevIds = this.currentConfig?.datasets.map((d) => d.id).join('|') ?? '';
    const nextIds = config.datasets.map((d) => d.id).join('|');
    const prevCount = this.currentConfig?.datasets.length ?? 0;
    const prevGeometryStyle = this.currentConfig?.geometryStyle;
    const prevWidth = this.sceneWidth;
    const isInitialRender = this.currentConfig === null;
    if (prevIds && prevIds !== nextIds) {
      this.selectedKey = null;
    }
    this.currentConfig = config;
    this.applyStageTheme(config.stageTheme);
    this.clearChartObjects();

    const {
      datasets,
      visibleSeriesIds,
      geometryStyle,
      stageTheme,
      showValueLabels,
      horizontalCaption,
      verticalCaption,
      sizeScale,
      textColor,
      yMin,
      yMax,
      yStep,
    } = config;
    if (config.labelDragEnabled !== undefined) {
      this.labelDragEnabled = config.labelDragEnabled;
    }
    if (config.labelSizeScale !== undefined) {
      this.labelSizeScale = clampLabelScale(config.labelSizeScale);
    }
    if (config.selectedLabelKeys !== undefined) {
      this.selectedLabelKeys = new Set(config.selectedLabelKeys);
    }
    if (config.labelEdits !== undefined) {
      this.labelEdits = config.labelEdits;
    }
    if (!datasets.length) {
      this.requestRender();
      return;
    }

    const clampedScale = Math.min(1.45, Math.max(0.7, sizeScale || 1));
    const barWidthFactor = clampBarSizeScale(config.barSizeScale ?? 1);
    const shouldAnimateBars =
      !this.isSoftwareGl &&
      (isInitialRender || prevIds !== nextIds || prevGeometryStyle !== geometryStyle);
    this.chartRoot.scale.setScalar(clampedScale);

    const isStacked = geometryStyle === 'stacked' || geometryStyle === 'rings';
    const isRef3d = geometryStyle === 'ref3d';
    const isRefBar3d = geometryStyle === 'refbar3d';
    const isBarMean3d = geometryStyle === 'barmean3d';
    const scale = resolveAxisScale(
      datasets,
      visibleSeriesIds,
      isStacked ? 'stacked' : isRef3d || isRefBar3d ? 'zoomed' : 'nice',
      { yMin, yMax, yStep },
    );
    const maxAnisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const highResTextures = !this.isSoftwareGl;

    const rawActiveSeries = datasets[0].series.filter((s) =>
      visibleSeriesIds.size === 0 ? true : visibleSeriesIds.has(s.id),
    );
    const baseSeries = rawActiveSeries.length > 0 ? rawActiveSeries : datasets[0].series;
    const seriesToRender = isBarMean3d ? baseSeries.slice(0, 1) : baseSeries;

    const isCompare = datasets.length > 1;
    const totalCategories = datasets.reduce((sum, d) => sum + d.categories.length, 0) + (isCompare ? 1 : 0);
    const colSpacing =
      totalCategories > 10 ? Math.max(0.86, Math.min(1.72, 17.6 / totalCategories)) : 1.72;
    const rowSpacing = isRef3d ? 0.95 : isRefBar3d || isBarMean3d ? 1.45 : 1.76;
    const barFootprintScale = Math.min(1, colSpacing / 1.42);

    this.sceneWidth = Math.max(7.2, totalCategories * colSpacing + 1.8);
    this.sceneDepth = isStacked || isBarMean3d
      ? 3.6
      : Math.max(4.4, seriesToRender.length * rowSpacing + 1.6);
    this.maxHeight = 4.6;

    // 1. Build multi-part architectural plinth stage
    const plinthShape = createRoundedRectShape(this.sceneWidth + 0.9, this.sceneDepth + 0.9, 0.35);
    const plinthGeo = this.track(
      new THREE.ExtrudeGeometry(plinthShape, {
        depth: 0.32,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 2,
      }),
    );
    plinthGeo.rotateX(Math.PI / 2);

    const plinthMat = this.track(
      new THREE.MeshStandardMaterial({
        color: stageTheme === 'daylight' ? '#e2e8f0' : '#1e293b',
        roughness: 0.62,
        metalness: 0.12,
      }),
    );
    const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
    plinthMesh.position.y = -0.02;
    plinthMesh.receiveShadow = true;
    this.chartRoot.add(plinthMesh);

    // Anodized perimeter collar trim
    const trimShape = createRoundedRectShape(this.sceneWidth + 0.98, this.sceneDepth + 0.98, 0.38);
    const holePath = createRoundedRectShape(this.sceneWidth + 0.78, this.sceneDepth + 0.78, 0.3);
    trimShape.holes.push(holePath);
    const trimGeo = this.track(
      new THREE.ExtrudeGeometry(trimShape, {
        depth: 0.09,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 1,
      }),
    );
    trimGeo.rotateX(Math.PI / 2);
    const trimMat = this.track(
      new THREE.MeshStandardMaterial({
        color: stageTheme === 'daylight' ? '#64748b' : '#475569',
        roughness: 0.24,
        metalness: 0.82,
      }),
    );
    const trimMesh = new THREE.Mesh(trimGeo, trimMat);
    trimMesh.position.y = 0.015;
    this.chartRoot.add(trimMesh);

    // Calibrated coordinate floor plate (offset +0.02 above base with polygonOffset)
    const floorTex = this.track(
      createFloorGridTexture(
        totalCategories,
        isStacked || isBarMean3d ? 1 : seriesToRender.length,
        stageTheme,
        maxAnisotropy,
        highResTextures,
      ),
    );
    const floorGeo = this.track(new THREE.PlaneGeometry(this.sceneWidth, this.sceneDepth));
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = this.track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = 0.004;
    floorMesh.receiveShadow = true;
    this.chartRoot.add(floorMesh);

    // Soft radial contact shadow beneath plinth
    const shadowTex = this.track(createContactShadowTexture());
    const contactGeo = this.track(new THREE.PlaneGeometry(this.sceneWidth + 5.5, this.sceneDepth + 5.5));
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = this.track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: stageTheme === 'daylight' ? 0.55 : 0.75,
      }),
    );
    const contactMesh = new THREE.Mesh(contactGeo, contactMat);
    contactMesh.position.y = -0.42;
    this.chartRoot.add(contactMesh);

    // 2. Reference back calibration wall
    const unit = datasets[0].unit;
    const backTex = this.track(
      createBackWallTexture(
        scale.ticks,
        scale.step,
        unit,
        stageTheme,
        maxAnisotropy,
        highResTextures,
      ),
    );
    const backWallGeo = this.track(new THREE.PlaneGeometry(this.sceneWidth, this.maxHeight + 0.5));
    const backWallMat = this.track(
      new THREE.MeshStandardMaterial({
        map: backTex,
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.05,
        transparent: true,
        opacity: 0.94,
      }),
    );
    const backWall = new THREE.Mesh(backWallGeo, backWallMat);
    backWall.position.set(0, (this.maxHeight + 0.5) / 2, -this.sceneDepth / 2);
    this.chartRoot.add(backWall);

    // Back wall architectural frame rail
    const railGeo = this.track(new THREE.BoxGeometry(this.sceneWidth + 0.16, 0.08, 0.1));
    const railMesh = new THREE.Mesh(railGeo, trimMat);
    railMesh.position.set(0, this.maxHeight + 0.54, -this.sceneDepth / 2);
    this.chartRoot.add(railMesh);

    const defaultTextColor = stageTheme === 'daylight' ? '#0f172a' : '#f1f5f9';
    const labelTextColor = textColor && textColor.trim() ? textColor.trim() : defaultTextColor;
    const labelBg = stageTheme === 'daylight' ? 'rgba(255,255,255,0.92)' : 'rgba(15,23,42,0.88)';
    const labelBorder = stageTheme === 'daylight' ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.22)';

    const spriteOversample = highResTextures ? 3 : 1.5;

    if (config.captionDragEnabled !== undefined) {
      this.captionDragEnabled = config.captionDragEnabled;
    }
    if (config.horizontalCaptionOffset) {
      this.horizontalCaptionOffset = config.horizontalCaptionOffset;
    }
    if (config.verticalCaptionOffset) {
      this.verticalCaptionOffset = config.verticalCaptionOffset;
    }

    // Vertical Y-axis caption along left edge of calibration wall
    if (verticalCaption.trim()) {
      const vText = verticalCaption.trim();
      const vCapSprite = createTextSprite(vText, {
        fontSize: 22,
        color: labelTextColor,
        bgColor: labelBg,
        borderColor: labelBorder,
        scale: vText.length > 26 ? 0.34 : 0.42,
        maxAnisotropy,
        oversample: spriteOversample,
      });
      this.track(vCapSprite.material);
      if (vCapSprite.material.map) this.track(vCapSprite.material.map);
      const defaultVPos = new THREE.Vector3(
        -this.sceneWidth / 2 - (vText.length > 26 ? 3.2 : 2.6),
        (this.maxHeight + 0.5) * 0.62,
        -this.sceneDepth / 2 + 0.15,
      );
      vCapSprite.position.copy(defaultVPos).add(
        new THREE.Vector3(
          this.verticalCaptionOffset.x,
          this.verticalCaptionOffset.y,
          this.verticalCaptionOffset.z,
        ),
      );
      vCapSprite.userData.captionKind = 'vertical';
      vCapSprite.userData.defaultPos = defaultVPos;
      vCapSprite.userData.baseScale = vCapSprite.scale.clone();
      this.captionSprites.push(vCapSprite);
      this.chartRoot.add(vCapSprite);
    }

    // Horizontal X-axis caption centered in front of category labels
    if (horizontalCaption.trim()) {
      const hCapSprite = createTextSprite(horizontalCaption.trim(), {
        fontSize: 22,
        color: labelTextColor,
        bgColor: labelBg,
        borderColor: labelBorder,
        scale: 0.42,
        maxAnisotropy,
        oversample: spriteOversample,
      });
      this.track(hCapSprite.material);
      if (hCapSprite.material.map) this.track(hCapSprite.material.map);
      const defaultHPos = new THREE.Vector3(0, 0.22, this.sceneDepth / 2 + 1.85);
      hCapSprite.position.copy(defaultHPos).add(
        new THREE.Vector3(
          this.horizontalCaptionOffset.x,
          this.horizontalCaptionOffset.y,
          this.horizontalCaptionOffset.z,
        ),
      );
      hCapSprite.userData.captionKind = 'horizontal';
      hCapSprite.userData.defaultPos = defaultHPos;
      hCapSprite.userData.baseScale = hCapSprite.scale.clone();
      this.captionSprites.push(hCapSprite);
      this.chartRoot.add(hCapSprite);
    }

    // 3. Plot datasets
    const startX = -((totalCategories - 1) * colSpacing) / 2;
    const startZ = -((seriesToRender.length - 1) * rowSpacing) / 2;
    let cursorCol = 0;

    // Shared geometries for columns / pedestals
    const padGeo = this.track(new THREE.BoxGeometry(0.92, 0.06, 0.92));
    const padMat = this.track(
      new THREE.MeshStandardMaterial({
        color: stageTheme === 'daylight' ? '#cbd5e1' : '#334155',
        roughness: 0.5,
        metalness: 0.4,
      }),
    );

    const colShape = createRoundedRectShape(0.76, 0.76, 0.12);
    const unitColGeo = this.track(
      new THREE.ExtrudeGeometry(colShape, {
        depth: 1,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 3,
      }),
    );
    unitColGeo.rotateX(-Math.PI / 2);

    const unitCylGeo = this.track(new THREE.CylinderGeometry(0.39, 0.42, 1, 48));
    unitCylGeo.translate(0, 0.5, 0);

    const unitRingGeo = this.track(new THREE.CylinderGeometry(0.48, 0.48, 1, 48));
    unitRingGeo.translate(0, 0.5, 0);

    const unitConeGeo = this.track(new THREE.CylinderGeometry(0.11, 0.44, 1, 40));
    unitConeGeo.translate(0, 0.5, 0);

    const unitPyrGeo = this.track(new THREE.CylinderGeometry(0.05, 0.49, 1, 4));
    unitPyrGeo.rotateY(Math.PI / 4);
    unitPyrGeo.translate(0, 0.5, 0);

    const capBoxGeo = this.track(new THREE.BoxGeometry(0.72, 0.045, 0.72));
    const capCylGeo = this.track(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 48));
    const capRingGeo = this.track(new THREE.CylinderGeometry(0.49, 0.49, 0.045, 48));
    const capConeGeo = this.track(new THREE.SphereGeometry(0.14, 24, 18));
    const stemGeo = this.track(new THREE.CylinderGeometry(0.08, 0.1, 1, 24));
    stemGeo.translate(0, 0.5, 0);
    const thinStemGeo = this.track(new THREE.CylinderGeometry(0.028, 0.028, 1, 16));
    thinStemGeo.translate(0, 0.5, 0);
    const nodeGeo = this.track(new THREE.SphereGeometry(0.26, 32, 24));
    const smallNodeGeo = this.track(new THREE.SphereGeometry(0.18, 28, 20));
    const capMat = this.track(
      new THREE.MeshStandardMaterial({
        color: stageTheme === 'daylight' ? '#f8fafc' : '#e2e8f0',
        roughness: 0.22,
        metalness: 0.85,
      }),
    );
    const hitBoxGeo = this.track(new THREE.BoxGeometry(0.95, 1, 0.95));
    hitBoxGeo.translate(0, 0.5, 0);
    const hitMat = this.track(new THREE.MeshBasicMaterial({ visible: false }));

    // Z-axis Series Labels on right side of plinth (skip Z lanes in single-lane stacked mode)
    if (!isStacked) {
      seriesToRender.forEach((series, sIdx) => {
        const z = startZ + sIdx * rowSpacing;
        const sprite = createTextSprite(series.label, {
          fontSize: 24,
          color: labelTextColor,
          bgColor: labelBg,
          borderColor: series.color,
          scale: 0.46,
          maxAnisotropy,
        });
        this.track(sprite.material);
        if (sprite.material.map) this.track(sprite.material.map);
        sprite.position.set(this.sceneWidth / 2 + 0.95, 0.25, z);
        this.chartRoot.add(sprite);
      });
    }

    datasets.forEach((ds, dsIdx) => {
      if (dsIdx > 0) {
        // Divider bar between compared sites
        const divX = startX + cursorCol * colSpacing;
        const divGeo = this.track(new THREE.BoxGeometry(0.06, 0.06, this.sceneDepth - 0.3));
        const divMesh = new THREE.Mesh(divGeo, trimMat);
        divMesh.position.set(divX, 0.03, 0);
        this.chartRoot.add(divMesh);
        cursorCol += 1;
      }

      if (isCompare) {
        const siteCenterX = startX + (cursorCol + (ds.categories.length - 1) / 2) * colSpacing;
        const siteBanner = createTextSprite(`${ds.siteName.split(',')[0]} (${ds.capacity})`, {
          fontSize: 26,
          color: labelTextColor,
          bgColor: labelBg,
          borderColor: labelBorder,
          scale: 0.56,
          maxAnisotropy,
        });
        this.track(siteBanner.material);
        if (siteBanner.material.map) this.track(siteBanner.material.map);
        siteBanner.position.set(siteCenterX, this.maxHeight + 0.95, -this.sceneDepth / 2 + 0.2);
        this.chartRoot.add(siteBanner);
      }

      const dsColStart = cursorCol;

      // X-axis category labels along front edge
      const labelStep = ds.categories.length > 14 ? 2 : 1;
      ds.categories.forEach((cat, cIdx) => {
        if (labelStep > 1 && cIdx % labelStep !== 0 && cIdx !== ds.categories.length - 1) {
          return;
        }
        const x = startX + (dsColStart + cIdx) * colSpacing;
        const xSprite = createTextSprite(cat, {
          fontSize: 24,
          color: labelTextColor,
          bgColor: labelBg,
          borderColor: labelBorder,
          scale: totalCategories > 10 ? 0.36 : 0.46,
          maxAnisotropy,
        });
        this.track(xSprite.material);
        if (xSprite.material.map) this.track(xSprite.material.map);
        xSprite.position.set(x, 0.24, this.sceneDepth / 2 + 0.72);
        this.chartRoot.add(xSprite);
      });

      // Render Ribbon geometry if in 'ribbons' mode
      if (geometryStyle === 'ribbons') {
        seriesToRender.forEach((series, sIdx) => {
          const matchingSeries = ds.series.find((s) => s.id === series.id) ?? ds.series[sIdx];
          if (!matchingSeries || ds.categories.length < 2) return;

          const z = startZ + sIdx * rowSpacing;
          const pts: THREE.Vector3[] = [];
          ds.categories.forEach((_, cIdx) => {
            const x = startX + (dsColStart + cIdx) * colSpacing;
            const val = matchingSeries.values[cIdx] ?? 0;
            const norm = Math.max(
              0.015,
              Math.min(1, (val - scale.min) / Math.max(0.0001, scale.max - scale.min)),
            );
            const h = Math.max(0.08, norm * this.maxHeight);
            pts.push(new THREE.Vector3(x, h, 0));
          });

          const ribbonShape = new THREE.Shape();
          ribbonShape.moveTo(pts[0].x, 0.02);
          pts.forEach((p) => ribbonShape.lineTo(p.x, p.y));
          ribbonShape.lineTo(pts[pts.length - 1].x, 0.02);
          ribbonShape.closePath();

          const ribbonGeo = this.track(
            new THREE.ExtrudeGeometry(ribbonShape, {
              depth: 0.42 * barWidthFactor,
              bevelEnabled: true,
              bevelThickness: 0.04,
              bevelSize: 0.03,
              bevelSegments: 2,
            }),
          );
          ribbonGeo.translate(0, 0, -0.21 * barWidthFactor);

          const ribbonMat = this.track(
            new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(matchingSeries.color),
              roughness: 0.24,
              metalness: 0.14,
              clearcoat: 0.65,
              clearcoatRoughness: 0.2,
              transparent: true,
              opacity: 0.9,
            }),
          );

          const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
          ribbonMesh.position.z = z;
          ribbonMesh.castShadow = !this.isSoftwareGl;
          ribbonMesh.receiveShadow = true;
          this.chartRoot.add(ribbonMesh);
        });
      }

      // Render 3D Tubes for tubes, ref3d, or any individual series overridden to renderType === 'line'
      if (!isStacked) {
        seriesToRender.forEach((series, sIdx) => {
          const matchingSeries = ds.series.find((s) => s.id === series.id) ?? ds.series[sIdx];
          if (!matchingSeries || ds.categories.length < 2) return;

          const overrideType = matchingSeries.renderType ?? 'auto';
          const isLineSeries =
            overrideType === 'line' ||
            (overrideType === 'auto' && (geometryStyle === 'tubes' || geometryStyle === 'ref3d'));
          if (!isLineSeries) return;

          const z = startZ + sIdx * rowSpacing;
          const isPrimary = sIdx === 0;
          const pts: THREE.Vector3[] = [];
          ds.categories.forEach((_, cIdx) => {
            const x = startX + (dsColStart + cIdx) * colSpacing;
            const val = matchingSeries.values[cIdx] ?? 0;
            const norm = Math.max(
              0.015,
              Math.min(1, (val - scale.min) / Math.max(0.0001, scale.max - scale.min)),
            );
            const h = Math.max(0.14, norm * this.maxHeight);
            pts.push(new THREE.Vector3(x, h + 0.06, z));
          });

          const tubeMat = this.track(
            new THREE.MeshStandardMaterial({
              color: new THREE.Color(matchingSeries.color),
              roughness: 0.22,
              metalness: 0.24,
            }),
          );

          const effectiveLineStyle =
            matchingSeries.lineStyle ?? (geometryStyle === 'ref3d' && !isPrimary ? 'dashed' : 'solid');

          if (effectiveLineStyle === 'dashed' || effectiveLineStyle === 'dotted') {
            const isDot = effectiveLineStyle === 'dotted';
            for (let i = 0; i < pts.length - 1; i++) {
              const pA = pts[i];
              const pB = pts[i + 1];
              const segVec = new THREE.Vector3().subVectors(pB, pA);
              const segLen = segVec.length();
              const dashCount = Math.max(isDot ? 5 : 3, Math.floor(segLen / (isDot ? 0.24 : 0.36)));
              for (let d = 0; d < dashCount; d++) {
                if (d % 2 === 1) continue;
                const t0 = d / dashCount;
                const t1 = Math.min(1, (d + (isDot ? 0.42 : 0.72)) / dashCount);
                const dStart = new THREE.Vector3().lerpVectors(pA, pB, t0);
                const dEnd = new THREE.Vector3().lerpVectors(pA, pB, t1);
                const dashCurve = new THREE.LineCurve3(dStart, dEnd);
                const dashGeo = this.track(
                  new THREE.TubeGeometry(dashCurve, 2, isDot ? 0.048 : 0.058, 10, false),
                );
                const dashMesh = new THREE.Mesh(dashGeo, tubeMat);
                this.chartRoot.add(dashMesh);
              }
            }
          } else {
            const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.15);
            const radius = geometryStyle === 'ref3d' ? 0.11 : 0.095;
            const tubeGeo = this.track(
              new THREE.TubeGeometry(curve, Math.max(18, pts.length * 10), radius, 14, false),
            );
            const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
            tubeMesh.castShadow = !this.isSoftwareGl;
            this.chartRoot.add(tubeMesh);
          }
        });
      }

      // Render data nodes / columns / cylinders / cones / lollipops / pyramids / rings / tubes / ref3d / refbar3d / stacked
      const baselineSeries = ds.series[1]; // P75 or first comparison series

      ds.categories.forEach((cat, cIdx) => {
        const x = startX + (dsColStart + cIdx) * colSpacing;
        let runningStackY = 0.05;
        let runningTotalVal = 0;

        seriesToRender.forEach((seriesTemplate, sIdx) => {
          const series = ds.series.find((s) => s.id === seriesTemplate.id) ?? ds.series[sIdx];
          if (!series) return;

          const val = series.values[cIdx] ?? 0;
          const norm = Math.max(
            0.015,
            Math.min(1, (val - scale.min) / Math.max(0.0001, scale.max - scale.min)),
          );
          const targetHeight = Math.max(0.08, norm * this.maxHeight);
          const z = isStacked ? 0 : startZ + sIdx * rowSpacing;
          const baseY = isStacked ? runningStackY : 0.05;
          runningTotalVal += val;
          if (isStacked) {
            runningStackY += targetHeight + 0.03;
          }

          const effectiveType =
            !isStacked && series.renderType && series.renderType !== 'auto'
              ? series.renderType
              : geometryStyle === 'tubes' || geometryStyle === 'ref3d'
                ? 'line'
                : geometryStyle === 'cylinders'
                  ? 'cylinder'
                  : geometryStyle === 'cones'
                    ? 'cone'
                    : geometryStyle === 'pyramids'
                      ? 'pyramid'
                      : geometryStyle === 'lollipops' || geometryStyle === 'ribbons'
                        ? 'lollipop'
                        : geometryStyle === 'rings'
                          ? 'rings'
                          : 'bar';

          const barGroup = new THREE.Group();
          barGroup.position.set(x, 0.01, z);
          const effectiveFootprint = barFootprintScale * barWidthFactor;
          if (Math.abs(effectiveFootprint - 1) > 0.01) {
            barGroup.scale.set(effectiveFootprint, 1, effectiveFootprint);
          }

          // Base collar pad (for solid grounded models except sleek zoomed/mean bars)
          if ((!isStacked || sIdx === 0) && effectiveType !== 'line' && !isRefBar3d && !isBarMean3d) {
            const padMesh = new THREE.Mesh(padGeo, padMat);
            padMesh.position.y = 0.03;
            padMesh.receiveShadow = true;
            barGroup.add(padMesh);
          }

          const displayHex =
            isRefBar3d && sIdx === 0 && series.color.toUpperCase() === '#0284C7'
              ? '#6DA2D8'
              : isBarMean3d && sIdx === 0 && series.color.toUpperCase() === '#0284C7'
                ? '#4472C4'
                : series.color;
          const baseColor = new THREE.Color(displayHex);
          const bodyMat = this.track(
            new THREE.MeshStandardMaterial({
              color: baseColor,
              roughness:
                isRefBar3d || isBarMean3d
                  ? 0.42
                  : effectiveType === 'cylinder' ||
                      effectiveType === 'lollipop' ||
                      effectiveType === 'rings'
                    ? 0.22
                    : 0.26,
              metalness:
                isRefBar3d || isBarMean3d
                  ? 0.06
                  : effectiveType === 'cylinder' ||
                      effectiveType === 'lollipop' ||
                      effectiveType === 'rings'
                    ? 0.26
                    : 0.18,
            }),
          );

          let bodyMesh: THREE.Mesh;
          let capMesh: THREE.Mesh | undefined;

          if (effectiveType === 'line') {
            bodyMesh = new THREE.Mesh(thinStemGeo, padMat);
            capMesh = new THREE.Mesh(
              geometryStyle === 'ref3d' && sIdx === 0 ? nodeGeo : smallNodeGeo,
              bodyMat,
            );
            if (geometryStyle === 'ref3d' && sIdx > 0) {
              bodyMesh.visible = false;
              capMesh.scale.setScalar(0.62);
            }
          } else if (effectiveType === 'lollipop') {
            bodyMesh = new THREE.Mesh(stemGeo, bodyMat);
            capMesh = new THREE.Mesh(
              nodeGeo,
              geometryStyle === 'ribbons' ? capMat : bodyMat,
            );
          } else if (effectiveType === 'cylinder') {
            bodyMesh = new THREE.Mesh(unitCylGeo, bodyMat);
            capMesh = new THREE.Mesh(capCylGeo, capMat);
          } else if (effectiveType === 'rings') {
            bodyMesh = new THREE.Mesh(unitRingGeo, bodyMat);
            capMesh = new THREE.Mesh(capRingGeo, capMat);
          } else if (effectiveType === 'cone') {
            bodyMesh = new THREE.Mesh(unitConeGeo, bodyMat);
            capMesh = new THREE.Mesh(capConeGeo, capMat);
          } else if (effectiveType === 'pyramid') {
            bodyMesh = new THREE.Mesh(unitPyrGeo, bodyMat);
            capMesh = new THREE.Mesh(capConeGeo, capMat);
          } else {
            bodyMesh = new THREE.Mesh(unitColGeo, bodyMat);
            capMesh = isRefBar3d || isBarMean3d ? undefined : new THREE.Mesh(capBoxGeo, capMat);
          }

          bodyMesh.position.y = baseY;
          bodyMesh.castShadow = !this.isSoftwareGl;
          bodyMesh.receiveShadow = true;
          const initialHeight =
            !shouldAnimateBars || isStacked || effectiveType === 'line'
              ? targetHeight
              : 0.06;
          bodyMesh.scale.y = initialHeight;
          barGroup.add(bodyMesh);

          if (capMesh) {
            capMesh.position.y = baseY + initialHeight;
            capMesh.castShadow = !this.isSoftwareGl;
            barGroup.add(capMesh);
          }

          // Value label sprite above bar (attached to chartRoot so bar width scaling never distorts text)
          let labelSprite: THREE.Sprite | undefined;
          const shouldRenderLabel =
            showValueLabels &&
            (isRefBar3d && ds.categories.length > 10
              ? false
              : isStacked
                ? sIdx === seriesToRender.length - 1
                : isRef3d
                  ? sIdx === 0
                  : true);
          if (shouldRenderLabel) {
            const displayNum = isStacked ? runningTotalVal : val;
            const formatted =
              Math.abs(displayNum) >= 100
                ? displayNum.toFixed(1)
                : isRef3d && ds.unit === '%'
                  ? `${displayNum.toFixed(1)}%`
                  : displayNum.toFixed(2);
            const labelKey = makeValueLabelKey(
              ds.id,
              cat,
              isStacked ? '__stack_total__' : series.id,
            );
            const labelEdit = this.labelEdits[labelKey];
            const displayText = labelEdit?.text?.trim() ? labelEdit.text.trim() : formatted;
            const effLabelScale = clampLabelScale(this.labelSizeScale * (labelEdit?.sizeScale ?? 1));
            const isLabelSelected = this.selectedLabelKeys.has(labelKey);

            labelSprite = createTextSprite(displayText, {
              fontSize: 22,
              color: labelTextColor,
              bgColor: labelBg,
              borderColor: isStacked ? labelBorder : displayHex,
              scale: (totalCategories > 10 ? 0.3 : 0.36) * effLabelScale,
              maxAnisotropy,
              oversample: spriteOversample,
              selected: isLabelSelected,
            });
            this.track(labelSprite.material);
            if (labelSprite.material.map) this.track(labelSprite.material.map);
            const baseClearance = isStacked ? 0.48 : 0.38;
            const defaultLabelPos = new THREE.Vector3(x, baseY + initialHeight + baseClearance, z);
            const off3 = labelEdit?.offset3D;
            labelSprite.position
              .copy(defaultLabelPos)
              .add(new THREE.Vector3(off3?.x ?? 0, off3?.y ?? 0, off3?.z ?? 0));
            labelSprite.userData.labelKey = labelKey;
            labelSprite.userData.defaultPos = new THREE.Vector3(
              x,
              baseY + targetHeight + baseClearance,
              z,
            );
            labelSprite.userData.baseClearance = baseClearance;
            labelSprite.userData.labelOffsetY = off3?.y ?? 0;
            labelSprite.userData.baseScale = labelSprite.scale.clone();
            this.valueLabelSprites.push(labelSprite);
            this.chartRoot.add(labelSprite);
          }

          // Raycast hit proxy
          const hitMesh = new THREE.Mesh(hitBoxGeo, hitMat);
          hitMesh.position.y = baseY;
          hitMesh.scale.y = targetHeight + 0.1;
          barGroup.add(hitMesh);

          const baseVal = baselineSeries?.values[cIdx];
          const deltaVsBaselinePct =
            baselineSeries &&
            series.id !== baselineSeries.id &&
            Number.isFinite(baseVal) &&
            baseVal !== 0
              ? ((val - baseVal) / baseVal) * 100
              : null;

          const meta: HoveredBarInfo = {
            datasetId: ds.id,
            siteName: ds.siteName,
            category: cat,
            seriesId: series.id,
            seriesLabel: series.label,
            seriesColor: displayHex,
            value: val,
            unit: ds.unit,
            deltaVsBaselinePct,
            baselineLabel:
              baselineSeries && series.id !== baselineSeries.id ? baselineSeries.label : null,
          };

          const entry: AnimatedBarEntry = {
            group: barGroup,
            bodyMesh,
            capMesh,
            labelSprite,
            hitMesh,
            baseY,
            targetHeight,
            currentHeight: initialHeight,
            baseColor,
            meta,
          };
          hitMesh.userData.entry = entry;

          this.animatedBars.push(entry);
          this.interactables.push(hitMesh);
          this.chartRoot.add(barGroup);
        });
      });

      // Render continuous 3D horizontal orange Mean beam in 'barmean3d'
      if (isBarMean3d && ds.categories.length > 0 && seriesToRender[0]) {
        const primarySeries = ds.series.find((s) => s.id === seriesToRender[0].id) ?? ds.series[0];
        const explicitMeanSeries =
          baseSeries.length > 1 && /mean|avg|average/i.test(baseSeries[1].label)
            ? baseSeries[1]
            : null;
        const meanVal = explicitMeanSeries
          ? computeSeriesMean(explicitMeanSeries.values.slice(0, ds.categories.length))
          : computeSeriesMean((primarySeries?.values ?? []).slice(0, ds.categories.length));

        if (meanVal !== null) {
          const normMean = Math.max(
            0.015,
            Math.min(1, (meanVal - scale.min) / Math.max(0.0001, scale.max - scale.min)),
          );
          const meanY = 0.05 + Math.max(0.08, normMean * this.maxHeight);
          const beamStartX = startX + dsColStart * colSpacing - colSpacing * 0.25;
          const beamEndX =
            startX + (dsColStart + ds.categories.length - 1) * colSpacing + colSpacing * 0.25;
          const beamZ = startZ + 0.46;
          const beamCurve = new THREE.LineCurve3(
            new THREE.Vector3(beamStartX, meanY, beamZ),
            new THREE.Vector3(beamEndX, meanY, beamZ),
          );
          const beamGeo = this.track(new THREE.TubeGeometry(beamCurve, 12, 0.085, 20, false));
          const beamMat = this.track(
            new THREE.MeshStandardMaterial({
              color: new THREE.Color('#ED7D31'),
              roughness: 0.24,
              metalness: 0.14,
              emissive: new THREE.Color('#ED7D31'),
              emissiveIntensity: 0.12,
            }),
          );
          const beamMesh = new THREE.Mesh(beamGeo, beamMat);
          beamMesh.castShadow = !this.isSoftwareGl;
          this.chartRoot.add(beamMesh);

          const meanLabel = `Mean: ${meanVal.toFixed(2)}${ds.unit ? ` ${ds.unit}` : ''}`;
          const meanSprite = createTextSprite(meanLabel, {
            fontSize: 22,
            color: '#ffffff',
            bgColor: '#ED7D31',
            borderColor: '#ffffff',
            scale: 0.36,
            maxAnisotropy,
          });
          this.track(meanSprite.material);
          if (meanSprite.material.map) this.track(meanSprite.material.map);
          meanSprite.position.set(beamEndX + 1.05, meanY + 0.12, beamZ);
          this.chartRoot.add(meanSprite);
        }
      }

      cursorCol += ds.categories.length;
    });

    this.refreshHighlights();
    this.isAnimatingHeights = shouldAnimateBars;
    const widthChanged = Math.abs(prevWidth - this.sceneWidth) > 2;
    if (
      isInitialRender ||
      widthChanged ||
      (prevCount !== 0 && prevCount !== datasets.length) ||
      (prevIds !== '' && prevIds !== nextIds)
    ) {
      this.setCameraPreset('isometric', isInitialRender || this.isSoftwareGl);
    } else if (this.isSoftwareGl) {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    } else {
      this.requestRender();
    }
  }

  public applyStageTheme(theme: StageTheme) {
    const bgHex = theme === 'daylight' ? '#eef2f7' : '#0b1120';
    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, 42, 120);
    if (theme === 'daylight') {
      this.hemiLight.color.set('#e0f2fe');
      this.hemiLight.groundColor.set('#94a3b8');
      this.hemiLight.intensity = 0.88;
      this.keyLight.intensity = 2.0;
    } else {
      this.hemiLight.color.set('#7dd3fc');
      this.hemiLight.groundColor.set('#1e293b');
      this.hemiLight.intensity = 0.95;
      this.keyLight.intensity = 2.1;
    }
  }

  public setCameraPreset(preset: CameraPreset, immediate = false) {
    const dist = Math.max(12.4, this.sceneWidth * 1.16);
    _targetControlsLook.set(0, 0.75, 0.7);

    switch (preset) {
      case 'front':
        _targetCamPos.set(0, Math.max(3.8, dist * 0.28), dist * 1.16);
        break;
      case 'side':
        _targetCamPos.set(dist * 1.18, Math.max(4.4, dist * 0.34), 0.2);
        break;
      case 'top':
        _targetCamPos.set(0, dist * 1.38, 3.6);
        break;
      case 'isometric':
      default:
        _targetCamPos.set(dist * 0.78, Math.max(9.6, dist * 0.56), dist * 0.98);
        break;
    }

    if (this.isSoftwareGl || immediate) {
      this.camera.position.copy(_targetCamPos);
      this.controls.target.copy(_targetControlsLook);
      this.controls.update();
      if (this.isSoftwareGl) {
        this.renderer.render(this.scene, this.camera);
      } else {
        this.requestRender();
      }
    } else {
      this.isAnimatingCamera = true;
      this.requestRender();
    }
  }

  public exportSnapshotDataUrl(): string {
    const prevSize = this.renderer.getSize(new THREE.Vector2());
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevAspect = this.camera.aspect;

    try {
      const targetW = 3840;
      const targetH = 2160;
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(targetW, targetH, false);
      this.camera.aspect = targetW / targetH;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.renderer.setPixelRatio(prevPixelRatio);
      this.renderer.setSize(prevSize.x, prevSize.y, false);
      this.camera.aspect = prevAspect;
      this.camera.updateProjectionMatrix();
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getFormattedSummary(): string {
    if (!this.currentConfig?.datasets.length) return '';
    return this.currentConfig.datasets
      .map((d) => `${d.siteName} (${formatMetricValue(d.series[0]?.values.at(-1) ?? 0, d.unit)})`)
      .join(' | ');
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  public requestRender() {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      if (this.disposed) return;
      this.renderDirty = false;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickTime) / 1000));
      this.lastTickTime = now;

      let needsMoreFrames = false;

      if (this.isAnimatingHeights) {
        let allSettled = true;
        for (const bar of this.animatedBars) {
          if (Math.abs(bar.currentHeight - bar.targetHeight) > 0.003) {
            bar.currentHeight = THREE.MathUtils.damp(bar.currentHeight, bar.targetHeight, 9, dt);
            bar.bodyMesh.scale.y = bar.currentHeight;
            if (bar.capMesh) bar.capMesh.position.y = bar.baseY + bar.currentHeight;
            if (bar.labelSprite) {
              const clearance = (bar.labelSprite.userData.baseClearance as number | undefined) ?? 0.38;
              const offY = (bar.labelSprite.userData.labelOffsetY as number | undefined) ?? 0;
              bar.labelSprite.position.y = bar.baseY + bar.currentHeight + clearance + offY;
            }
            allSettled = false;
          } else if (bar.currentHeight !== bar.targetHeight) {
            bar.currentHeight = bar.targetHeight;
            bar.bodyMesh.scale.y = bar.targetHeight;
            if (bar.capMesh) bar.capMesh.position.y = bar.baseY + bar.targetHeight;
            if (bar.labelSprite) {
              const clearance = (bar.labelSprite.userData.baseClearance as number | undefined) ?? 0.38;
              const offY = (bar.labelSprite.userData.labelOffsetY as number | undefined) ?? 0;
              bar.labelSprite.position.y = bar.baseY + bar.targetHeight + clearance + offY;
            }
          }
        }
        if (allSettled) this.isAnimatingHeights = false;
        else needsMoreFrames = true;
      }

      if (this.isAnimatingCamera) {
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, 7, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, 7, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, 7, dt);

        this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, _targetControlsLook.x, 7, dt);
        this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, _targetControlsLook.y, 7, dt);
        this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, _targetControlsLook.z, 7, dt);

        if (
          _vec3.copy(this.camera.position).distanceTo(_targetCamPos) < 0.03 &&
          this.controls.target.distanceTo(_targetControlsLook) < 0.02
        ) {
          this.camera.position.copy(_targetCamPos);
          this.controls.target.copy(_targetControlsLook);
          this.isAnimatingCamera = false;
        } else {
          needsMoreFrames = true;
        }
      }

      this.controls.update();
      this.renderer.render(this.scene, this.camera);

      const done = () => {
        this.renderBusy = false;
        if (!this.disposed && (this.renderDirty || needsMoreFrames)) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  public updateCaptionPlacement(config: {
    captionDragEnabled: boolean;
    horizontalCaptionOffset?: CaptionOffset3D;
    verticalCaptionOffset?: CaptionOffset3D;
  }) {
    this.captionDragEnabled = config.captionDragEnabled;
    if (config.horizontalCaptionOffset) {
      this.horizontalCaptionOffset = config.horizontalCaptionOffset;
    }
    if (config.verticalCaptionOffset) {
      this.verticalCaptionOffset = config.verticalCaptionOffset;
    }

    if (!this.captionDragEnabled) {
      this.setHoveredCaptionSprite(null);
    }

    let moved = false;
    for (const sprite of this.captionSprites) {
      if (this.draggingCaption?.sprite === sprite) continue;
      const kind = sprite.userData.captionKind as 'horizontal' | 'vertical' | undefined;
      const defPos = sprite.userData.defaultPos as THREE.Vector3 | undefined;
      if (!kind || !defPos) continue;
      const off = kind === 'horizontal' ? this.horizontalCaptionOffset : this.verticalCaptionOffset;
      const nx = defPos.x + off.x;
      const ny = defPos.y + off.y;
      const nz = defPos.z + off.z;
      if (
        Math.abs(sprite.position.x - nx) > 0.001 ||
        Math.abs(sprite.position.y - ny) > 0.001 ||
        Math.abs(sprite.position.z - nz) > 0.001
      ) {
        sprite.position.set(nx, ny, nz);
        moved = true;
      }
    }

    if (moved) {
      if (this.isSoftwareGl) {
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
      } else {
        this.requestRender();
      }
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown, { capture: true });
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointercancel', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('click', this.handleClick);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.clearChartObjects();
    this.envTexture.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
