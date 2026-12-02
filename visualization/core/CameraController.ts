// ---------------------------------------------------------------------------
// CameraController — subtle mouse parallax. The camera (or a rig) drifts
// gently toward the cursor with damping. No aggressive motion.
// Honors prefers-reduced-motion by zeroing out the parallax contribution.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export class CameraController {
    private readonly camera: THREE.PerspectiveCamera;
    private readonly target: THREE.Vector3;
    private readonly basePos: THREE.Vector3;
    private readonly parallaxStrength: number;
    private targetOffset = new THREE.Vector2(0, 0);
    private currentOffset = new THREE.Vector2(0, 0);
    private reducedMotion: boolean;

    constructor(camera: THREE.PerspectiveCamera, options: { parallaxStrength?: number } = {}) {
        this.camera = camera;
        this.target = new THREE.Vector3(0, 0, 0);
        this.basePos = camera.position.clone();
        this.parallaxStrength = options.parallaxStrength ?? 1.2;
        this.reducedMotion = false;
    }

    public setReducedMotion(value: boolean) {
        this.reducedMotion = value;
    }

    public onPointerMove(normalizedX: number, normalizedY: number) {
        // normalizedX/Y in [-1, 1]
        this.targetOffset.set(normalizedX, normalizedY);
    }

    public update(dt: number) {
        if (this.reducedMotion) {
            // Hold steady at base
            this.currentOffset.set(0, 0);
        } else {
            // Critically-damped lerp
            const k = 1 - Math.exp(-dt * 3.0);
            this.currentOffset.lerp(this.targetOffset, k);
        }
        const ox = this.currentOffset.x * this.parallaxStrength;
        const oy = this.currentOffset.y * this.parallaxStrength * 0.7;
        this.camera.position.set(this.basePos.x + ox, this.basePos.y + oy, this.basePos.z);
        this.camera.lookAt(this.target);
    }

    public setParallaxStrength(v: number) {
        (this as any).parallaxStrength = v;
    }
}
