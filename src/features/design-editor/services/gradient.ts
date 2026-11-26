export type GradientStop = { color: string; position: number };
export type Gradient = {
  type: 'linear' | 'radial';
  angle: number;
  stops: GradientStop[];
};
export function splitCss(value: string) {
  let depth = 0;
  let start = 0;
  const result: string[] = [];
  [...value].forEach((char, index) => {
    const opensFunction = char === '(';

    if (opensFunction) {
      depth++;
    }

    const closesFunction = char === ')';

    if (closesFunction) {
      depth--;
    }

    const endsArgument = char === ',' && depth === 0;

    if (endsArgument) {
      result.push(value.slice(start, index).trim());
      start = index + 1;
    }
  });
  result.push(value.slice(start).trim());

  return result;
}

export function parseGradient(value: string): Gradient | null {
  const match = /^(linear|radial)-gradient\((.*)\)$/.exec(value.trim());

  const unsupportedGradient = !match;

  if (unsupportedGradient) {
    return null;
  }

  const parts = splitCss(match[2]);
  let angle = 180;
  const angleMatch = /^(-?[\d.]+)deg$/.exec(parts[0]);

  if (angleMatch) {
    angle = Number(angleMatch[1]);
    parts.shift();
  }

  const radialShape = ['circle', 'ellipse'].includes(parts[0]);

  if (radialShape) {
    parts.shift();
  }

  const stops = parts.map((part, index) =>
    parseStop(part, index, parts.length),
  );
  const invalid = stops.some((stop) => !stop) || stops.length < 2;

  if (invalid) {
    return null;
  }

  return {
    type: match[1] as Gradient['type'],
    angle,
    stops: stops as GradientStop[],
  };
}

function parseStop(
  value: string,
  index: number,
  count: number,
): GradientStop | null {
  const match =
    /^(#[\da-f]{3,8}|rgba?\([^()]+\)|hsla?\([^()]+\)|[a-z]+)(?:\s+([\d.]+)%)?$/i.exec(
      value,
    );

  const unsupportedStop = !match;

  if (unsupportedStop) {
    return null;
  }

  return {
    color: match[1],
    position:
      match[2] === undefined ? (index * 100) / (count - 1) : Number(match[2]),
  };
}

export function gradientCss(gradient: Gradient) {
  const start = gradient.type === 'linear' ? `${gradient.angle}deg` : 'circle';

  return `${gradient.type}-gradient(${start}, ${gradient.stops.map((stop) => `${stop.color} ${stop.position}%`).join(', ')})`;
}
