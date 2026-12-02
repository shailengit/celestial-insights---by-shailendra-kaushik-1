// ---------------------------------------------------------------------------
// StarField — thousands of distant stars rendered as a single Points cloud.
// Variety in brightness, size, and subtle twinkle/colour. Designed to read
// as a real starfield, not white noise: we bias toward a few brighter
// "anchor" stars and many faint ones, with gentle warm/cool tints.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export interface StarFieldOptions {
    count: number;
    radius: number;       // distance from origin
    innerRadius?: number; // optional hole near centre so stars don't crowd the zodiac wheel
}

export class StarField {
    public readonly points: THREE.Points;
    private readonly material: THREE.ShaderMaterial;
    private readonly phases: Float32Array;
    private readonly speeds: Float32Array;
    private readonly tints: Float32Array;
    private readonly sizes: Float32Array;
    private readonly count: number;

    constructor(opts: StarFieldOptions) {
        this.count = opts.count;
        const { count, radius, innerRadius = 0 } = opts;

        const positions = new Float32Array(count * 3);
        this.phases = new Float32Array(count);
        this.speeds = new Float32Array(count);
        this.tints = new Float32Array(count * 3);
        this.sizes = new Float32Array(count);

        const tmp = new THREE.Color();

        for (let i = 0; i < count; i++) {
            // Uniform direction on sphere
            const u = Math.random();
            const v = Math.random();
            const theta = 2 * Math.PI * u;
            const phi = Math.acos(2 * v - 1);
            // Radius biased outward so stars feel deep (concentrate farther out)
            const rNorm = Math.pow(Math.random(), 0.55);
            const r = innerRadius + (radius - innerRadius) * rNorm;

            const x = r * Math.sin(phi) * Math.cos(theta);
            const y = r * Math.sin(phi) * Math.sin(theta);
            const z = r * Math.cos(phi);

            positions[i * 3] = x;
            positions[i * 3 + 1] = y;
            positions[i * 3 + 2] = z;

            this.phases[i] = Math.random() * Math.PI * 2;
            this.speeds[i] = 0.4 + Math.random() * 1.6;

            // Brightness curve: mostly faint, a few bright anchors
            const brightness = Math.pow(Math.random(), 4.0);
            const size = 0.6 + brightness * 4.0;
            this.sizes[i] = size;

            // Tints: mostly cool white, occasional warm gold, rare violet accent.
            // Brightest "anchor" stars are pushed to near-pure white (L~1.0)
            // so they reach full luminance against the near-black background,
            // matching the reference's high-contrast bright accents.
            const tintRoll = Math.random();
            if (tintRoll < 0.78) {
                tmp.setHSL(0.58 + Math.random() * 0.08, 0.12, 0.9 + brightness * 0.10);
            } else if (tintRoll < 0.94) {
                tmp.setHSL(0.10, 0.55 + Math.random() * 0.25, 0.85 + brightness * 0.15);
            } else {
                tmp.setHSL(0.72, 0.45, 0.9);
            }
            this.tints[i * 3] = tmp.r;
            this.tints[i * 3 + 1] = tmp.g;
            this.tints[i * 3 + 2] = tmp.b;
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('aPhase', new THREE.BufferAttribute(this.phases, 1));
        geometry.setAttribute('aSpeed', new THREE.BufferAttribute(this.speeds, 1));
        geometry.setAttribute('aTint', new THREE.BufferAttribute(this.tints, 3));
        geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
                uHoverMode: { value: 0 }, // 0 = none, 1 = western, 2 = vedic
                uHoverStrength: { value: 0 },
            },
            vertexShader: /* glsl */ `
                attribute float aPhase;
                attribute float aSpeed;
                attribute vec3  aTint;
                attribute float aSize;
                uniform float uTime;
                uniform float uPixelRatio;
                varying vec3  vTint;
                varying float vTwinkle;

                void main() {
                    vTint = aTint;
                    float tw = 0.5 + 0.5 * sin(uTime * aSpeed + aPhase);
                    vTwinkle = mix(0.35, 1.0, tw);
                    vec4 mv = modelViewMatrix * vec4(position, 1.0);
                    gl_Position = projectionMatrix * mv;
                    float dist = -mv.z;
                    gl_PointSize = aSize * uPixelRatio * (220.0 / max(dist, 1.0));
                }
            `,
            fragmentShader: /* glsl */ `
                varying vec3  vTint;
                varying float vTwinkle;
                uniform float uHoverMode;
                uniform float uHoverStrength;
                void main() {
                    vec2 uv = gl_PointCoord - 0.5;
                    float d = length(uv);
                    if (d > 0.5) discard;
                    // Tighter pinpoint: a hard bright core with a very small,
                    // faint halo. This keeps each star a crisp point of light
                    // and prevents the cumulative halo from lifting the
                    // background off jet black.
                    float core = smoothstep(0.18, 0.0, d);
                    float halo = smoothstep(0.5, 0.12, d);
                    float a = core * 0.95 + halo * 0.12;
                    a *= vTwinkle;
                    vec3 col = vTint;
                    vec3 cool = vec3(0.62, 0.74, 1.0);
                    vec3 warm = vec3(1.0, 0.78, 0.42);
                    vec3 target = mix(cool, warm, step(0.5, uHoverMode));
                    col = mix(col, mix(col, target, 0.55), uHoverStrength);
                    gl_FragColor = vec4(col, a);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });

        this.points = new THREE.Points(geometry, this.material);
        this.points.frustumCulled = false;
    }

    public update(time: number, hoverMode: 0 | 1 | 2, hoverStrength: number) {
        this.material.uniforms.uTime.value = time;
        this.material.uniforms.uHoverMode.value = hoverMode;
        this.material.uniforms.uHoverStrength.value = hoverStrength;
    }

    public setPixelRatio(pr: number) {
        this.material.uniforms.uPixelRatio.value = pr;
    }

    public dispose() {
        this.points.geometry.dispose();
        this.material.dispose();
    }
}
