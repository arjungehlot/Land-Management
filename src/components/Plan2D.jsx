import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { createView2D } from '../lib/view2d.js';

// React wrapper around the canvas 2D plan engine. `host` is read live on every call, so closures never go stale.
const Plan2D = forwardRef(function Plan2D({ host, className = '', fitKey }, ref) {
  const cv = useRef(null), eng = useRef(null), hostRef = useRef(host); hostRef.current = host;
  useEffect(() => {
    const proxy = new Proxy({}, { get: (_, k) => hostRef.current[k] });
    eng.current = createView2D(cv.current, proxy);
    const t = setTimeout(() => { eng.current.resize(); eng.current.fit(); }, 30);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => { eng.current?.draw(); });
  useEffect(() => { const t = setTimeout(() => { eng.current?.resize(); eng.current?.fit(); }, 30); return () => clearTimeout(t); }, [fitKey]);
  useImperativeHandle(ref, () => ({ fit: () => eng.current?.fit(), draw: () => eng.current?.draw(), clearMeasure: () => eng.current?.clearMeasure(), w2s: (x, y) => eng.current?.w2s(x, y), el: () => cv.current }), []);
  return <canvas ref={cv} className={'block h-full w-full touch-none ' + className} />;
});
export default Plan2D;
