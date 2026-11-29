import type { DesignSession } from '../services/session';
import type { CollaborationSession } from '../../collaboration/services/session';
export type Box = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};
export type CanvasProps = {
  session: DesignSession;
  source: string;
  collaboration: CollaborationSession | null;
};

export type OverlayProps = {
  boxes: Box[];
  hover: Box | null;
  resizeStart: (event: React.PointerEvent, id: string, corner: string) => void;
  session: DesignSession;
};
