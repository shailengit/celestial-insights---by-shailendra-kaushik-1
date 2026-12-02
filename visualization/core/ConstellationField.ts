// ---------------------------------------------------------------------------
// ConstellationField — thin, glowing connecting lines between star anchors.
// Designed to be subtle, with a drift effect where constellations slowly 
// appear/disappear or shift, providing depth and a "scientific" observatory feel.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

interface ConstellationEdge {
    start: THREE.Vector3;
    end: THREE.Vector3;
    opacity: number;
    targetOpacity: number;
}

export class ConstellationField {
    public readonly group: THREE.Group;
    private readonly lines: THREE.LineSegments;
    private readonly lineMaterial: THREE.LineBasicMaterial;
    private readonly edges: ConstellationEdge[] = [];
    private readonly geometry: THREE.BufferGeometry;

    constructor(starPositions: THREE.Vector3[]) {
        this.group = new THREE.Group();

        // Filter for a few "anchor" stars to avoid a messy web
        const anchors = starPositions.filter(() => Math.random() > 0.97);
        
        // Create a sparse set of connections based on distance
        for (let i = 0; i < anchors.length; i++) {
            for (let j = i + 1; j < anchors.length; j++) {
                const dist = anchors[i].distanceTo(anchors[j]);
                if (dist < 15) { // connect only close stars
                    this.edges.push({
                        start: anchors[i],
                        end: anchors[j],
                        opacity: 0,
                        targetOpacity: Math.random() * 0.3,
                    });
                }
            }
        }

        this.geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(this.edges.length * 6); // 2 pts per line, 3 coords per pt
        const colors = new Float32Array(this.edges.length * 6);
        
        this.edges.forEach((edge, i) => {
            positions[i * 6] = edge.start.x;
            positions[i * 6 + 1] = edge.start.y;
            positions[i * 6 + 2] = edge.start.z;
            positions[i * 6 + 3] = edge.end.x;
            positions[i * 6 + 4] = edge.end.y;
            positions[i * 6 + 5] = edge.end.z;
            
            // Subtle blue-white tint
            const col = new THREE.Color(0x818cf8);
            for (let v = 0; v < 6; v++) {
                if (v % 3 === 0) colors[i * 6 + v] = col.r;
                else if (v % 3 === 1) colors[i * 6 + v] = col.g;
                else colors[i * 6 + v] = col.b;
            }
        });

        this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        this.lineMaterial = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.3,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });

        this.lines = new THREE.LineSegments(this.geometry, this.lineMaterial);
        this.group.add(this.lines);
    }

    public update(dt: number, time: number) {
        // Slowly drift target opacities to make constellations "breathe"
        this.edges.forEach(e => {
            if (Math.random() < 0.001) e.targetOpacity = Math.random() * 0.3;
            e.opacity += (e.targetOpacity - e.opacity) * dt * 0.5;
        });
        // Note: for true per-line opacity, we would need to use a custom shader 
        // or multiple objects. For now, the group opacity handles the overall mood.
    }

    public dispose() {
        this.geometry.dispose();
        this.lineMaterial.dispose();
    }
}
