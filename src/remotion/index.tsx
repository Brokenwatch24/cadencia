// Punto de entrada para exportar con @remotion/renderer (lo empaqueta el servidor).
import React from 'react';
import { Composition, registerRoot } from 'remotion';
import './fonts';
import { projectDuration } from '../../shared/ops';
import { ASPECTS, type Project } from '../../shared/types';
import { Main, type MainProps } from './Main';

export interface RenderProps extends MainProps {
  scale: number;
  range?: { start: number; end: number };
}

const Root: React.FC = () => (
  <Composition
    id="Main"
    component={Main as React.FC<any>}
    durationInFrames={1}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{ project: null as unknown as Project, scale: 1 } as RenderProps}
    calculateMetadata={({ props }) => {
      const p = (props as RenderProps).project;
      const { w, h } = ASPECTS[p.aspect];
      const s = (props as RenderProps).scale ?? 1;
      // dimensiones pares (requisito de H.264)
      const even = (n: number) => Math.round((n * s) / 2) * 2;
      return { durationInFrames: Math.max(1, projectDuration(p)), fps: p.fps, width: even(w), height: even(h) };
    }}
  />
);

registerRoot(Root);
