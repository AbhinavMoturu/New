import { useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { fadeIn, animateSections } from './utils/animations';
import Scene3D from './components/Scene3D';
import Section from './components/Section';
import Card from './components/Card';
import './App.css';

function Logo() {
  const mesh = useRef();
  useFrame(() => {
    if (mesh.current) {
      mesh.current.rotation.x += 0.01;
      mesh.current.rotation.y += 0.01;
    }
  });
  return (
    <mesh ref={mesh}>
      <torusGeometry args={[1, 0.4, 16, 100]} />
      <meshStandardMaterial color="orange" />
    </mesh>
  );
}

const SERVICES = ['Brand Strategy', 'Digital Marketing', 'Design & Identity'];

function App() {
  useEffect(() => {
    fadeIn('.tagline', { duration: 1 });
    animateSections('.section');
  }, []);

  return (
    <div>
      <header className="hero">
        <Scene3D>
          <Logo />
        </Scene3D>
        <h1>Envees</h1>
        <p className="tagline">The Art of Hospitality, Engineered.</p>
      </header>

      <Section title="Vision &amp; Mission">
        <p>
          We craft unforgettable experiences, blending bold strategy with artistic
          flair to elevate hospitality brands.
        </p>
      </Section>

      <Section title="Services">
        <div className="cards">
          {SERVICES.map((service) => (
            <Card key={service} label={service} />
          ))}
        </div>
      </Section>
    </div>
  );
}

export default App;
