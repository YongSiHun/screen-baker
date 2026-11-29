import { create } from 'zustand';
import type { DesignState } from '../types/state';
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
  select: (selected) =>
    set((state) => {
      const unchanged =
        state.scope === 'element' &&
        state.className === '' &&
        state.selected.length === selected.length &&
        state.selected.every((id, index) => id === selected[index]);

      return unchanged ? state : { selected, scope: 'element', className: '' };
    }),
  update: (patch) => set(patch),
}));
