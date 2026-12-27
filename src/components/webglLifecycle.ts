/**
 * Shared WebGL context-loss lifecycle helper across all four Stereon 3D studios.
 * Prevents the browser from abandoning the context on GPU reset and preserves lesson state.
 */
export function attachWebglContextLifecycle(
  canvas: HTMLCanvasElement,
  handlers: {
    onLost: () => void;
    onRestored: () => void;
  }
): () => void {
  const handleLost = (e: Event) => {
    e.preventDefault();
    handlers.onLost();
  };
  const handleRestored = () => {
    handlers.onRestored();
  };
  canvas.addEventListener('webglcontextlost', handleLost, false);
  canvas.addEventListener('webglcontextrestored', handleRestored, false);
  return () => {
    canvas.removeEventListener('webglcontextlost', handleLost, false);
    canvas.removeEventListener('webglcontextrestored', handleRestored, false);
  };
}
