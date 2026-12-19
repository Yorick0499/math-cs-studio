import { useEffect, useMemo, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export type Vec3Tuple = [number, number, number];

export interface Scene3DVector {
  from?: Vec3Tuple;
  to: Vec3Tuple;
  color?: string;
  label?: string;
}

export interface Scene3DPoint {
  position: Vec3Tuple;
  color?: string;
  label?: string;
}

export interface Scene3DPlane {
  normal: Vec3Tuple;
  d?: number;
  size?: number;
  color?: string;
}

export interface Scene3DCanvasProps {
  height?: number;
  isDark: boolean;
  vectors?: Scene3DVector[];
  points?: Scene3DPoint[];
  plane?: Scene3DPlane;
  parallelepiped?: [Vec3Tuple, Vec3Tuple, Vec3Tuple];
  tetrahedron?: [Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple];
  surface?: "paraboloid" | "saddle";
  resetCounter?: number;
}

const DEFAULT_CAMERA_POS: Vec3Tuple = [5.4, 4.2, 5.4];

/**
 * Demand-mode OrbitControls: zero background animation loop (enableDamping = false),
 * calls invalidate() strictly on user pointer/wheel interaction, and disposes cleanly.
 */
function DemandOrbitControls({ resetCounter }: { resetCounter: number }) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = false;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.85;
    controls.minDistance = 2.5;
    controls.maxDistance = 20;

    const handleChange = () => invalidate();
    controls.addEventListener("change", handleChange);
    controlsRef.current = controls;
    invalidate();

    return () => {
      controls.removeEventListener("change", handleChange);
      controls.dispose();
      controlsRef.current = null;
    };
  }, [camera, gl, invalidate]);

  useEffect(() => {
    if (resetCounter <= 0 || !controlsRef.current) return;
    camera.position.set(...DEFAULT_CAMERA_POS);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
    invalidate();
  }, [resetCounter, camera, invalidate]);

  return null;
}

/** Triggers a single demand-mode redraw whenever declarative scene props change. */
function InvalidateOnPropChange({ depsKey }: { depsKey: string }) {
  const { invalidate } = useThree();
  useEffect(() => {
    invalidate();
  }, [depsKey, invalidate]);
  return null;
}

/** Explicitly disposes scene geometries & materials on unmount to avoid VRAM leaks. */
function GpuDisposalGuard() {
  const { scene } = useThree();
  useEffect(() => {
    return () => {
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
          obj.geometry?.dispose();
          const mat = obj.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else if (mat) {
            mat.dispose();
          }
        }
      });
    };
  }, [scene]);
  return null;
}

function CoordinateFrame({ isDark }: { isDark: boolean }) {
  const axesGeos = useMemo(() => {
    const makeLine = (a: Vec3Tuple, b: Vec3Tuple) =>
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]);
    return {
      x: makeLine([-4, 0, 0], [4, 0, 0]),
      y: makeLine([0, -4, 0], [0, 4, 0]),
      z: makeLine([0, 0, -4], [0, 0, 4]),
    };
  }, []);

  useEffect(() => {
    return () => {
      axesGeos.x.dispose();
      axesGeos.y.dispose();
      axesGeos.z.dispose();
    };
  }, [axesGeos]);

  const gridPrimary = isDark ? "#334155" : "#cbd5e1";
  const gridSecondary = isDark ? "#1e293b" : "#e2e8f0";

  return (
    <group>
      <gridHelper args={[8, 8, gridPrimary, gridSecondary]} />
      <lineSegments geometry={axesGeos.x}>
        <lineBasicMaterial color={isDark ? "#f87171" : "#dc2626"} />
      </lineSegments>
      <lineSegments geometry={axesGeos.y}>
        <lineBasicMaterial color={isDark ? "#34d399" : "#059669"} />
      </lineSegments>
      <lineSegments geometry={axesGeos.z}>
        <lineBasicMaterial color={isDark ? "#60a5fa" : "#2563eb"} />
      </lineSegments>
    </group>
  );
}

function VectorArrow3D({ from = [0, 0, 0], to, color = "#6366f1" }: Scene3DVector) {
  const transform = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const dir = new THREE.Vector3().subVectors(end, start);
    const length = dir.length();
    if (length < 1e-4) return null;

    const headLen = Math.min(0.32, length * 0.35);
    const shaftLen = Math.max(0.01, length - headLen);
    const unit = dir.clone().normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit);

    const shaftMid = start.clone().addScaledVector(unit, shaftLen * 0.5);
    const headMid = start.clone().addScaledVector(unit, shaftLen + headLen * 0.5);

    return { quat, shaftLen, headLen, shaftMid, headMid };
  }, [from, to]);

  if (!transform) return null;

  return (
    <group>
      <mesh position={transform.shaftMid} quaternion={transform.quat}>
        <cylinderGeometry args={[0.04, 0.04, transform.shaftLen, 10]} />
        <meshStandardMaterial color={color} roughness={0.45} />
      </mesh>
      <mesh position={transform.headMid} quaternion={transform.quat}>
        <coneGeometry args={[0.11, transform.headLen, 12]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
    </group>
  );
}

function PointMarker3D({ position, color = "#f59e0b" }: Scene3DPoint) {
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.11, 14, 14]} />
      <meshStandardMaterial color={color} roughness={0.35} />
    </mesh>
  );
}

function PlanePatch3D({ normal, d = 0, size = 5, color = "#38bdf8" }: Scene3DPlane) {
  const { position, quaternion } = useMemo(() => {
    const n = new THREE.Vector3(...normal);
    const len = n.length();
    const unit = len > 1e-5 ? n.clone().divideScalar(len) : new THREE.Vector3(0, 1, 0);
    const pos = unit.clone().multiplyScalar(len > 1e-5 ? d / len : 0);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), unit);
    return { position: pos, quaternion: quat };
  }, [normal, d]);

  return (
    <mesh position={position} quaternion={quaternion}>
      <planeGeometry args={[size, size, 1, 1]} />
      <meshStandardMaterial
        color={color}
        transparent
        opacity={0.22}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}

function ParallelepipedMesh3D({
  vectors,
  color,
}: {
  vectors: [Vec3Tuple, Vec3Tuple, Vec3Tuple];
  color: string;
}) {
  const { solidGeo, edgeGeo } = useMemo(() => {
    const [u, v, w] = vectors.map((vec) => new THREE.Vector3(...vec));
    const o = new THREE.Vector3(0, 0, 0);
    const p000 = o;
    const p100 = u;
    const p010 = v;
    const p001 = w;
    const p110 = u.clone().add(v);
    const p101 = u.clone().add(w);
    const p011 = v.clone().add(w);
    const p111 = u.clone().add(v).add(w);

    const vertices = [p000, p100, p110, p010, p001, p101, p111, p011];
    const indices = [
      0, 2, 1, 0, 3, 2, // bottom
      4, 5, 6, 4, 6, 7, // top
      0, 1, 5, 0, 5, 4, // front
      2, 3, 7, 2, 7, 6, // back
      0, 4, 7, 0, 7, 3, // left
      1, 2, 6, 1, 6, 5, // right
    ];

    const pos = new Float32Array(vertices.length * 3);
    vertices.forEach((pt, idx) => {
      pos[idx * 3] = pt.x;
      pos[idx * 3 + 1] = pt.y;
      pos[idx * 3 + 2] = pt.z;
    });

    const solid = new THREE.BufferGeometry();
    solid.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    solid.setIndex(indices);
    solid.computeVertexNormals();

    const edges = new THREE.EdgesGeometry(solid);
    return { solidGeo: solid, edgeGeo: edges };
  }, [vectors]);

  useEffect(() => {
    return () => {
      solidGeo.dispose();
      edgeGeo.dispose();
    };
  }, [solidGeo, edgeGeo]);

  return (
    <group>
      <mesh geometry={solidGeo}>
        <meshStandardMaterial
          color={color}
          transparent
          opacity={0.18}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={edgeGeo}>
        <lineBasicMaterial color={color} transparent opacity={0.65} />
      </lineSegments>
    </group>
  );
}

function TetrahedronMesh3D({
  vertices,
  color,
}: {
  vertices: [Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple];
  color: string;
}) {
  const { solidGeo, edgeGeo } = useMemo(() => {
    const pos = new Float32Array(vertices.flat());
    const solid = new THREE.BufferGeometry();
    solid.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    solid.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]);
    solid.computeVertexNormals();
    const edges = new THREE.EdgesGeometry(solid);
    return { solidGeo: solid, edgeGeo: edges };
  }, [vertices]);

  useEffect(() => {
    return () => {
      solidGeo.dispose();
      edgeGeo.dispose();
    };
  }, [solidGeo, edgeGeo]);

  return (
    <group>
      <mesh geometry={solidGeo}>
        <meshStandardMaterial
          color={color}
          transparent
          opacity={0.22}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <lineSegments geometry={edgeGeo}>
        <lineBasicMaterial color={color} transparent opacity={0.75} />
      </lineSegments>
    </group>
  );
}

function MathSurface3D({
  kind,
  color,
}: {
  kind: "paraboloid" | "saddle";
  color: string;
}) {
  const geometry = useMemo(() => {
    const segs = 22;
    const size = 5;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z =
        kind === "paraboloid" ? 0.25 * (x * x + y * y) - 1.2 : 0.25 * (x * x - y * y);
      // Map math (x, y, z) to Three.js (x, z_up, y)
      pos.setXYZ(i, x, z, y);
    }
    geo.computeVertexNormals();
    return geo;
  }, [kind]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        color={color}
        transparent
        opacity={0.42}
        wireframe={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function Scene3DCanvas({
  height = 320,
  isDark,
  vectors = [],
  points = [],
  plane,
  parallelepiped,
  tetrahedron,
  surface,
  resetCounter = 0,
}: Scene3DCanvasProps) {
  const bg = isDark ? "#0b1220" : "#f8fafc";
  const depsKey = JSON.stringify({
    isDark,
    vectors,
    points,
    plane,
    parallelepiped,
    tetrahedron,
    surface,
  });

  return (
    <div style={{ height }} className="w-full overflow-hidden rounded-xl">
      <Canvas
        frameloop="demand"
        dpr={[1, 1.5]}
        camera={{ position: DEFAULT_CAMERA_POS, fov: 42, near: 0.1, far: 100 }}
        gl={{ antialias: true, powerPreference: "low-power" }}
      >
        <color attach="background" args={[bg]} />
        <ambientLight intensity={isDark ? 0.7 : 0.85} />
        <directionalLight position={[6, 10, 6]} intensity={0.9} />
        <directionalLight position={[-6, -4, -6]} intensity={0.35} />

        <CoordinateFrame isDark={isDark} />

        {plane && <PlanePatch3D {...plane} />}
        {surface && (
          <MathSurface3D kind={surface} color={isDark ? "#818cf8" : "#4f46e5"} />
        )}
        {parallelepiped && (
          <ParallelepipedMesh3D
            vectors={parallelepiped}
            color={isDark ? "#38bdf8" : "#0284c7"}
          />
        )}
        {tetrahedron && (
          <TetrahedronMesh3D
            vertices={tetrahedron}
            color={isDark ? "#34d399" : "#059669"}
          />
        )}

        {vectors.map((vec, idx) => (
          <VectorArrow3D key={`v-${idx}`} {...vec} />
        ))}
        {points.map((pt, idx) => (
          <PointMarker3D key={`p-${idx}`} {...pt} />
        ))}

        <DemandOrbitControls resetCounter={resetCounter} />
        <InvalidateOnPropChange depsKey={depsKey} />
        <GpuDisposalGuard />
      </Canvas>
    </div>
  );
}
