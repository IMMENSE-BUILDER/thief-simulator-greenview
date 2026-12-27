import type { GameContext } from '../../core/context';
import type { Economy } from '../../economy';

export interface Panel { render(host: HTMLElement): void; act?(act: string, arg: string, host: HTMLElement): void; update?(host: HTMLElement, dt: number): void }
export interface PanelCtx { ctx: GameContext; eco(): Economy; close(): void; confirm(o: { title: string; text: string; yes: string; danger?: boolean }, then: () => void): void }
