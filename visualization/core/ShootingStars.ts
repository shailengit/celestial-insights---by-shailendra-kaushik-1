// ---------------------------------------------------------------------------
// ShootingStars — occasional, randomized, very subtle streaks across the
// scene. They never dominate: a few at a time, long pauses between.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

interface Streak {
    head: THREE.Mesh;
    trail: THREE.Mesh;
    velocity: THREE.Vector3;
    life: number;
    maxLife: number;
    active: boolean;
    nextDelay: number;
}

export class ShootingStars {
    public readonly group: THREE.Group;
    private readonly streaks: Streak[] = [];
    private readonly headGeo: THREE.SphereGeometry;
    private readonly trailGeo: THREE.PlaneGeometry;
    private readonly radius: number;
    private readonly headMat: THREE.MeshBasicMaterial;
    private readonly trailMat: THREE.MeshBasicMaterial;
    private readonly headTex: THREE.Texture;

    constructor(radius: number, poolSize = 5) {
        this.radius = radius;
        this.group = new THREE.Group();
        this.headGeo = new THREE.SphereGeometry(0.06, 8, 8);
        this.trailGeo = new THREE.PlaneGeometry(1, 1);
        this.headMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
        this.trailMat = new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide,
        });
        this.headTex = ShootingStars.makeHeadTexture();

        for (let i = 0; i < poolSize; i++) {
            const headMat = this.headMat.clone();
            headMat.map = this.headTex;
            headMat.transparent = true;
            headMat.opacity = 0.0;
            const head = new THREE.Mesh(this.headGeo, headMat);
            head.visible = false;

            const trailMat = this.trailMat.clone();
            const trail = new THREE.Mesh(this.trailGeo, trailMat);
            trail.visible = false;

            this.group.add(head);
            this.group.add(trail);

            this.streaks.push({
                head, trail,
                velocity: new THREE.Vector3(),
                life: 0, maxLife: 1, active: false,
                nextDelay: Math.random() * 4 + 1,
            });
        }
    }

    public update(dt: number) {
        for (const s of this.streaks) {
            if (!s.active) {
                s.nextDelay -= dt;
                if (s.nextDelay <= 0) this.launch(s);
                continue;
            }
            s.life += dt;
            const t = s.life / s.maxLife;
            if (t >= 1) {
                s.active = false;
                s.head.visible = false;
                s.trail.visible = false;
                s.nextDelay = 4 + Math.random() * 9; // long pause
                continue;
            }
            s.head.position.addScaledVector(s.velocity, dt);
            // Orient trail from head backwards along velocity
            const v = s.velocity.clone().normalize();
            const tail = v.clone().multiplyScalar(-2.4);
            const mid = s.head.position.clone().add(tail.clone().multiplyScalar(0.5));
            s.trail.position.copy(mid);
            s.trail.lookAt(s.head.position);
            s.trail.scale.set(tail.length(), 0.08, 1);
            // Fade in then out
            const a = Math.sin(t * Math.PI);
            (s.head.material as THREE.MeshBasicMaterial).opacity = a * 0.9;
            (s.trail.material as THREE.MeshBasicMaterial).opacity = a * 0.55;
        }
    }

    private launch(s: Streak) {
        s.active = true;
        s.life = 0;
        s.maxLife = 0.9 + Math.random() * 0.6;
        s.head.visible = true;
        s.trail.visible = true;
        // Start near the top hemisphere, random angle
        const a = Math.random() * Math.PI * 2;
        const r = this.radius * 0.7;
        s.head.position.set(
            Math.cos(a) * r,
            (Math.random() * 0.6 + 0.2) * this.radius * 0.5,
            -this.radius * (0.3 + Math.random() * 0.4),
        );
        // Velocity: diagonal downward across the scene
        const speed = 9 + Math.random() * 6;
        s.velocity.set(
            (Math.random() - 0.5) * 2,
            -1 - Math.random() * 0.6,
            -0.2 - Math.random() * 0.3,
        ).normalize().multiplyScalar(speed);
    }

    public dispose() {
        this.headGeo.dispose();
        this.trailGeo.dispose();
        for (const s of this.streaks) {
            (s.head.material as THREE.Material).dispose();
            (s.trail.material as THREE.Material).dispose();
        }
        this.headMat.dispose();
        this.trailMat.dispose();
        this.headTex.dispose();
    }

    private static makeHeadTexture(): THREE.Texture {
        const size = 64;
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const ctx = c.getContext('2d')!;
        const g = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
        g.addColorStop(0.0, 'rgba(255,255,255,1)');
        g.addColorStop(0.3, 'rgba(220,230,255,0.7)');
        g.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0,0,size,size);
        const tex = new THREE.CanvasTexture(c);
        return tex;
    }
}
