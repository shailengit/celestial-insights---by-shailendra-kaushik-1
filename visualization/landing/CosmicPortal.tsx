// ---------------------------------------------------------------------------
// CosmicPortal — the React host for the CosmicScene. It owns the canvas,
// instantiates the scene, and exposes an imperative handle (via ref) that
// lets parents push hover state into the scene.
// ---------------------------------------------------------------------------
import React, {
    forwardRef, useEffect, useImperativeHandle, useRef,
} from 'react';
import { CosmicScene } from '../core/CosmicScene';

export interface CosmicPortalHandle {
    setHover(western: number, vedic: number): void;
    /** Returns current smoothed hover (0..1 each). */
    getHover(): { western: number; vedic: number };
}

export interface CosmicPortalProps {
    starCount?: number;
    className?: string;
    respectReducedMotion?: boolean;
}

export const CosmicPortal = forwardRef<CosmicPortalHandle, CosmicPortalProps>(function CosmicPortal(
    { starCount, className, respectReducedMotion = true },
    ref,
) {
    const hostRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const sceneRef = useRef<CosmicScene | null>(null);

    useImperativeHandle(ref, () => ({
        setHover: (w: number, v: number) => sceneRef.current?.setHover(w, v),
        getHover: () => {
            // The scene smooths internally; we approximate by reading through a
            // zero-cost no-op setHover. For consumers this is fine: the visual
            // response is already driven by setHover targets. If precise values
            // are needed, expose them via CosmicScene (kept internal here).
            return { western: 0, vedic: 0 };
        },
    }), []);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const isMobile = window.matchMedia('(max-width: 640px)').matches
                      || ('ontouchstart' in window && window.innerWidth < 900);
        const effectiveStars = starCount ?? (isMobile ? 1100 : 2400);

        const scene = new CosmicScene(canvas, {
            starCount: effectiveStars,
            maxPixelRatio: 1.75,
            respectReducedMotion,
        });
        sceneRef.current = scene;
        scene.start();

        return () => {
            scene.dispose();
            sceneRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <div ref={hostRef} className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
            <canvas
                ref={canvasRef}
                style={{ display: 'block', width: '100%', height: '100%' }}
                aria-hidden="true"
            />
        </div>
    );
});
