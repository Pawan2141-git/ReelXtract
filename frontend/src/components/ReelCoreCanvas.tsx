import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface ScrollStateRef {
  progress: number;
  mouseX: number;
  mouseY: number;
}

type BrandId =
  | 'instagram'
  | 'facebook'
  | 'youtube'
  | 'tiktok'
  | 'x'
  | 'whatsapp'
  | 'snapchat'
  | 'linkedin'
  | 'pinterest'
  | 'telegram';

interface TileSpec {
  id: BrandId;
  basePos: [number, number, number];
  explodeVec: [number, number, number];
  scale: number;
  tilt: [number, number, number];
  phase: number;
}

const TILES: TileSpec[] = [
  { id: 'instagram', basePos: [0, 0.08, 0.35], explodeVec: [0, 0.25, 1.15], scale: 1.05, tilt: [0.05, -0.1, 0], phase: 0.0 },
  { id: 'youtube', basePos: [0.95, 0.58, 0.0], explodeVec: [1.35, 0.85, 0.2], scale: 0.82, tilt: [0.08, -0.22, -0.06], phase: 0.8 },
  { id: 'facebook', basePos: [-0.95, 0.52, 0.05], explodeVec: [-1.35, 0.8, 0.25], scale: 0.8, tilt: [0.06, 0.22, 0.08], phase: 1.6 },
  { id: 'tiktok', basePos: [0.88, -0.58, 0.12], explodeVec: [1.25, -0.8, 0.4], scale: 0.78, tilt: [-0.08, -0.18, 0.05], phase: 2.3 },
  { id: 'x', basePos: [-0.88, -0.56, 0.1], explodeVec: [-1.25, -0.78, 0.35], scale: 0.72, tilt: [-0.05, 0.2, -0.06], phase: 3.1 },
  { id: 'whatsapp', basePos: [0.05, 1.02, -0.25], explodeVec: [0.0, 1.4, -0.35], scale: 0.68, tilt: [0.14, 0, 0.04], phase: 3.9 },
  { id: 'snapchat', basePos: [-0.08, -1.0, -0.22], explodeVec: [-0.1, -1.35, -0.3], scale: 0.66, tilt: [-0.14, 0.08, -0.04], phase: 4.5 },
  { id: 'linkedin', basePos: [1.36, -0.02, -0.35], explodeVec: [1.85, 0.0, -0.55], scale: 0.62, tilt: [0, -0.3, 0.05], phase: 5.1 },
  { id: 'pinterest', basePos: [-1.36, 0.02, -0.35], explodeVec: [-1.85, 0.05, -0.55], scale: 0.62, tilt: [0, 0.3, -0.05], phase: 5.7 },
  { id: 'telegram', basePos: [0.0, 0.05, -0.55], explodeVec: [0, -0.15, -1.25], scale: 0.68, tilt: [0.04, 0.12, 0], phase: 2.8 },
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function createBrandTexture(brand: BrandId): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Rounded badge card base
  drawRoundedRect(ctx, 10, 10, size - 20, size - 20, 52);

  if (brand === 'instagram') {
    const g = ctx.createLinearGradient(20, 236, 236, 20);
    g.addColorStop(0, '#F77737');
    g.addColorStop(0.5, '#E1306C');
    g.addColorStop(1, '#833AB4');
    ctx.fillStyle = g;
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 15;
    drawRoundedRect(ctx, 58, 58, 140, 140, 36);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(128, 128, 34, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(170, 86, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (brand === 'youtube') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.fillStyle = '#FF0000';
    drawRoundedRect(ctx, 38, 66, 180, 124, 32);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(108, 96);
    ctx.lineTo(164, 128);
    ctx.lineTo(108, 160);
    ctx.closePath();
    ctx.fill();
  } else if (brand === 'facebook') {
    ctx.fillStyle = '#1877F2';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 165px Poppins, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('f', 132, 142);
  } else if (brand === 'tiktok') {
    ctx.fillStyle = '#161823';
    ctx.fill();

    const drawNote = (ox: number, oy: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(110 + ox, 156 + oy, 30, 0.25 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(136 + ox, 156 + oy);
      ctx.lineTo(136 + ox, 66 + oy);
      ctx.quadraticCurveTo(148 + ox, 98 + oy, 180 + ox, 102 + oy);
      ctx.stroke();
    };
    drawNote(-5, -4, '#25F4EE');
    drawNote(5, 4, '#FE2C55');
    drawNote(0, 0, '#FFFFFF');
  } else if (brand === 'x') {
    ctx.fillStyle = '#181C24';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 142px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('𝕏', 128, 134);
  } else if (brand === 'whatsapp') {
    ctx.fillStyle = '#25D366';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 124, 56, 0.72 * Math.PI, 2.55 * Math.PI);
    ctx.lineTo(80, 178);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(110, 114, 9, 0, Math.PI * 2);
    ctx.arc(146, 140, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(108, 114);
    ctx.quadraticCurveTo(118, 138, 146, 140);
    ctx.stroke();
  } else if (brand === 'snapchat') {
    ctx.fillStyle = '#FFFC00';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#1F2430';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(128, 62);
    ctx.bezierCurveTo(92, 62, 86, 94, 88, 122);
    ctx.bezierCurveTo(72, 130, 68, 142, 84, 150);
    ctx.bezierCurveTo(78, 166, 62, 174, 72, 182);
    ctx.quadraticCurveTo(96, 188, 110, 194);
    ctx.quadraticCurveTo(128, 200, 146, 194);
    ctx.quadraticCurveTo(160, 188, 184, 182);
    ctx.bezierCurveTo(194, 174, 178, 166, 172, 150);
    ctx.bezierCurveTo(188, 142, 184, 130, 168, 122);
    ctx.bezierCurveTo(170, 94, 164, 62, 128, 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (brand === 'linkedin') {
    ctx.fillStyle = '#0A66C2';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 126px Poppins, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('in', 128, 134);
  } else if (brand === 'pinterest') {
    ctx.fillStyle = '#E60023';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold italic 150px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 126, 136);
  } else if (brand === 'telegram') {
    ctx.fillStyle = '#229ED9';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(186, 76);
    ctx.lineTo(66, 126);
    ctx.lineTo(106, 142);
    ctx.lineTo(156, 102);
    ctx.lineTo(118, 148);
    ctx.lineTo(154, 178);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface ReelCoreSceneProps {
  scrollRef: React.MutableRefObject<ScrollStateRef>;
  isMobile: boolean;
  reducedMotion: boolean;
  theme: 'light' | 'dark';
}

const SocialLogoCluster: React.FC<ReelCoreSceneProps> = ({
  scrollRef,
  isMobile,
  reducedMotion,
  theme,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const tileRefs = useRef<Array<THREE.Group | null>>([]);
  const shadowRef = useRef<THREE.Mesh>(null);

  const textures = useMemo(() => {
    const map: Record<BrandId, THREE.CanvasTexture> = {} as Record<BrandId, THREE.CanvasTexture>;
    TILES.forEach((tile) => {
      map[tile.id] = createBrandTexture(tile.id);
    });
    return map;
  }, []);

  const bodyMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: theme === 'light' ? '#ffffff' : '#1e2433',
        roughness: 0.25,
        metalness: 0.15,
      }),
    [theme]
  );

  const rimMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: theme === 'light' ? '#e2e8f0' : '#2d3548',
        roughness: 0.35,
        metalness: 0.4,
      }),
    [theme]
  );

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
      bodyMat.dispose();
      rimMat.dispose();
    };
  }, [textures, bodyMat, rimMat]);

  useFrame((state) => {
    if (!rootRef.current) return;

    const p = reducedMotion ? 0 : scrollRef.current.progress;
    const t = state.clock.getElapsedTime();

    let targetX = isMobile ? 0 : 1.65;
    let targetY = isMobile ? 0.95 : 0.02;
    let targetScale = isMobile ? 0.68 : 1.04;
    let rotY = -0.32;
    let rotX = 0.08;
    let explode = 0;

    if (p <= 0.25) {
      const k = p / 0.25;
      targetX = isMobile ? 0 : lerp(1.65, -1.55, k);
      targetY = isMobile ? 0.95 : lerp(0.02, 0.05, k);
      targetScale = isMobile ? lerp(0.68, 0.64, k) : lerp(1.04, 0.96, k);
      rotY = lerp(-0.32, 0.48, k);
      rotX = lerp(0.08, 0.05, k);
      explode = 0;
    } else if (p <= 0.5) {
      const k = (p - 0.25) / 0.25;
      targetX = isMobile ? 0 : lerp(-1.55, 0, k);
      targetY = isMobile ? lerp(0.95, 0.78, k) : lerp(0.05, 0.08, k);
      targetScale = isMobile ? 0.58 : lerp(0.96, 0.92, k);
      rotY = lerp(0.48, 0.12, k);
      rotX = lerp(0.05, 0.15, k);
      explode = k;
    } else if (p <= 0.75) {
      const k = (p - 0.5) / 0.25;
      targetX = isMobile ? 0 : lerp(0, 1.55, k);
      targetY = isMobile ? lerp(0.78, 0.95, k) : lerp(0.08, 0, k);
      targetScale = isMobile ? lerp(0.58, 0.66, k) : lerp(0.92, 1.0, k);
      rotY = lerp(0.12, Math.PI * 0.95, k);
      rotX = lerp(0.15, -0.06, k);
      explode = 1 - k;
    } else {
      const k = Math.min(1, (p - 0.75) / 0.25);
      targetX = isMobile ? 0 : lerp(1.55, 0, k);
      targetY = isMobile ? lerp(0.95, 1.12, k) : lerp(0, -0.1, k);
      targetScale = isMobile ? lerp(0.66, 0.54, k) : lerp(1.0, 0.86, k);
      rotY = lerp(Math.PI * 0.95, Math.PI * 2.0, k);
      rotX = lerp(-0.06, 0.08, k);
      explode = 0;
    }

    const idleSpin = reducedMotion ? 0 : Math.sin(t * 0.45) * 0.18;
    const floatY = reducedMotion ? 0 : Math.sin(t * 1.2) * 0.05;
    const mouseLeanX = reducedMotion || isMobile ? 0 : scrollRef.current.mouseY * 0.12;
    const mouseLeanY = reducedMotion || isMobile ? 0 : scrollRef.current.mouseX * 0.18;

    rootRef.current.position.x = lerp(rootRef.current.position.x, targetX, 0.1);
    rootRef.current.position.y = lerp(rootRef.current.position.y, targetY + floatY, 0.1);
    const s = lerp(rootRef.current.scale.x, targetScale, 0.1);
    rootRef.current.scale.setScalar(s);
    rootRef.current.rotation.y = lerp(rootRef.current.rotation.y, rotY + idleSpin + mouseLeanY, 0.08);
    rootRef.current.rotation.x = lerp(rootRef.current.rotation.x, rotX + mouseLeanX, 0.08);

    const exScale = explode * (isMobile ? 0.65 : 1.0);
    TILES.forEach((tile, idx) => {
      const g = tileRefs.current[idx];
      if (!g) return;
      const bob = reducedMotion ? 0 : Math.sin(t * 1.3 + tile.phase) * 0.06;
      g.position.x = lerp(g.position.x, tile.basePos[0] + tile.explodeVec[0] * exScale, 0.12);
      g.position.y = lerp(g.position.y, tile.basePos[1] + tile.explodeVec[1] * exScale + bob, 0.12);
      g.position.z = lerp(g.position.z, tile.basePos[2] + tile.explodeVec[2] * exScale, 0.12);
    });

    if (shadowRef.current) {
      shadowRef.current.position.x = rootRef.current.position.x;
      shadowRef.current.scale.setScalar(1 + explode * 0.25);
    }
  });

  return (
    <>
      <ambientLight intensity={theme === 'light' ? 1.05 : 0.75} />
      <directionalLight position={[4, 5, 5]} intensity={1.35} color="#ffffff" castShadow={!isMobile} />
      <directionalLight position={[-4, 2, -4]} intensity={1.15} color="#e1306c" />
      <pointLight position={[0, -2.5, 2.5]} intensity={0.65} color="#833ab4" />

      <group ref={rootRef}>
        {TILES.map((tile, idx) => (
          <group
            key={tile.id}
            ref={(el) => {
              tileRefs.current[idx] = el;
            }}
            position={tile.basePos}
            rotation={tile.tilt}
            scale={tile.scale}
          >
            {/* Sleek 3D tile slab */}
            <mesh material={bodyMat} castShadow={!isMobile}>
              <boxGeometry args={[0.76, 0.76, 0.1]} />
            </mesh>
            {/* Subtle metallic bezel */}
            <mesh material={rimMat} position={[0, 0, -0.02]}>
              <boxGeometry args={[0.8, 0.8, 0.06]} />
            </mesh>
            {/* Front crisp social brand logo face */}
            <mesh position={[0, 0, 0.055]}>
              <planeGeometry args={[0.72, 0.72]} />
              <meshBasicMaterial map={textures[tile.id]} transparent />
            </mesh>
            {/* Back crisp social brand logo face (visible on 75% back turn) */}
            <mesh position={[0, 0, -0.055]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[0.72, 0.72]} />
              <meshBasicMaterial map={textures[tile.id]} transparent />
            </mesh>
          </group>
        ))}
      </group>

      {!isMobile && (
        <mesh ref={shadowRef} position={[0, -1.8, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.5, 24]} />
          <meshBasicMaterial
            color={theme === 'light' ? '#833ab4' : '#000000'}
            transparent
            opacity={theme === 'light' ? 0.08 : 0.3}
          />
        </mesh>
      )}
    </>
  );
};

interface ReelCoreCanvasProps {
  scrollRef: React.MutableRefObject<ScrollStateRef>;
  reducedMotion: boolean;
  theme?: 'light' | 'dark';
}

const ReelCoreCanvas: React.FC<ReelCoreCanvasProps> = ({
  scrollRef,
  reducedMotion,
  theme = 'light',
}) => {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <Canvas
      dpr={isMobile ? 1 : [1, 1.5]}
      shadows={!isMobile}
      camera={{ position: [0, 0, 5.8], fov: 42 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ width: '100%', height: '100%' }}
    >
      <SocialLogoCluster
        scrollRef={scrollRef}
        isMobile={isMobile}
        reducedMotion={reducedMotion}
        theme={theme}
      />
    </Canvas>
  );
};

export default ReelCoreCanvas;
