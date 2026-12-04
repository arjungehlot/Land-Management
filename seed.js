// Demo data generator – "Green Valley Residency" (100,000 sq ft, 80 plots)
import { generateLayout, demoBoundary, uid, polyArea, STATUS_LIST } from './src/lib/engine.js';

let seedN = 7;
const rnd = () => { seedN = (seedN * 16807) % 2147483647; return (seedN - 1) / 2147483646; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() - offset); return d.toISOString().slice(0, 10); };

const FIRST = ['Amit', 'Rajesh', 'Priya', 'Sunita', 'Vikram', 'Neha', 'Rahul', 'Anjali', 'Sanjay', 'Pooja', 'Manoj', 'Kavita', 'Deepak', 'Ritu', 'Arun', 'Meena', 'Suresh', 'Isha', 'Karan', 'Nisha'];
const LAST = ['Verma', 'Sharma', 'Gupta', 'Singh', 'Yadav', 'Mishra', 'Agarwal', 'Jain', 'Patel', 'Tiwari', 'Pandey', 'Chauhan', 'Joshi', 'Saxena'];
const person = () => `${pick(FIRST)} ${pick(LAST)}`;
const phone = () => '9' + String(Math.floor(100000000 + rnd() * 899999999));
const SALES = ['Rohit Kumar', 'Sneha Kapoor', 'Arjun Mehta'];

export function defaultUsers() {
  return [
    { id: 'u_super', name: 'Rajesh Sharma', email: 'rajesh@greenvalley.in', role: 'Super Admin' },
    { id: 'u_admin', name: 'Anita Desai', email: 'anita@greenvalley.in', role: 'Admin' },
    { id: 'u_mgr', name: 'Vivek Rao', email: 'vivek@greenvalley.in', role: 'Sales Manager' },
    { id: 'u_exec', name: 'Rohit Kumar', email: 'rohit@greenvalley.in', role: 'Sales Executive' },
    { id: 'u_view', name: 'Guest Viewer', email: 'viewer@greenvalley.in', role: 'Viewer' },
  ];
}

export function buildSeed() {
  seedN = 7;
  const boundary = demoBoundary(100000);
  const L = generateLayout(boundary, { requiredPlots: 80, plotArea: 1000 });
  const pid = 'prj_green_valley', now = new Date().toISOString();
  const project = {
    id: pid, name: 'Green Valley Residency', slug: 'green-valley-residency', status: 'active',
    owner: 'Rajesh Sharma', unit: 'sqft', customFactor: 1,
    location: { address: 'NH-24 Bypass, Lucknow, Uttar Pradesh', lat: 26.8467, lng: 80.9462 },
    totalArea: Math.round(polyArea(boundary)), boundary, northDirection: 0,
    surroundings: { north: 'Main Highway', south: 'Residential Area', east: 'School', west: 'Commercial Road' },
    settings: { ...L.params, wall: true, showHouses: true, basePrice: 1850, trees: true, shareNeighbours: true, showLabels: true },
    layout: { gates: L.gates, score: L.score, breakdown: L.breakdown, stats: L.stats, summary: L.summary, generatedAt: now },
    createdBy: 'u_super', createdAt: now, updatedAt: now,
  };

  // ---- statuses: cluster sold plots near the entry gate, with noise
  const order = L.plots.map((p) => ({ p, k: p.geometry[0].x + rnd() * 140 })).sort((a, b) => a.k - b.k).map((x) => x.p);
  const plan = [['Sold', 28], ['Booked', 16], ['Reserved', 9], ['Under Negotiation', 3], ['Hold', 2], ['Blocked', 1]];
  const status = new Map(); let i = 0;
  for (const [s, n] of plan) for (let c = 0; c < n; c++) status.set(order[i++].id, s);
  const hmm = (p) => ((p.plotNumber.charCodeAt(0) * 7 + parseInt(p.plotNumber.slice(2)) * 13) % 3);

  const plots = [], payments = [];
  for (const p of L.plots) {
    const st = status.get(p.id) || 'Available';
    let rate = 1850 * (1 + (p.corner ? 0.06 : 0) + (p.facing === 'East' ? 0.03 : p.facing === 'North' ? 0.015 : 0) + (p.roadFacing === 'main' ? 0.04 : 0));
    rate = Math.round(rate / 10) * 10;
    const total = Math.round(p.area * rate);
    const discount = st === 'Sold' ? Math.round((total * rnd() * 0.02) / 1000) * 1000 : 0;
    const finalPrice = total - discount;
    const buyer = ['Sold', 'Booked', 'Reserved', 'Under Negotiation'].includes(st) ? { name: person(), phone: phone(), email: '' } : null; // occupation is added by the server (ensureOccupations)
    if (buyer) buyer.email = buyer.name.toLowerCase().replace(' ', '.') + '@mail.com';
    const booked = 10 + Math.floor(rnd() * 330);
    const sales = {};
    if (st !== 'Available' && buyer) {
      sales.salesPerson = pick(SALES); sales.bookingDate = day(booked); sales.bookingAmount = st === 'Reserved' ? 50000 : Math.round((finalPrice * 0.1) / 1000) * 1000;
      if (st === 'Sold') { sales.agreementDate = day(Math.max(2, booked - 20)); sales.saleDate = day(Math.max(1, booked - 40)); }
    }
    const plot = {
      id: p.id, projectId: pid, plotNumber: p.plotNumber, block: p.block, row: p.row, area: p.area, length: p.length, width: p.width,
      dimensions: p.dimensions, geometry: p.geometry, facing: p.facing, corner: p.corner, roadFacing: p.roadFacing,
      pricePerSqFt: rate, totalPrice: total, discount, finalPrice, status: st, owner: 'Rajesh Sharma', buyer, sales,
      payment: { paid: 0 }, documents: [], wall: st === 'Sold' || (st === 'Booked' && hmm(p) > 0),
      house: st === 'Sold' ? ['villa', 'bungalow', 'modern'][hmm(p)] : null, notes: '', createdAt: now,
    };
    // payments
    if (buyer && st !== 'Under Negotiation') {
      const methods = ['UPI', 'Bank Transfer', 'Cheque', 'Cash'];
      const mk = (amt, ago, note) => { payments.push({ id: uid('pay'), plotId: p.id, projectId: pid, amount: amt, paymentDate: day(ago), paymentMethod: pick(methods), reference: 'TXN' + Math.floor(100000 + rnd() * 899999), notes: note }); plot.payment.paid += amt; };
      mk(sales.bookingAmount, booked, st === 'Reserved' ? 'Token amount' : 'Booking amount');
      if (st === 'Sold') {
        const frac = rnd() < 0.55 ? 1 : 0.55 + rnd() * 0.35, rest = Math.round((finalPrice * frac - sales.bookingAmount) / 1000) * 1000;
        const parts = rnd() < 0.5 ? 2 : 1;
        for (let q = 0; q < parts; q++) mk(Math.round(rest / parts / 1000) * 1000, Math.max(1, booked - 15 - q * 25), `Installment ${q + 1}`);
      }
    }
    plots.push(plot);
  }
  const roads = L.roads.map((r) => ({ ...r, projectId: pid }));
  const amenities = L.amenities.map((a) => ({ ...a, projectId: pid }));

  // ---- CRM
  const lead = (name, plotP, budget, st, src, fu) => {
    const pl = plots.find((x) => x.plotNumber === plotP) || pick(plots.filter((x) => x.status === 'Available'));
    return { id: uid('lead'), projectId: pid, name, phone: phone(), email: name.toLowerCase().replace(' ', '.') + '@mail.com', interestedPlot: pl.id, budget, status: st, source: src, followUp: day(-fu), notes: '', createdAt: now };
  };
  const av = plots.filter((x) => x.status === 'Available');
  const leads = [
    ['Amit Verma', av[0], 2000000, 'Negotiation', 'Facebook Ad', 2], ['Pooja Mishra', av[3], 1500000, 'Site Visit', 'Referral', 1], ['Karan Malhotra', av[5], 1800000, 'New', 'Website', 0],
    ['Sunita Rao', av[7], 1400000, 'Contacted', 'Walk-in', 3], ['Manish Tandon', av[9], 2200000, 'Negotiation', 'Google Ads', 4], ['Neelam Kapoor', av[11], 1300000, 'New', 'Instagram', 1],
    ['Harsh Vardhan', av[13], 1600000, 'Site Visit', 'Referral', 2], ['Rekha Joshi', av[2], 1200000, 'Contacted', 'Hoarding', 5], ['Aman Gupta', av[4], 1700000, 'Lost', 'Facebook Ad', -3],
    ['Divya Nair', av[6], 1900000, 'New', 'Website', 0],
  ].map(([n, pl, b, st, src, fu]) => ({ id: uid('lead'), projectId: pid, name: n, phone: phone(), email: n.toLowerCase().replace(' ', '.') + '@mail.com', interestedPlot: pl ? pl.id : null, budget: b, status: st, source: src, followUp: day(-fu), notes: '', createdAt: now }));
  plots.filter((x) => x.status === 'Booked').slice(0, 3).forEach((x) => leads.push({ id: uid('lead'), projectId: pid, name: x.buyer.name, phone: x.buyer.phone, email: x.buyer.email, interestedPlot: x.id, budget: x.finalPrice, status: 'Booked', source: 'Referral', followUp: day(-7), notes: '', createdAt: now }));
  plots.filter((x) => x.status === 'Sold').slice(0, 3).forEach((x) => leads.push({ id: uid('lead'), projectId: pid, name: x.buyer.name, phone: x.buyer.phone, email: x.buyer.email, interestedPlot: x.id, budget: x.finalPrice, status: 'Converted', source: 'Walk-in', followUp: day(30), notes: '', createdAt: now }));
  const visits = leads.slice(0, 7).map((l, k) => ({ id: uid('visit'), projectId: pid, customer: l.name, plotId: l.interestedPlot, date: day(-(k - 2)), time: ['10:30', '11:30', '15:00', '16:30'][k % 4], salesPerson: pick(SALES), status: k < 2 ? 'Completed' : 'Scheduled', notes: '' }));

  return {
    projects: [project], plots, roads, amenities, features: [], leads, visits, payments, users: defaultUsers(), layouts: [],
    audit: [{ id: uid('aud'), at: now, user: 'System', role: 'System', action: 'Demo project created', entity: 'project', entityId: pid, label: project.name, changes: [] }],
  };
}
