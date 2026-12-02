// ---------------------------------------------------------------------------
// Planets — a system of orbiting celestial bodies.
// Supports dynamic updates of planetary positions for the "revealed" chart state.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export interface PlanetDef {
    name: string;
    color: string;
    size: number;
    orbitRadius: number;
    speed: number;       // rad/s for demo orbit
    inclination: number;  // tilt of orbital plane
    phase: number;        // starting angle
    glowColor: string;
}

// Default demo positions for the Landing Page/Idle state.
// Full Solar System (Sun..Pluto) — the Western Observatory uses all of them.
const DEFAULT_PLANETS: PlanetDef[] = [
    { name: 'Sun',     color: '#ffcc00', size: 0.32, orbitRadius: 6.0,  speed: 0.22, inclination: 0.0,   phase: 0.0, glowColor: '#fff4bc' },
    { name: 'Moon',    color: '#e2e8f0', size: 0.22, orbitRadius: 7.0,  speed: 0.30, inclination: 0.05,  phase: 2.0, glowColor: '#e0e7ff' },
    { name: 'Mercury', color: '#d4af37', size: 0.15, orbitRadius: 8.0,  speed: 0.15, inclination: 0.1,   phase: 0.7, glowColor: '#f5e7b0' },
    { name: 'Venus',   color: '#e8c96a', size: 0.24, orbitRadius: 10.0, speed: 0.11, inclination: -0.1,  phase: 1.6, glowColor: '#fcefb8' },
    { name: 'Earth',   color: '#5b93ff', size: 0.25, orbitRadius: 12.0, speed: 0.09, inclination: 0.0,   phase: 3.2, glowColor: '#9fd0ff' },
    { name: 'Mars',    color: '#e07a55', size: 0.20, orbitRadius: 14.0, speed: 0.08, inclination: 0.15,  phase: 2.9, glowColor: '#ff9d78' },
    { name: 'Jupiter', color: '#ffb347', size: 0.50, orbitRadius: 17.0, speed: 0.05, inclination: -0.05, phase: 4.4, glowColor: '#ffd98a' },
    { name: 'Saturn',  color: '#e7d7a8', size: 0.44, orbitRadius: 20.0, speed: 0.04, inclination: 0.12,  phase: 5.1, glowColor: '#f4e7c0' },
    { name: 'Uranus',  color: '#9adce0', size: 0.32, orbitRadius: 23.0, speed: 0.03, inclination: -0.12, phase: 1.0, glowColor: '#c9f0ff' },
    { name: 'Neptune', color: '#6a8cff', size: 0.31, orbitRadius: 26.0, speed: 0.02, inclination: 0.08,  phase: 3.0, glowColor: '#a8c8ff' },
    { name: 'Pluto',   color: '#c9a88a', size: 0.14, orbitRadius: 29.0, speed: 0.01, inclination: 0.25,  phase: 5.5, glowColor: '#e8cdbd' },
];

interface PlanetBody {
    mesh: THREE.Mesh;
    glow: THREE.Sprite;
    highlight: THREE.Sprite;
    def: PlanetDef;
    targetPos: THREE.Vector3;
    currentPos: THREE.Vector3;
}

export class Planets {
    public readonly group: THREE.Group;
    private readonly bodies: Map<string, PlanetBody> = new Map();
    private readonly glowTexture: THREE.Texture;

    constructor() {
        this.group = new THREE.Group();
        this.glowTexture = Planets.makeGlowTexture();
        this.initDemoPlanets();
    }

    private initDemoPlanets() {
        for (const def of DEFAULT_PLANETS) {
            this.createPlanet(def);
        }
    }

    private createPlanet(def: PlanetDef) {
        // Orbit line
        const ringPts: THREE.Vector3[] = [];
        const seg = 128;
        for (let i = 0; i <= seg; i++) {
            const a = (i / seg) * Math.PI * 2;
            ringPts.push(new THREE.Vector3(Math.cos(a) * def.orbitRadius, Math.sin(a) * def.orbitRadius, 0));
        }
        const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
        const ringMat = new THREE.LineBasicMaterial({
            color: 0x6366f1,
            transparent: true,
            opacity: 0.10,
            depthWrite: false,
        });
        const ring = new THREE.LineLoop(ringGeo, ringMat);
        ring.rotation.x = def.inclination;
        this.group.add(ring);

        // Sphere
        const geo = new THREE.SphereGeometry(def.size, 32, 32);
        const mat = new THREE.MeshBasicMaterial({ color: def.color });
        const mesh = new THREE.Mesh(geo, mat);
        this.group.add(mesh);

        // Glow
        const glowMat = new THREE.SpriteMaterial({
            map: this.glowTexture,
            color: def.glowColor,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            opacity: 0.78,
        });
        const glow = new THREE.Sprite(glowMat);
        const gs = def.size * 3.6;
        glow.scale.set(gs, gs, 1);
        this.group.add(glow);

        // Highlight
        const hlMat = new THREE.SpriteMaterial({
            map: this.glowTexture,
            color: 0xffffff,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            opacity: 0.9,
        });
        const highlight = new THREE.Sprite(hlMat);
        const hs = def.size * 1.35;
        highlight.scale.set(hs, hs, 1);
        this.group.add(highlight);

        this.bodies.set(def.name, {
            mesh, glow, highlight, def,
            targetPos: mesh.position.clone(),
            currentPos: mesh.position.clone(),
        });
    }

    /**
     * Update planetary positions based on astrology data.
     * data: { planetName: longitudeInDegrees }
     */
    public updateChart(data: Record<string, number>) {
        for (const [name, longitude] of Object.entries(data)) {
            const body = this.bodies.get(name);
            if (!body) continue;

            // Convert longitude to 3D position (on orbit radius)
            const rad = (longitude * Math.PI) / 180;
            const r = body.def.orbitRadius;
            const x = Math.cos(rad) * r;
            const z = Math.sin(rad) * r;
            const cosI = Math.cos(body.def.inclination);
            const sinI = Math.sin(body.def.inclination);
            
            body.targetPos.set(x, z * sinI, z * cosI);
        }
    }

    public update(time: number, dt: number, reducedMotion: boolean) {
        const speedScale = reducedMotion ? 0.0 : 1.0;
        for (const [name, b] of this.bodies) {
            // If no explicit target, use demo orbit
            if (b.def.speed !== 0 && b.targetPos.length() === 0) {
                const a = b.def.phase + time * b.def.speed * speedScale;
                const r = b.def.orbitRadius;
                const x = Math.cos(a) * r;
                const z = Math.sin(a) * r;
                const cosI = Math.cos(b.def.inclination);
                const sinI = Math.sin(b.def.inclination);
                b.targetPos.set(x, z * sinI, z * cosI);
            }

            // Smoothly interpolate currentPos toward targetPos (easing)
            const lerpFactor = 1 - Math.exp(-dt * 2.0);
            b.currentPos.lerp(b.targetPos, lerpFactor);

            b.mesh.position.copy(b.currentPos);
            b.glow.position.copy(b.currentPos);
            b.highlight.position.copy(b.currentPos);
            b.mesh.rotation.y += 0.01 * speedScale;
        }
    }

    public dispose() {
        this.group.children.forEach(child => {
            if (child instanceof THREE.Mesh) {
                child.geometry.dispose();
                (child.material as THREE.Material).dispose();
            } else if (child instanceof THREE.Sprite) {
                (child.material as THREE.Material).dispose();
            } else if (child instanceof THREE.LineLoop || child instanceof THREE.LineSegments) {
                child.geometry.dispose();
                (child.material as THREE.Material).dispose();
            }
        });
        this.glowTexture.dispose();
    }

    private static makeGlowTexture(): THREE.Texture {
        const size = 128;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d')!;
        const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
        g.addColorStop(0.0, 'rgba(255,255,255,1)');
        g.addColorStop(0.10, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.22, 'rgba(255,255,255,0.55)');
        g.addColorStop(0.45, 'rgba(255,255,255,0.18)');
        g.addColorStop(0.75, 'rgba(255,255,255,0.04)');
        g.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0,0,size,size);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
    }
}
