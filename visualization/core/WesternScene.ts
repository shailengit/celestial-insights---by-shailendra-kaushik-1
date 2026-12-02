// ---------------------------------------------------------------------------
// WesternScene — a specialized version of the CosmicScene for the Western
// Astrology page. Implements the "Celestial Observatory" theme with
// constellation fields and a state-driven chart reveal sequence.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

import { StarField }     from './StarField';
import { Nebula }        from './Nebula';
import { ZodiacWheel }   from './ZodiacWheel';
import { Planets }       from './Planets';
import { ShootingStars } from './ShootingStars';
import { ConstellationField } from './ConstellationField';
import { CameraController } from './CameraController';
import { PostProcessing } from './PostProcessing';

export type SceneState = 'idle' | 'generating' | 'revealed' | 'reading';

export interface WesternSceneConfig {
    starCount?: number;
    maxPixelRatio?: number;
    respectReducedMotion?: boolean;
}

export class WesternScene {
    public readonly scene: THREE.Scene;
    public readonly camera: THREE.PerspectiveCamera;
    private readonly renderer: THREE.WebGLRenderer;
    private readonly canvas: HTMLCanvasElement;
    
    private readonly starField: StarField;
    private readonly nebula: Nebula;
    private readonly zodiac: ZodiacWheel;
    private readonly planets: Planets;
    private readonly shooting: ShootingStars;
    private readonly constellations: ConstellationField;
    private readonly cameraCtrl: CameraController;
    private readonly post: PostProcessing;

    private readonly clock = new THREE.Clock();
    private rafId = 0;
    private running = false;
    private visible = true;
    private reducedMotion = false;
    private state: SceneState = 'idle';
    private readonly maxPixelRatio: number;
    private readonly onResize: () => void;
    private readonly onPointerMove: (e: PointerEvent) => void;
    private readonly onVisibility: () => void;
    private readonly onReducedMotionChange: (e: MediaQueryListEvent) => void;
    private readonly reducedMotionMQ: MediaQueryList;
    private readonly hover: { western: number, vedic: number } = { western: 0, vedic: 0 };
    private readonly targetHover = { western: 0, vedic: 0 };
    private resizeObserver: ResizeObserver | null = null;

    constructor(canvas: HTMLCanvasElement, config: WesternSceneConfig = {}) {
        this.canvas = canvas;
        this.maxPixelRatio = config.maxPixelRatio ?? 1.75;
        this.reducedMotion = config.respectReducedMotion
            ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
            : false;

        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.maxPixelRatio));
        this.renderer.setClearColor(0x000000, 1); // True black for observatory contrast

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
        this.camera.position.set(0, 0, 28);

        // 1. Star Field (Base layer)
        this.starField = new StarField({
            count: config.starCount ?? 3000,
            radius: 100,
            innerRadius: 10,
        });
        this.scene.add(this.starField.points);

        // 2. Constellation Field (Sits behind the wheel)
        // We pass the star positions from the starField to build the web
        const starPositions = new THREE.Vector3(); // dummy
        // To properly get positions, we'd need a getter in StarField.
        // For now, we'll create a separate simple anchor set for constellations.
        this.constellations = new ConstellationField(this.createAnchorPositions(500));
        this.scene.add(this.constellations.group);

        // 3. Nebula (Atmospheric)
        this.nebula = new Nebula(80);
        this.scene.add(this.nebula.group);

        // 4. Zodiac Wheel
        this.zodiac = new ZodiacWheel(10);
        this.scene.add(this.zodiac.group);

        // 5. Planets
        this.planets = new Planets();
        this.scene.add(this.planets.group);

        // 6. Shooting Stars
        this.shooting = new ShootingStars(80, 3);
        this.scene.add(this.shooting.group);

        this.cameraCtrl = new CameraController(this.camera, { parallaxStrength: 1.2 });
        this.cameraCtrl.setReducedMotion(this.reducedMotion);

        this.post = new PostProcessing(this.renderer, this.scene, this.camera);

        this.onResize = () => this.handleResize();
        // Listen on window (not the canvas) so parallax responds even though
        // this is a background layer with pointer-events: none.
        this.onPointerMove = (e) => {
            const nx = (e.clientX / window.innerWidth) * 2 - 1;
            const ny = (e.clientY / window.innerHeight) * 2 - 1;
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
        window.addEventListener('pointermove', this.onPointerMove);
        document.addEventListener('visibilitychange', this.onVisibility);
        if (this.reducedMotionMQ.addEventListener) {
            this.reducedMotionMQ.addEventListener('change', this.onReducedMotionChange);
        } else {
            (this.reducedMotionMQ as any).addListener?.(this.onReducedMotionChange);
        }

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.handleResize());
            this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
        }

        this.handleResize();
    }

    private createAnchorPositions(count: number): THREE.Vector3[] {
        const pos = [];
        for (let i = 0; i < count; i++) {
            const r = 20 + Math.random() * 60;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            pos.push(new THREE.Vector3(
                r * Math.sin(phi) * Math.cos(theta),
                r * Math.sin(phi) * Math.sin(theta),
                r * Math.cos(phi)
            ));
        }
        return pos;
    }

    public setState(newState: SceneState) {
        this.state = newState;
        // State-driven visual changes
        switch (newState) {
            case 'idle':
                this.zodiac.setHoverTint(0, 0);
                break;
            case 'generating':
                // Subtly brighten the starfield or rings to indicate activity
                this.zodiac.setHoverTint(0.2, 0.2);
                break;
            case 'revealed':
                // Full activation
                this.zodiac.setHoverTint(0.4, 0.4);
                break;
        }
    }

    public updateChart(data: Record<string, number>) {
        this.planets.updateChart(data);
        this.setState('revealed');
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
        this.constellations.update(dt, time);
        this.cameraCtrl.update(dt);

        this.post.composer.render();
    }

    public setHover(western: number, vedic: number) {
        this.targetHover.western = Math.max(0, Math.min(1, western));
        this.targetHover.vedic = Math.max(0, Math.min(1, vedic));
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
        window.removeEventListener('pointermove', this.onPointerMove);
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
        this.constellations.dispose();
        this.post.dispose();
        this.renderer.dispose();
    }
}
