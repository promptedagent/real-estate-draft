import {
  CubeCamera,
  DepthTexture,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  DoubleSide,
  OrthographicCamera,
  PerspectiveCamera,
  Plane,
  Scene,
  UnsignedIntType,
  Vector3,
  Vector4,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
  type Box3,
  type BufferGeometry,
  type Camera,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { sunDirection } from '../stage.ts';

/** Layers that decide what each extra view contains. */
export const LAYER = { main: 0, floorView: 1, roomView: 2 } as const;

const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Renders with everything restored afterwards, so the main picture is not affected. */
function offscreen(gl: WebGLRenderer, fn: () => void): void {
  const target = gl.getRenderTarget();
  const { autoClear } = gl;
  const shadows = gl.shadowMap.needsUpdate;
  gl.shadowMap.needsUpdate = false;
  gl.autoClear = true;
  fn();
  gl.setRenderTarget(target);
  gl.autoClear = autoClear;
  gl.shadowMap.needsUpdate = shadows;
}

/** Picture seen in a flat mirror from the present camera position. */
export class MirrorView {
  readonly target: WebGLRenderTarget;
  /** World position to picture coordinates. */
  readonly matrix = new Matrix4();
  private readonly camera = new PerspectiveCamera();
  private readonly plane = new Plane();
  private readonly rotation = new Matrix4();
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  private readonly clip = new Vector4();
  private readonly q = new Vector4();

  constructor(layer: number, mipmaps: boolean, samples = 0) {
    this.camera.layers.set(layer);
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples });
    this.target.texture.generateMipmaps = mipmaps;
    this.target.texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  }

  get texture(): Texture {
    return this.target.texture;
  }

  /** `extent` is the space the mirror takes up. Only the part of the picture that it covers is drawn then. */
  render(gl: WebGLRenderer, scene: Scene, camera: Camera, point: Vector3, normal: Vector3, width: number, height: number, extent?: Box3): void {
    const v = this.camera;
    const [w, h] = [Math.max(4, Math.round(width)), Math.max(4, Math.round(height))];
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const from = this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.rotation.extractRotation(camera.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rotation).add(from);
    v.position.subVectors(point, from).reflect(normal).negate().add(point);
    this.look.subVectors(point, this.look.clone()).reflect(normal).negate().add(point);
    v.up.set(0, 1, 0).applyMatrix4(this.rotation).reflect(normal);
    v.lookAt(this.look);
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);
    this.matrix.copy(BIAS).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    this.target.scissorTest = extent !== undefined && this.frameTo(extent, w, h);

    // Slanted near plane that cuts away everything behind the mirror (Lengyel 2005).
    // It lies a little in front, so the mirror never hides its own view.
    this.plane.setFromNormalAndCoplanarPoint(normal, point);
    this.plane.constant -= 0.005;
    this.plane.applyMatrix4(v.matrixWorldInverse);
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const e = v.projectionMatrix.elements;
    this.q.set((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    c.multiplyScalar(2 / c.dot(this.q));
    e[2] = c.x;
    e[6] = c.y;
    e[10] = c.z + 1 - 0.0005;
    e[14] = c.w;
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert();

    offscreen(gl, () => {
      gl.setRenderTarget(this.target);
      gl.render(scene, v);
    });
  }

  /** Limits drawing to the picture of a box. False when part of it lies behind the camera. */
  private frameTo(box: Box3, w: number, h: number): boolean {
    let [x0, y0, x1, y1] = [1, 1, 0, 0];
    for (let i = 0; i < 8; i++) {
      const p = this.q.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z, 1).applyMatrix4(this.matrix);
      if (p.w < 0.05) return false;
      [x0, y0] = [Math.min(x0, p.x / p.w), Math.min(y0, p.y / p.w)];
      [x1, y1] = [Math.max(x1, p.x / p.w), Math.max(y1, p.y / p.w)];
    }
    // Two pixels more on every side for filtering.
    const [left, bottom] = [Math.max(0, Math.floor(x0 * w) - 2), Math.max(0, Math.floor(y0 * h) - 2)];
    this.target.scissor.set(left, bottom, Math.max(1, Math.min(w, Math.ceil(x1 * w) + 2) - left), Math.max(1, Math.min(h, Math.ceil(y1 * h) + 2) - bottom));
    return true;
  }

  dispose(): void {
    this.target.dispose();
  }
}

/** Blurrable picture of a room in all directions, for glossy surfaces. */
export class RoomView {
  readonly target: WebGLCubeRenderTarget;
  private readonly camera: CubeCamera;

  constructor(size: number) {
    this.target = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.camera = new CubeCamera(0.05, 6000, this.target);
    this.camera.layers.set(LAYER.roomView);
  }

  capture(gl: WebGLRenderer, scene: Scene, at: Vector3): void {
    this.camera.position.copy(at);
    offscreen(gl, () => this.camera.update(gl, scene));
  }

  dispose(): void {
    this.target.dispose();
  }
}

/**
 * Static shadow map of the apartment alone. It covers a few metres instead of the whole
 * site, so sunlight on the floor keeps crisp window bars.
 */
export function renderSunMap(gl: WebGLRenderer, geometries: readonly BufferGeometry[], place: Vector3, size: number): { target: WebGLRenderTarget; matrix: Matrix4 } {
  const camera = new OrthographicCamera();
  const centre = place.clone().add(new Vector3(3.4, 1.3, -5.6));
  camera.position.copy(centre).addScaledVector(sunDirection, 60);
  camera.lookAt(centre);
  camera.updateMatrixWorld();
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = lo.clone().negate();
  const corner = new Vector3();
  for (const x of [-0.25, 7.1]) {
    for (const y of [-0.05, 2.62]) {
      for (const z of [-13.9, 2.85]) {
        corner.set(x, y, z).add(place).applyMatrix4(camera.matrixWorldInverse);
        lo.min(corner);
        hi.max(corner);
      }
    }
  }
  camera.left = lo.x;
  camera.right = hi.x;
  camera.bottom = lo.y;
  camera.top = hi.y;
  camera.near = -hi.z - 12;
  camera.far = -lo.z + 1;
  camera.updateProjectionMatrix();

  const target = new WebGLRenderTarget(size, size, { depthTexture: new DepthTexture(size, size, UnsignedIntType), generateMipmaps: false });
  target.depthTexture!.compareFunction = LessEqualCompare;
  target.depthTexture!.minFilter = LinearFilter;
  target.depthTexture!.magFilter = LinearFilter;
  const scene = new Scene();
  const material = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false });
  for (const geometry of geometries) {
    const mesh = new Mesh(geometry, material);
    mesh.position.copy(place);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  offscreen(gl, () => {
    gl.setRenderTarget(target);
    gl.render(scene, camera);
  });
  material.dispose();
  return { target, matrix: new Matrix4().copy(BIAS).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse) };
}
