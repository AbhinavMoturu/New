import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';

export default function Scene3D({ children, cameraPosition = [0, 0, 4] }) {
  return (
    <div className="canvas-container">
      <Canvas camera={{ position: cameraPosition }}>
        <ambientLight intensity={0.5} />
        <pointLight position={[10, 10, 10]} />
        {children}
        <OrbitControls enableZoom={false} />
      </Canvas>
    </div>
  );
}
