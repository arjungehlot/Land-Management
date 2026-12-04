export const priceFor = (p, base = 1850) => { const r = base * (1 + (p.corner ? 0.06 : 0) + (p.facing === 'East' ? 0.03 : p.facing === 'North' ? 0.015 : 0) + (p.roadFacing === 'main' ? 0.04 : 0)); return Math.round(r / 10) * 10; };
// turn a generated layout into database documents for a project
export function layoutDocs(L, projectId, base, owner = '') {
  return {
    plots: L.plots.map((x) => { const { rect, ...r } = x, rate = priceFor(x, base), total = Math.round(x.area * rate); return { ...r, projectId, pricePerSqFt: rate, totalPrice: total, discount: 0, finalPrice: total, status: 'Available', owner, buyer: null, sales: {}, payment: { paid: 0 }, documents: [], wall: false, house: null, notes: '' }; }),
    roads: L.roads.map((r) => ({ ...r, projectId })), amenities: L.amenities.map((a) => ({ ...a, projectId })),
    layout: { gates: L.gates, score: L.score, breakdown: L.breakdown, stats: L.stats, summary: L.summary, generatedAt: new Date().toISOString() },
  };
}
