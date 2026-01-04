import React, { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ParticleShape, ParticleState } from '../types';
import { INITIAL_PARTICLE_COUNT } from '../constants';

// Math helpers for shapes
const getSpherePoint = (r: number) => {
  const theta = Math.random() * Math.PI * 2;
  const phi = Math.acos(2 * Math.random() - 1);
  return new THREE.Vector3(
    r * Math.sin(phi) * Math.cos(theta),
    r * Math.sin(phi) * Math.sin(theta),
    r * Math.cos(phi)
  );
};

const getCubePoint = (size: number) => {
  return new THREE.Vector3(
    (Math.random() - 0.5) * size,
    (Math.random() - 0.5) * size,
    (Math.random() - 0.5) * size
  );
};

const getHeartPoint = (scale: number) => {
  // Approximate 3D heart
  let x, y, z;
  // Rejection sampling for solid heart
  while (true) {
    x = (Math.random() - 0.5) * 4;
    y = (Math.random() - 0.5) * 4;
    z = (Math.random() - 0.5) * 4;
    
    // Heart equation
    const a = x*x + 2.25*y*y + z*z - 1;
    if (a*a*a - x*x*z*z*z - 0.1125*y*y*z*z*z <= 0) break;
  }
  return new THREE.Vector3(x * scale, z * scale, y * scale); // Swap Y/Z for upright
};

const getFlowerPoint = (scale: number) => {
  const u = Math.random() * Math.PI * 2;
  const v = Math.random() * Math.PI;
  const r = scale * (1 + 0.3 * Math.sin(5 * u) * Math.sin(4 * v));
  return new THREE.Vector3(
    r * Math.sin(v) * Math.cos(u),
    r * Math.sin(v) * Math.sin(u),
    r * Math.cos(v)
  );
};

const getSaturnPoint = (scale: number) => {
  if (Math.random() > 0.4) {
    // Planet
    return getSpherePoint(scale * 0.6);
  } else {
    // Ring
    const angle = Math.random() * Math.PI * 2;
    const distance = scale * (1.2 + Math.random() * 0.8);
    return new THREE.Vector3(
      Math.cos(angle) * distance,
      (Math.random() - 0.5) * scale * 0.1,
      Math.sin(angle) * distance
    );
  }
};

const getDNAPoint = (scale: number) => {
  const t = Math.random() * Math.PI * 8;
  const strand = Math.random() > 0.5 ? 1 : -1;
  const x = Math.cos(t + strand * Math.PI) * scale * 0.5;
  const z = Math.sin(t + strand * Math.PI) * scale * 0.5;
  const y = (t - Math.PI * 4) * scale * 0.2;
  
  // Add some volume
  return new THREE.Vector3(
    x + (Math.random() - 0.5) * 0.2,
    y,
    z + (Math.random() - 0.5) * 0.2
  );
};

const getFireworkPoint = (scale: number) => {
    // Explosion look
    const p = getSpherePoint(scale);
    // Push particles outward exponentially based on random factor to create trails
    const len = p.length();
    const push = Math.pow(Math.random(), 3) * scale * 2;
    return p.normalize().multiplyScalar(len + push);
};


const Particles = ({ currentState }: { currentState: ParticleState }) => {
  const pointsRef = useRef<THREE.Points>(null);
  
  // Store target positions for each shape to avoid re-calculating constantly
  // We calculate "home" positions for each particle for each shape type.
  const particleData = useMemo(() => {
    const particles = [];
    for (let i = 0; i < INITIAL_PARTICLE_COUNT; i++) {
      particles.push({
        [ParticleShape.SPHERE]: getSpherePoint(4),
        [ParticleShape.CUBE]: getCubePoint(6),
        [ParticleShape.HEART]: getHeartPoint(3),
        [ParticleShape.FLOWER]: getFlowerPoint(4),
        [ParticleShape.SATURN]: getSaturnPoint(4),
        [ParticleShape.DNA]: getDNAPoint(4),
        [ParticleShape.FIREWORK]: getFireworkPoint(4),
        current: new THREE.Vector3(0, 0, 0),
      });
    }
    return particles;
  }, []);

  // Geometry attributes
  const positions = useMemo(() => new Float32Array(INITIAL_PARTICLE_COUNT * 3), []);
  const colors = useMemo(() => new Float32Array(INITIAL_PARTICLE_COUNT * 3), []);
  
  // Update loop
  useFrame((state, delta) => {
    if (!pointsRef.current) return;

    // Smooth color transition
    const targetColor = new THREE.Color(currentState.color);
    const currentColor = new THREE.Color().fromArray(colors, 0); // Sample first particle
    currentColor.lerp(targetColor, 0.05);

    // Rotation
    pointsRef.current.rotation.y += delta * currentState.rotationSpeed;
    pointsRef.current.rotation.z += delta * (currentState.rotationSpeed * 0.5);

    for (let i = 0; i < INITIAL_PARTICLE_COUNT; i++) {
      const data = particleData[i];
      const targetBase = data[currentState.shape];
      
      // Apply expansion
      const target = targetBase.clone().multiplyScalar(currentState.expansion);
      
      // Lerp position
      data.current.lerp(target, 0.05); // Smooth transition speed

      // Update position array
      positions[i * 3] = data.current.x;
      positions[i * 3 + 1] = data.current.y;
      positions[i * 3 + 2] = data.current.z;

      // Update color array (flat color for all for now, or could vary)
      colors[i * 3] = currentColor.r;
      colors[i * 3 + 1] = currentColor.g;
      colors[i * 3 + 2] = currentColor.b;
      
      // Add a little twinkle/noise to color
      if (Math.random() > 0.95) {
           colors[i * 3] += 0.2;
           colors[i * 3 + 1] += 0.2;
           colors[i * 3 + 2] += 0.2;
      }
    }

    pointsRef.current.geometry.attributes.position.needsUpdate = true;
    pointsRef.current.geometry.attributes.color.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={INITIAL_PARTICLE_COUNT}
          array={positions}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-color"
          count={INITIAL_PARTICLE_COUNT}
          array={colors}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        size={0.12}
        vertexColors
        transparent
        opacity={0.8}
        sizeAttenuation
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
};

const Scene = ({ currentState }: { currentState: ParticleState }) => {
  return (
    <Canvas
      camera={{ position: [0, 0, 15], fov: 60 }}
      style={{ background: 'black', height: '100vh', width: '100vw' }}
      gl={{ antialias: true }}
    >
      <ambientLight intensity={0.5} />
      <Particles currentState={currentState} />
      <OrbitControls enableZoom={false} enablePan={false} autoRotate={false} />
      <fog attach="fog" args={['black', 10, 30]} />
    </Canvas>
  );
};

export default Scene;
