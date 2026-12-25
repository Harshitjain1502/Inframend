import { Canvas, useFrame } from '@react-three/fiber'
import { Float, OrbitControls, Text } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import { useMemo } from 'react'
import * as THREE from 'three'

interface RoadSceneProps {
	playing?: boolean
	replayKey?: number
}

function createAsphaltTexture() {
	const canvas = document.createElement('canvas')
	canvas.width = 512
	canvas.height = 512
	const context = canvas.getContext('2d')
	if (!context) return new THREE.CanvasTexture(canvas)

	context.fillStyle = '#777a72'
	context.fillRect(0, 0, canvas.width, canvas.height)
	let seed = 48271
	const random = () => {
		seed = (seed * 16807) % 2147483647
		return (seed - 1) / 2147483646
	}
	for (let i = 0; i < 26000; i++) {
		const shade = Math.floor(65 + random() * 125)
		const size = 0.4 + random() * 1.8
		context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.08 + random() * 0.2})`
		context.fillRect(random() * 512, random() * 512, size, size)
	}

	const texture = new THREE.CanvasTexture(canvas)
	texture.colorSpace = THREE.SRGBColorSpace
	texture.wrapS = THREE.RepeatWrapping
	texture.wrapT = THREE.RepeatWrapping
	texture.repeat.set(2.4, 3.2)
	texture.anisotropy = 8
	return texture
}

function Road({ playing, replayKey }: RoadSceneProps) {
	const asphaltTexture = useMemo(() => createAsphaltTexture(), [])
	const scan = useRef<THREE.Mesh>(null)
	const road = useRef<THREE.Group>(null)
	const roller = useRef<THREE.Group>(null)
	const patch = useRef<THREE.Mesh>(null)

	useEffect(() => {
		if (scan.current) scan.current.position.z = -3.8
	}, [replayKey])

	useEffect(() => () => asphaltTexture.dispose(), [asphaltTexture])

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
				<meshStandardMaterial color="#303732" roughness={0.98} />
			</mesh>
			<mesh receiveShadow position={[0, 0.02, -0.1]}>
				<boxGeometry args={[6.9, 0.06, 8.7]} />
				<meshStandardMaterial map={asphaltTexture} bumpMap={asphaltTexture} bumpScale={0.035} color="#a2a69b" roughness={0.97} />
			</mesh>

			{[-2.2, 2.2].map(x => (
				<mesh key={x} position={[x, 0.08, 0]}>
					<boxGeometry args={[0.13, 0.025, 8.5]} />
					<meshStandardMaterial color="#c6c9bd" roughness={0.82} />
				</mesh>
			))}
			{[-3.2, -1.6, 0, 1.6, 3.2].map(z => (
				<mesh key={z} position={[0, 0.09, z]}>
					<boxGeometry args={[0.09, 0.026, 0.72]} />
					<meshStandardMaterial color="#b8bdb3" roughness={0.85} />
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
				<meshBasicMaterial color="#8bd8b2" />
			</mesh>
			<mesh position={[1.05, 0.22, 2.45]}>
				<coneGeometry args={[0.11, 0.36, 18]} />
				<meshStandardMaterial color="#9abbd2" roughness={0.72} />
			</mesh>

			<mesh ref={scan} position={[0, 0.11, -3.8]}>
				<boxGeometry args={[6.75, 0.018, 0.022]} />
				<meshBasicMaterial color="#8bd8b2" transparent opacity={0.92} />
			</mesh>
			<mesh position={[0, 0.13, -3.8]} rotation={[Math.PI / 2, 0, 0]}>
				<ringGeometry args={[0.08, 0.19, 32]} />
				<meshBasicMaterial color="#8bd8b2" transparent opacity={0.28} side={THREE.DoubleSide} />
			</mesh>
			<mesh ref={patch} position={[-0.72, 0.16, 1.15]} rotation={[0, 0.12, 0]}>
				<circleGeometry args={[0.58, 32]} />
					<meshStandardMaterial color="#454943" roughness={0.99} />
			</mesh>
			<group ref={roller} position={[2.1, 0.38, -2.6]}>
				<mesh position={[0, 0.18, 0]}>
					<boxGeometry args={[0.55, 0.28, 0.7]} />
					<meshStandardMaterial color="#bd9857" roughness={0.78} />
				</mesh>
				<mesh position={[0, -0.12, 0.22]} rotation={[0, 0, Math.PI / 2]}>
					<cylinderGeometry args={[0.22, 0.22, 0.68, 20]} />
					<meshStandardMaterial color="#aeb4a9" metalness={0.2} roughness={0.58} />
				</mesh>
				<mesh position={[0.2, 0.38, 0.1]}>
					<boxGeometry args={[0.08, 0.28, 0.08]} />
					<meshStandardMaterial color="#8bd8b2" roughness={0.7} />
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
				<meshBasicMaterial color={i % 3 === 0 ? '#7a8077' : '#404840'} transparent opacity={0.32} />
			</mesh>
		)
	}
	return <group>{dots}</group>
}

function Grid() {
	const lines = []
	for (let i = -5; i <= 5; i++) {
		lines.push(<mesh key={`x${i}`} position={[i, -0.42, 0]}><boxGeometry args={[0.018, 0.01, 10]} /><meshBasicMaterial color="#64786d" transparent opacity={0.11} /></mesh>)
		lines.push(<mesh key={`z${i}`} position={[0, -0.42, i]}><boxGeometry args={[10, 0.01, 0.018]} /><meshBasicMaterial color="#64786d" transparent opacity={0.11} /></mesh>)
	}
	return <group>{lines}</group>
}

export default function RoadScene({ playing = true, replayKey = 0 }: RoadSceneProps) {
	return (
		<Canvas dpr={[1, 1.75]} gl={{antialias:true,alpha:false,powerPreference:'high-performance'}} onCreated={({gl})=>{gl.shadowMap.enabled=true;gl.shadowMap.type=THREE.PCFShadowMap;gl.toneMapping=THREE.ACESFilmicToneMapping;gl.toneMappingExposure=1.12;gl.outputColorSpace=THREE.SRGBColorSpace}} camera={{position:[7.2,6.4,8],fov:38}}>
			<color attach="background" args={["#151b18"]} />
			<fog attach="fog" args={["#151b18", 10, 16]} />
			<hemisphereLight args={["#dce8dc", "#252a26", 1.1]} />
			<ambientLight intensity={0.48} />
			<directionalLight castShadow position={[4, 8, 3]} intensity={2.4} shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-7} shadow-camera-right={7} shadow-camera-top={7} shadow-camera-bottom={-7} />
			<directionalLight position={[-4, 3, -5]} intensity={0.55} color="#b8cdbd" />
			<Grid />
			<Road playing={playing} replayKey={replayKey} />
			<SurfaceDetail />
			{[-3.02, 3.02].map(x => (
				<mesh key={x} position={[x, 0.11, 0]}>
					<boxGeometry args={[0.16, 0.09, 8.7]} />
					<meshStandardMaterial color="#72786f" roughness={0.82} />
				</mesh>
			))}
			<OrbitControls enablePan={false} enableZoom={false} enableDamping dampingFactor={0.08} minPolarAngle={Math.PI / 3.4} maxPolarAngle={Math.PI / 2.15} />
		</Canvas>
	)
}