import type { DesignSession } from '../services/session';
import type { CollaborationSession } from '../../collaboration/services/session';
export type ToolbarProps = {
  collaboration: CollaborationSession | null;
  session: DesignSession;
  source: string;
  input: React.RefObject<HTMLInputElement | null>;
  open: (file?: File) => Promise<void>;
};

export type StatusProps = {
  session: DesignSession;
  left: boolean;
  right: boolean;
  setLeft: (value: boolean) => void;
  setRight: (value: boolean) => void;
};
