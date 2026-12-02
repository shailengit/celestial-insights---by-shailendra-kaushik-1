// ---------------------------------------------------------------------------
// PostProcessing — restrained cinematic bloom. Uses UnrealBloomPass with
// low strength + high threshold so only the brightest accents (stars,
// glyphs, glow sprites) bloom. Never washes the scene out.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass }     from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass }     from 'three/examples/jsm/postprocessing/OutputPass.js';

export class PostProcessing {
    public readonly composer: EffectComposer;
    private readonly bloom: UnrealBloomPass;
    private readonly renderPass: RenderPass;
    private readonly outputPass: OutputPass;

    constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
        this.composer = new EffectComposer(renderer);
        this.renderPass = new RenderPass(scene, camera);
        this.composer.addPass(this.renderPass);

        // Sharp, selective bloom: high threshold so only the brightest
        // pixels (glyph cores, star anchors, planet highlights) bloom; tight
        // radius keeps highlights from smearing. Matches the reference's
        // sharp bright accents on a dark field.
        const size = renderer.getSize(new THREE.Vector2());
        this.bloom = new UnrealBloomPass(
            new THREE.Vector2(size.x, size.y),
            0.55,  // strength (restrained)
            0.45,  // radius (tight -> very sharp highlight edges)
            0.88,  // threshold (high -> only the brightest pixels bloom)
        );
        this.composer.addPass(this.bloom);

        this.outputPass = new OutputPass();
        this.composer.addPass(this.outputPass);
    }

    public setSize(w: number, h: number) {
        this.composer.setSize(w, h);
        this.bloom.setSize(w, h);
    }

    public setBloomStrength(v: number) {
        this.bloom.strength = v;
    }

    public dispose() {
        this.composer.dispose();
    }
}
