"use client";

import { Suspense, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Stars, useTexture } from "@react-three/drei";
import * as THREE from "three";

const EARTH =
  "https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/planets/earth_atmos_2048.jpg";
const BUMP =
  "https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/planets/earth_normal_2048.jpg";
const SPEC =
  "https://raw.githubusercontent.com/mrdoob/three.js/r170/examples/textures/planets/earth_specular_2048.jpg";

function Earth({ mouse }) {
  const ref = useRef(null);
  const [colorMap, bumpMap, specMap] = useTexture([EARTH, BUMP, SPEC]);

  useFrame((_, delta) => {
    if (!ref.current) return;
    ref.current.rotation.y += delta * 0.18;
    ref.current.rotation.x = THREE.MathUtils.lerp(
      ref.current.rotation.x,
      mouse.current.y * 0.12,
      0.05
    );
    ref.current.rotation.y += mouse.current.x * 0.002;
  });

  return (
    <mesh ref={ref}>
      <sphereGeometry args={[1.35, 64, 64]} />
      <meshPhongMaterial
        map={colorMap}
        bumpMap={bumpMap}
        bumpScale={0.04}
        specularMap={specMap}
        specular={new THREE.Color(0x333333)}
        shininess={12}
      />
    </mesh>
  );
}

function OrbitRing({ radius, tilt, speed, color, opacity = 0.35 }) {
  const ref = useRef(null);

  useFrame((_, delta) => {
    if (ref.current) ref.current.rotation.z += delta * speed;
  });

  return (
    <mesh ref={ref} rotation={tilt}>
      <torusGeometry args={[radius, 0.012, 16, 128]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} />
    </mesh>
  );
}

function MarketDots() {
  const group = useRef(null);
  const positions = [
    [1.5, 0.3, 0.2],
    [-1.4, 0.5, 0.6],
    [0.4, 1.45, 0.3],
    [-0.6, -1.4, 0.5],
    [1.2, -0.8, 0.9],
    [-1.1, -0.4, -0.7],
  ];

  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y -= delta * 0.08;
  });

  return (
    <group ref={group}>
      {positions.map((pos, i) => (
        <mesh key={i} position={pos}>
          <sphereGeometry args={[0.045, 12, 12]} />
          <meshBasicMaterial color={i % 2 === 0 ? "#1d4ed8" : "#b45309"} />
        </mesh>
      ))}
    </group>
  );
}

function Scene({ mouse }) {
  return (
    <>
      <ambientLight intensity={0.85} />
      <directionalLight position={[5, 3, 5]} intensity={1.8} color="#fff8f0" />
      <directionalLight position={[-4, -2, -3]} intensity={0.4} color="#dbeafe" />
      <Earth mouse={mouse} />
      <OrbitRing radius={1.85} tilt={[Math.PI / 2.8, 0.3, 0.2]} speed={0.15} color="#1d4ed8" />
      <OrbitRing radius={2.15} tilt={[Math.PI / 3.2, -0.5, 0.4]} speed={-0.1} color="#b45309" opacity={0.28} />
      <OrbitRing radius={2.45} tilt={[Math.PI / 2.2, 0.8, -0.3]} speed={0.07} color="#059669" opacity={0.22} />
      <MarketDots />
      <Stars radius={80} depth={40} count={1200} factor={3.5} saturation={0.15} fade speed={0.4} />
      <OrbitControls enableZoom={false} enablePan={false} enableRotate={false} />
    </>
  );
}

export default function LuxeGlobe({ className = "" }) {
  const mouse = useRef({ x: 0, y: 0 });

  const onPointerMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouse.current.x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    mouse.current.y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
  };

  return (
    <div
      className={`relative ${className}`}
      onPointerMove={onPointerMove}
      aria-hidden
    >
      <div className="luxe-globe-glow" />
      <Canvas
        camera={{ position: [0, 0, 4.2], fov: 42 }}
        gl={{ antialias: true, alpha: true }}
        style={{ background: "transparent" }}
        dpr={[1, 2]}
      >
        <Suspense fallback={null}>
          <Scene mouse={mouse} />
        </Suspense>
      </Canvas>
    </div>
  );
}
