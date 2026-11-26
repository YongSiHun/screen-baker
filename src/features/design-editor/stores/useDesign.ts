import { create } from 'zustand';
type DesignState = {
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
export const useDesign = create<DesignState>((set) => ({
  revision: 0,
  selected: [],
  zoom: 0.65,
  width: 1440,
  height: 900,
  preview: false,
  scope: 'element',
  className: '',
  responsive: false,
  message: '',
  refresh: () => set((state) => ({ revision: state.revision + 1 })),
  select: (selected) => set({ selected, scope: 'element', className: '' }),
  update: (patch) => set(patch),
}));
