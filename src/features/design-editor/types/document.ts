export type EditScope = {
  scope: 'element' | 'class';
  className: string;
  responsive: boolean;
  width: number;
  media?: string;
};
export type Layer = {
  id: string;
  name: string;
  tag: string;
  depth: number;
  parent: string | null;
  hidden: boolean;
};
