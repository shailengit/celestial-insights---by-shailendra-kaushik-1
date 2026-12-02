// ---------------------------------------------------------------------------
// WesternObservatory — React host for the Celestial Observatory (Western
// Astrology). Owns the canvas + WesternScene and exposes an imperative
// handle so the app can trigger chart reveals without re-mounting the scene.
// ---------------------------------------------------------------------------
import React, {
    forwardRef, useEffect, useImperativeHandle, useRef,
} from 'react';
import { WesternScene, SceneState } from '../core/WesternScene';

export interface ObservatoryHandle {
    /** Drive the planetary reveal from astrology data. data = { planet: longitudeDeg } */
    updateChart(data: Record<string, number>): void;
    setState(state: SceneState): void;
}

export interface WesternObservatoryProps {
    className?: string;
    respectReducedMotion?: boolean;
}

export const WesternObservatory = forwardRef<ObservatoryHandle, WesternObservatoryProps>(
    function WesternObservatory({ className, respectReducedMotion = true }, ref) {
        const canvasRef = useRef<HTMLCanvasElement>(null);
        const sceneRef = useRef<WesternScene | null>(null);

        useImperativeHandle(ref, () => ({
            updateChart: (data: Record<string, number>) => sceneRef.current?.updateChart(data),
            setState: (state: SceneState) => sceneRef.current?.setState(state),
        }), []);

        useEffect(() => {
            const canvas = canvasRef.current;
            if (!canvas) return;

            const isMobile = window.matchMedia('(max-width: 640px)').matches
                          || ('ontouchstart' in window && window.innerWidth < 900);
            const scene = new WesternScene(canvas, {
                starCount: isMobile ? 1400 : 3000,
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
            <div className={className} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }} aria-hidden="true">
                <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
            </div>
        );
    }
);
