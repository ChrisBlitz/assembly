import type { ReactNode } from 'react';

/** The browser's left stepper and right live preview on the Create page (CreateSide.web.tsx). Phones keep the inline stepper. */
export function CreateStepper(_props: { steps: string[]; step: number; title?: string; width?: number }): ReactNode { return null; }
export function ProfilePreview(_props: { name: string; level: string; skills: string[]; hours: number; interests: string[]; width?: number; fill?: boolean; headline?: string; bio?: string; place?: string; languages?: string[] }): ReactNode { return null; }
export function CreateAside(_props: { title: string; pitch: string; stage: string; roles: string[]; tech: string[]; width?: number }): ReactNode { return null; }
