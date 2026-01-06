import React, { useRef, useMemo, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Sphere, Plane, MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { ParticleShape, ParticleState } from '../types';
import { INITIAL_PARTICLE_COUNT } from '../constants';

// Workaround for missing JSX.IntrinsicElements definitions in the current environment
const ThreePoints = 'points' as any;
const ThreeBufferGeometry = 'bufferGeometry' as any;
const ThreeBufferAttribute = 'bufferAttribute' as any;
const ThreePointsMaterial = 'pointsMaterial' as any;
const ThreeAmbientLight = 'ambientLight' as any;
const ThreePointLight = 'pointLight' as any;
const ThreeMeshPhysicalMaterial = 'meshPhysicalMaterial' as any;
const ThreeMesh = 'mesh' as any;
const ThreePlaneGeometry = 'planeGeometry' as any;
const ThreeFog = 'fog' as any;

// --- Configuration ---
const PARTICLE_RADIUS = 0.15;
const COLLISION_RADIUS = PARTICLE_RADIUS * 2.0; 
const OBSTACLE_RADIUS = 2.5;
const FLOOR_LEVEL = -5.0;
const HASH_TABLE_SIZE = 4096; 
const CELL_SIZE = 1.0;

// --- Math Helpers for Shapes ---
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
  let x, y, z;
  while (true) {
    x = (Math.random() - 0.5) * 4;
    y = (Math.random() - 0.5) * 4;
    z = (Math.random() - 0.5) * 4;
    const a = x*x + 2.25*y*y + z*z - 1;
    if (a*a*a - x*x*z*z*z - 0.1125*y*y*z*z*z <= 0) break;
  }
  return new THREE.Vector3(x * scale, z * scale, y * scale);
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
    return getSpherePoint(scale * 0.6);
  } else {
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
  return new THREE.Vector3(
    x + (Math.random() - 0.5) * 0.2,
    y,
    z + (Math.random() - 0.5) * 0.2
  );
};

const getFireworkPoint = (scale: number) => {
    const p = getSpherePoint(scale);
    const len = p.length();
    const push = Math.pow(Math.random(), 3) * scale * 2;
    return p.normalize().multiplyScalar(len + push);
};

// --- Physics Particle Component ---
const Particles = ({ currentState }: { currentState: ParticleState }) => {
  const pointsRef = useRef<THREE.Points>(null);
  
  // Precompute target shapes
  const shapeTargets = useMemo(() => {
    const targets: Record<string, THREE.Vector3[]> = {};
    Object.values(ParticleShape).forEach(shape => {
      targets[shape] = [];
      for (let i = 0; i < INITIAL_PARTICLE_COUNT; i++) {
        let pt;
        switch(shape) {
          case ParticleShape.SPHERE: pt = getSpherePoint(4); break;
          case ParticleShape.CUBE: pt = getCubePoint(6); break;
          case ParticleShape.HEART: pt = getHeartPoint(3); break;
          case ParticleShape.FLOWER: pt = getFlowerPoint(4); break;
          case ParticleShape.SATURN: pt = getSaturnPoint(4); break;
          case ParticleShape.DNA: pt = getDNAPoint(4); break;
          case ParticleShape.FIREWORK: pt = getFireworkPoint(4); break;
          default: pt = new THREE.Vector3();
        }
        targets[shape].push(pt);
      }
    });
    return targets;
  }, []);

  // Physics State Arrays
  const positions = useMemo(() => new Float32Array(INITIAL_PARTICLE_COUNT * 3), []);
  const velocities = useMemo(() => new Float32Array(INITIAL_PARTICLE_COUNT * 3), []); 
  const colors = useMemo(() => new Float32Array(INITIAL_PARTICLE_COUNT * 3), []);

  // Spatial Hash Arrays
  const hashTable = useMemo(() => new Int32Array(HASH_TABLE_SIZE), []);
  const nextParticle = useMemo(() => new Int32Array(INITIAL_PARTICLE_COUNT), []);

  // Mouse Plane for Raycasting
  const mousePlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), []);
  const mouseVec = useMemo(() => new THREE.Vector3(), []);

  // Initialize positions
  useEffect(() => {
    const initialTargets = shapeTargets[ParticleShape.SPHERE];
    for (let i = 0; i < INITIAL_PARTICLE_COUNT; i++) {
      positions[i * 3] = initialTargets[i].x;
      positions[i * 3 + 1] = initialTargets[i].y;
      positions[i * 3 + 2] = initialTargets[i].z;
      // Random initial velocities
      velocities[i * 3] = (Math.random() - 0.5) * 0.1;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.1;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.1;
    }
  }, [shapeTargets, positions, velocities]);

  // Physics Loop
  useFrame((state, delta) => {
    if (!pointsRef.current) return;
    
    // Clamp delta to prevent explosion on tab switch
    const dt = Math.min(delta, 0.05);

    // 0. Interaction: Update Mouse Repulsor Position
    state.raycaster.setFromCamera(state.pointer, state.camera);
    state.raycaster.ray.intersectPlane(mousePlane, mouseVec);

    // 1. Update Colors
    const targetColor = new THREE.Color(currentState.color);
    const currentColor = new THREE.Color().fromArray(colors, 0);
    currentColor.lerp(targetColor, 0.05);
    
    // 2. Spatial Hash Reset
    hashTable.fill(-1);
    
    // 3. Populate Spatial Hash
    for (let i = 0; i < INITIAL_PARTICLE_COUNT; i++) {
        const px = positions[i*3];
        const py = positions[i*3+1];
        const pz = positions[i*3+2];
        
        const ix = Math.floor(px / CELL_SIZE);
        const iy = Math.floor(py / CELL_SIZE);
        const iz = Math.floor(pz / CELL_SIZE);
        
        const hash = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & (HASH_TABLE_SIZE - 1);
        
        nextParticle[i] = hashTable[hash];
        hashTable[hash] = i;
    }

    // 4. Update Physics
    const targets = shapeTargets[currentState.shape];
    
    for (let i = 0; i < INITIAL_PARTICLE_COUNT; i++) {
      const idx = i * 3;
      let px = positions[idx];
      let py = positions[idx+1];
      let pz = positions[idx+2];
      let vx = velocities[idx];
      let vy = velocities[idx+1];
      let vz = velocities[idx+2];

      // --- Force: Attraction to Target Shape ---
      const tx = targets[i].x * currentState.expansion;
      const ty = targets[i].y * currentState.expansion;
      const tz = targets[i].z * currentState.expansion;

      // Rotate target
      const time = state.clock.elapsedTime * currentState.rotationSpeed;
      const cosT = Math.cos(time);
      const sinT = Math.sin(time);
      const rtx = tx * cosT - tz * sinT;
      const rty = ty;
      const rtz = tx * sinT + tz * cosT;

      const k = 2.0; // Spring stiffness
      const ax = (rtx - px) * k;
      const ay = (rty - py) * k;
      const az = (rtz - pz) * k;

      vx += ax * dt;
      vy += ay * dt;
      vz += az * dt;

      // --- Force: Mouse Repulsion ---
      const dxm = px - mouseVec.x;
      const dym = py - mouseVec.y;
      const dzm = pz - mouseVec.z;
      const distSqM = dxm*dxm + dym*dym + dzm*dzm;
      // Mouse sphere radius 2.0
      if (distSqM < 4.0) {
          const distM = Math.sqrt(distSqM);
          const forceM = (2.0 - distM) / distM;
          // Strong repulsion
          vx += dxm * forceM * 20.0 * dt;
          vy += dym * forceM * 20.0 * dt;
          vz += dzm * forceM * 20.0 * dt;
      }

      // --- Force: Particle-Particle Repulsion ---
      const cellX = Math.floor(px / CELL_SIZE);
      const cellY = Math.floor(py / CELL_SIZE);
      const cellZ = Math.floor(pz / CELL_SIZE);

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
             const h = (((cellX + dx) * 73856093) ^ ((cellY + dy) * 19349663) ^ ((cellZ + dz) * 83492791)) & (HASH_TABLE_SIZE - 1);
             let neighbor = hashTable[h];
             
             while (neighbor !== -1) {
                if (neighbor !== i) {
                    const nIdx = neighbor * 3;
                    const dx_p = px - positions[nIdx];
                    const dy_p = py - positions[nIdx+1];
                    const dz_p = pz - positions[nIdx+2];
                    const distSq = dx_p*dx_p + dy_p*dy_p + dz_p*dz_p;
                    
                    if (distSq < COLLISION_RADIUS * COLLISION_RADIUS && distSq > 0.00001) {
                        const dist = Math.sqrt(distSq);
                        const force = (COLLISION_RADIUS - dist) / dist;
                        
                        // Push velocity
                        const repulsion = 10.0; 
                        vx += dx_p * force * repulsion * dt;
                        vy += dy_p * force * repulsion * dt;
                        vz += dz_p * force * repulsion * dt;
                        
                        // Positional correction (prevents clumping)
                        const correction = (COLLISION_RADIUS - dist) * 0.02;
                        px += dx_p * correction;
                        py += dy_p * correction;
                        pz += dz_p * correction;
                    }
                }
                neighbor = nextParticle[neighbor];
             }
          }
        }
      }

      // --- Collision: Central Obstacle (Sphere) ---
      const distSqObs = px*px + py*py + pz*pz;
      const minDist = OBSTACLE_RADIUS + PARTICLE_RADIUS;
      if (distSqObs < minDist * minDist) {
          const dist = Math.sqrt(distSqObs);
          const nx = px / dist;
          const ny = py / dist;
          const nz = pz / dist;

          // Project out
          px = nx * minDist;
          py = ny * minDist;
          pz = nz * minDist;

          // Reflect velocity
          const dot = vx*nx + vy*ny + vz*nz;
          if (dot < 0) { // Only reflect if moving towards
             vx = vx - 1.5 * dot * nx; // 1.5 = some energy loss
             vy = vy - 1.5 * dot * ny;
             vz = vz - 1.5 * dot * nz;
          }
      }

      // --- Collision: Floor Plane ---
      if (py < FLOOR_LEVEL + PARTICLE_RADIUS) {
          py = FLOOR_LEVEL + PARTICLE_RADIUS;
          if (vy < 0) {
              vy = -vy * 0.7; // Bounce
              vx *= 0.95; // Friction
              vz *= 0.95;
          }
      }

      // Apply Drag
      vx *= 0.98;
      vy *= 0.98;
      vz *= 0.98;

      // Update positions
      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      positions[idx] = px;
      positions[idx+1] = py;
      positions[idx+2] = pz;
      velocities[idx] = vx;
      velocities[idx+1] = vy;
      velocities[idx+2] = vz;

      // Color variation
      colors[idx] = currentColor.r + Math.sin(time + px) * 0.1;
      colors[idx+1] = currentColor.g + Math.cos(time + py) * 0.1;
      colors[idx+2] = currentColor.b + Math.sin(time + pz) * 0.1;
    }

    pointsRef.current.geometry.attributes.position.needsUpdate = true;
    pointsRef.current.geometry.attributes.color.needsUpdate = true;
  });

  return (
    <ThreePoints ref={pointsRef}>
      <ThreeBufferGeometry>
        <ThreeBufferAttribute
          attach="attributes-position"
          count={INITIAL_PARTICLE_COUNT}
          array={positions}
          itemSize={3}
        />
        <ThreeBufferAttribute
          attach="attributes-color"
          count={INITIAL_PARTICLE_COUNT}
          array={colors}
          itemSize={3}
        />
      </ThreeBufferGeometry>
      <ThreePointsMaterial
        size={0.15}
        vertexColors
        transparent
        opacity={0.9}
        sizeAttenuation
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </ThreePoints>
  );
};

const Scene = ({ currentState }: { currentState: ParticleState }) => {
  return (
    <Canvas
      camera={{ position: [0, 4, 18], fov: 50 }}
      style={{ background: '#050505', height: '100vh', width: '100vw' }}
      gl={{ antialias: true }}
    >
      <ThreeAmbientLight intensity={0.4} />
      <ThreePointLight position={[10, 10, 10]} intensity={1} />
      <ThreePointLight position={[-10, 5, -10]} intensity={0.5} color="#4c1d95" />
      
      {/* Central Collider Obstacle */}
      <Sphere args={[OBSTACLE_RADIUS, 32, 32]} position={[0, 0, 0]}>
         <ThreeMeshPhysicalMaterial 
            roughness={0.0} 
            transmission={0.95} 
            thickness={1.5} 
            color="#ffffff" 
            transparent 
            opacity={0.3}
            side={THREE.DoubleSide}
            clearcoat={1}
         />
      </Sphere>

      {/* Floor */}
      <ThreeMesh position={[0, FLOOR_LEVEL, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ThreePlaneGeometry args={[100, 100]} />
          <MeshReflectorMaterial
            blur={[300, 100]}
            resolution={1024}
            mixBlur={1}
            mixStrength={80}
            roughness={0.4}
            depthScale={1.2}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#101010"
            metalness={0.6}
            mirror={0.7}
          />
      </ThreeMesh>

      <Particles currentState={currentState} />
      <OrbitControls enableZoom={true} enablePan={false} autoRotate={false} minDistance={10} maxDistance={40} />
      <ThreeFog attach="fog" args={['#050505', 10, 60]} />
    </Canvas>
  );
};

export default Scene;