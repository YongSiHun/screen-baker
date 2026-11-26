import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  safeCss,
  safeResource,
  decodeCss,
} from '../src/features/design-editor/services/security.ts';
import {
  gradientCss,
  parseGradient,
} from '../src/features/design-editor/services/gradient.ts';
describe('HTML design resource policy', () => {
  it('accepts embedded raster images, fonts, fragments and ordinary CSS', () => {
    for (const value of [
      'data:image/png;base64,AA==',
      'data:font/woff2;base64,AA==',
      '#paint',
    ]) {
      assert.equal(safeResource(value), true);
    }

    for (const value of [
      'var(--brand)',
      'linear-gradient(135deg, #fff 0%, rgba(1,2,3,.4) 100%)',
      'url(#paint)',
      'url("data:image/png;base64,AA==")',
    ]) {
      assert.equal(safeCss(value), true);
    }
  });
  it('rejects external, relative, escaped and malformed resource requests', () => {
    for (const value of [
      'https://example.com/x',
      '//example.com/x',
      '/x',
      'javascript:alert(1)',
      'data:text/html;base64,AA==',
    ]) {
      assert.equal(safeResource(value), false);
    }

    for (const value of [
      'url(https://example.com/x)',
      'url(/x)',
      '@import "https://example.com/x";',
      'u\\72l(https://example.com/x)',
      'url(/**/https://example.com/x)',
      'image-set("https://example.com/x" 1x)',
      'url("unterminated',
      'expression(alert(1))',
      '"</style><script>alert(1)</script>"',
    ]) {
      assert.equal(safeCss(value), false, value);
    }

    assert.equal(decodeCss('u\\72l'), 'url');
  });
});
describe('visual gradient preservation', () => {
  it('round trips supported colors and stop positions', () => {
    const gradient = parseGradient(
      'linear-gradient(135deg, #2563eb 0%, rgba(167,139,250,.7) 100%)',
    );
    assert.equal(gradient.type, 'linear');
    assert.equal(gradient.angle, 135);
    assert.equal(gradient.stops[1].color, 'rgba(167,139,250,.7)');
    assert.deepEqual(parseGradient(gradientCss(gradient)), gradient);
    assert.equal(
      parseGradient('radial-gradient(circle, red 0%, blue 100%)').type,
      'radial',
    );
  });
  it('preserves unsupported compound backgrounds without guessing', () => {
    for (const value of [
      'conic-gradient(red, blue)',
      'linear-gradient(to top right, red, blue)',
      'radial-gradient(ellipse at 20% 30%, red, blue)',
      'linear-gradient(red 10px, blue 50px)',
      'linear-gradient(red, blue), url(#x)',
    ]) {
      assert.equal(parseGradient(value), null, value);
    }
  });
});
