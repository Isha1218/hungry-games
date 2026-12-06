import WebGL from 'three/addons/capabilities/WebGL.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoWebGL2, makeRenderer } from './renderer.js';

afterEach(() => vi.restoreAllMocks());

describe('renderer', () => {
  it('throws NoWebGL2 and adds nothing when WebGL 2 is unavailable', () => {
    vi.spyOn(WebGL, 'isWebGL2Available').mockReturnValue(false);
    const container = { appendChild: vi.fn() };
    expect(() => makeRenderer(container)).toThrow(NoWebGL2);
    expect(container.appendChild).not.toHaveBeenCalled();
  });
});
