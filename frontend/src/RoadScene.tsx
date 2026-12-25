import { Canvas, useFrame } from '@react-three/fiber'
import { Float, OrbitControls, Text } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

interface RoadSceneProps {
	playing?: boolean
	replayKey?: number
}

function Road({ playing, replayKey }: RoadSceneProps) {
	const scan = useRef<THREE.Mesh>(null)
	const road = useRef<THREE.Group>(null)
	const roller = useRef<THREE.Group>(null)
	const patch = useRef<THREE.Mesh>(null)

	useEffect(() => {
		if (scan.current) scan.current.position.z = -3.8
	}, [replayKey])

	useFrame(({ clock }, delta) => {
		if (scan.current && playing) {
			scan.current.position.z += delta * 0.72
			if (scan.current.position.z > 3.9) scan.current.position.z = -3.8
		}
		if (road.current) {
			road.current.rotation.y = -0.12 + Math.sin(clock.elapsedTime * 0.18) * 0.035
		}
		if (roller.current && playing) {
			roller.current.position.z = -2.6 + ((clock.elapsedTime * 0.34) % 5.8)
		}
		if (patch.current && playing) {
			const pulse = 0.72 + (Math.sin(clock.elapsedTime * 1.15) + 1) * 0.14
			patch.current.scale.set(pulse, pulse, pulse)
		}
	})

	return (
		<group ref={road} rotation={[0, -0.12, 0]}>
			<mesh receiveShadow position={[0, -0.22, 0]}>
				<boxGeometry args={[7.2, 0.38, 9.2]} />
				<meshStandardMaterial color="#202e3a" roughness={0.92} />
			</mesh>
			<mesh receiveShadow position={[0, 0.02, -0.1]}>
				<boxGeometry args={[6.9, 0.06, 8.7]} />
				<meshStandardMaterial color="#303d48" roughness={0.86} />
			</mesh>

			{[-2.2, 2.2].map(x => (
				<mesh key={x} position={[x, 0.08, 0]}>
					<boxGeometry args={[0.13, 0.025, 8.5]} />
					<meshStandardMaterial color="#edf3f4" roughness={0.6} />
				</mesh>
			))}
			{[-3.2, -1.6, 0, 1.6, 3.2].map(z => (
				<mesh key={z} position={[0, 0.09, z]}>
					<boxGeometry args={[0.09, 0.026, 0.72]} />
					<meshStandardMaterial color="#dfe8eb" roughness={0.65} />
				</mesh>
			))}

			<mesh position={[-0.72, 0.115, 1.15]} scale={[0.62, 0.018, 0.42]} rotation={[0, 0.12, 0]}>
				<cylinderGeometry args={[1, 1.12, 0.7, 28]} />
				<meshStandardMaterial color="#101820" roughness={1} />
			</mesh>
			<mesh position={[-0.72, 0.14, 1.15]} rotation={[0, 0.12, 0]}>
				<torusGeometry args={[0.55, 0.025, 8, 32]} />
				<meshBasicMaterial color="#24d3c5" transparent opacity={0.9} />
			</mesh>

			{[
				{ p: [-0.72, 0.12, 1.15] as [number, number, number], label: 'Pothole', color: '#ff646b', w: 1.25, h: 0.82 },
				{ p: [1.12, 0.12, -0.82] as [number, number, number], label: 'Longitudinal', color: '#24d3c5', w: 0.72, h: 1.55 },
				{ p: [-1.32, 0.12, -2.42] as [number, number, number], label: 'Transverse', color: '#55a8ff', w: 1.35, h: 0.48 }
			].map((item, i) => (
				<group key={item.label} position={item.p}>
					<mesh position={[0, 0.05, 0]}>
						<planeGeometry args={[item.w, item.h]} />
						<meshBasicMaterial color={item.color} transparent opacity={0.11} side={THREE.DoubleSide} depthWrite={false} />
					</mesh>
					<lineSegments position={[0, 0.052, 0]}>
						<edgesGeometry args={[new THREE.PlaneGeometry(item.w, item.h)]} />
						<lineBasicMaterial color={item.color} transparent opacity={0.95} />
					</lineSegments>
					<Float speed={1.2 + i * 0.18} floatIntensity={0.09}>
						<group position={[0, i === 1 ? 0.78 : 0.68, 0]}>
							<Text fontSize={0.13} color="#f2f6fc" anchorX="center" anchorY="middle" outlineWidth={0.012} outlineColor="#08111f">
								{item.label.toUpperCase()}
							</Text>
						</group>
					</Float>
				</group>
			))}

			<mesh position={[1.05, 0.43, 2.45]}>
				<sphereGeometry args={[0.075, 16, 16]} />
				<meshBasicMaterial color="#24d3c5" />
			</mesh>
			<mesh position={[1.05, 0.22, 2.45]}>
				<coneGeometry args={[0.11, 0.36, 18]} />
				<meshStandardMaterial color="#55a8ff" />
			</mesh>

			<mesh ref={scan} position={[0, 0.11, -3.8]}>
				<boxGeometry args={[6.75, 0.018, 0.022]} />
				<meshBasicMaterial color="#24d3c5" transparent opacity={0.92} />
			</mesh>
			<mesh position={[0, 0.13, -3.8]} rotation={[Math.PI / 2, 0, 0]}>
				<ringGeometry args={[0.08, 0.19, 32]} />
				<meshBasicMaterial color="#24d3c5" transparent opacity={0.28} side={THREE.DoubleSide} />
			</mesh>
			<mesh ref={patch} position={[-0.72, 0.16, 1.15]} rotation={[0, 0.12, 0]}>
				<circleGeometry args={[0.58, 32]} />
				<meshStandardMaterial color="#465763" roughness={0.95} />
			</mesh>
			<group ref={roller} position={[2.1, 0.38, -2.6]}>
				<mesh position={[0, 0.18, 0]}>
					<boxGeometry args={[0.55, 0.28, 0.7]} />
					<meshStandardMaterial color="#55a8ff" roughness={0.55} />
				</mesh>
				<mesh position={[0, -0.12, 0.22]} rotation={[0, 0, Math.PI / 2]}>
					<cylinderGeometry args={[0.22, 0.22, 0.68, 20]} />
					<meshStandardMaterial color="#dfe8eb" metalness={0.35} roughness={0.35} />
				</mesh>
				<mesh position={[0.2, 0.38, 0.1]}>
					<boxGeometry args={[0.08, 0.28, 0.08]} />
					<meshStandardMaterial color="#24d3c5" />
				</mesh>
			</group>
		</group>
	)
}

function SurfaceDetail() {
	const dots = []
	for (let i = 0; i < 90; i++) {
		const x = ((i * 47) % 690) / 100 - 3.45
		const z = ((i * 83) % 850) / 100 - 4.25
		if (Math.abs(x) > 2.9) continue
		dots.push(
			<mesh key={i} position={[x, 0.071, z]}>
				<circleGeometry args={[0.018 + (i % 4) * 0.004, 8]} />
				<meshBasicMaterial color={i % 3 === 0 ? '#55636b' : '#263640'} transparent opacity={0.46} />
			</mesh>
		)
	}
	return <group>{dots}</group>
}

function Grid() {
	const lines = []
	for (let i = -5; i <= 5; i++) {
		lines.push(<mesh key={`x${i}`} position={[i, -0.42, 0]}><boxGeometry args={[0.018, 0.01, 10]} /><meshBasicMaterial color="#1a4a50" transparent opacity={0.24} /></mesh>)
		lines.push(<mesh key={`z${i}`} position={[0, -0.42, i]}><boxGeometry args={[10, 0.01, 0.018]} /><meshBasicMaterial color="#1a4a50" transparent opacity={0.24} /></mesh>)
	}
	return <group>{lines}</group>
}

export default function RoadScene({ playing = true, replayKey = 0 }: RoadSceneProps) {
	return (
		<Canvas shadows="soft" dpr={[1,2]} gl={{antialias:true,alpha:false,powerPreference:'high-performance'}} onCreated={({gl})=>{gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.12;gl.outputColorSpace=THREE.SRGBColorSpace}} camera={{position:[7.2,6.4,8],fov:38}}>
			<color attach="background" args={["#0e1a28"]} />
			<fog attach="fog" args={["#0e1a28", 10, 16]} />
			<ambientLight intensity={1.35} />
			<directionalLight castShadow position={[5, 8, 4]} intensity={2.1} shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
			<Grid />
			<Road playing={playing} replayKey={replayKey} />
			<SurfaceDetail />
			{[-3.02, 3.02].map(x => (
				<mesh key={x} position={[x, 0.11, 0]}>
					<boxGeometry args={[0.16, 0.09, 8.7]} />
					<meshStandardMaterial color="#73818a" roughness={0.7} />
				</mesh>
			))}
			<OrbitControls enablePan={false} enableZoom={false} minPolarAngle={Math.PI / 3.4} maxPolarAngle={Math.PI / 2.15} />
		</Canvas>
	)
}