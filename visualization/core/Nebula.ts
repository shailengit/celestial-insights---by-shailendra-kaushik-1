// ---------------------------------------------------------------------------
// Nebula — soft cosmic clouds rendered as large billboarded planes with a
// procedural radial-falloff texture. Slow drift and parallax. Atmospheric,
// not overwhelming. Two colour regions: cool indigo and warm violet.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

interface NebulaCloud {
    sprite: THREE.Sprite;
    speed: THREE.Vector2;
    phase: number;
    basePos: THREE.Vector3;
}

export class Nebula {
    public readonly group: THREE.Group;
    private readonly clouds: NebulaCloud[] = [];
    private readonly material: THREE.SpriteMaterial;
    private readonly radius: number;

    constructor(radius: number) {
        this.radius = radius;
        this.group = new THREE.Group();

        const texture = Nebula.createCloudTexture();
        this.material = new THREE.SpriteMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
            // NormalBlending (not Additive) so the nebula does not ADD light
            // to the background. On a pure-black clear color it contributes
            // almost nothing, preserving the jet-black background while
            // leaving a barely-perceptible atmospheric tint in the corners.
            blending: THREE.NormalBlending,
            opacity: 0.12,
        });

        // Reference profile: background is near-true black with a blue bias
        // (R<G<B) and a tiny warm-gold accent. Clouds are deep blue (not
        // purple) at very low opacity so the background reads as deep black
        // and the bright accents stand out with extreme contrast.

        // Deep blue cloud (left/back) — the dominant atmospheric tone
        this.addCloud({
            color: new THREE.Color('#0a1a3a'),
            scale: radius * 1.6,
            position: new THREE.Vector3(-radius * 0.9, radius * 0.25, -radius * 0.6),
            speed: new THREE.Vector2(0.012, 0.006),
            phase: 0,
        });
        // Darker blue cloud (right) — keeps the blue bias, avoids purple
        this.addCloud({
            color: new THREE.Color('#0c1430'),
            scale: radius * 1.4,
            position: new THREE.Vector3(radius * 0.8, -radius * 0.15, -radius * 0.5),
            speed: new THREE.Vector2(-0.010, 0.008),
            phase: 1.2,
        });
        // Faint blue whisper (bottom)
        this.addCloud({
            color: new THREE.Color('#0a1230'),
            scale: radius * 1.5,
            position: new THREE.Vector3(radius * 0.1, -radius * 0.6, -radius * 0.7),
            speed: new THREE.Vector2(0.007, -0.005),
            phase: 2.4,
        });
        // Very faint warm-gold whisper (top) — echoes the reference's warm accents
        this.addCloud({
            color: new THREE.Color('#3a2a18'),
            scale: radius * 1.0,
            position: new THREE.Vector3(0.1 * radius, radius * 0.7, -radius * 0.4),
            speed: new THREE.Vector2(-0.006, 0.004),
            phase: 3.1,
            opacity: 0.10,
        });
    }

    private addCloud(opts: {
        color: THREE.Color;
        scale: number;
        position: THREE.Vector3;
        speed: THREE.Vector2;
        phase: number;
        opacity?: number;
    }) {
        const mat = this.material.clone();
        mat.color = opts.color;
        if (opts.opacity !== undefined) mat.opacity = opts.opacity;
        const sprite = new THREE.Sprite(mat);
        sprite.position.copy(opts.position);
        const s = opts.scale;
        sprite.scale.set(s, s, 1);
        this.group.add(sprite);
        this.clouds.push({ sprite, speed: opts.speed, phase: opts.phase, basePos: opts.position.clone() });
    }

    public update(time: number) {
        for (const c of this.clouds) {
            const t = time * 0.05 + c.phase;
            c.sprite.position.x = c.basePos.x + Math.sin(t * c.speed.x * 10) * 1.2;
            c.sprite.position.y = c.basePos.y + Math.cos(t * c.speed.y * 10) * 0.9;
        }
    }

    public dispose() {
        for (const c of this.clouds) (c.sprite.material as THREE.SpriteMaterial).dispose();
        this.material.dispose();
        if (this.material.map) this.material.map.dispose();
    }

    // Procedural soft cloud texture (radial with fractal-ish noise). Cached.
    private static _cloudTex: THREE.Texture | null = null;
    private static createCloudTexture(): THREE.Texture {
        if (Nebula._cloudTex) return Nebula._cloudTex;
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        const img = ctx.createImageData(size, size);
        const cx = size / 2, cy = size / 2;
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = (x - cx) / cx;
                const dy = (y - cy) / cy;
                const d = Math.sqrt(dx * dx + dy * dy);
                // Soft radial with noise
                const n = (Math.sin(x * 0.07) * Math.cos(y * 0.09) + Math.sin(x * 0.21 + y * 0.13)) * 0.5;
                const falloff = Math.max(0, 1 - d);
                const a = Math.pow(falloff, 2.2) * (0.55 + 0.45 * n);
                const i = (y * size + x) * 4;
                img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
                img.data[i + 3] = Math.round(a * 255);
            }
        }
        ctx.putImageData(img, 0, 0);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        Nebula._cloudTex = tex;
        return tex;
    }
}
