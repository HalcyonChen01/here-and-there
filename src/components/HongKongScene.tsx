import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';

interface HongKongSceneProps {
  data: {
    urbanExperience: string;
    feeling: string;
  };
}

// Consistent with cinematic gold theme
const CATEGORY_COLORS: Record<string, string> = {
  'Neon lights': '#f5c26b',      // Warm Gold
  'Crowds': '#ffdfa5',           // Bright Gold
  'High-rise view': '#c89b2b',   // Dark Gold
  'Food': '#e2b059',             // Amber Gold
  'Sounds & smells': '#f7e2bd',  // Pale Gold
};

const GRID_SIZE = 16;
const BLOCK_GAP = 1.1;

export default function HongKongScene({ data }: HongKongSceneProps) {
  const gridRef = useRef<THREE.Group>(null);
  
  const targetColor = useMemo(() => new THREE.Color(CATEGORY_COLORS[data.urbanExperience] || '#888888'), [data.urbanExperience]);
  const baseColor = useMemo(() => new THREE.Color('#222222'), []);
  
  // Define which blocks belong to which category (Spatial regions)
  const blockData = useMemo(() => {
    const items = [];
    const h = GRID_SIZE / 2;
    
    for (let x = -h; x < h; x++) {
      for (let z = -h; z < h; z++) {
        // Determine category assignment based on quadrant
        let category = 'None';
        if (x < 0 && z < 0) category = 'Neon lights';
        else if (x >= 0 && z < 0) category = 'Crowds';
        else if (x < 0 && z >= 0) category = 'High-rise view';
        else if (x >= 0 && z >= 0) category = 'Food';
        
        // Overwrite center with 'Sounds & smells'
        if (Math.abs(x) <= 2 && Math.abs(z) <= 2) {
          category = 'Sounds & smells';
        }

        items.push({
          id: `${x}-${z}`,
          pos: [x * BLOCK_GAP, 0, z * BLOCK_GAP],
          category,
          isTarget: category === data.urbanExperience
        });
      }
    }
    return items;
  }, [data.urbanExperience]);

  useFrame((state) => {
    const time = state.clock.getElapsedTime();
    
    if (gridRef.current) {
      gridRef.current.children.forEach((child: any, i) => {
        if (!child.isMesh) return;
        
        const b = blockData[i];
        if (!b) return;

        // Q4 Emotional Height Logic
        let targetHeight = 0.5;
        let yOffset = 0;
        
        if (b.isTarget) {
          switch (data.feeling) {
            case 'Compression':
              targetHeight = 6;
              break;
            case 'Flux':
              targetHeight = 1.5;
              yOffset = 2 + Math.sin(time * 1.5) * 0.2; // Minor sway, mostly fixed
              break;
            case 'Detachment':
              targetHeight = 1.8;
              break;
            case 'Adaptation':
              // Slow rise animation
              targetHeight = 1 + (Math.min(time * 0.5, 4));
              break;
            case 'Fleeting belonging':
              targetHeight = 3.5;
              break;
            default:
              targetHeight = 1.5;
          }
        }

        // Smoothly lerp height and color (Fade/Move)
        const currentScaleY = child.scale.y;
        const speed = 0.05;
        
        child.scale.y = THREE.MathUtils.lerp(currentScaleY, targetHeight, speed);
        child.position.y = (child.scale.y / 2) + yOffset;

        if (child.material) {
          const mat = child.material as THREE.MeshStandardMaterial;
          const targetCol = b.isTarget ? targetColor : baseColor;
          mat.color.lerp(targetCol, speed);
          mat.emissive.lerp(b.isTarget ? targetCol : new THREE.Color('#000000'), speed);
          mat.emissiveIntensity = b.isTarget ? 0.3 : 0;
        }
      });
    }
  });

  return (
    <>
      <OrbitControls 
        makeDefault
        minDistance={20}
        maxDistance={50}
        maxPolarAngle={Math.PI / 2.5}
        minPolarAngle={Math.PI / 4}
        enablePan={false}
      />
      
      <ambientLight intensity={0.2} />
      <directionalLight position={[10, 20, 10]} intensity={1.5} color="#f5c26b" />
      <pointLight position={[-10, 5, -10]} intensity={1} color="#ffdfa5" />
      
      <fog attach="fog" args={['#020202', 20, 80]} />

      <group ref={gridRef}>
        {blockData.map((b) => (
          <mesh key={b.id} position={[b.pos[0], 0.25, b.pos[2]]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial 
              color="#222222" 
              roughness={0.8}
              metalness={0.1}
            />
          </mesh>
        ))}
      </group>

      {/* Decorative center label - very subtle */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
        <planeGeometry args={[100, 100]} />
        <meshStandardMaterial color="#080808" />
      </mesh>
    </>
  );
}
