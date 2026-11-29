export type DesignState = {
  revision: number;
  selected: string[];
  zoom: number;
  width: number;
  height: number;
  preview: boolean;
  scope: 'element' | 'class';
  className: string;
  responsive: boolean;
  message: string;
  refresh: () => void;
  select: (ids: string[]) => void;
  update: (
    patch: Partial<Omit<DesignState, 'refresh' | 'select' | 'update'>>,
  ) => void;
};
