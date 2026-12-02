// ---------------------------------------------------------------------------
// CosmicScene — the orchestrator. Owns the renderer, camera, scene, all
// visualisation layers, post-processing, and the animation loop.
// This is the single reusable entry point for the "cosmic" look. It is
// deliberately agnostic of UI: it only renders. UI lives in normal HTML/CSS.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

import { StarField }     from './StarField';
import { Nebula }        from './Nebula';
import { ZodiacWheel }   from './ZodiacWheel';
import { Planets }       from './Planets';
import { ShootingStars } from './ShootingStars';
import { CameraController } from './CameraController';
import { PostProcessing }   from './PostProcessing';

export interface CosmicSceneConfig {
    starCount?: number;
    /** Max device pixel ratio (capped for perf). */
    maxPixelRatio?: number;
    /** Disable animation when prefers-reduced-motion is set. */
    respectReducedMotion?: boolean;
}

export interface HoverState {
    western: number; // 0..1 smoothed
    vedic: number;   // 0..1 smoothed
}

export class CosmicScene {
    public readonly scene: THREE.Scene;
    public readonly camera: THREE.PerspectiveCamera;
    private readonly renderer: THREE.WebGLRenderer;
    private readonly canvas: HTMLCanvasElement;
    private readonly starField: StarField;
    private readonly nebula: Nebula;
    private readonly zodiac: ZodiacWheel;
    private readonly planets: Planets;
    private readonly shooting: ShootingStars;
    private readonly cameraCtrl: CameraController;
    private readonly post: PostProcessing;

    private readonly clock = new THREE.Clock();
    private rafId = 0;
    private running = false;
    private visible = true;
    private reducedMotion = false;
    private readonly maxPixelRatio: number;
    private readonly onResize: () => void;
    private readonly onPointerMove: (e: PointerEvent) => void;
    private readonly onVisibility: () => void;
    private readonly onReducedMotionChange: (e: MediaQueryListEvent) => void;
    private readonly reducedMotionMQ: MediaQueryList;
    private readonly hover: HoverState = { western: 0, vedic: 0 };
    private readonly targetHover = { western: 0, vedic: 0 };
    private resizeObserver: ResizeObserver | null = null;

    constructor(canvas: HTMLCanvasElement, config: CosmicSceneConfig = {}) {
        this.canvas = canvas;
        this.maxPixelRatio = config.maxPixelRatio ?? 1.75;
        this.reducedMotion = config.respectReducedMotion
            ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
            : false;

        // Renderer
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.maxPixelRatio));
        // Pure black clear color: the background must read as jet black
        // for extreme contrast against the bright accents. The 3D scene's
        // only light contributions come from the stars, zodiac, planets,
        // and shooting stars themselves.
        this.renderer.setClearColor(0x000000, 1);

        // Scene + camera
        this.scene = new THREE.Scene();
        this.scene.background = null; // we draw a deep-space background ourselves
        this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
        this.camera.position.set(0, 0, 28);

        // Layers (reusable components)
        this.starField = new StarField({
            count: config.starCount ?? 2400,
            radius: 90,
            innerRadius: 6,
        });
        this.scene.add(this.starField.points);

        this.nebula = new Nebula(80);
        this.scene.add(this.nebula.group);

        this.zodiac = new ZodiacWheel(10);
        this.scene.add(this.zodiac.group);

        this.planets = new Planets();
        this.scene.add(this.planets.group);

        this.shooting = new ShootingStars(80, 5);
        this.scene.add(this.shooting.group);

        // Warm Horizon Glow (matching reference R1: a wide, bright band at the bottom)
        const horizonGeo = new THREE.PlaneGeometry(100, 20);
        const horizonMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: { uTime: { value: 0 } },
            vertexShader: `
                varying vec2 vUv;
                void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                varying vec2 vUv;
                void main() {
                    // a soft warm glow fading up and out
                    float alpha = smoothstep(1.0, 0.0, vUv.y) * 0.25;
                    vec3 col = mix(vec3(0.8, 0.5, 0.1), vec3(1.0, 0.8, 0.4), vUv.x);
                    gl_FragColor = vec4(col, alpha);
                }
            `,
        });
        const horizon = new THREE.Mesh(horizonGeo, horizonMat);
        horizon.position.set(0, -25, -20);
        horizon.rotation.x = -Math.PI / 2;
        this.scene.add(horizon);

        this.cameraCtrl = new CameraController(this.camera, { parallaxStrength: 1.3 });
        this.cameraCtrl.setReducedMotion(this.reducedMotion);

        this.post = new PostProcessing(this.renderer, this.scene, this.camera);

        // Subtle ambient base light (MeshBasicMaterial doesn't need it, but harmless)
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.2));

        this.onResize = () => this.handleResize();
        this.onPointerMove = (e) => {
            const rect = this.canvas.getBoundingClientRect();
            const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
            this.cameraCtrl.onPointerMove(nx, -ny);
        };
        this.onVisibility = () => {
            this.visible = !document.hidden;
            if (this.visible && this.running) this.clock.start();
        };
        this.reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
        this.onReducedMotionChange = (e) => {
            this.reducedMotion = e.matches;
            this.cameraCtrl.setReducedMotion(this.reducedMotion);
        };

        window.addEventListener('resize', this.onResize);
        this.canvas.addEventListener('pointermove', this.onPointerMove);
        document.addEventListener('visibilitychange', this.onVisibility);
        if (this.reducedMotionMQ.addEventListener) {
            this.reducedMotionMQ.addEventListener('change', this.onReducedMotionChange);
        } else {
            // older Safari
            (this.reducedMotionMQ as any).addListener?.(this.onReducedMotionChange);
        }

        // Track parent size (handles layout-driven resizes, not just window)
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.handleResize());
            this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
        }

        this.handleResize();
    }

    /** Update the hover state. Values are 0..1 targets; the scene smooths. */
    public setHover(western: number, vedic: number) {
        this.targetHover.western = Math.max(0, Math.min(1, western));
        this.targetHover.vedic = Math.max(0, Math.min(1, vedic));
    }

    public start() {
        if (this.running) return;
        this.running = true;
        this.clock.start();
        const loop = () => {
            if (!this.running) return;
            this.rafId = requestAnimationFrame(loop);
            if (!this.visible) return;
            const dt = Math.min(this.clock.getDelta(), 1 / 30);
            const t = this.clock.getElapsedTime();
            this.tick(dt, t);
        };
        this.rafId = requestAnimationFrame(loop);
    }

    public stop() {
        this.running = false;
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.rafId = 0;
    }

    private tick(dt: number, time: number) {
        // Smooth hover
        const k = 1 - Math.exp(-dt * 6.0);
        this.hover.western += (this.targetHover.western - this.hover.western) * k;
        this.hover.vedic   += (this.targetHover.vedic   - this.hover.vedic)   * k;

        const hoverMode: 0 | 1 | 2 = this.hover.vedic > this.hover.western ? 2 : (this.hover.western > 0.02 ? 1 : 0);
        const hoverStrength = Math.max(this.hover.western, this.hover.vedic);

        this.starField.update(time, hoverMode, hoverStrength);
        this.nebula.update(time);
        this.zodiac.update(time, this.reducedMotion);
        this.zodiac.setHoverTint(this.hover.western, this.hover.vedic);
        this.planets.update(time, dt, this.reducedMotion);
        this.shooting.update(dt);
        this.cameraCtrl.update(dt);

        this.post.composer.render();
    }

    private handleResize() {
        const parent = this.canvas.parentElement;
        const w = parent ? parent.clientWidth : window.innerWidth;
        const h = parent ? parent.clientHeight : window.innerHeight;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / Math.max(h, 1);
        this.camera.updateProjectionMatrix();
        this.post.setSize(w, h);
        this.starField.setPixelRatio(Math.min(window.devicePixelRatio, this.maxPixelRatio));
    }

    public dispose() {
        this.stop();
        window.removeEventListener('resize', this.onResize);
        this.canvas.removeEventListener('pointermove', this.onPointerMove);
        document.removeEventListener('visibilitychange', this.onVisibility);
        if (this.reducedMotionMQ.removeEventListener) {
            this.reducedMotionMQ.removeEventListener('change', this.onReducedMotionChange);
        } else {
            (this.reducedMotionMQ as any).removeListener?.(this.onReducedMotionChange);
        }
        if (this.resizeObserver) this.resizeObserver.disconnect();

        this.starField.dispose();
        this.nebula.dispose();
        this.zodiac.dispose();
        this.planets.dispose();
        this.shooting.dispose();
        this.post.dispose();
        this.renderer.dispose();
    }
}
