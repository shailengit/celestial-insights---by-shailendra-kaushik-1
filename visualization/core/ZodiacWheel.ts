// ---------------------------------------------------------------------------
// ZodiacWheel — large elegant translucent zodiac geometry with the 12 signs,
// thin glowing rings, and very slow rotation. Glyphs are drawn into 2D
// canvases (using the Unicode zodiac symbols) and used as sprite textures.
// This keeps the bundle small (no font loaders) and renders crisp at any DPI.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

const ZODIAC: { name: string; symbol: string }[] = [
    { name: 'Aries',      symbol: '\u2648' },
    { name: 'Taurus',     symbol: '\u2649' },
    { name: 'Gemini',     symbol: '\u264A' },
    { name: 'Cancer',     symbol: '\u264B' },
    { name: 'Leo',        symbol: '\u264C' },
    { name: 'Virgo',      symbol: '\u264D' },
    { name: 'Libra',      symbol: '\u264E' },
    { name: 'Scorpio',    symbol: '\u264F' },
    { name: 'Sagittarius',symbol: '\u2650' },
    { name: 'Capricorn',  symbol: '\u2651' },
    { name: 'Aquarius',   symbol: '\u2652' },
    { name: 'Pisces',     symbol: '\u2653' },
];

export class ZodiacWheel {
    public readonly group: THREE.Group;
    private readonly ringMaterials: THREE.LineBasicMaterial[] = [];
    private readonly glyphMaterials: THREE.SpriteMaterial[] = [];
    private readonly tickAngles: number[] = [];

    constructor(radius: number) {
        this.group = new THREE.Group();

        // Outer + inner thin glowing rings (raised opacities for crisper edges
        // against the deep-black background)
        const rings = [
            { r: radius * 1.05, color: 0xd4af37, opacity: 0.70 }, // Gold
            { r: radius * 0.92, color: 0xe8c96a, opacity: 0.55 }, // Soft Gold
            { r: radius * 0.78, color: 0xfbbf24, opacity: 0.35 }, // Amber
        ];
        for (const ring of rings) {
            const pts: THREE.Vector3[] = [];
            const seg = 256;
            for (let i = 0; i <= seg; i++) {
                const a = (i / seg) * Math.PI * 2;
                pts.push(new THREE.Vector3(Math.cos(a) * ring.r, Math.sin(a) * ring.r, 0));
            }
            const geo = new THREE.BufferGeometry().setFromPoints(pts);
            const mat = new THREE.LineBasicMaterial({
                color: ring.color,
                transparent: true,
                opacity: ring.opacity,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
            });
            this.ringMaterials.push(mat);
            this.group.add(new THREE.LineLoop(geo, mat));
        }

        // Tick marks (12) — small radial lines at each sign position
        const tickGeo = new THREE.BufferGeometry();
        const tickPos: number[] = [];
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
            this.tickAngles.push(a);
            const r1 = radius * 0.92;
            const r2 = radius * 1.02;
            tickPos.push(Math.cos(a) * r1, Math.sin(a) * r1, 0,
                         Math.cos(a) * r2, Math.sin(a) * r2, 0);
        }
        tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(tickPos, 3));
        const tickMat = new THREE.LineBasicMaterial({
            color: 0xfff0b0,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        this.ringMaterials.push(tickMat);
        this.group.add(new THREE.LineSegments(tickGeo, tickMat));

        // Glyph sprites at the 12 positions
        const glyphTex = ZodiacWheel.makeGlyphAtlas();
        for (let i = 0; i < 12; i++) {
            const a = this.tickAngles[i];
            const r = radius * 0.78;
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;

            // Choose a slice of the atlas
            const slice = ZodiacWheel.makeGlyphTexture(glyphTex, i, ZODIAC[i].symbol);
            const mat = new THREE.SpriteMaterial({
                map: slice,
                transparent: true,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                // Higher opacity + the crisp white core pushes contrast
                // against the deep-black background.
                opacity: 1.0,
            });
            this.glyphMaterials.push(mat);
            const sprite = new THREE.Sprite(mat);
            sprite.position.set(x, y, 0.01);
            // Slightly larger glyphs read as brighter, more defined symbols.
            const s = radius * 0.15;
            sprite.scale.set(s, s, 1);
            this.group.add(sprite);
        }

        // Slight tilt for elegance
        this.group.rotation.x = -0.12;
    }

    public update(time: number, reducedMotion: boolean) {
        const speed = reducedMotion ? 0 : 0.012; // very slow rotation
        this.group.rotation.z = time * speed;
        // Subtle pulse on the inner ring
        const pulse = 0.30 + 0.06 * Math.sin(time * 0.6);
        if (this.ringMaterials[2]) this.ringMaterials[2].opacity = pulse;
    }

    private readonly originalRingColors: THREE.Color[] = [];
    private readonly baseRingOpacities: number[] = [];

    private cacheOriginals() {
        for (const m of this.ringMaterials) {
            this.originalRingColors.push(m.color.clone());
            this.baseRingOpacities.push(m.opacity);
        }
    }

    public setHoverTint(western: number, vedic: number) {
        if (this.originalRingColors.length !== this.ringMaterials.length) this.cacheOriginals();
        const cool = new THREE.Color(0xe8c96a); // Soft Gold
        const warm = new THREE.Color(0xffcc00); // Bright Gold
        const w = Math.min(1, Math.max(0, western)) * 0.6;
        const v = Math.min(1, Math.max(0, vedic))   * 0.6;
        for (let i = 0; i < this.ringMaterials.length; i++) {
            const m = this.ringMaterials[i];
            const base = this.originalRingColors[i];
            const r = base.r + (cool.r - base.r) * w + (warm.r - base.r) * v;
            const g = base.g + (cool.g - base.g) * w + (warm.g - base.g) * v;
            const b = base.b + (cool.b - base.b) * w + (warm.b - base.b) * v;
            m.color.setRGB(r, g, b);
            const boost = 1 + (w + v) * 0.25;
            m.opacity = Math.min(1, this.baseRingOpacities[i] * boost);
        }
    }

    public dispose() {
        for (const m of this.ringMaterials) m.dispose();
        for (const m of this.glyphMaterials) {
            if (m.map) m.map.dispose();
            m.dispose();
        }
    }

    // Build a per-glyph texture with a crisp bright core and a tight,
    // controlled halo. This replaces the previous wide-blur approach which
    // made the symbols look fuzzy against the deep-black background.
    private static makeGlyphAtlas(): HTMLCanvasElement {
        // Kept as a no-op stub for signature compatibility; per-glyph
        // textures are now drawn directly in makeGlyphTexture.
        return document.createElement('canvas');
    }

    private static makeGlyphTexture(_atlas: HTMLCanvasElement, index: number, symbol: string): THREE.Texture {
        const cell = 256;
        const c = document.createElement('canvas');
        c.width = cell; c.height = cell;
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, cell, cell);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const cx = cell / 2;
        const cy = cell / 2;
        const fontPx = Math.round(cell * 0.72);
        const font = `600 ${fontPx}px "Apple Symbols", "Segoe UI Symbol", "Noto Sans Symbols2", "DejaVu Sans", Arial, sans-serif`;

        // Pass 1: a TIGHT, controlled halo (small blur, low spread). This
        // gives a defined edge without the previous fuzzy wash.
        ctx.font = font;
        ctx.shadowColor = 'rgba(170, 195, 255, 0.85)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = '#cfe0ff';
        ctx.fillText(symbol, cx, cy);

        // Pass 2: a crisp bright white core drawn on top with NO blur.
        // This restores the sharp symbol edge.
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(symbol, cx, cy);

        // (index param kept for parity with previous API; per-glyph drawn now.)
        void index;

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = 4;
        tex.generateMipmaps = true;
        return tex;
    }
}
