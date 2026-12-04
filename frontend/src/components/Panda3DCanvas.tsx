import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface PandaModelProps {
  reducedMotion: boolean;
  theme: 'light' | 'dark';
  mouseRef: React.MutableRefObject<{ x: number; y: number }>;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const PandaModel: React.FC<PandaModelProps> = ({ reducedMotion, theme, mouseRef }) => {
  const rootRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const badgeRef = useRef<THREE.Group>(null);

  const materials = useMemo(() => {
    const whiteFur = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      roughness: 0.62,
      metalness: 0.04,
    });
    const darkFur = new THREE.MeshStandardMaterial({
      color: theme === 'light' ? '#1f2430' : '#11141c',
      roughness: 0.68,
      metalness: 0.08,
    });
    const eyeWhite = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.2,
      metalness: 0.1,
    });
    const pupil = new THREE.MeshStandardMaterial({
      color: '#09090b',
      roughness: 0.1,
      metalness: 0.2,
    });
    const blush = new THREE.MeshStandardMaterial({
      color: '#fb7185',
      roughness: 0.7,
      transparent: true,
      opacity: 0.55,
    });
    const accentPink = new THREE.MeshStandardMaterial({
      color: '#e1306c',
      roughness: 0.28,
      metalness: 0.45,
      emissive: '#e1306c',
      emissiveIntensity: 0.25,
    });
    const accentPurple = new THREE.MeshStandardMaterial({
      color: '#833ab4',
      roughness: 0.3,
      metalness: 0.45,
    });
    const accentWarm = new THREE.MeshStandardMaterial({
      color: '#f77737',
      roughness: 0.3,
      metalness: 0.4,
    });

    return {
      whiteFur,
      darkFur,
      eyeWhite,
      pupil,
      blush,
      accentPink,
      accentPurple,
      accentWarm,
    };
  }, [theme]);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (!rootRef.current) return;

    if (reducedMotion) {
      if (rightArmRef.current) rightArmRef.current.rotation.z = 2.1;
      return;
    }

    // Enthusiastic "Hii!" greeting wave on entry (first 4 seconds), then friendly periodic wave
    const greetingActive = t < 4.2 || Math.sin(t * 0.45) > 0.35;
    const waveAngle = greetingActive
      ? 2.22 + Math.sin(t * 9.5) * 0.38
      : 0.55 + Math.sin(t * 1.8) * 0.08;

    if (rightArmRef.current) {
      rightArmRef.current.rotation.z = lerp(rightArmRef.current.rotation.z, waveAngle, 0.18);
      rightArmRef.current.rotation.x = lerp(rightArmRef.current.rotation.x, greetingActive ? -0.25 : 0.05, 0.12);
    }

    if (leftArmRef.current) {
      leftArmRef.current.rotation.z = lerp(
        leftArmRef.current.rotation.z,
        -0.45 + Math.sin(t * 2.0) * 0.06,
        0.1
      );
    }

    // Cheerful bounce during greeting + soft breathing idle
    const hop = t < 3.6 ? Math.abs(Math.sin(t * 4.8)) * 0.09 : Math.sin(t * 1.8) * 0.035;
    rootRef.current.position.y = -0.35 + hop;
    rootRef.current.rotation.y = lerp(
      rootRef.current.rotation.y,
      -0.12 + mouseRef.current.x * 0.24,
      0.08
    );

    if (headRef.current) {
      const headTilt = greetingActive ? Math.sin(t * 4.75) * 0.09 : Math.sin(t * 1.4) * 0.03;
      headRef.current.rotation.z = lerp(headRef.current.rotation.z, headTilt, 0.1);
      headRef.current.rotation.y = lerp(headRef.current.rotation.y, mouseRef.current.x * 0.25, 0.1);
      headRef.current.rotation.x = lerp(headRef.current.rotation.x, mouseRef.current.y * 0.14, 0.1);
    }

    if (badgeRef.current) {
      badgeRef.current.rotation.y = Math.sin(t * 1.6) * 0.18;
    }
  });

  return (
    <>
      <ambientLight intensity={theme === 'light' ? 1.15 : 0.85} />
      <directionalLight position={[4, 6, 5]} intensity={1.4} color="#ffffff" castShadow />
      <directionalLight position={[-4, 3, -3]} intensity={1.2} color="#e1306c" />
      <pointLight position={[2, -1, 3]} intensity={0.7} color="#f77737" />

      <group ref={rootRef} position={[0, -0.35, 0]} scale={1.12}>
        {/* Torso */}
        <mesh material={materials.whiteFur} position={[0, -0.08, 0]} scale={[1, 1.08, 0.9]} castShadow>
          <sphereGeometry args={[0.66, 28, 24]} />
        </mesh>

        {/* Shoulder Saddle Band */}
        <mesh material={materials.darkFur} position={[0, 0.24, 0]} rotation={[0.12, 0, 0]} scale={[1.04, 0.56, 0.94]}>
          <sphereGeometry args={[0.62, 24, 20]} />
        </mesh>

        {/* Legs & Feet */}
        <group position={[-0.32, -0.72, 0.12]}>
          <mesh material={materials.darkFur} scale={[0.9, 1.1, 0.95]} castShadow>
            <sphereGeometry args={[0.25, 20, 18]} />
          </mesh>
          <mesh material={materials.darkFur} position={[0, -0.18, 0.12]} scale={[1.05, 0.55, 1.3]}>
            <sphereGeometry args={[0.21, 18, 16]} />
          </mesh>
        </group>
        <group position={[0.32, -0.72, 0.12]}>
          <mesh material={materials.darkFur} scale={[0.9, 1.1, 0.95]} castShadow>
            <sphereGeometry args={[0.25, 20, 18]} />
          </mesh>
          <mesh material={materials.darkFur} position={[0, -0.18, 0.12]} scale={[1.05, 0.55, 1.3]}>
            <sphereGeometry args={[0.21, 18, 16]} />
          </mesh>
        </group>

        {/* Right Arm (Pivoted at shoulder for "Hii!" Wave) */}
        <group ref={rightArmRef} position={[0.56, 0.3, 0.06]}>
          <mesh material={materials.darkFur} position={[0.18, -0.22, 0]} rotation={[0, 0, 0.42]} castShadow>
            <capsuleGeometry args={[0.15, 0.38, 10, 16]} />
          </mesh>
          <mesh material={materials.darkFur} position={[0.32, -0.44, 0.04]}>
            <sphereGeometry args={[0.17, 18, 16]} />
          </mesh>
          <mesh material={materials.blush} position={[0.32, -0.45, 0.16]}>
            <sphereGeometry args={[0.08, 12, 12]} />
          </mesh>
        </group>

        {/* Left Arm Holding Glowing Reel Badge */}
        <group ref={leftArmRef} position={[-0.56, 0.28, 0.08]}>
          <mesh material={materials.darkFur} position={[-0.16, -0.22, 0.05]} rotation={[0, 0, -0.42]} castShadow>
            <capsuleGeometry args={[0.15, 0.36, 10, 16]} />
          </mesh>
          <mesh material={materials.darkFur} position={[-0.28, -0.42, 0.12]}>
            <sphereGeometry args={[0.16, 18, 16]} />
          </mesh>
          {/* Mini Reel Card */}
          <group ref={badgeRef} position={[-0.44, -0.34, 0.28]} rotation={[0, 0.25, 0.14]}>
            <mesh material={materials.accentPurple}>
              <boxGeometry args={[0.34, 0.44, 0.06]} />
            </mesh>
            <mesh material={materials.accentPink} position={[0, 0, 0.035]}>
              <boxGeometry args={[0.28, 0.38, 0.02]} />
            </mesh>
            <mesh material={materials.eyeWhite} position={[0.02, 0, 0.055]} rotation={[0, 0, -Math.PI / 2]}>
              <coneGeometry args={[0.09, 0.14, 3]} />
            </mesh>
          </group>
        </group>

        {/* Head Group */}
        <group ref={headRef} position={[0, 0.88, 0.04]}>
          <mesh material={materials.whiteFur} scale={[1.08, 0.94, 0.98]} castShadow>
            <sphereGeometry args={[0.62, 32, 28]} />
          </mesh>

          {/* Ears */}
          <mesh material={materials.darkFur} position={[-0.5, 0.46, -0.04]}>
            <sphereGeometry args={[0.21, 20, 18]} />
          </mesh>
          <mesh material={materials.darkFur} position={[0.5, 0.46, -0.04]}>
            <sphereGeometry args={[0.21, 20, 18]} />
          </mesh>

          {/* Eye Patches */}
          <mesh material={materials.darkFur} position={[-0.24, 0.06, 0.5]} rotation={[0, -0.22, -0.2]} scale={[0.92, 1.15, 0.52]}>
            <sphereGeometry args={[0.18, 20, 18]} />
          </mesh>
          <mesh material={materials.darkFur} position={[0.24, 0.06, 0.5]} rotation={[0, 0.22, 0.2]} scale={[0.92, 1.15, 0.52]}>
            <sphereGeometry args={[0.18, 20, 18]} />
          </mesh>

          {/* Eyes + Catchlights */}
          <mesh material={materials.eyeWhite} position={[-0.22, 0.07, 0.57]}>
            <sphereGeometry args={[0.085, 16, 16]} />
          </mesh>
          <mesh material={materials.eyeWhite} position={[0.22, 0.07, 0.57]}>
            <sphereGeometry args={[0.085, 16, 16]} />
          </mesh>
          <mesh material={materials.pupil} position={[-0.21, 0.07, 0.635]}>
            <sphereGeometry args={[0.052, 16, 16]} />
          </mesh>
          <mesh material={materials.pupil} position={[0.21, 0.07, 0.635]}>
            <sphereGeometry args={[0.052, 16, 16]} />
          </mesh>
          <mesh material={materials.eyeWhite} position={[-0.19, 0.095, 0.68]}>
            <sphereGeometry args={[0.018, 10, 10]} />
          </mesh>
          <mesh material={materials.eyeWhite} position={[0.23, 0.095, 0.68]}>
            <sphereGeometry args={[0.018, 10, 10]} />
          </mesh>

          {/* Blush Cheeks */}
          <mesh material={materials.blush} position={[-0.4, -0.14, 0.45]} scale={[1.2, 0.7, 0.4]}>
            <sphereGeometry args={[0.09, 14, 14]} />
          </mesh>
          <mesh material={materials.blush} position={[0.4, -0.14, 0.45]} scale={[1.2, 0.7, 0.4]}>
            <sphereGeometry args={[0.09, 14, 14]} />
          </mesh>

          {/* Snout & Nose */}
          <mesh material={materials.whiteFur} position={[0, -0.14, 0.55]} scale={[1.15, 0.85, 0.72]}>
            <sphereGeometry args={[0.17, 20, 18]} />
          </mesh>
          <mesh material={materials.darkFur} position={[0, -0.08, 0.67]} scale={[1.2, 0.78, 0.7]}>
            <sphereGeometry args={[0.068, 16, 14]} />
          </mesh>
          {/* Cheerful Smile */}
          <mesh material={materials.accentPink} position={[0, -0.2, 0.64]} rotation={[0.2, 0, Math.PI]}>
            <torusGeometry args={[0.075, 0.018, 8, 16, Math.PI]} />
          </mesh>
        </group>
      </group>

      {/* Soft Contact Shadow */}
      <mesh position={[0, -1.42, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.85, 28]} />
        <meshBasicMaterial
          color={theme === 'light' ? '#833ab4' : '#000000'}
          transparent
          opacity={theme === 'light' ? 0.11 : 0.35}
        />
      </mesh>
    </>
  );
};

interface Panda3DCanvasProps {
  reducedMotion: boolean;
  theme?: 'light' | 'dark';
}

const Panda3DCanvas: React.FC<Panda3DCanvasProps> = ({
  reducedMotion,
  theme = 'light',
}) => {
  const mouseRef = useRef({ x: 0, y: 0 });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    const onMove = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseRef.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousemove', onMove);
    };
  }, []);

  return (
    <Canvas
      dpr={isMobile ? 1 : [1, 1.5]}
      shadows={!isMobile}
      camera={{ position: [0, 0.15, 4.35], fov: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ width: '100%', height: '100%' }}
    >
      <PandaModel reducedMotion={reducedMotion} theme={theme} mouseRef={mouseRef} />
    </Canvas>
  );
};

export default Panda3DCanvas;
