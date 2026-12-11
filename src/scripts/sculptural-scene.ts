import {
  ACESFilmicToneMapping, Color, DataTexture, ExtrudeGeometry, Fog, HemisphereLight,
  LinearFilter, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, OrthographicCamera, Path,
  PCFShadowMap, PlaneGeometry, PMREMGenerator, RepeatWrapping, RGBAFormat, Scene,
  Shape, SpotLight, SRGBColorSpace, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { lightPose } from "./sculptural-motion";

export type SculptureScene = { render: (seconds: number) => void; resize: () => void; dispose: () => void };

export function createSculpture(canvas: HTMLCanvasElement, container: HTMLElement): SculptureScene {
  const renderer = new WebGLRenderer({ canvas, alpha: false, antialias: true, powerPreference: "low-power" });
  const resources: Array<() => void> = [() => renderer.dispose()];
  const dispose = () => resources.splice(0).reverse().forEach((release) => release());
  try {
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const scene = new Scene();
    const css = getComputedStyle(container);
    // Let the browser resolve OKLCH/mixed CSS tokens before passing sRGB to the renderer.
    const swatch = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!swatch) throw new Error("Color conversion unavailable");
    const color = (name: string) => {
      swatch.clearRect(0, 0, 1, 1);
      swatch.fillStyle = css.getPropertyValue(name).trim();
      swatch.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = swatch.getImageData(0, 0, 1, 1).data;
      return new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
    };
    const groundColor = color("--sculpture-ground");
    scene.background = groundColor;
    scene.fog = new Fog(groundColor, 15, 31);
    const camera = new OrthographicCamera(-5, 5, 4, -4, 0.1, 50);
    camera.position.set(1.1, 5, 12);
    camera.lookAt(0, 2.5, 0);

    const environment = new RoomEnvironment();
    const pmrem = new PMREMGenerator(renderer);
    const environmentMap = pmrem.fromScene(environment, 0.04, 0.1, 100);
    environment.dispose(); pmrem.dispose();
    resources.push(() => environmentMap.dispose());
    scene.environment = environmentMap.texture;
    scene.environmentIntensity = 0.28;

    // The contour comes from the existing notched studio mark, not a generic triangle.
    const shape = new Shape();
    const trace = (path: Shape | Path, points: number[][]) => {
      points.forEach(([x = 0, y = 0], index) => path[index === 0 ? "moveTo" : "lineTo"]((x - 500) / 155, (850 - y) / 155));
      path.closePath();
    };
    trace(shape, [[500, 22], [978, 850], [664, 850], [500, 567], [336, 850], [22, 850]]);
    const hole = new Path();
    trace(hole, [[500, 62], [55, 830], [324, 830], [500, 526], [676, 830], [945, 830]]);
    shape.holes.push(hole);
    const geometry = new ExtrudeGeometry(shape, { depth: 0.38, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, steps: 1, curveSegments: 1 });
    resources.push(() => geometry.dispose());

    const grain = (width: number, height: number, brushed: boolean) => {
      const pixels = new Uint8Array(width * height * 4);
      let seed = 417;
      const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      for (let y = 0; y < height; y++) {
        const row = random();
        for (let x = 0; x < width; x++) {
          const value = Math.round(160 + (brushed ? row * 0.85 + random() * 0.15 : random()) * 80);
          const at = (y * width + x) * 4;
          pixels[at] = pixels[at + 1] = pixels[at + 2] = value;
          pixels[at + 3] = 255;
        }
      }
      const texture = new DataTexture(pixels, width, height, RGBAFormat);
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.minFilter = texture.magFilter = LinearFilter;
      texture.needsUpdate = true;
      resources.push(() => texture.dispose());
      return texture;
    };
    const brushing = grain(64, 512, true);
    brushing.repeat.set(1.4, 2.4);
    const metal = new MeshPhysicalMaterial({
      color: color("--sculpture-metal"), metalness: 0.98, roughness: 0.3,
      anisotropy: 0.55, anisotropyRotation: Math.PI / 2,
      bumpMap: brushing, bumpScale: 0.003, roughnessMap: brushing,
    });
    const edges = metal.clone();
    edges.roughness = 0.24;
    edges.bumpScale = 0.003;
    resources.push(() => metal.dispose(), () => edges.dispose());
    const triangle = new Mesh(geometry, [metal, edges]);
    triangle.position.set(0, 0.035, 0);
    triangle.rotation.y = -0.1;
    triangle.castShadow = true;
    triangle.receiveShadow = true;
    scene.add(triangle);

    const floorGrain = grain(128, 128, false);
    floorGrain.repeat.set(22, 22);
    const floorGeometry = new PlaneGeometry(80, 80);
    const floorMaterial = new MeshStandardMaterial({ color: color("--sculpture-floor"), metalness: 0.16, roughness: 0.82, bumpMap: floorGrain, bumpScale: 0.025 });
    resources.push(() => floorGeometry.dispose(), () => floorMaterial.dispose());
    const floor = new Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    scene.add(new HemisphereLight(color("--color-white-metal"), groundColor, 0.25));

    const key = new SpotLight(color("--sculpture-warm-light"), 155, 32, Math.PI / 4.2, 0.85, 2);
    key.target.position.set(0, 1.7, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 26;
    key.shadow.bias = -0.00015;
    key.shadow.normalBias = 0.018;
    key.shadow.radius = 4;
    resources.push(() => key.dispose());
    scene.add(key, key.target);
    const fill = new SpotLight(color("--color-white-metal"), 60, 26, Math.PI / 3, 1, 2);
    fill.position.set(5, 5, -2);
    fill.target.position.set(0, 2, 0);
    scene.add(fill, fill.target);
    resources.push(() => fill.dispose());

    const resize = () => {
      const { width, height } = container.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5, 1600 / Math.max(width, height)));
      renderer.setSize(width, height, false);
      const aspect = width / height;
      const viewHeight = Math.max(8.0, 7.4 / aspect);
      camera.left = -viewHeight * aspect / 2;
      camera.right = viewHeight * aspect / 2;
      camera.top = viewHeight / 2;
      camera.bottom = -viewHeight / 2;
      camera.updateProjectionMatrix();
    };
    const render = (seconds: number) => {
      const pose = lightPose(seconds);
      key.position.set(pose.x, pose.y, pose.z);
      scene.environmentRotation.y = pose.reflectionAngle;
      renderer.render(scene, camera);
    };
    resize();
    return { render, resize, dispose };
  } catch (error) { dispose(); throw error; }
}
